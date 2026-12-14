# Architecture Contract v1

The manifest at `architecture/architecture.yaml` describes logical components independently of source code and specification formats. It is optional. Applied OpenSpec declarations can supply the architecture when the manifest is absent.

## Model

- version: exactly 1.
- modules: stable IDs, human-readable names, optional parentId and description, origin, evidence, specs, implementation.
- relations: stable IDs, source, target, type, optional description, origin, evidence.
- Multiple roots and arbitrary containment depth are supported. Containment must be acyclic; semantic relationships can be cyclic.
- Specification bindings use format, repository-relative path, optional anchor. Multiple modules may reference the same document. No adapter is required to validate a binding.
- Implementation bindings use path and kind (file or directory). Paths are literal POSIX repository-relative paths, not glob patterns.
- Origins: declared (human or approved declaration), discovered (evidence-backed observation), proposed (not accepted). Origin does not prove correctness. Discovery requires at least one evidence reference. Evidence has a path and optionally an inclusive one-based line range. Declared records can cite the manifest itself implicitly; proposals may be unverified.
- Relation types: depends_on (source needs target), calls (source calls target), reads_from, writes_to, publishes_to, subscribes_to, reference (not a runtime dependency), affects (explicit stated impact).
- Containment is distinct from relations; no synthetic root or implicit dependency is generated.

## Validation

Strict YAML core schema, single document, no duplicate keys or aliases; maximum input 2 million UTF-16 code units. Unknown fields and versions, invalid IDs, path traversal, missing parents/endpoints, duplicate relations and containment cycles are rejected. Validation is structural only: it does not check filesystem existence, symlinks, evidence accuracy, or runtime behavior. The host and CI verify repository-relative file references separately from the contract parser.

Specification coverage counts non-proposed modules with at least one binding, not verified behavioral coverage. Proposed modules are excluded. Empty models return null ratio.

## Lifecycle

Discovery produces a candidate manifest, not an automatically accepted architecture. Review and explicit save precede approval. The manifest supplies base records. Explicit applied OpenSpec declarations can add, replace, or remove records by stable ID. A selected active change can be projected over that graph for review. See [Declare architecture in an OpenSpec requirement](ARCHITECTURE_WORKSPACE.md#declare-architecture-in-an-openspec-requirement). The workspace resolves bound specifications locally. Semantic drift detection is future work.

## Workspace integration

The IDE displays the composed modules and explicit relationships. Invalid input shows diagnostics. Workspaces without a manifest or applied declarations use the OpenSpec-derived workspace. Bound documents can be inspected independently of architecture. The host resolves local file paths, and `npm run validate:architecture` checks repository references.
