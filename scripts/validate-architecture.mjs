import { pathToFileURL } from 'node:url';
import { parseArchitecture, specificationCoverage } from '../src/architecture-contract.ts';
import { parseSpec } from '../src/parser.ts';
import { readSpecArchitecture, composeSpecArchitecture } from '../src/spec-architecture.ts';
import verifier from '../extension/architecture-verifier.cjs';

export async function checkArchitecture(folder) {
  const {diagnostics,status,coverage} = await verifier.verifyArchitecture(folder,
    {parseArchitecture,readSpecArchitecture,composeSpecArchitecture,parseSpec,specificationCoverage},{legacy:true});
  const structural = diagnostics.filter(item=>!item.id).map(item=>item.message);
  if (status==='empty') structural.push('No architecture manifest or applied declarations found.');
  const references = diagnostics.filter(item=>item.id);
  return {structural,errors:references.map(item=>item.message),
    unresolved:references.filter(item=>item.message.startsWith(item.id+' specification '))
      .map(item=>item.message.split(' — ')[0]),coverage};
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
