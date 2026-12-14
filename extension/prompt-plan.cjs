const path = require('node:path');
const {artifactPath,markdownDraft} = require('./prompt-artifact.cjs');
const {readWorkspaceFile} = require('./workspace-files.cjs');

const standardArtifacts = new Set(['proposal','specs','design','tasks']);

function artifactOrder({artifacts,applyRequires}) {
  if (!Array.isArray(applyRequires) || !applyRequires.length) {
    throw new Error('OpenSpec status does not identify the artifacts required to apply this change.');
  }
  const byId = new Map(artifacts.map(artifact=>[artifact.id,artifact]));
  const visiting = new Set();
  const ordered = new Map();
  function visit(id) {
    if (ordered.has(id)) return;
    if (visiting.has(id)) throw new Error('OpenSpec artifact dependencies contain a cycle.');
    const artifact = byId.get(id);
    if (!artifact || !standardArtifacts.has(id) || !Array.isArray(artifact.requires)) {
      throw new Error('Generate Plan supports the standard spec-driven OpenSpec artifacts.');
    }
    visiting.add(id);
    for (const dep of artifact.requires) visit(dep);
    visiting.delete(id);
    ordered.set(id,artifact);
  }
  for (const id of applyRequires) visit(id);
  return [...ordered.values()];
}

function proposalCapabilities(text) {
  const values = new Set();
  let capabilities = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^##\s+/.test(line)) capabilities = /^##\s+Capabilities\s*$/i.test(line);
    if (!capabilities) continue;
    const match = /^\s*[-*]\s+(?:`([^`]+)`|([a-z0-9][a-z0-9/-]*))\s*:/.exec(line);
    if (!match) continue;
    const capability = match[1] ?? match[2];
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/.test(capability) || capability.length>160) {
      throw new Error('The proposal contains an invalid capability ID. Review the proposal before generating the plan.');
    }
    values.add(capability);
  }
  return [...values];
}

function createPlanDrafter(root,adapter,generateArtifact,composePrompt) {
  return async function draftPlan({change,request,architecture,connection,signal,onProgress=()=>{},onDraft=async()=>{}}) {
    onProgress({phase:'status',files:[],completed:0});
    const status = await adapter.getStatus(change);
    signal?.throwIfAborted();
    const directory = 'openspec/changes/'+change+'/';
    const sources = new Map();
    const drafts = new Map();
    const active = new Set();
    let completed = 0;
    const pending = artifactOrder(status);
    if (architecture) {
      pending.push({id:'architecture',requires:pending.filter(artifact=>artifact.id!=='tasks').map(artifact=>artifact.id)});
    }
    const byId = new Map(pending.map(artifact=>[artifact.id,artifact]));
    const order = pending.map(artifact=>artifact.id);

    async function readExisting(relative,id) {
      if (!relative.startsWith(directory) || relative.includes('\\')) {
        throw new Error('OpenSpec reported a plan artifact outside the selected change.');
      }
      const {text} = await readWorkspaceFile(root,relative);
      sources.set(relative,{id,text});
    }

    async function generate(id,relative,prompt) {
      signal?.throwIfAborted();
      const name = relative.slice(directory.length);
      active.add(name);
      onProgress({phase:'drafting',files:[...active],completed});
      try {
        const result = await generateArtifact(prompt,connection,signal);
        signal?.throwIfAborted();
        if (result.truncated) throw new Error('The model reached its output limit. Ask for a more concise plan.');
        const text = markdownDraft(result.text);
        const draft = {path:relative,text};
        await onDraft(draft);
        drafts.set(id,[...(drafts.get(id) ?? []),draft]);
        sources.set(relative,{id,text});
        completed++;
      } catch (error) {
        signal?.throwIfAborted();
        throw new Error(name+' · '+error.message);
      } finally {
        active.delete(name);
        if (!signal?.aborted) onProgress({phase:'drafting',files:[...active],completed});
      }
    }

    function dependencies(id) {
      const included = new Set();
      function visit(current) {
        if (included.has(current)) return;
        included.add(current);
        for (const dep of byId.get(current)?.requires ?? []) visit(dep);
      }
      visit(id);
      const relevant = [...sources].filter(([,source])=>included.has(source.id));
      return relevant.length
        ? '\n\n## Completed and drafted dependencies\n'+relevant.map(([file,{text}])=>'### '+file+'\n\n'+text).join('\n\n')
        : '';
    }

    async function draftArtifact(artifact) {
      signal?.throwIfAborted();
      const {id} = artifact;
      if (id==='architecture') {
        const target = directory+'architecture.md';
        const existing = await readWorkspaceFile(root,target).catch(error=>{ if (error.code!=='ENOENT') throw error; });
        if (!existing) {
          await generate(id,target,'# Draft the architecture plan\n\n'+request+
            '\n\n## Applied architecture\n'+architecture.context+
            '\n\n## Architecture rules\n'+architecture.template+dependencies(id)+
            '\n\nWrite architecture.md in Markdown. Describe the affected modules, containment, explicit relationships, and verification. '+
            'Link to relevant delta specs. The machine-readable architecture declarations belong in the delta specs; do not duplicate them here.');
        }
        return;
      }
      if (artifact.status==='skipped') return;
      if (artifact.status==='done') {
        const files = status.artifactPaths?.[id]?.existingOutputPaths;
        if (!Array.isArray(files) || !files.length) throw new Error('OpenSpec did not report existing files for '+id+'.');
        for (const file of files) {
          const relative = path.relative(root,file).split(path.sep).join('/');
          const valid = id==='specs' ? /^specs\/.+\/spec\.md$/.test(relative.slice(directory.length))
            : relative===directory+id+'.md';
          if (!valid) throw new Error('OpenSpec reported an unsupported artifact path for '+id+'.');
          await readExisting(relative,id);
        }
        if (id!=='specs') return;
      }
      signal?.throwIfAborted();
      const original = await adapter.getInstructions(change,id);
      if (original.skipped) return;
      const capabilities = id==='specs' ? proposalCapabilities(sources.get(directory+'proposal.md')?.text ?? '') : [''];
      if (!capabilities.length) throw new Error('The proposal lists no capabilities, but OpenSpec requires delta specs.');
      for (const capability of capabilities) {
        const target = artifactPath(change,id,capability,original.outputPath);
        if (!target) throw new Error('Unsupported output path for the OpenSpec '+id+' artifact.');
        if (sources.has(target)) continue;
        await generate(id,target,composePrompt(original,request,architecture)+dependencies(id)+
          '\n\n## Draft target\n'+target+'\n\nReturn only the Markdown for this file.');
      }
    }

    const finished = new Set();
    while (pending.length) {
      signal?.throwIfAborted();
      const ready = pending.filter(artifact=>artifact.requires.every(id=>finished.has(id))).slice(0,2);
      await Promise.all(ready.map(draftArtifact));
      for (const artifact of ready) {
        finished.add(artifact.id);
        pending.splice(pending.indexOf(artifact),1);
      }
    }
    return order.flatMap(id=>drafts.get(id) ?? []);
  };
}

module.exports = {artifactOrder,proposalCapabilities,createPlanDrafter};
