const fs = require('node:fs/promises');
const {readWorkspaceFile,resolveWorkspacePath} = require('./workspace-files.cjs');

const manifestPath = 'architecture/architecture.yaml';
const supported = key => /^(?:specs\/.+\/spec\.md|changes\/(?!archive\/)[^/]+\/(?:specs\/.+\/spec\.md|(?:proposal|design|tasks|architecture|README)\.md))$/.test(key);

async function snapshotWorkspace(root, {parseArchitecture,readSpecArchitecture,composeSpecArchitecture}, requestedChange, verification = false) {
  const documents = Object.create(null);
  const files = Object.create(null);
  const sources = new Map();
  const evidence = new Set();
  const diagnostics = [];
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

  async function walk(relative, directory) {
    const entries = await fs.readdir(directory,{withFileTypes:true});
    for (const entry of entries) {
      const key = relative + '/' + entry.name;
      if (key === 'changes/archive') continue;
      if (entry.isSymbolicLink() || (!entry.isDirectory() && !entry.isFile())) {
        if (verification) {
          throw new Error('Unsupported spec or directory entry: openspec/' + key);
        }
        continue;
      }
      if (verification && entry.isDirectory() && supported(key)) {
        throw new Error('Expected file: openspec/' + key);
      }
      if (entry.isDirectory()) await walk(key,await resolveWorkspacePath(root,'openspec/' + key,'directory'));
      else if (entry.isFile() && supported(key)) {
        const repositoryPath = 'openspec/' + key;
        files[key] = await load(repositoryPath);
      }
    }
  }

  const directories = verification
    ? ['specs',...(requestedChange ? ['changes/'+requestedChange] : [])]
    : ['specs','changes'];
  for (const directory of directories) {
    try {
      const location = await resolveWorkspacePath(root,'openspec/' + directory,'directory')
        .catch(error => { if (error.code !== 'ENOENT') throw error; });
      if (verification && directory !== 'specs') {
        if (!location) throw new Error('Selected change does not exist.');
        for (const artifact of ['proposal','design','tasks']) {
          const key = directory+'/'+artifact+'.md';
          try { files[key] = await load('openspec/'+key); }
          catch (error) { if (error.code!=='ENOENT') throw error; }
        }
        const specs = await resolveWorkspacePath(root,'openspec/'+directory+'/specs','directory')
          .catch(error=>{ if (error.code!=='ENOENT') throw error; });
        if (specs) await walk(directory+'/specs',specs);
      } else if (location) await walk(directory,location);
    } catch (error) {
      const message = 'openspec/' + directory + ' — ' + error.message;
      if (directory === 'specs') return {manifestError:message};
      diagnostics.push(message);
    }
  }
  const {current,changes} = readSpecArchitecture(files,verification);
  const baseContract = contract;
  const architectureChanges = [...changes.keys()];
  const previewChange = changes.has(requestedChange) ? requestedChange : undefined;
  let previewApplied = false;
  try {
    contract = composeSpecArchitecture(contract,current,'declared');
  } catch (error) {
    return {files,sources,architectureChanges,manifestError:error.message,diagnostics};
  }
  const currentContract = contract;
  if (!verification && previewChange && !diagnostics.length) {
    try {
      contract = composeSpecArchitecture(contract,changes.get(previewChange),'proposed');
      previewApplied = true;
    } catch (error) {
      diagnostics.push(error.message);
    }
  }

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

  return {baseContract,contract,currentContract,documents,files,sources,evidence,diagnostics,architectureChanges,previewChange,previewApplied};
}
module.exports = {manifestPath,snapshotWorkspace};
