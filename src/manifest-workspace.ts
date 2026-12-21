import { adaptArchitecture } from './architecture-adapter';
import { specificationCoverage, type ArchitectureContract } from './architecture-contract';
import { adaptOpenSpec } from './unified-adapter';
import { mapManifestChanges } from './manifest-changes';
import { resolveSpecification, type BoundDocument } from './specification-resolver';
import type { ProjectFiles } from './openspec';

function openSpecGraph(files:ProjectFiles) {
  try { return {graph:adaptOpenSpec(files),diagnostic:undefined}; }
  catch (error) { return {graph:adaptOpenSpec({}),diagnostic:'Could not prepare OpenSpec navigation and changes: '+String(error)}; }
}

export function buildManifestWorkspace(contract:ArchitectureContract, documents:Record<string,BoundDocument>, files:ProjectFiles) {
  const architecture = adaptArchitecture(contract);
  const {graph,diagnostic} = openSpecGraph(files);
  const specifications = new Map(contract.modules.map(module=>[
    module.id,module.specs.map(binding=>{
      try { return {binding,result:resolveSpecification(binding,documents[binding.path],graph)}; }
      catch (error) { return {binding,result:{error:'Could not read the bound document: '+String(error)}}; }
    }),
  ]));
  const coverage = specificationCoverage(contract);
  const unresolved = [...specifications.values()].flat().filter(spec=>'error' in spec.result).length;
  const changes = mapManifestChanges(graph,contract.modules).map(change=>{
    let canvasId = change.id;
    while (architecture.modules.has(canvasId)) canvasId = '@'+canvasId;
    return {...change,canvasId};
  });

  function scope(focus?:string) {
    const view = architecture.view(focus);
    const visibleChanges = focus ? changes.filter(change=>change.mappings.some(mapping=>view.owners.has(mapping.moduleId))) : changes;
    const changeEdges = visibleChanges.flatMap(change=>{
      const targets = new Set(change.mappings.flatMap(mapping=>{
        const target = view.owners.get(mapping.moduleId);
        return target ? [target] : [];
      }));
      return [...targets].map(target=>({id:JSON.stringify(['change',change.canvasId,target]),source:change.canvasId,target,kind:'affects',proposed:true}));
    });
    const layout = {
      nodes:[...view.visible.map(module=>({id:module.id,kind:module.origin==='proposed'?'pending' as const:'current' as const})),
        ...visibleChanges.map(change=>({id:change.canvasId,kind:'change' as const}))],
      edges:[...view.edges.map(edge=>({...edge,proposed:edge.originals.every(relation=>relation.origin==='proposed')})),...changeEdges],
    };
    return {...view,changeEdges,layout,visibleChanges};
  }
  return {...architecture, specifications, coverage, unresolved, changes, scope, diagnostic};
}
export type ManifestWorkspace = ReturnType<typeof buildManifestWorkspace>;

/** Neighborhood membership is a view-only traversal of explicit, visible edges.
 *  Direction is retained by the original edges when rendered; it does not
 *  indicate that a module will be affected by changing its neighbor. */
export function architectureNeighborhood(
  edges: readonly {source:string;target:string}[], seed:string, depth:1|2,
): Set<string> {
  const visited = new Set([seed]);
  let frontier = new Set([seed]);
  for (let hop=0; hop<depth; hop++) {
    const next = new Set<string>();
    for (const {source,target} of edges) {
      if (frontier.has(source) && !visited.has(target)) next.add(target);
      if (frontier.has(target) && !visited.has(source)) next.add(source);
    }
    next.forEach(id=>visited.add(id));
    frontier = next;
  }
  return visited;
}
