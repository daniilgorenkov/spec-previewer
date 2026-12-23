#!/usr/bin/env bash
set -euo pipefail

repo_root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
if (( $# > 1 )); then
  echo 'Usage: npm run install:ide -- [workspace-folder-or-file]' >&2
  exit 2
fi

workspace=${1:-$repo_root}
if [[ $workspace != /* ]]; then
  workspace="${INIT_CWD:-$PWD}/$workspace"
fi
if [[ ! -d $workspace && ! ( -f $workspace && $workspace == *.code-workspace ) ]]; then
  echo "Workspace does not exist or is not a folder or .code-workspace file: $workspace" >&2
  exit 2
fi

editor=${IDE_CLI:-codium}
if ! command -v "$editor" >/dev/null; then
  echo "Editor CLI '$editor' was not found. Set IDE_CLI to the executable name or path." >&2
  exit 1
fi

package_name=$(node -p 'const {name, version} = require(process.argv[1]); `${name}-${version}.vsix`' "$repo_root/extension/package.json")
npm --prefix "$repo_root" run package:ide

"$editor" --install-extension "$repo_root/artifacts/$package_name" --force
"$editor" --new-window "$workspace"
