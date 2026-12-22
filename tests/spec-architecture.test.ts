import { expect,test } from 'vitest';
import { parseArchitecture } from '../src/architecture-contract';
import { composeSpecArchitecture,readSpecArchitecture } from '../src/spec-architecture';

const fence = (yaml:string) => '~~~yaml architecture\n'+yaml+'\n~~~';
const path = 'specs/a/spec.md';
const current = (yaml:string) => readSpecArchitecture({[path]:fence(yaml)}).current;

test('reads only marked top-level fences in current specs or active delta specs',()=>{
  const yaml = 'version: 1\nmodules: [{id: a, name: A}]';
  const markdown = '# Requirement\r\n\r\n'+fence(yaml).replaceAll('\n','\r\n');
  const input = readSpecArchitecture({
    [path]:markdown+'\n\n'+fence(yaml).split('\n').map(line=>'> '+line).join('\n'),
    'specs/example/spec.md':'````markdown\n'+fence(yaml)+'\n````',
    'changes/feature/specs/a/spec.md':fence(yaml),
    'changes/feature/design.md':fence(yaml),
    'changes/archive/previous/specs/a/spec.md':fence(yaml),
  });
  const result = composeSpecArchitecture(undefined,input.current,'declared')!;
  expect(input.changes.size).toBe(1);
  expect(input.changes.get('feature')).toHaveLength(1);
  expect(result.modules).toMatchObject([{id:'a',origin:'declared',
    specs:[{path:'openspec/specs/a/spec.md'}],
    evidence:[{path:'openspec/specs/a/spec.md',startLine:3,endLine:6}]}]);
});

test('composes across specs and previews corrections without mutating current architecture',()=>{
  const manifest = parseArchitecture(`version: 1
modules:
  - {id: b, name: B, origin: declared, specs: [], evidence: [], implementation: []}
relations: []`);
  const input = readSpecArchitecture({
    [path]:fence('version: 1\nmodules: [{id: a, name: A, parentId: b}]\nrelations: [{id: ab, source: a, target: b, type: reads_from}]'),
    'specs/b/spec.md':fence('version: 1\naffects: [a]'),
    'changes/feature/specs/a/spec.md':fence('version: 1\nmodules: [{id: a, name: Standalone A}]\nremoveModules: [b]\nremoveRelations: [ab]'),
  });
  const baseline = composeSpecArchitecture(manifest,input.current,'declared')!;
  expect(baseline.modules.find(module=>module.id==='a')?.specs.map(spec=>spec.path)).toEqual([
    'openspec/specs/a/spec.md','openspec/specs/b/spec.md',
  ]);
  const preview = composeSpecArchitecture(baseline,input.changes.get('feature')!,'proposed')!;
  expect(preview.modules).toMatchObject([{id:'a',name:'Standalone A',origin:'proposed'}]);
  expect(preview.relations).toEqual([]);
  expect(baseline.modules.map(module=>module.id)).toEqual(['b','a']);
  expect(baseline.relations).toHaveLength(1);
});

test.each([
  ['version: 2\naffects: [a]', /unsupported version/],
  ['version: 1\naffects: null', /expected array/],
  ['version: 1\naffects: [missing]', /affects unknown module missing/],
  ['version: 1\nmodules: [{id: a, name: A}]\nremoveModules: [a]', /conflicting operations/],
  ['version: 1\nmodules: [{id: a, name: A, origin: proposed}]', /unknown field origin/],
  ['version: 1\nversion: 1\naffects: [a]', /keys must be unique/],
  ['version: 1\naffects: [&module a, *module]', /alias/i],
  ['version: 1\nmodules: [{id: a, name: A, parentId: a}]', /containment cycle/],
  ['version: 1\nrelations: [{id: ab, source: a, target: b, type: calls}]', /unknown relation endpoint/],
])('rejects invalid declarations with a source location', (yaml,detail)=>{
  expect(()=>composeSpecArchitecture(undefined,current(yaml),'declared')).toThrow(/openspec\/specs\/a\/spec.md:1/);
  expect(()=>composeSpecArchitecture(undefined,current(yaml),'declared')).toThrow(detail);
});

test('rejects unfinished fences and competing owners',()=>{
  const yaml = 'version: 1\nmodules: [{id: a, name: A}]';
  const unclosed = readSpecArchitecture({[path]:'~~~yaml architecture\n'+yaml}).current;
  expect(()=>composeSpecArchitecture(undefined,unclosed,'declared')).toThrow('Unclosed architecture fence');
  const conflict = readSpecArchitecture({[path]:fence(yaml),'specs/b/spec.md':fence(yaml)}).current;
  expect(()=>composeSpecArchitecture(undefined,conflict,'declared')).toThrow(
    /openspec\/specs\/b\/spec.md:1.*conflicting operations.*openspec\/specs\/a\/spec.md:1/);
});

test.each([
  ['## Purpose\n\n', '', 'top-level'],
  ['## Requirements\n\n### Requirement: A\n\n','> ', 'top-level'],
  ['## Requirements\n\n### Requirement: A\n\n','', 'Unclosed'],
])('strict verification reports misplaced or unclosed architecture at source lines', (intro,prefix,error)=>{
  const yaml = 'version: 1\naffects: [a]';
  const contents = error==='Unclosed' ? '~~~yaml architecture\n'+yaml : fence(yaml);
  const {current: declarations} = readSpecArchitecture({[path]:intro+contents.split('\n').map(line=>prefix+line).join('\n')},true);
  expect(declarations[0].ref.startLine).toBe(intro.split('\n').length);
  expect(declarations[0].error).toContain(error);
});
