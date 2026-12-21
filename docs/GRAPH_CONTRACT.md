# Unified Spec Graph v1

## Implementation

The Markdown parser in `src/parser.ts` provides source spans and explicit references. The OpenSpec model in `src/openspec.ts` and adapter in `src/unified-adapter.ts` organize files into the unified graph in `src/graph.ts`. The IDE Webview uses that graph for its OpenSpec architecture view and Nested Explorer. The manifest architecture view uses the same explorer for bound OpenSpec requirements.

## Contract
Language-neutral semantics; TypeScript sketch:

```ts
type NodeKind = 'project' | 'group' | 'module' | 'requirement' |
  'scenario' | 'rule' | 'section' | 'change' | 'artifact' | 'delta' | 'task';
type SourceRef = {
  path: string; // normalized workspace-relative POSIX path
  start: number; // UTF-16 code unit offset, inclusive
  end: number; // exclusive
  anchor?: string;
};
type RuleKind = 'obligation' | 'permission' | 'prohibition' | 'constraint' | 'unspecified';
type SpecNode = {
  id: string;
  kind: NodeKind;
  title: string;
  parentId: string | null;
  body: string; // direct content, not recursively duplicated
  source: SourceRef | null; // null for synthetic containers only
  bodySource?: SourceRef;
  scenario?: { clauses: { role: 'given' | 'when' | 'then' | 'and' | 'other'; text: string; source: SourceRef }[] };
  rule?: { kind: RuleKind; text: string };
  metadata?: Record<string, unknown>;
};
type SpecEdge = {
  id: string; source: string; target: string;
  kind: 'reference' | 'affects' | 'depends_on' | 'conflicts_with' | 'implements';
  evidence: SourceRef[]; // nonempty; explicit documented relationship
};
type SpecGraph = {
  schemaVersion: 1;
  rootId: string;
  nodes: SpecNode[];
  edges: SpecEdge[];
  diagnostics: { code: string; message: string; source?: SourceRef }[];
};
```

Containment is represented once by parentId; hierarchy edges and child lists are derived. All IDs unique within a workspace snapshot; exactly one root, all parents and edge endpoints exist, no containment cycles. Semantic edges may cross modules and may be cyclic. Synthetic nodes have null source and are labeled as synthetic; source-backed nodes use full heading/direct content spans plus optional body span. Offsets refer to exact unmodified input text including CRLF. Normalize paths without traversal outside workspace. Adapter must supply diagnostics for unresolved references and unsupported structures rather than fabricate facts.

## Identity
Reuse deterministic path + heading anchor IDs where possible, namespaced by adapter/root and escaped unambiguously. Explicit identifiers take precedence when unique. IDs survive unrelated body edits and offsets shifting; duplicate-heading insertion, title renames and path moves can change fallback IDs. Do not promise persistence across those operations. On refresh retain focus if ID survives, otherwise nearest surviving ancestor or root. Synthetic IDs derive from stable scope keys. Never use array indices or offsets as persistent IDs.

## Navigation projection
The full graph is canonical; a view is a derived projection of focus node and its immediate children, with visible explicit edges and optional indicators of external connections. Selecting opens the details panel; explicit Open/Enter action drills down into any node with children. Breadcrumbs derive from parent chain; back navigation and source reveal work from any depth. Leaf views show complete direct text and structured clauses. Keep view state separate from graph. Do not conflate scenarios with permitted behavior: a successful outcome is not automatically a permission, and a failure scenario is not automatically a prohibition.

## OpenSpec mapping
Map project, capability -> module, requirement, scenario, artifact, change and delta from explicit document structure. Preserve generic headings when not semantically typed. Existing hierarchy and document links can be reused. Delta affects edges need source evidence from delta file; keep pending changes separate from current requirements. Extract scenario clauses from explicit markers; preserve order and original text, including ambiguous/unrecognized lines. Rule nodes only for explicit normative statements with exact evidence; conservative classification, otherwise unspecified or retain text in parent. No LLM required. Do not infer dependencies from similar names or prose. Adapter-specific operations and scopes live in metadata.

## IDE integration

The Extension Host supplies trusted local workspace snapshots and handles editor reveal for the active snapshot revision. The Webview derives overview and nested views from the graph and shows direct source in the inspector. Workspace refresh preserves surviving graph identities.

## Acceptance tests
- Unique IDs, valid root/parent chain and edges; cycle rejection; cross-file namespacing.
- Body edits before headings do not change unrelated IDs; duplicate/renamed headings handled without stale selection.
- Exact source slices including Unicode, CRLF and heading boundaries; no synthetic source claims.
- Project -> module -> requirement -> scenario -> rule navigation, arbitrary depth, breadcrumbs, leaves and empty modules.
- Explicit rule vs unknown behavior; GIVEN/WHEN/THEN/AND preserved; no inferred permissions from outcomes.
- Unresolved links and malformed data produce diagnostics; current and proposed requirements remain separate.
- Projection does not mutate canonical graph; cross-view edges retain evidence.
- Parser, adapter, and IDE Webview regression suites cover the contract.

## Scope

The contract governs the specification graph and its IDE projections. The [Architecture Contract](ARCHITECTURE_CONTRACT.md) governs declared architecture modules and relationships.
