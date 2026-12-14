import {expect,test} from 'vitest';
import {mkdtemp,mkdir,readFile,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import artifactModule from '../extension/prompt-artifact.cjs';
import applyModule from '../extension/openspec-apply.cjs';

const {createArtifactStore}=artifactModule;
const prefix='openspec/changes/demo/';

test('saves and reopens plan files without Git and preserves existing edits',async()=>{
  const root=await mkdtemp(join(tmpdir(),'spec-previewer-save-plan-'));
  try {
    await mkdir(join(root,prefix),{recursive:true});
    const artifacts=createArtifactStore(root);
    const proposal={path:prefix+'proposal.md',text:'# Proposal\n'};
    const spec={path:prefix+'specs/search/spec.md',text:'## ADDED Requirements\n'};
    await artifacts.save('demo',proposal);
    await artifacts.save('demo',spec);
    expect(await artifacts.list('demo')).toEqual([proposal,spec]);
    await writeFile(join(root,proposal.path),'# User edit\n');
    await expect(artifacts.save('demo',proposal)).rejects.toThrow('already exists');
    expect((await artifacts.open('demo',proposal.path)).text).toBe('# User edit\n');
    expect(await readFile(join(root,spec.path),'utf8')).toBe(spec.text);
    await expect(artifacts.open('demo','openspec/changes/other/proposal.md')).rejects.toThrow('inside the selected change');
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('rejects symlinked capability directories before writing',async()=>{
  const root=await mkdtemp(join(tmpdir(),'spec-previewer-save-plan-'));
  try {
    const target=join(root,'external');
    await mkdir(target);
    await mkdir(join(root,prefix,'specs'),{recursive:true});
    await symlink(target,join(root,prefix,'specs/search'),'junction');
    await expect(createArtifactStore(root).save('demo',{path:prefix+'specs/search/spec.md',text:'# Spec'}))
      .rejects.toThrow('Symbolic links');
    await expect(readFile(join(target,'spec.md'))).rejects.toMatchObject({code:'ENOENT'});
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('builds the apply prompt with the native skill, context files, and architecture rules',()=>{
  const {buildApplyPrompt,openCodeConfig}=applyModule;
  const prompt=buildApplyPrompt('demo',{instruction:'Start implementing',contextFiles:{tasks:['tasks.md']}},
    'Native skill steps','Preserve architecture declarations');
  expect(prompt).toContain('Native skill steps');
  expect(prompt).toContain('Preserve architecture declarations');
  expect(prompt).toContain('tasks.md');
  const config=openCodeConfig({base:new URL('http://127.0.0.1:8000/v1/'),model:'local-model',apiKey:'private-token'});
  expect(config.model).toBe('spec-previewer-vllm/local-model');
  expect(config.enabled_providers).toEqual(['spec-previewer-vllm']);
  expect(JSON.stringify(config)).not.toContain('private-token');
  expect(JSON.stringify(config)).toContain('{env:SPEC_PREVIEWER_VLLM_TOKEN}');
});
