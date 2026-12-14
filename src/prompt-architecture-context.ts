import { DECLARATION_FIELDS, RELATION_TYPES, type ArchitectureContract } from './architecture-contract';

const format = [
  'Declare architecture in a top-level Markdown fence with info string `yaml architecture`.',
  'Use version: 1 and at least one operation.',
  'Declaration fields: '+DECLARATION_FIELDS.root.join(', ')+'.',
  'Module fields: '+DECLARATION_FIELDS.module.join(', ')+'. Require id and name. Each implementation binding has path and kind (file or directory).',
  'Relation fields: '+DECLARATION_FIELDS.relation.join(', ')+'. Require id, source, target, and type.',
  'Relationship types: '+RELATION_TYPES.join(', ')+'.',
  'The affects, removeModules, and removeRelations fields take lists of stable IDs. parentId describes containment.',
  'Spec bindings and provenance for declared records come from the containing spec.',
].join('\n');

export function buildArchitectureContext(contract?:ArchitectureContract, diagnostic?:string):string {
  const modules = contract?.modules.filter(module=>module.origin!=='proposed')
    .map(({id,name,description,parentId,origin,specs})=>({id,name,description,parentId,origin,specs}));
  const ids = new Set(modules?.map(module=>module.id));
  const relations = contract?.relations.filter(relation=>
    relation.origin!=='proposed' && ids.has(relation.source) && ids.has(relation.target))
    .map(({id,source,target,type,description,origin})=>({id,source,target,type,description,origin}));
  const summary = diagnostic ? 'Applied architecture is unavailable. Resolve this workspace diagnostic before using it: '+diagnostic :
    contract ? JSON.stringify({modules,relations},null,2) : 'This workspace has no applied architecture declarations or manifest.';
  return [summary,'### Declaration format',format].join('\n\n');
}
