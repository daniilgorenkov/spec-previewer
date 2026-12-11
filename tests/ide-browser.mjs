import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFile,mkdir} from 'node:fs/promises';
const js=await readFile('extension/webview/app.js','utf8');
const css=await readFile('extension/webview/style.css','utf8');
const files={
 'specs/a/spec.md':'# A\n\n### Requirement: Search\n\nSee [B](../b/spec.md).\n',
 'specs/b/spec.md':'# B\n\n### Requirement: Store\n\nSee [C](../c/spec.md).\n',
 'specs/c/spec.md':'# C\n',
 'specs/isolated/spec.md':'# Isolated\n',
 'changes/improve/specs/b/spec.md':'## MODIFIED Requirements\n\n### Requirement: Store\n\nThe system SHALL store records.\n',
 'changes/improve/specs/new/spec.md':'## ADDED Requirements\n\n### Requirement: Export\n',
};
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
try{
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('http://preview.test/**',async route=>{
  const url=route.request().url();
  if(url.endsWith('/app.js'))return route.fulfill({contentType:'text/javascript',body:js});
  if(url.endsWith('/style.css'))return route.fulfill({contentType:'text/css',body:css});
  return route.fulfill({contentType:'text/html',body:'<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'nonce-test\'; style-src \'self\' \'unsafe-inline\';"><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" nonce="test" src="/app.js"></script>'});
 });
 await page.addInitScript(snapshot=>{
  window.sent=[];
  window.acquireVsCodeApi=()=>({postMessage:m=>{window.sent.push(m);if(m.type==='ready'||m.type==='refresh')window.postMessage({type:'snapshot',files:snapshot,revision:1},'*');}});
 },files);
 await page.goto('http://preview.test/');
 const nodes=page.locator('.react-flow__node');
 await page.waitForFunction(()=>document.querySelectorAll('.react-flow__node').length===6);
 await page.locator('.react-flow__node[data-id="capability:b"]').click();
 await page.getByRole('heading',{name:'b',exact:true}).waitFor();
 await mkdir('artifacts',{recursive:true});
 await page.screenshot({path:'artifacts/11-architecture-overlay.png'});
 const currentPosition=await page.locator('.react-flow__node[data-id="capability:b"]').evaluate(el=>el.style.transform);
 await page.getByLabel('Show changes').uncheck();
 await page.waitForFunction(()=>document.querySelectorAll('.react-flow__node').length===4);
 assert.equal(await page.locator('.react-flow__node[data-id="capability:b"]').evaluate(el=>el.style.transform),currentPosition);
 await page.screenshot({path:'artifacts/12-architecture-baseline.png'});
 await page.getByRole('button',{name:'Open block',exact:true}).click();
 await page.getByRole('button',{name:'Back to architecture',exact:true}).waitFor();
 await page.getByRole('button',{name:'Open in editor',exact:true}).click();
 await page.waitForFunction(()=>window.sent.some(m=>m.type==='reveal'&&m.source.path==='specs/b/spec.md'));
 assert.deepEqual(errors,[]);
 console.log('PASS: IDE bundle, overlay toggle, stable position and source reveal');
}finally{await browser.close();}
