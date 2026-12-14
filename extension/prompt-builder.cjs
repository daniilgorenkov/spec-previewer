const {artifactPath} = require('./prompt-artifact.cjs');

function createPromptBuilder({adapter,templates,composePrompt,buildArchitectureContext,maxInput,writeClipboard,generateArtifact,commitArtifact}) {
  let generated;
  let response;
  let target;
  function validateRequest(request) {
    if (typeof request !== 'string' || !request.trim() || request.length>maxInput) {
      throw new Error('Enter a request of up to '+maxInput+' characters.');
    }
  }
  return async function handle(message,snapshot) {
    switch (message.action) {
      case 'loadTemplate': return templates.read();
      case 'saveTemplate': return templates.save(message.template);
      case 'resetTemplate': return templates.reset();
      case 'createChange':
        validateRequest(message.request);
        return adapter.createChange(message.change,message.request);
      case 'listChanges': return adapter.listChanges();
      case 'listArtifacts': return adapter.listArtifacts(message.change);
      case 'generate': {
        const {request,includeArchitecture,template,change,artifact,capability} = message;
        validateRequest(request);
        if (typeof includeArchitecture !== 'boolean' || (includeArchitecture &&
            (typeof template !== 'string' || template.length>maxInput))) {
          throw new Error('Invalid architecture template settings.');
        }
        const original = await adapter.getInstructions(change,artifact);
        const architecture = includeArchitecture ? {
          context:buildArchitectureContext(snapshot?.currentContract,snapshot?.manifestError),
          template,
        } : undefined;
        generated = composePrompt(original,request,architecture);
        response = undefined;
        target = artifactPath(change,artifact,capability,original.outputPath);
        if (target) generated += '\n\n## Draft target\n'+target;
        try {
          const result = await generateArtifact(generated);
          response = result.text;
          if (result.truncated) target = undefined;
          return {prompt:generated,response,target,truncated:result.truncated};
        } catch (error) {
          return {prompt:generated,inferenceError:error.message};
        }
      }
      case 'commitDraft': {
        if (!target || !response) throw new Error('Generate a draft for a supported artifact first.');
        const committed = await commitArtifact(target,response,message.skipSigning===true);
        target = undefined;
        return committed;
      }
      case 'copyResponse':
        if (response === undefined) throw new Error('Generate an artifact draft before copying.');
        await writeClipboard(response);
        return;
      case 'copy':
        if (generated === undefined) throw new Error('Generate a prompt before copying.');
        await writeClipboard(generated);
        return;
      default: throw new Error('Unknown Prompt Builder action.');
    }
  };
}

module.exports = {createPromptBuilder};
