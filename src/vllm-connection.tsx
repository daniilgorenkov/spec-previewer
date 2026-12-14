import React from 'react';

export type ModelConnection = {baseUrl:string;model:string;token:string};

export function VllmConnection({connection,onChange,onCheck,result,checking}:{
  connection:ModelConnection;
  onChange:(connection:ModelConnection)=>void;
  onCheck:()=>void;
  result?:{message:string;error?:boolean};
  checking:boolean;
}) {
  return <details className="workspace-connection">
    <summary>vLLM connection</summary>
    <div className="workspace-connection-fields">
      <label className="prompt-field">Base URL
        <input value={connection.baseUrl} placeholder="http://127.0.0.1:8000/v1" maxLength={2048} disabled={checking}
          onChange={event=>onChange({...connection,baseUrl:event.target.value,token:''})}/>
      </label>
      <label className="prompt-field">Model name
        <input value={connection.model} placeholder="Workspace model or only served model" maxLength={2048} disabled={checking}
          onChange={event=>onChange({...connection,model:event.target.value})}/>
      </label>
      <label className="prompt-field">API token (optional)
        <input type="password" autoComplete="off" value={connection.token} maxLength={4096} disabled={checking}
          onChange={event=>onChange({...connection,token:event.target.value})}/>
      </label>
      <button type="button" disabled={checking} onClick={onCheck}>Check Connection</button>
    </div>
    {checking && <p role="status">Checking the vLLM model list…</p>}
    {result && <p role={result.error?'alert':'status'}>{result.message}</p>}
  </details>;
}
