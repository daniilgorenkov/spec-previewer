import React, { useCallback,useEffect,useRef,useState } from 'react';
import { MAX_PROMPT_INPUT } from './prompt-composer';
import type { ModelConnection } from './vllm-connection';

export type WorkflowProvider = 'codex'|'claude'|'opencode'|'api';
type Preparation = {root:string;scaffold:string[];setup:{action:string;ready:boolean;message?:string}[];changes?:string[]};
type Verification = {root:string;change?:string;status:'empty'|'passed'|'failed';declarationCount?:number;
  diagnostics:{severity:'pending'|'error';phase:string;message:string}[]};

type Action = 'prepareEnvironment'|'verifyArchitecture'|'loadTemplate'|'saveTemplate'|'resetTemplate'|'listChanges'|'createChange'|'copyDraft'|'generatePlan'|'listPlanFiles'|'applyChange'|'archiveChange'|'removeChange'|'draftWithAgent';
type PlanProgress = {phase:'status'|'drafting';files:string[];completed:number};

export function PromptBuilder({postMessage,connection,provider}:{
  postMessage:(message:unknown)=>void;
  connection:ModelConnection;
  provider:WorkflowProvider;
}) {
  const [changes,setChanges] = useState<string[]>([]);
  const [change,setChange] = useState('');
  const [creating,setCreating] = useState(false);
  const [newChange,setNewChange] = useState('');
  const [request,setRequest] = useState('');
  const [includeArchitecture,setIncludeArchitecture] = useState(true);
  const [template,setTemplate] = useState('');
  const [plan,setPlan] = useState<{path:string;text:string}[]>([]);
  const [planPath,setPlanPath] = useState('');
  const [pending,setPending] = useState<Action>();
  const [progress,setProgress] = useState<PlanProgress>();
  const [canceling,setCanceling] = useState(false);
  const [error,setError] = useState('');
  const [status,setStatus] = useState('');
  const [preparation,setPreparation] = useState<Preparation>();
  const [verification,setVerification] = useState<Verification>();
  const requestId = useRef(0);

  const send = useCallback((action:Action,fields:object={})=>{
    setPending(action);
    setError('');
    setStatus('');
    setProgress(undefined);
    setCanceling(false);
    postMessage({type:'prompt',requestId:++requestId.current,action,...fields});
  },[postMessage]);

  useEffect(()=>{
    const receive = (event:MessageEvent)=>{
      const reply = event.data;
      if (reply?.requestId!==requestId.current) return;
      if (reply.type==='planProgress') {
        if (reply.phase==='saved') {
          const draft = reply.draft;
          setPlan(previous=>[...previous.filter(file=>file.path!==draft.path),draft]);
          setPlanPath(previous=>previous || draft.path);
        } else setProgress(reply);
        return;
      }
      if (reply.type!=='promptResult') return;
      setPending(undefined);
      if (reply.error) {
        setError(reply.error);
        return;
      }
      switch (reply.action as Action) {
        case 'prepareEnvironment':
          setPreparation(reply.value);
          if (reply.value.changes) setChanges(reply.value.changes);
          break;
        case 'verifyArchitecture':
          setVerification(reply.value);
          break;
        case 'loadTemplate':
          setTemplate(reply.value);
          send('listChanges');
          break;
        case 'saveTemplate':
          setStatus('Architecture template saved.');
          break;
        case 'resetTemplate':
          setTemplate(reply.value);
          setStatus('Default architecture template restored.');
          break;
        case 'listChanges':
          setChanges(reply.value);
          if (!reply.value.length) setStatus('No active OpenSpec changes found in this workspace.');
          break;
        case 'createChange':
          setChanges(previous=>[reply.value,...previous.filter(id=>id!==reply.value)]);
          setChange(reply.value);
          setNewChange('');
          setCreating(false);
          setStatus('Change created. Generate its plan when ready.');
          break;
        case 'listPlanFiles':
        case 'generatePlan':
          setPlan(reply.value);
          setPlanPath(previous=>reply.value.some((file:{path:string})=>file.path===previous)
            ? previous : reply.value[0]?.path ?? '');
          if (reply.action==='generatePlan') setStatus(reply.value.length ? 'Plan files ready for review.' : 'No plan files were generated.');
          break;
        case 'applyChange':
        case 'draftWithAgent':
          setStatus(reply.value.message);
          break;
        case 'archiveChange':
        case 'removeChange':
          if (reply.value.canceled) break;
          setChanges(previous=>previous.filter(id=>id!==reply.value.change));
          setChange('');
          setPlan([]);
          setPlanPath('');
          if (reply.value.error) setError(reply.value.error);
          else setStatus(reply.value.message);
          break;
        case 'copyDraft':
          setStatus('Draft copied.');
          break;
      }
    };
    window.addEventListener('message',receive);
    send('loadTemplate');
    return ()=>window.removeEventListener('message',receive);
  },[send]);

  function clearPlan() {
    setPlan([]);
    setPlanPath('');
    setError('');
    setStatus('');
  }

  const generating = pending==='generatePlan';
  const usesApi = provider==='api';
  const selected = plan.find(draft=>draft.path===planPath);
  const progressText = progress?.files.length
    ? 'Drafting '+progress.files.join(', ')+' · '+progress.completed+' completed'
    : progress?.phase==='drafting' ? 'Preparing the next artifact · '+progress.completed+' completed' : 'Checking OpenSpec artifacts…';

  return <section className="prompt-builder" aria-label="Prompt Builder">
    <form className="prompt-composer" onSubmit={event=>{
      event.preventDefault();
      if (creating) {
        clearPlan();
        send('createChange',{change:newChange.trim(),request});
      }
      else if (usesApi) send('generatePlan',{change,request,connection,includeArchitecture,template});
      else send('draftWithAgent',{change,provider,request,includeArchitecture,template});
    }}>
      <h2>Prompt Builder</h2>
      <div className="prompt-controls">
        <button type="button" disabled={!!pending} onClick={()=>{
          setPreparation(undefined);
          send('prepareEnvironment',{provider,...(usesApi?{connection}:{})});
        }}>Prepare Environment</button>
        <button type="button" disabled={!!pending} onClick={()=>{
          setVerification(undefined);
          send('verifyArchitecture',{change});
        }}>Verify Architecture</button>
      </div>
      {preparation && <section aria-label="Environment readiness" role="status">
        <p>{preparation.root}</p>
        <ul>
          {preparation.scaffold.map(message=><li key={message}>{message}</li>)}
          {preparation.setup.map(item=><li key={item.action}>{item.action} · {item.message ?? (item.ready?'Ready':'Unavailable')}</li>)}
        </ul>
      </section>}
      {verification && <section aria-label="Architecture verification" role="status">
        <p>{verification.root}{verification.change ? ' · '+verification.change : ''}</p>
        <p>{verification.status==='empty' ? 'No architecture to verify.' :
          verification.status==='passed' ? 'Architecture verification passed.' : 'Architecture verification failed.'}</p>
        {verification.change && verification.declarationCount!==undefined && <p>{verification.declarationCount ? verification.declarationCount+' architecture declaration(s)' :
          'The selected change has no architecture declarations.'}</p>}
        {!!verification.diagnostics.length && <ul>
          {verification.diagnostics.map(({severity,phase,message},index)=><li key={index}>
            {severity==='pending'?'Pending':'Error'} · {phase} · {message}
          </li>)}
        </ul>}
      </section>}
      <div className="prompt-controls">
        <button type="button" disabled={!!pending} aria-expanded={creating} onClick={()=>{
          setCreating(!creating);
          clearPlan();
        }}>{creating?'Cancel New Change':'New Change'}</button>
        <div className="prompt-change-picker">
          <label>OpenSpec change
            <select value={change} disabled={creating || !!pending || !changes.length} onChange={event=>{
              const selectedChange = event.target.value;
              setChange(selectedChange);
              clearPlan();
              if (selectedChange) send('listPlanFiles',{change:selectedChange});
            }}>
              <option value="">Select a change</option>
              {changes.map(id=><option key={id}>{id}</option>)}
            </select>
          </label>
          <button type="button" className="prompt-change-trash" aria-label="Remove Change" title="Move selected change to Trash"
            disabled={creating || !!pending || !change} onClick={()=>send('removeChange',{change})}>
            <span aria-hidden="true">🗑︎</span>
          </button>
        </div>
        <button type="button" disabled={!!pending} onClick={()=>{
          setChange('');
          setChanges([]);
          clearPlan();
          send('listChanges');
        }}>Refresh Changes</button>
      </div>
      {creating && <label className="prompt-field">Change name
        <input value={newChange} maxLength={128} placeholder="add-search" disabled={!!pending}
          onChange={event=>setNewChange(event.target.value)} />
      </label>}
      <label className="prompt-field">Your request
        <textarea value={request} maxLength={MAX_PROMPT_INPUT} rows={4} disabled={!!pending}
          placeholder="Describe the change you want to plan."
          onChange={event=>setRequest(event.target.value)}/>
      </label>
      <label className="prompt-check">
        <input type="checkbox" checked={includeArchitecture} disabled={!!pending}
          onChange={event=>setIncludeArchitecture(event.target.checked)}/>
        Include architecture instructions
      </label>
      <details>
        <summary>Architecture instruction template</summary>
        <label className="prompt-field">Architecture rules
          <textarea value={template} rows={9} maxLength={MAX_PROMPT_INPUT} disabled={!!pending}
            onChange={event=>setTemplate(event.target.value)}/>
        </label>
        <div className="actions">
          <button type="button" disabled={!!pending} onClick={()=>send('saveTemplate',{template})}>Save Template</button>
          <button type="button" disabled={!!pending} onClick={()=>send('resetTemplate')}>Reset to Default</button>
        </div>
      </details>
      <div className="actions">
        <button className="primary" type="submit"
          disabled={!!pending || ((creating || usesApi) && !request.trim()) || (creating ? !newChange.trim() : !change)}>
          {creating?'Create Change':usesApi?'Generate Plan':'Draft Plan'}
        </button>
        {generating && <button type="button" disabled={canceling} onClick={()=>{
          setCanceling(true);
          postMessage({type:'cancelPlan',requestId:requestId.current});
        }}>Cancel Generation</button>}
        {!creating && change && <>
          {!usesApi && !!plan.length && <button type="button" disabled={!!pending}
            onClick={()=>send('draftWithAgent',{change,provider,request,includeArchitecture,template,regenerate:true})}>
            Regenerate Plan
          </button>}
          <button type="button" disabled={!!pending} onClick={()=>send('applyChange',{change,provider,template,...(usesApi?{connection}:{})})}>Apply Change</button>
          <button type="button" disabled={!!pending} onClick={()=>send('listPlanFiles',{change})}>Refresh Plan Files</button>
          <button type="button" disabled={!!pending} onClick={()=>send('archiveChange',{change})}>Archive Change</button>
        </>}
      </div>
      {(pending || status) && <div role="status">{generating ? canceling ? 'Canceling generation…' : progressText : pending ? 'Working…' : status}</div>}
      {error && <div role="alert" className="warning prompt-error">{error}</div>}
      {!!plan.length && <section className="prompt-result" aria-label="Plan drafts">
        <h3>Plan drafts</h3>
        <label className="prompt-field">Plan file
          <select value={planPath} onChange={event=>setPlanPath(event.target.value)}>
            {plan.map(draft=><option key={draft.path} value={draft.path}>{draft.path.replace(/^openspec\/changes\/[^/]+\//,'')}</option>)}
          </select>
        </label>
        <textarea aria-label="Plan draft" value={selected?.text ?? ''} readOnly rows={14} spellCheck={false}/>
        <div className="actions">
          <button type="button" disabled={!selected} onClick={()=>postMessage({type:'openPlanFile',change,path:planPath})}>
            Open File in Editor
          </button>
          <button type="button" disabled={!!pending || !selected} onClick={()=>send('copyDraft',{change,path:planPath})}>Copy Draft</button>
        </div>
      </section>}
    </form>
  </section>;
}
