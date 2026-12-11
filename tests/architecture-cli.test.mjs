import { expect,test } from 'vitest';
import { mkdir,mkdtemp,rm,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { checkArchitecture } from '../scripts/validate-architecture.mjs';

test('architecture command distinguishes structural errors, unresolved references, and unbound modules',async()=>{
  const root = await mkdtemp(join(tmpdir(),'spec-previewer-cli-'));
  try {
    await mkdir(join(root,'architecture'));
    const manifest = join(root,'architecture/architecture.yaml');
    const module = '  - {id: a, name: A, origin: declared, evidence: [], specs: [], implementation: []}\n';
    await writeFile(manifest,'version: 1\nmodules:\n'+module+'relations: []\n');
    expect(await checkArchitecture(root)).toMatchObject({structural:[],errors:[],coverage:{unbound:1}});
    await writeFile(manifest,'version: 1\nmodules:\n'+module.replace('specs: []','specs: [{format: markdown, path: absent.md}]')+'relations: []\n');
    expect(await checkArchitecture(root)).toMatchObject({structural:[],errors:[expect.stringContaining('absent.md')],unresolved:[expect.stringContaining('absent.md')]});
    await writeFile(manifest,'version: 0');
    expect(await checkArchitecture(root)).toMatchObject({structural:[expect.stringContaining('unsupported version')]});
  } finally { await rm(root,{recursive:true,force:true}); }
});
