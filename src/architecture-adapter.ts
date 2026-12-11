import type { ArchitectureContract, ArchitectureComponent, ArchitectureRelation } from './architecture-contract';

export function adaptArchitecture(contract: ArchitectureContract) {
  const modules = new Map(contract.modules.map(module => [module.id, module]));
  const children = new Map<string | undefined, ArchitectureComponent[]>();
  for (const module of modules.values()) {
    const siblings = children.get(module.parentId) ?? [];
    siblings.push(module);
    children.set(module.parentId, siblings);
  }
  function ancestry(id: string) {
    const path: ArchitectureComponent[] = [];
    let module = modules.get(id);
    while (module) {
      path.push(module);
      module = module.parentId ? modules.get(module.parentId) : undefined;
    }
    return path.reverse();
  }
  function view(focus?: string) {
    const visible = children.get(focus) ?? [];
    const scope = new Set(visible.map(module => module.id));
    const owners = new Map<string, string>();
    const pending = visible.map(module => ({id:module.id, owner:module.id}));
    for (const {id,owner} of pending) {
      owners.set(id,owner);
      for (const child of children.get(id) ?? []) pending.push({id:child.id,owner});
    }
    const edges = new Map<string, {id:string; source:string; target:string; kind:ArchitectureRelation['type']; originals:ArchitectureRelation[]}>();
    for (const relation of contract.relations) {
      const source = owners.get(relation.source);
      const target = owners.get(relation.target);
      if (!source || !target || source === target || !scope.has(source) || !scope.has(target)) continue;
      const id = JSON.stringify([source,target,relation.type]);
      const edge = edges.get(id) ?? {id,source,target,kind:relation.type,originals:[]};
      edge.originals.push(relation);
      edges.set(id,edge);
    }
    return {visible,owners,edges:[...edges.values()]};
  }
  return {modules, children, relations:contract.relations, ancestry, view};
}
