import type { ArchitectureComponent } from './architecture-contract';
import { buildOverlay, type Impact } from './change-overlay';
import type { SpecGraph } from './graph';

export function mapManifestChanges(graph: SpecGraph, modules: Iterable<ArchitectureComponent>) {
  const targets = new Map<string, Set<string>>();
  for (const module of modules) {
    for (const binding of module.specs) {
      if (binding.format !== 'openspec' || !/^openspec\/(?:changes\/(?!archive\/)[^/]+\/)?specs\/.+\/spec\.md$/.test(binding.path)) continue;
      const ids = targets.get(binding.path) ?? new Set<string>();
      ids.add(module.id);
      targets.set(binding.path,ids);
    }
  }
  const overlay = buildOverlay(graph);
  return graph.nodes.filter(node => node.kind === 'change').map(change => {
    const impacts = overlay.impacts.filter(impact => impact.changeId === change.id);
    const mappings: {moduleId:string; impact:Impact}[] = [];
    const unmapped = [];
    for (const impact of impacts) {
      const currentPath = 'openspec/' + impact.source.path.replace(/^changes\/[^/]+\//,'');
      const ids = new Set([...(targets.get(currentPath) ?? []),...(targets.get('openspec/' + impact.source.path) ?? [])]);
      if (ids.size) for (const moduleId of ids) mappings.push({moduleId,impact});
      else unmapped.push('No module binds ' + currentPath);
    }
    if (!impacts.length) unmapped.push('No supported capability delta found.');
    return {id:change.id,title:change.title,mappings,unmapped};
  });
}
