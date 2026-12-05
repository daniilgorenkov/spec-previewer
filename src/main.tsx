import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Background, Controls, MiniMap, ReactFlow, useNodesState, type ReactFlowInstance, type Node, type Edge } from '@xyflow/react';
import ReactMarkdown from 'react-markdown';
import { parseSpec } from './parser';
import { layoutSpec } from './layout';
import example from '../examples/spec.md?raw';
import '@xyflow/react/dist/style.css';
import './style.css';

function App() {
  const [source, setSource] = useState(example);
  const [name, setName] = useState('spec.md');
  const [selected, setSelected] = useState('document');
  const [mode, setMode] = useState<'preview' | 'source'>('preview');
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [showRefs, setShowRefs] = useState(true);
  const [error, setError] = useState('');
  const [layoutError, setLayoutError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const flow = useRef<ReactFlowInstance<Node, Edge> | null>(null);
  const spec = useMemo(() => parseSpec(source, name), [source, name]);
  const section = spec.sections.find(s => s.id === selected) ?? spec.sections[0];
  const visibleEdges = useMemo(() => showRefs ? edges : edges.filter(e => !e.id.startsWith('ref:')), [showRefs, edges]);
  useEffect(() => {
    let cancelled = false;
    layoutSpec(spec).then(result => {
      if (cancelled) return;
      setLayoutError(''); setNodes(result.nodes); setEdges(result.edges);
      requestAnimationFrame(() => { if (!cancelled) void flow.current?.fitView({ padding: 0.18 }); });
    }).catch(e => { if (!cancelled) setLayoutError('Layout failed: ' + String(e)); });
    return () => { cancelled = true; };
  }, [spec, setNodes]);
  useEffect(() => { if (!spec.sections.some(s => s.id === selected)) setSelected('document'); }, [spec, selected]);
  async function loadFile(file: File) {
    try { const text = await file.text(); setSource(text); setName(file.name); setSelected('document'); setError(''); }
    catch (e) { setError('Could not read file: ' + String(e)); }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([source], { type: 'text/markdown;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function jump(id: string) {
    setSelected(id); const n = flow.current?.getNode(id);
    if (n) void flow.current?.setCenter(n.position.x + 105, n.position.y + 33, { zoom: 1, duration: 250 });
  }
  return <main className="app">
    <header><div><h1>Spec Previewer</h1><p>Markdown → structure and relationships</p></div><div className="actions"><input ref={fileInput} type="file" accept=".md,.markdown,text/markdown,text/plain" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void loadFile(f); e.target.value = ''; }}/><button onClick={() => fileInput.current?.click()}>Open Markdown</button><button onClick={download}>Export .md</button></div></header>
    {(error || layoutError) && <div role="alert" className="warning">{error || layoutError}</div>}
    <section className="workspace">
      <div className="graph" onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }} onDrop={e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); void loadFile(e.dataTransfer.files[0]); }}>
        <div className="graphbar"><strong>{name}</strong><span>{spec.sections.length - 1} sections</span><label><input type="checkbox" checked={showRefs} onChange={e => setShowRefs(e.target.checked)}/> References</label></div>
        <ReactFlow nodes={nodes.map(n => ({...n, selected: n.id === section.id}))} edges={visibleEdges} onNodesChange={onNodesChange} onNodeClick={(_, n) => { setSelected(n.id); setMode('preview'); }} onInit={instance => { flow.current = instance; }} nodesConnectable={false} deleteKeyCode={null} fitView minZoom={0.05} maxZoom={2} colorMode="dark"><Background gap={24}/><Controls showInteractive={false}/><MiniMap pannable zoomable/></ReactFlow>
        <div className="legend"><span>━━ Hierarchy</span><span className="reference">┄┄ Internal link</span><span>Drop a Markdown file here</span></div>
      </div>
      <aside><div className="tabs"><button className={mode === 'preview' ? 'active' : ''} onClick={() => setMode('preview')}>Section preview</button><button className={mode === 'source' ? 'active' : ''} onClick={() => setMode('source')}>Markdown source</button></div>
      {mode === 'source' ? <textarea aria-label="Markdown source" className="source" spellCheck={false} value={source} onChange={e => setSource(e.target.value)}/> : <div className="detail"><div className="eyebrow">{section.depth === 0 ? 'Document' : 'Heading H' + section.depth}</div><h2>{section.title}</h2><ReactMarkdown components={{a: ({href, children}) => { if (href?.startsWith('#')) { let anchor = href.slice(1); try { anchor = decodeURIComponent(anchor); } catch { /* malformed anchor */ } const target = spec.sections.find(s => s.depth > 0 && s.anchor === anchor); return <a href={href} onClick={e => { e.preventDefault(); if (target) jump(target.id); }}>{children}</a>; } return <span>{children}</span>; }, img: ({alt}) => <span>[Image: {alt}]</span>}}>{section.body.trim() || '*No direct section content.*'}</ReactMarkdown>
        <h3>Connections</h3>{spec.relations.filter(r => r.source === section.id || r.target === section.id).map(r => {const target = spec.sections.find(s => s.id === (r.source === section.id ? r.target : r.source)); return target && <button className="connection" key={r.id} onClick={() => jump(target.id)}><small>{r.kind === 'hierarchy' ? (r.source === section.id ? 'Child' : 'Parent') : (r.source === section.id ? 'Links to' : 'Linked from')}</small>{target.title}</button>;})}
        {!!spec.unresolved.filter(r => r.source === section.id).length && <div className="warning">Unresolved links: {spec.unresolved.filter(r => r.source === section.id).map(r => r.url).join(', ')}</div>}
      </div>}</aside>
    </section>
    <footer>Local browser session · No document upload · Export to save edits</footer>
  </main>;
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);
