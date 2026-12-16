const http = require('node:http');
const https = require('node:https');
const {isIPv4} = require('node:net');

function endpoint(baseUrl) {
  let url;
  try { url = new URL(baseUrl); } catch { throw new Error('Enter a vLLM base URL such as http://127.0.0.1:8000/v1.'); }
  if (!['http:','https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Enter an HTTP or HTTPS base URL without credentials, a query, or a fragment.');
  }
  if (url.hostname==='localhost') url.hostname='127.0.0.1';
  url.pathname = (url.pathname.replace(/\/+$/,'') || '/v1')+'/';
  return url;
}

function networkScope(hostname) {
  if (hostname==='[::1]') return 'loopback';
  if (!isIPv4(hostname)) return 'external';
  const [first,second] = hostname.split('.').map(Number);
  if (first===127) return 'loopback';
  if (first===10 || (first===172 && second>=16 && second<=31) || (first===192 && second===168)) return 'private';
  return 'external';
}

function requestToken(scope,{token,apiKey}) {
  if (scope==='external') return undefined;
  return token || (scope==='loopback' ? apiKey : undefined);
}

function requestJson(url,{apiKey,body,timeout,signal}) {
  const post = body === undefined ? undefined : JSON.stringify(body);
  return new Promise((resolve,reject)=>{
    const headers = {accept:'application/json'};
    if (apiKey) headers.authorization = 'Bearer '+apiKey;
    if (post) {
      headers['content-type'] = 'application/json';
      headers['content-length'] = Buffer.byteLength(post);
    }
    const transport = url.protocol==='https:' ? https : http;
    const req = transport.request(url,{method:post?'POST':'GET',headers,agent:false,signal},res=>{
      if (res.statusCode<200 || res.statusCode>=300) {
        res.destroy();
        reject(new Error('vLLM returned HTTP '+res.statusCode+'. Check its model and authentication settings.'));
        return;
      }
      const chunks = [];
      let bytes = 0;
      res.on('data',chunk=>{
        bytes += chunk.length;
        if (bytes>2*1024*1024) res.destroy(new Error('vLLM response exceeded the size limit.'));
        else chunks.push(chunk);
      });
      res.on('error',reject);
      res.on('end',()=>{
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
        catch { reject(new Error('vLLM returned invalid JSON.')); }
      });
    });
    const timer = setTimeout(()=>req.destroy(new Error('vLLM request timed out.')),timeout);
    req.on('close',()=>clearTimeout(timer));
    req.on('error',error=>{
      if (signal?.aborted) { reject(signal.reason); return; }
      reject(error.code==='ECONNREFUSED' ?
        new Error('Cannot connect to vLLM at '+url.origin+'. Start the server or update Spec Previewer settings.') : error);
    });
    req.end(post);
  });
}

async function advertisedModels(base,apiKey,exchange,signal) {
  const models = await exchange(new URL('models',base),{apiKey,timeout:10000,...(signal ? {signal} : {})});
  if (!Array.isArray(models?.data)) throw new Error('The server did not return a vLLM-compatible model list.');
  return [...new Set(models.data.map(item=>item?.id).filter(id=>typeof id==='string' && id.trim()))];
}

async function checkConnection(settings,exchange=requestJson) {
  const {baseUrl,model} = settings;
  const base = endpoint(baseUrl);
  const scope = networkScope(base.hostname);
  const models = await advertisedModels(base,requestToken(scope,settings),exchange);
  return {models,model,available:model ? models.includes(model) : models.length>0,local:scope!=='external'};
}

async function resolveInferenceTarget(settings,exchange=requestJson) {
  const base = endpoint(settings.baseUrl);
  const scope = networkScope(base.hostname);
  if (scope==='external') throw new Error('vLLM generation requires a loopback or private-network IP address.');
  const apiKey = requestToken(scope,settings);
  let {model} = settings;
  if (!model) {
    const ids = await advertisedModels(base,apiKey,exchange,settings.signal);
    if (ids.length!==1) throw new Error('Enter the ID of a served vLLM model.');
    model = ids[0];
  }
  return {base,model,apiKey};
}

async function generateArtifact(prompt,settings,exchange=requestJson) {
  const generate = await createInferenceSession(settings,settings.signal,exchange);
  return generate(prompt);
}

async function createInferenceSession(settings,signal,exchange=requestJson) {
  const target = await resolveInferenceTarget({...settings,signal},exchange);
  return prompt=>generateForTarget(prompt,target,signal,exchange);
}

async function generateForTarget(prompt,{base,model,apiKey},signal,exchange) {
  signal?.throwIfAborted();
  const completion = await exchange(new URL('chat/completions',base),{
    apiKey,timeout:70000,signal,
    body:{model,max_tokens:3000,
      ...(/qwen/i.test(model) ? {chat_template_kwargs:{enable_thinking:false}} : {}),
      messages:[
      {role:'system',content:'Draft the selected OpenSpec artifact for human review. Follow the artifact instructions and return only concise Markdown.'},
      {role:'user',content:prompt},
    ]},
  });
  const choice = completion?.choices?.[0];
  const text = choice?.message?.content;
  if (typeof text!=='string' || !text.trim()) throw new Error('Local vLLM returned no draft text.');
  return {text,truncated:choice.finish_reason==='length'};
}

module.exports = {checkConnection,generateArtifact,resolveInferenceTarget,createInferenceSession,normalizeBaseUrl:value=>endpoint(value).href};
