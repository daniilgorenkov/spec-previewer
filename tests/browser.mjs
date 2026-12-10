import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const url = 'http://127.0.0.1:4173';
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], { stdio: 'inherit' });
let browser;
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(url)).ok) { ready = true; break; } } catch {}
    await new Promise(r => setTimeout(r, 250));
  }
  assert.ok(ready, 'Production preview server is ready');
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await mkdir('artifacts', { recursive: true });
  await page.goto(url);
  await page.locator('input[webkitdirectory]').setInputFiles(resolve('openspec'));
  await page.getByText('1 capabilities · 2 active changes', { exact: true }).waitFor();
  const graphNodes = page.locator('.react-flow__node');
  const select = page.getByRole('combobox', { name: 'Graph view' });
  async function waitForGraph(count) {
    await page.waitForFunction(n => document.querySelectorAll('.react-flow__node').length === n, count);
    await page.waitForTimeout(500);
  }
  await waitForGraph(6);
  assert.equal(await page.locator('.react-flow__edge').count(), 7);
  await page.screenshot({path:'artifacts/01-overview.png'});
  await select.selectOption('capability:markdown-preview');
  await waitForGraph(11);
  const requirement = graphNodes.filter({hasText:'Requirement: Build a graph'});
  await requirement.click();
  await page.getByRole('heading', {name:'Requirement: Build a graph', exact:true}).waitFor();
  assert.match(await page.locator('.detail').innerText(), /Internal anchor links SHALL become separate reference edges/);
  await page.screenshot({path:'artifacts/02-capability.png'});
  await select.selectOption('change:open-project-preview');
  await waitForGraph(21);
  assert.match(await page.locator('.detail').innerText(), /3 \/ 5 tasks completed/);
  assert.equal(await graphNodes.filter({hasText:'ADDED · Requirement:'}).count(), 4);
  await page.screenshot({path:'artifacts/03-change.png'});
  const added = graphNodes.filter({hasText:'ADDED · Requirement: Show affected capabilities'});
  await added.click();
  await page.getByRole('heading',{name:'Requirement: Show affected capabilities',exact:true}).waitFor();
  await page.screenshot({path:'artifacts/04-delta.png'});
  await select.selectOption('capability:markdown-preview');
  await waitForGraph(11);
  await graphNodes.filter({hasText:'Requirement: Build a graph'}).click();
  await page.getByRole('button',{name:'Collapse children',exact:true}).click();
  await waitForGraph(10);
  await page.getByRole('button',{name:'Expand children',exact:true}).click();
  await waitForGraph(11);
  await page.getByRole('button',{name:'Edit section',exact:true}).click();
  await page.getByLabel('Section Markdown').fill('The application SHALL render an editable graph.');
  await page.getByRole('button',{name:'Save section',exact:true}).click();
  await page.getByText('The application SHALL render an editable graph.',{exact:true}).waitFor();
  await page.getByLabel('Link to node').selectOption({label:'specs/markdown-preview/spec.md · Requirement: Inspect sections'});
  await page.getByRole('button',{name:'Add Markdown link',exact:true}).click();
  await page.locator('.detail').getByRole('link',{name:'Requirement: Inspect sections'}).waitFor();
  assert.ok(await page.locator('.detail').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Inspector fits horizontally');
  await page.screenshot({path:'artifacts/05-editor-link.png'});
  await page.getByLabel('New child section').fill('Scenario: Additional example');
  await page.getByRole('button',{name:'Add child',exact:true}).click();
  await waitForGraph(12);
  await page.getByRole('heading',{name:'Scenario: Additional example',exact:true}).waitFor();
  await page.screenshot({path:'artifacts/06-child-section.png'});
  await select.selectOption('overview');
  await waitForGraph(6);
  await graphNodes.filter({hasText:'Current specs'}).click();
  await page.getByLabel('New capability (draft)').fill('test-module');
  await page.getByRole('button',{name:'Create capability',exact:true}).click();
  await page.getByRole('heading',{name:'test-module',exact:true,level:2}).waitFor();
  await page.screenshot({path:'artifacts/07-new-capability.png'});
  await page.getByLabel('Link to node').selectOption({label:'specs/markdown-preview/spec.md · Requirement: Inspect sections'});
  await page.getByRole('button',{name:'Add Markdown link',exact:true}).click();
  await page.locator('.detail').getByRole('link',{name:'Requirement: Inspect sections'}).waitFor();
  await page.screenshot({path:'artifacts/08-cross-file-link.png'});
  await page.locator('.detail').getByRole('link',{name:'Requirement: Inspect sections'}).click();
  await page.getByRole('heading',{name:'Requirement: Inspect sections',exact:true}).waitFor();
  assert.equal(await select.inputValue(),'capability:markdown-preview');
  assert.deepEqual(errors, [], 'No uncaught browser errors');
  console.log('PASS: imported the repository openspec directory; overview, capability, change, and delta navigation verified.');
} finally {
  await browser?.close();
  server.kill();
}
