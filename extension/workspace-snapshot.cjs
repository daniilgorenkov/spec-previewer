const fs = require('node:fs/promises');
const path = require('node:path');
const {readWorkspaceFile,resolveWorkspacePath} = require('./workspace-files.cjs');

const manifestPath = 'architecture/architecture.yaml';
const supported = key => /^(?:specs\/.+\/spec\.md|changes\/(?!archive\/)[^/]+\/(?:specs\/.+\/spec\.md|(?:proposal|design|tasks|architecture|README)\.md))$/.test(key);

async function snapshotWorkspace(root, {parseArchitecture,readSpecArchitecture,composeSpecArchitecture,composeProjectedArchitecture}, requestedChange,{expectedDeltaPaths,selectedOnly=false,projectSpecs}={}) {
  const documents = Object.create(null);
  const files = Object.create(null);
  const sources = new Map();
  const evidence = new Set();
  const diagnostics = [];
  const readFailures = new Map();
  const budget = {count:0,bytes:0};
  let contract;
  try {
    const result = await readWorkspaceFile(root,manifestPath,budget);
    contract = parseArchitecture(result.text);
  } catch (error) {
    if (error.code !== 'ENOENT') return {manifestError:manifestPath + ' — ' + error.message};
  }

  async function load(relative) {
    if (sources.has(relative)) return sources.get(relative).text;
    const source = await readWorkspaceFile(root,relative,budget);
    sources.set(relative,source);
    return source.text;
  }

  async function walk(relative,directory) {
    const entries = await fs.readdir(directory,{withFileTypes:true});
    for (const entry of entries) {
      const key = relative+'/'+entry.name;
      if (key==='changes/archive' || (selectedOnly && relative==='changes' && entry.name!==requestedChange)) continue;
      const repositoryPath = 'openspec/'+key;
      try {
        if (entry.isDirectory()) await walk(key,await resolveWorkspacePath(root,repositoryPath,'directory'));
        else if (supported(key)) files[key] = await load(repositoryPath);
        else if (entry.isSymbolicLink() && (relative.startsWith('specs') || key.startsWith('changes/'+requestedChange+'/specs'))) throw new Error('Symlinks are unsupported.');
      } catch (error) {
        readFailures.set(repositoryPath,error.message);
      }
    }
  }

  for (const directory of ['specs','changes']) {
    try {
      const location = await resolveWorkspacePath(root,'openspec/'+directory,'directory')
        .catch(error=>{ if (error.code!=='ENOENT') throw error; });
      if (location) await walk(directory,location);
    } catch (error) {
      readFailures.set('openspec/'+directory,error.message);
    }
  }
  for (const [file,cause] of readFailures) {
    const message = file+' — '+cause;
    if (file==='openspec/specs' || file.startsWith('openspec/specs/')) return {manifestError:message};
    diagnostics.push(message);
  }
  let previewStatus;
  if (requestedChange) {
    const prefix = 'openspec/changes/'+requestedChange+'/specs/';
    const selectedFailures = [...readFailures].filter(([file])=>file===prefix.slice(0,-1) ||
      file.startsWith(prefix) || file==='openspec/changes/'+requestedChange || file==='openspec/changes');
    const actual = Object.keys(files).map(file=>'openspec/'+file).filter(file=>file.startsWith(prefix));
    const expected = expectedDeltaPaths?.map(file=>path.relative(root,file).split(path.sep).join('/'));
    const missing = expected?.find(file=>!file.startsWith(prefix) || !actual.includes(file));
    const extra = expected && actual.find(file=>!expected.includes(file));
    const failure = selectedFailures[0];
    if (failure || missing || extra) previewStatus = {
      kind:'incomplete',
      message:failure ? failure.join(' — ') : (missing || extra)+' — Delta paths differ from native OpenSpec status.',
    };
  }
  const inputs = readSpecArchitecture(files);
  const deltaChangeIds = Object.keys(files)
    .map(file=>/^changes\/([^/]+)\/specs\/.+\/spec\.md$/.exec(file)?.[1]).filter(Boolean);
  const architectureChanges = [...new Set([...inputs.changes.keys(),...deltaChangeIds])];
  const previewChange = architectureChanges.includes(requestedChange) ? requestedChange : undefined;
  const manifest = contract;
  try {
    contract = composeSpecArchitecture(manifest,inputs.current,'declared');
  } catch (error) {
    return {files,sources,architectureChanges,manifestError:error.message,diagnostics};
  }
  const currentContract = contract;
  let previewApplied = false;
  if (previewChange && !previewStatus) {
    let projected;
    try {
      if (!projectSpecs) throw new Error('The installed OpenSpec CLI is required for an exact preview.');
      projected = await projectSpecs(files,previewChange);
    } catch (error) {
      previewStatus = {kind:'unavailable',message:'OpenSpec projection unavailable for '+previewChange+' — '+error.message};
      diagnostics.push(previewStatus.message);
    }
    if (projected) {
      try {
        const result = composeProjectedArchitecture(manifest,inputs,previewChange,projected);
        contract = result.contract;
        previewApplied = true;
        previewStatus = {kind:result.hasDeclarations ? 'ready' : 'no-declarations'};
      } catch (error) {
        diagnostics.push(error.message);
        previewStatus = {kind:'invalid',message:error.message};
      }
    }
  }
  if (requestedChange && !previewStatus) previewStatus = {kind:'incomplete',message:'No delta specs were read for '+requestedChange+'.'};

  if (contract) {
    const bindings = new Set(contract.modules.flatMap(module => module.specs.map(spec => spec.path)));
    for (const relative of bindings) {
      try { documents[relative] = {text:await load(relative)}; }
      catch (error) { documents[relative] = {error:error.message}; }
    }
    for (const record of [...contract.modules,...contract.relations]) {
      for (const ref of record.evidence) evidence.add(JSON.stringify([ref.path,ref.startLine,ref.endLine]));
    }
  }

  return {contract,currentContract,documents,files,sources,evidence,diagnostics,architectureChanges,previewChange,previewApplied,previewStatus};
}
function assertSyncPreview({manifestError,previewStatus}) {
  if (manifestError) throw new Error(manifestError);
  if (!['ready','no-declarations'].includes(previewStatus?.kind)) {
    throw new Error(previewStatus?.message || 'The selected change could not be verified for Sync.');
  }
}
module.exports = {snapshotWorkspace,assertSyncPreview};
