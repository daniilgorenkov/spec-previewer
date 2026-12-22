const PLAN_TIMEOUT_MS = 120000;

function createPromptBuilder({adapter,templates,buildArchitectureContext,maxInput,writeClipboard,checkConnection,artifacts,draftPlan,applyChange,archiveChange,removeChange,openAgent,prepareEnvironment,verifyArchitecture,
  planTimeout=PLAN_TIMEOUT_MS}) {
  let running;

  function validateRequest(request) {
    if (typeof request !== 'string' || !request.trim() || request.length>maxInput) {
      throw new Error('Enter a request of up to '+maxInput+' characters.');
    }
  }

  function architectureTemplate({includeArchitecture,template}) {
    if (typeof includeArchitecture !== 'boolean' || (includeArchitecture &&
        (typeof template !== 'string' || template.length>maxInput))) {
      throw new Error('Invalid architecture template settings.');
    }
    return includeArchitecture ? template : undefined;
  }

  async function generatePlan(message,snapshot,onProgress) {
    validateRequest(message.request);
    const template = architectureTemplate(message);
    const architecture = template===undefined ? undefined : {
      context:buildArchitectureContext(snapshot?.currentContract,snapshot?.manifestError),template,
    };
    if (running) throw new Error('A plan is already being generated.');
    const controller = new AbortController();
    const {signal} = controller;
    running = {controller,requestId:message.requestId};
    let latest;
    const deadline = setTimeout(()=>{
      const files = latest?.files?.length ? ' while drafting '+latest.files.join(', ') : '';
      controller.abort(new Error('Plan generation reached the two-minute time limit'+files+'.'));
    },planTimeout);
    let cancel;
    const stopped = new Promise((_,reject)=>{
      cancel = ()=>reject(signal.reason);
      signal.addEventListener('abort',cancel,{once:true});
    });
    try {
      await Promise.race([draftPlan({
        change:message.change,request:message.request,connection:message.connection,architecture,signal,
        onProgress:progress=>{latest=progress;onProgress(progress);},
        onDraft:async draft=>{
          await artifacts.save(message.change,draft);
          onProgress({phase:'saved',draft});
        },
      }),stopped]);
      return artifacts.list(message.change);
    } catch (error) {
      controller.abort(error);
      throw error;
    } finally {
      clearTimeout(deadline);
      signal.removeEventListener('abort',cancel);
      running = undefined;
    }
  }

  return async function handle(message,snapshot,onProgress=()=>{}) {
    switch (message.action) {
      case 'prepareEnvironment': return prepareEnvironment(message);
      case 'verifyArchitecture': return verifyArchitecture(message.change || undefined);
      case 'checkConnection': return checkConnection(message.connection);
      case 'loadTemplate': return templates.read();
      case 'saveTemplate': return templates.save(message.template);
      case 'resetTemplate': return templates.reset();
      case 'createChange':
        validateRequest(message.request);
        return adapter.createChange(message.change,message.request);
      case 'listChanges': return adapter.listChanges();
      case 'generatePlan': return generatePlan(message,snapshot,onProgress);
      case 'draftWithAgent': {
        if (typeof message.request!=='string' || message.request.length>maxInput) {
          throw new Error('Enter a request of up to '+maxInput+' characters.');
        }
        const rules = architectureTemplate(message);
        await adapter.getStatus(message.change);
        const regenerate = message.regenerate===true;
        if (regenerate && !(await artifacts.list(message.change)).length) {
          throw new Error('No existing plan files found. Use Draft Plan to start a plan.');
        }
        return openAgent({change:message.change,provider:message.provider,stage:'plan',request:message.request,rules,regenerate});
      }
      case 'cancelPlan':
        if (running && (message.requestId===undefined || running.requestId===message.requestId)) {
          running.controller.abort(new Error('Plan generation canceled.'));
        }
        return;
      case 'listPlanFiles': return artifacts.list(message.change);
      case 'applyChange': return applyChange(message);
      case 'archiveChange': return archiveChange(message.change);
      case 'removeChange': return removeChange(message.change);
      case 'copyDraft': {
        const {text} = await artifacts.open(message.change,message.path);
        await writeClipboard(text);
        return;
      }
      default: throw new Error('Unknown Prompt Builder action.');
    }
  };
}

module.exports = {createPromptBuilder};
