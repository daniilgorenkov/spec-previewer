import {expect,test,vi} from 'vitest';
import client from '../extension/vllm-client.cjs';
import artifact from '../extension/prompt-artifact.cjs';

const {generateArtifact} = client;
const {artifactPath} = artifact;

test('discovers a single model and sends the composed prompt to local chat completions',async()=>{
  const exchange=vi.fn()
    .mockResolvedValueOnce({data:[{id:'local-model'}]})
    .mockResolvedValueOnce({choices:[{message:{content:'## Draft'},finish_reason:'stop'}]});
  await expect(generateArtifact('Original instructions and architecture',
    {baseUrl:'http://localhost:8000/v1',apiKey:'local-key'},exchange))
    .resolves.toEqual({text:'## Draft',truncated:false});
  expect(exchange.mock.calls.map(([url])=>url.href)).toEqual([
    'http://127.0.0.1:8000/v1/models','http://127.0.0.1:8000/v1/chat/completions',
  ]);
  expect(exchange.mock.calls[1][1]).toMatchObject({
    apiKey:'local-key',body:{model:'local-model',messages:[{role:'system'},{role:'user',content:'Original instructions and architecture'}]},
  });
});

test('rejects remote endpoints before sending any text',async()=>{
  const exchange=vi.fn();
  await expect(generateArtifact('project context',{baseUrl:'http://example.test/v1'},exchange)).rejects.toThrow('loopback');
  expect(exchange).not.toHaveBeenCalled();
});

test('uses an explicit model and detects empty and truncated drafts',async()=>{
  const config={baseUrl:'http://127.0.0.1:8000/v1/',model:'served'};
  await expect(generateArtifact('prompt',config,async()=>({choices:[]}))).rejects.toThrow('no draft text');
  await expect(generateArtifact('prompt',config,async()=>({choices:[{message:{content:'partial'},finish_reason:'length'}]})))
    .resolves.toEqual({text:'partial',truncated:true});
});

test('only maps standard scoped artifacts and explicit spec capabilities to writable paths',()=>{
  expect(artifactPath('add-search','proposal','','proposal.md')).toBe('openspec/changes/add-search/proposal.md');
  expect(artifactPath('add-search','specs','search/query','specs/**/*.md')).toBe('openspec/changes/add-search/specs/search/query/spec.md');
  expect(artifactPath('add-search','specs','../../outside','specs/**/*.md')).toBeUndefined();
  expect(artifactPath('add-search','design','','../../design.md')).toBeUndefined();
  expect(artifactPath('archive','proposal','','proposal.md')).toBeUndefined();
});

test('reports model ambiguity when multiple models are served',async()=>{
  const models=async()=>({data:[{id:'one'},{id:'two'}]});
  await expect(generateArtifact('prompt',{baseUrl:'http://127.0.0.1:8000/v1'},models))
    .rejects.toThrow('Vllm Model');
});
