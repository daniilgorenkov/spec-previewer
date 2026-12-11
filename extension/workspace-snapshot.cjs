const fs = require('node:fs/promises');
const {readWorkspaceFile,resolveWorkspacePath} = require('./workspace-files.cjs');

const manifestPath = 'architecture/architecture.yaml';
const supported = key => /^(?:specs\/.+\/spec\.md|changes\/(?!archive\/)[^/]+\/(?:specs\/.+\/spec\.md|(?:proposal|design|tasks)\.md))$/.test(key);

async function snapshotWorkspace(root, parseArchitecture) {
  const documents = Object.create(null);
  const files = Object.create(null);
  const sources = new Map();
  const evidence = new Set();
  const diagnostics = [];
  const budget = {count:0,bytes:0};
  let manifest;
  let contract;
  try {
    const result = await readWorkspaceFile(root,manifestPath,budget);
    manifest = result.text;
    contract = parseArchitecture(manifest);
  } catch (error) {
    if (error.code !== 'ENOENT') return {manifestError:manifestPath + ' — ' + error.message};
  }

  async function load(relative) {
    if (sources.has(relative)) return sources.get(relative).text;
    const source = await readWorkspaceFile(root,relative,budget);
    sources.set(relative,source);
    return source.text;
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

  async function walk(relative) {
    const directory = await resolveWorkspacePath(root,'openspec/' + relative,'directory');
    const entries = await fs.readdir(directory,{withFileTypes:true});
    for (const entry of entries) {
      const key = relative + '/' + entry.name;
      if (key === 'changes/archive' || entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) await walk(key);
      else if (entry.isFile() && supported(key)) {
        const repositoryPath = 'openspec/' + key;
        files[key] = await load(repositoryPath);
      }
    }
  }

  for (const directory of ['specs','changes']) {
    try { await walk(directory); }
    catch (error) {
      if (error.code === 'ENOENT') continue;
      diagnostics.push(error.message);
    }
  }
  return {contract,documents,files,sources,evidence,diagnostics};
}

module.exports = {snapshotWorkspace};
