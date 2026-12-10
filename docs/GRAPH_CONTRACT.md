# Unified Spec Graph v1 (proposed)

## Repository audit
Audited main and feat/markdown-graph-mvp at 05761fe1fe9e88daaeb94fb56b5f04d1b6eb1732. Main contains product documentation but no application. The feature branch already implements Markdown AST parsing (src/parser.ts), OpenSpec overview and scoped views (src/openspec.ts), React Flow/ELK layout (src/layout.ts), in-memory Markdown editing (src/editor.ts), and browser UI (src/main.tsx). Vitest parser/adapter/editor tests and Playwright CI exist; execution not verified in this audit. Preserve this code and integrate the feature branch through a reviewed PR before implementation. Update AGENTS.md's browser-only restriction when IDE integration is approved. No new UI stack is needed.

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

## Migration
1. Review/integrate existing feature branch, verify current tests/build/browser checks.
2. Introduce canonical graph types and a compatibility converter from Section/Relation/Spec; add heading-inclusive ranges and explicit link evidence at parser stage. Keep legacy body offsets for editor until migrated.
3. Flatten scoped OpenSpec views into one canonical graph with unique containment, preserving current vs delta identities and cross-file links. Derive overview and nested views without duplicate canonical nodes.
4. Implement registration fixture (successful registration, duplicate email, invalid input, explicit constraints and missing behavior). Add pure projection functions and details panel. Keep existing browser as development harness; disable editing in pilot extension, not necessarily in browser harness.
5. Introduce VS Code workspace bridge, read-only reveal and file watch; package VSIX.

## Acceptance tests
- Unique IDs, valid root/parent chain and edges; cycle rejection; cross-file namespacing.
- Body edits before headings do not change unrelated IDs; duplicate/renamed headings handled without stale selection.
- Exact source slices including Unicode, CRLF and heading boundaries; no synthetic source claims.
- Project -> module -> requirement -> scenario -> rule navigation, arbitrary depth, breadcrumbs, leaves and empty modules.
- Explicit rule vs unknown behavior; GIVEN/WHEN/THEN/AND preserved; no inferred permissions from outcomes.
- Unresolved links and malformed data produce diagnostics; current and proposed requirements remain separate.
- Projection does not mutate canonical graph; cross-view edges retain evidence.
- Existing parser/editor/browser regression suite passes after migration.

## Scope
This document proposes the contract; no runtime changes or tests executed in this PR. Issue #4 implements the adapter and registration fixture after review.
