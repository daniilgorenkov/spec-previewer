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
    .rejects.toThrow('served vLLM model');
});

test('checks a pasted server and model without a request body or ambient credentials',async()=>{
  const exchange=vi.fn(async()=>({data:[{id:'test-model'}]}));
  const result=await client.checkConnection({
    baseUrl:'https://example.test/gateway/v1',model:'test-model',apiKey:'local-only-secret',
  },exchange);
  expect(result).toEqual({models:['test-model'],model:'test-model',available:true,local:false});
  expect(exchange).toHaveBeenCalledOnce();
  const [[url,options]]=exchange.mock.calls;
  expect(url.href).toBe('https://example.test/gateway/v1/models');
  expect(options).toEqual({apiKey:undefined,timeout:10000});
});

test('reports an absent model on a reachable server and authenticates a loopback probe',async()=>{
  const exchange=vi.fn(async()=>({data:[{id:'other-model'}]}));
  const result=await client.checkConnection({baseUrl:'http://localhost:9000',model:'missing',apiKey:'local-key'},exchange);
  expect(result).toMatchObject({available:false,local:true,models:['other-model']});
  expect(exchange.mock.calls[0][0].href).toBe('http://127.0.0.1:9000/v1/models');
  expect(exchange.mock.calls[0][1].apiKey).toBe('local-key');
});

test.each(['10.81.6.40','172.16.0.4','172.31.0.4','192.168.3.8'])(
  'generates through a private vLLM address %s with the panel token',async address=>{
    const exchange = vi.fn()
      .mockResolvedValueOnce({data:[{id:'model'}]})
      .mockResolvedValueOnce({choices:[{message:{content:'## Draft'},finish_reason:'stop'}]});
    const settings = {baseUrl:'http://'+address+':7002/v1',model:'model',token:'panel-key',apiKey:'loopback-key'};
    await expect(client.checkConnection(settings,exchange)).resolves.toMatchObject({available:true,local:true});
    await expect(generateArtifact('test prompt',settings,exchange)).resolves.toEqual({text:'## Draft',truncated:false});
    expect(exchange.mock.calls.map(([url,options])=>[url.pathname,options.apiKey])).toEqual([
      ['/v1/models','panel-key'],['/v1/chat/completions','panel-key'],
    ]);
  },
);

test('keeps bearer tokens off public probes and does not reuse the loopback token on a private server',async()=>{
  const exchange = vi.fn().mockResolvedValue({data:[{id:'model'}]});
  await client.checkConnection({baseUrl:'http://192.168.0.4',model:'model',apiKey:'loopback-key'},exchange);
  await client.checkConnection({baseUrl:'https://example.test',model:'model',token:'panel-key'},exchange);
  expect(exchange.mock.calls.every(([,options])=>options.apiKey===undefined)).toBe(true);
  for (const address of ['172.15.0.4','172.32.0.4','192.169.0.4']) {
    await expect(generateArtifact('test prompt',{baseUrl:'http://'+address,model:'model'},exchange))
      .rejects.toThrow('private-network IP address');
  }
  expect(exchange).toHaveBeenCalledTimes(2);
});

test('bounds draft requests and disables thinking for a Qwen template',async()=>{
  const exchange=vi.fn(async()=>({choices:[{message:{content:'# Draft'}}]}));
  const {signal}=new AbortController();
  await generateArtifact('prompt',{baseUrl:'http://127.0.0.1:8000/v1',model:'Qwen3.8-27B',signal},exchange);
  expect(exchange.mock.calls[0][1]).toMatchObject({
    timeout:70000,signal,body:{max_tokens:3000,chat_template_kwargs:{enable_thinking:false}},
  });
});

test('discovers and pins a model and API address for every artifact in one session',async()=>{
  let model = 'initial-model';
  const exchange = vi.fn(async url=>url.pathname.endsWith('/models')
    ? {data:[{id:model}]} : {choices:[{message:{content:'# Draft'}}]});
  const settings = {baseUrl:'http://127.0.0.1:8000/v1',model:'',token:'panel-key'};
  const generate = await client.createInferenceSession(settings,undefined,exchange);
  await generate('proposal');
  model = 'changed-model';
  settings.baseUrl = 'http://127.0.0.2:8000/v1';
  await generate('specs');
  expect(exchange.mock.calls.map(([url])=>url.hostname)).toEqual(Array(3).fill('127.0.0.1'));
  expect(exchange.mock.calls.slice(1).map(([,options])=>options.body.model)).toEqual(Array(2).fill('initial-model'));
  expect(exchange.mock.calls.every(([,options])=>options.apiKey==='panel-key')).toBe(true);
});
