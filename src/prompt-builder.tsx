import React, { useCallback,useEffect,useRef,useState } from 'react';
import { MAX_PROMPT_INPUT } from './prompt-composer';

type Action = 'loadTemplate'|'saveTemplate'|'resetTemplate'|'listChanges'|'createChange'|'listArtifacts'|'generate'|'copy'|'copyResponse'|'commitDraft';

export function PromptBuilder({postMessage}:{postMessage:(message:unknown)=>void}) {
  const [changes,setChanges] = useState<string[]>([]);
  const [artifacts,setArtifacts] = useState<string[]>([]);
  const [change,setChange] = useState('');
  const [creating,setCreating] = useState(false);
  const [newChange,setNewChange] = useState('');
  const [artifact,setArtifact] = useState('');
  const [capability,setCapability] = useState('');
  const [target,setTarget] = useState('');
  const [skipSigning,setSkipSigning] = useState(false);
  const [request,setRequest] = useState('');
  const [includeArchitecture,setIncludeArchitecture] = useState(true);
  const [template,setTemplate] = useState('');
  const [preview,setPreview] = useState('');
  const [response,setResponse] = useState('');
  const [pending,setPending] = useState<Action>();
  const [error,setError] = useState('');
  const [status,setStatus] = useState('');
  const requestId = useRef(0);

  const send = useCallback((action:Action,fields:object={})=>{
    setPending(action);
    setError('');
    setStatus('');
    postMessage({type:'prompt',requestId:++requestId.current,action,...fields});
  },[postMessage]);

  useEffect(()=>{
    const receive = (event:MessageEvent)=>{
      const reply = event.data;
      if (reply?.type!=='promptResult' || reply.requestId!==requestId.current) return;
      setPending(undefined);
      if (reply.error) {
        setError(reply.error);
        return;
      }
      switch (reply.action as Action) {
        case 'loadTemplate':
          setTemplate(reply.value);
          send('listChanges');
          break;
        case 'saveTemplate':
          setStatus('Architecture template saved.');
          break;
        case 'resetTemplate':
          setTemplate(reply.value);
          setPreview('');
          setResponse('');
          setStatus('Default architecture template restored.');
          break;
        case 'listChanges':
          setChanges(reply.value);
          if (!reply.value.length) setStatus('No active OpenSpec changes found in this workspace.');
          break;
        case 'createChange':
          setChanges(previous=>[reply.value,...previous.filter(id=>id!==reply.value)]);
          setChange(reply.value);
          setArtifact('');
          setArtifacts([]);
          setNewChange('');
          setCreating(false);
          send('listArtifacts',{change:reply.value});
          break;
        case 'listArtifacts':
          setArtifacts(reply.value);
          setArtifact(reply.value.includes('proposal') ? 'proposal' : (reply.value[0] ?? ''));
          if (!reply.value.length) setStatus('This change has no supported artifacts.');
          break;
        case 'generate':
          setPreview(reply.value.prompt);
          setResponse(reply.value.response ?? '');
          setTarget(reply.value.target ?? '');
          if (reply.value.inferenceError) setError(reply.value.inferenceError);
          else setStatus(reply.value.truncated ? 'Draft reached the model’s output limit.' : 'Draft generated.');
          break;
        case 'commitDraft':
          setTarget('');
          setStatus('Committed '+reply.value.path+' ('+reply.value.commit+').');
          break;
        case 'copyResponse':
          setStatus('Draft copied.');
          break;
        case 'copy':
          setStatus('Prompt copied.');
          break;
      }
    };
    window.addEventListener('message',receive);
    send('loadTemplate');
    return ()=>window.removeEventListener('message',receive);
  },[send]);

  function invalidatePreview() {
    setPreview('');
    setResponse('');
    setTarget('');
    setStatus('');
  }

  return <section className="prompt-builder" aria-label="Prompt Builder">
    <form className="prompt-composer" onSubmit={event=>{
      event.preventDefault();
      invalidatePreview();
      if (creating) send('createChange',{change:newChange.trim(),request});
      else send('generate',{change,artifact,capability:capability.trim(),request,includeArchitecture,template});
    }}>
      <h2>Prompt Builder</h2>
      <div className="prompt-controls">
        <button type="button" disabled={!!pending} aria-expanded={creating} onClick={()=>{
          setCreating(!creating);
          setError('');
          invalidatePreview();
        }}>{creating?'Cancel New Change':'New Change'}</button>
        <label>OpenSpec change
          <select value={change} disabled={creating || !!pending || !changes.length} onChange={event=>{
            setChange(event.target.value);
            setArtifact('');
            setArtifacts([]);
            invalidatePreview();
            setError('');
            if (event.target.value) send('listArtifacts',{change:event.target.value});
          }}>
            <option value="">Select a change</option>
            {changes.map(id=><option key={id}>{id}</option>)}
          </select>
        </label>
        <label>Artifact
          <select value={artifact} disabled={creating || !!pending || !artifacts.length} onChange={event=>{
            setArtifact(event.target.value);
            invalidatePreview();
          }}>
            <option value="">Select an artifact</option>
            {artifacts.map(id=><option key={id}>{id}</option>)}
          </select>
        </label>
        <button type="button" disabled={!!pending} onClick={()=>{
          setChange('');
          setArtifact('');
          setChanges([]);
          setArtifacts([]);
          invalidatePreview();
          send('listChanges');
        }}>Refresh Changes</button>
      </div>
      {artifact==='specs' && !creating && <label className="prompt-field">Spec capability path
        <input value={capability} placeholder="search" disabled={!!pending}
          onChange={event=>{setCapability(event.target.value);invalidatePreview();}} />
      </label>}
      {creating && <label className="prompt-field">Change name
        <input value={newChange} maxLength={128} placeholder="add-search" disabled={!!pending}
          onChange={event=>setNewChange(event.target.value)} />
      </label>}
      <label className="prompt-field">Your request
        <textarea value={request} maxLength={MAX_PROMPT_INPUT} rows={4} disabled={!!pending}
          placeholder="Describe what you want the coding agent to do."
          onChange={event=>{setRequest(event.target.value);invalidatePreview();}}/>
      </label>
      <label className="prompt-check">
        <input type="checkbox" checked={includeArchitecture} disabled={!!pending}
          onChange={event=>{setIncludeArchitecture(event.target.checked);invalidatePreview();}}/>
        Include architecture instructions
      </label>
      <details>
        <summary>Architecture instruction template</summary>
        <label className="prompt-field">Architecture rules
          <textarea value={template} rows={9} maxLength={MAX_PROMPT_INPUT} disabled={!!pending}
            onChange={event=>{setTemplate(event.target.value);invalidatePreview();}}/>
        </label>
        <div className="actions">
          <button type="button" disabled={!!pending} onClick={()=>send('saveTemplate',{template})}>Save Template</button>
          <button type="button" disabled={!!pending} onClick={()=>send('resetTemplate')}>Reset to Default</button>
        </div>
      </details>
      <div className="actions">
        <button className="primary" type="submit"
          disabled={!!pending || !request.trim() || (creating ? !newChange.trim() : !change || !artifact)}>
          {creating?'Create Change':'Regenerate Prompt'}
        </button>
        <button type="button" disabled={!!pending || !preview} onClick={()=>send('copy')}>Copy Prompt</button>
      </div>
      {error && <div role="alert" className="warning">{error}</div>}
      {(pending || status) && <div role="status">{pending === 'generate' ? 'Waiting for local vLLM…' : pending ? 'Working…' : status}</div>}
      {response && <>
        <label className="prompt-field">Model draft
          <textarea value={response} readOnly rows={14} spellCheck={false}/>
        </label>
        {target && <label className="prompt-check">
          <input type="checkbox" checked={skipSigning} disabled={!!pending}
            onChange={event=>setSkipSigning(event.target.checked)}/>
          Skip GPG signing for this commit
        </label>}
        <div className="actions">
          <button type="button" disabled={!!pending} onClick={()=>send('copyResponse')}>Copy Draft</button>
          {target && <button type="button" disabled={!!pending}
            onClick={()=>send('commitDraft',{skipSigning})}>Apply and Commit Draft</button>}
        </div>
        {target && <small>{target}</small>}
      </>}
      <label className="prompt-field">Generated prompt
        <textarea value={preview} readOnly rows={14} spellCheck={false}/>
      </label>
    </form>
  </section>;
}
