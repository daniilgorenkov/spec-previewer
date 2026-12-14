import {expect,test} from 'vitest';
import {mkdtemp,realpath,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import settings from '../extension/vllm-settings.cjs';

const {parseWorkspaceVllmEnv,resolveVllmSettings} = settings;

test('reads only the selected dotenv keys and preserves quoting and literal hashes',()=>{
  const text = '\uFEFF# comment\r\nexport BASE_URL = "http://localhost:9000/v1" # comment\r\n'+
    'SECRET="unrelated\nBASE_URL=http://ignored.test\nvalue"\r\nMODEL_NAME=\'org/model#id\'\r\n';
  expect(parseWorkspaceVllmEnv(text)).toEqual({BASE_URL:'http://localhost:9000/v1',MODEL_NAME:'org/model#id'});
});

test('applies workspace settings over editor defaults and rereads saved changes',async()=>{
  const root = await realpath(await mkdtemp(join(tmpdir(),'spec-previewer-env-')));
  const defaults = {baseUrl:'http://localhost:8000/v1',model:'default-model'};
  try {
    expect(await resolveVllmSettings(root,defaults)).toEqual(defaults);
    const file = join(root,'.env');
    await writeFile(file,'BASE_URL=http://localhost:9000/v1\nMODEL_NAME="workspace-model"');
    expect(await resolveVllmSettings(root,defaults)).toEqual({baseUrl:'http://localhost:9000/v1',model:'workspace-model'});
    expect(await resolveVllmSettings(root,defaults,{baseUrl:'  http://localhost:9100/v1 ',model:'panel-model'}))
      .toEqual({baseUrl:'http://localhost:9100/v1',model:'panel-model'});
    expect(await resolveVllmSettings(root,defaults,{token:'  panel-key  '}))
      .toEqual({baseUrl:'http://localhost:9000/v1',model:'workspace-model',token:'panel-key'});
    await expect(resolveVllmSettings(root,defaults,{token:'invalid\nheader'})).rejects.toThrow('Invalid vLLM bearer token');
    await writeFile(file,'MODEL_NAME=second-model\n');
    expect(await resolveVllmSettings(root,defaults)).toEqual({...defaults,model:'second-model'});
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('reports broken selected quoting without printing its value',()=>{
  expect(()=>parseWorkspaceVllmEnv('MODEL_NAME="incorrect')).toThrow('Invalid quoting for MODEL_NAME');
});
