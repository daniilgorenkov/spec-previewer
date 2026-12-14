import { realpath } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArchitecture, specificationCoverage } from '../src/architecture-contract.ts';
import { parseSpec } from '../src/parser.ts';
import workspace from '../extension/workspace-files.cjs';
import snapshotLoader from '../extension/workspace-snapshot.cjs';
import { readSpecArchitecture, composeSpecArchitecture } from '../src/spec-architecture.ts';

export async function checkArchitecture(folder) {
  const root = await realpath(folder);
  const errors = [];
  const {contract,manifestError,diagnostics=[]} = await snapshotLoader.snapshotWorkspace(root,
    {parseArchitecture,readSpecArchitecture,composeSpecArchitecture});
  const structural = [...diagnostics];
  if (manifestError) structural.push(manifestError);
  if (!contract) {
    if (!structural.length) structural.push('No architecture manifest or applied declarations found.');
    return {structural,errors,unresolved:[]};
  }
  const texts = new Map();
  function read(path) {
    if (!texts.has(path)) texts.set(path,workspace.readWorkspaceFile(root,path));
    return texts.get(path);
  }
  async function check(label, run) {
    try { await run(); }
    catch (error) { errors.push(label + ' — ' + error.message); }
  }
  const unresolved = [];
  for (const module of contract.modules) {
    for (const binding of module.implementation) {
      await check(module.id + ' implementation ' + binding.path,()=>workspace.resolveWorkspacePath(root,binding.path,binding.kind));
    }
    for (const binding of module.specs) {
      const label = module.id + ' specification ' + binding.path + (binding.anchor ? '#'+binding.anchor : '');
      await check(label,async()=>{
        try {
          const {text} = await read(binding.path);
          if (binding.anchor !== undefined && /\.(?:md|markdown)$/i.test(binding.path) &&
              !parseSpec(text,binding.path).sections.some(section=>section.depth>0&&section.anchor===binding.anchor)) {
            throw new Error('Markdown heading anchor does not exist.');
          }
        } catch (error) {
          unresolved.push(label);
          throw error;
        }
      });
    }
  }
  for (const record of [...contract.modules,...contract.relations]) {
    for (const evidence of record.evidence) {
      await check(record.id + ' evidence ' + evidence.path,async()=>{
        const {text} = await read(evidence.path);
        workspace.evidenceRange(text,evidence.startLine,evidence.endLine);
      });
    }
  }
  return {structural,errors,unresolved,coverage:specificationCoverage(contract)};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await checkArchitecture(process.argv[2] ?? process.cwd());
    for (const error of result.structural) console.error('Structural error — ' + error);
    for (const error of result.errors) console.error('Invalid reference — ' + error);
    if (result.coverage) {
      const {total,bound,unbound} = result.coverage;
      console.log(`Specification binding coverage — ${bound}/${total} non-proposed modules bound, ${unbound} unbound, ${result.unresolved.length} unresolved bindings.`);
      console.log('Validation checks structure and repository references. Behavioral verification and architecture-to-code consistency require separate review.');
    }
    if (result.structural.length || result.errors.length) process.exitCode = 1;
  } catch (error) {
    console.error('Workspace error — ' + error.message);
    process.exitCode = 1;
  }
}
