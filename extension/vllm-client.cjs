const http = require('node:http');

function localEndpoint(baseUrl) {
  let url;
  try { url = new URL(baseUrl); } catch { throw new Error('Set Spec Previewer: Vllm Base Url to a local HTTP endpoint.'); }
  if (url.protocol!=='http:' || !['localhost','127.0.0.1','[::1]'].includes(url.hostname) ||
      url.username || url.password || url.search || url.hash) {
    throw new Error('Spec Previewer requires a loopback HTTP endpoint for vLLM.');
  }
  if (url.hostname==='localhost') url.hostname='127.0.0.1';
  url.pathname = url.pathname.replace(/\/+$/,'')+'/';
  return url;
}

function requestJson(url,{apiKey,body,timeout}) {
  const post = body === undefined ? undefined : JSON.stringify(body);
  return new Promise((resolve,reject)=>{
    const headers = {accept:'application/json'};
    if (apiKey) headers.authorization = 'Bearer '+apiKey;
    if (post) {
      headers['content-type'] = 'application/json';
      headers['content-length'] = Buffer.byteLength(post);
    }
    const req = http.request(url,{method:post?'POST':'GET',headers,agent:false},res=>{
      if (res.statusCode<200 || res.statusCode>=300) {
        res.destroy();
        reject(new Error('Local vLLM returned HTTP '+res.statusCode+'. Check its model and authentication settings.'));
        return;
      }
      const chunks = [];
      let bytes = 0;
      res.on('data',chunk=>{
        bytes += chunk.length;
        if (bytes>2*1024*1024) res.destroy(new Error('Local vLLM response exceeded the size limit.'));
        else chunks.push(chunk);
      });
      res.on('error',reject);
      res.on('end',()=>{
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
        catch { reject(new Error('Local vLLM returned invalid JSON.')); }
      });
    });
    const timer = setTimeout(()=>req.destroy(new Error('Local vLLM request timed out.')),timeout);
    req.on('close',()=>clearTimeout(timer));
    req.on('error',error=>{
      reject(error.code==='ECONNREFUSED' ?
        new Error('Local vLLM is not running at '+url.origin+'. Start the server or update Spec Previewer settings.') : error);
    });
    req.end(post);
  });
}

async function generateArtifact(prompt,{baseUrl,model,apiKey},exchange=requestJson) {
  const base = localEndpoint(baseUrl);
  const target = route=>new URL(route,base);
  if (!model) {
    const models = await exchange(target('models'),{apiKey,timeout:10000});
    const ids = Array.isArray(models?.data) ? models.data.map(item=>item?.id).filter(id=>typeof id==='string' && id.trim()) : [];
    if (new Set(ids).size!==1) throw new Error('Set Spec Previewer: Vllm Model to the ID of a served model.');
    model = ids[0];
  }
  const completion = await exchange(target('chat/completions'),{
    apiKey,timeout:180000,
    body:{model,messages:[
      {role:'system',content:'Draft the selected OpenSpec artifact for human review. Follow the artifact instructions and return the draft as Markdown.'},
      {role:'user',content:prompt},
    ]},
  });
  const choice = completion?.choices?.[0];
  const text = choice?.message?.content;
  if (typeof text!=='string' || !text.trim()) throw new Error('Local vLLM returned no draft text.');
  return {text,truncated:choice.finish_reason==='length'};
}

module.exports = {generateArtifact};
