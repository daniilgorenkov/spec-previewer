export type ArtifactInstructions = Record<string,unknown> & {
  instruction:string;
  template:string;
  rules?:string[];
  context?:string;
  dependencies:unknown[];
};

export const MAX_PROMPT_INPUT = 32000;
export const DEFAULT_ARCHITECTURE_TEMPLATE = [
  'Follow Architecture Contract v1.',
  'Inspect the existing architecture before proposing changes.',
  'Identify affected existing modules. Reuse stable module and relationship IDs.',
  'Declare new modules only when necessary.',
  'Declare explicit typed relationships and keep them separate from containment. Never infer unsupported relationships.',
  'Include top-level `yaml architecture` fences in relevant OpenSpec requirements.',
  'Preserve valid existing declarations when modifying requirements. Carry architecture declarations into applied specifications.',
  'Avoid duplicate or conflicting architecture operations.',
  'Use removeModules and removeRelations where required. Update references to removed records in the same projection.',
  '',
  'Example (storage already exists):',
  '',
  '```yaml architecture',
  'version: 1',
  'affects:',
  '  - storage',
  'modules:',
  '  - id: search',
  '    name: Search',
  '    description: Performs document retrieval.',
  'relations:',
  '  - id: search-reads-storage',
  '    source: search',
  '    target: storage',
  '    type: reads_from',
  '```',
].join('\n');

export function composePrompt(original:ArtifactInstructions, request:string,
  architecture?:{context:string; template:string}):string {
  const {instruction,template,rules,context,...metadata} = original;
  const sections = [
    '# OpenSpec artifact instructions',
    instruction,
    '## OpenSpec template',
    template,
  ];
  if (context !== undefined) sections.push('## OpenSpec project context',context);
  if (rules !== undefined) sections.push('## OpenSpec artifact rules',rules.join('\n\n'));
  sections.push('## OpenSpec metadata and dependencies',JSON.stringify(metadata,null,2),'## User request',request);
  if (architecture) {
    sections.push('## Project architecture context',architecture.context,
      '## Spec Previewer architecture rules',
      'If these rules conflict with an OpenSpec artifact requirement, follow the artifact requirement and report the conflict.',
      architecture.template);
  }
  return sections.join('\n\n');
}
