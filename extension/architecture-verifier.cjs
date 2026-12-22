const {realpath} = require('node:fs/promises');
const {snapshotWorkspace} = require('./workspace-snapshot.cjs');
const {readWorkspaceFile,resolveWorkspacePath,evidenceRange} = require('./workspace-files.cjs');

async function verifyArchitecture(folder, architecture, {change,phase='current',adapter,legacy=false,onProjection} = {}) {
  const root = await realpath(folder);
  const snapshot = await snapshotWorkspace(root,architecture,change,!legacy);
  const diagnostics = [];
  function report(severity, checkpoint, message, path, id) {
    diagnostics.push({severity,phase:checkpoint,message,path,id});
  }
  for (const message of [...(snapshot.diagnostics ?? []),snapshot.manifestError].filter(Boolean)) {
    report('error','current',message,/^(openspec\/[^:]+\.md|architecture\/architecture\.yaml)(?=[: ])/u.exec(message)?.[1]);
  }
  const texts = new Map();
  const current = snapshot.currentContract;
  const bindings = new Set(current?.modules.flatMap(module=>module.implementation.map(binding=>
    JSON.stringify([module.id,binding.path,binding.kind]))));

  async function checkReferences(contract, checkpoint, projected = {}) {
    function read(path) {
      const key = path.startsWith('openspec/') ? path.slice('openspec/'.length) : '';
      if (Object.hasOwn(projected,key)) return Promise.resolve(projected[key]);
      if (!texts.has(path)) texts.set(path,readWorkspaceFile(root,path).then(result=>result.text));
      return texts.get(path);
    }

    async function check(id, kind, path, run, mayBePending = false, anchor) {
      try { await run(); }
      catch (error) {
        const severity = mayBePending && error.code==='ENOENT' ? 'pending' : 'error';
        report(severity,checkpoint,id+' '+kind+' '+path+(anchor ? '#'+anchor : '')+' — '+error.message,path,id);
      }
    }

    for (const module of contract.modules) {
      for (const binding of module.implementation) {
        const proposed = checkpoint!=='current' && !bindings.has(JSON.stringify([module.id,binding.path,binding.kind]));
        await check(module.id,'implementation',binding.path,()=>resolveWorkspacePath(root,binding.path,binding.kind),
          checkpoint==='implementation' && proposed);
      }
      for (const binding of module.specs) {
        await check(module.id,'specification',binding.path,async()=>{
          const text = await read(binding.path);
          if (binding.anchor !== undefined && /\.(?:md|markdown)$/i.test(binding.path) &&
              !architecture.parseSpec(text,binding.path).sections.some(section=>section.depth>0 && section.anchor===binding.anchor)) {
            throw new Error('Markdown heading anchor does not exist.');
          }
        },false,binding.anchor);
      }
    }
    for (const record of [...contract.modules,...contract.relations]) {
      for (const evidence of record.evidence) {
        await check(record.id,'evidence',evidence.path,async()=>{
          evidenceRange(await read(evidence.path),evidence.startLine,evidence.endLine);
        });
      }
    }
  }

  if (current) await checkReferences(current,'current');
  let declarationCount;
  let candidate;
  if (change && snapshot.files) {
    const {changes} = architecture.readSpecArchitecture(snapshot.files,true);
    const fences = changes.get(change) ?? [];
    declarationCount = fences.length;
    for (const {text,ref,error} of fences) {
      try {
        if (error) throw new Error(error);
        architecture.parseArchitectureDeclaration(text,ref,'proposed');
      } catch (issue) {
        report('error',phase,ref.path+':'+ref.startLine+' — '+issue.message,ref.path);
      }
    }
    if (!diagnostics.some(diagnostic=>diagnostic.severity==='error')) {
      try {
        const projected = await adapter.projectSpecs(change,snapshot.files);
        const {current: appliedFences} = architecture.readSpecArchitecture(projected,true);
        const carried = new Map();
        for (const {ref,text} of appliedFences) {
          const key = JSON.stringify([ref.path,text]);
          carried.set(key,(carried.get(key) ?? 0)+1);
        }
        for (const {ref,text} of fences) {
          const target = ref.path.replace('openspec/changes/'+change+'/', 'openspec/');
          const key = JSON.stringify([target,text]);
          const count = carried.get(key) ?? 0;
          if (!count) {
            report('error',phase,ref.path+':'+ref.startLine+' — OpenSpec sync would omit this architecture fence.',ref.path);
          } else carried.set(key,count-1);
        }
        candidate = architecture.composeSpecArchitecture(snapshot.baseContract,appliedFences,'declared');
        if (candidate) await checkReferences(candidate,phase,projected);
        onProjection?.(snapshot.files,projected);
      } catch (error) {
        report('error',phase,error.message,'openspec/changes/'+change+'/specs');
      }
    }
  }

  return {
    diagnostics,root,change,declarationCount,
    status:diagnostics.some(diagnostic=>diagnostic.severity==='error') ? 'failed' :
      current || candidate || declarationCount ? 'passed' : 'empty',
    coverage:current && architecture.specificationCoverage(current),
  };
}

module.exports = {verifyArchitecture};
