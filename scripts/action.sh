#!/usr/bin/env bash
# Runner for the fc-lint GitHub Action. Also works locally:
#   FC_ACTION_PATH=$PWD FC_PATHS="FormalConjectures" bash scripts/action.sh
set -uo pipefail

action_path="${FC_ACTION_PATH:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
linter="$action_path/fc_lint.py"

if ! command -v python3 >/dev/null 2>&1; then
  echo "::error title=fc-lint::python3 was not found on the runner"
  exit 2
fi

files=()
add_existing() {
  # keep only files that still exist (skip deleted ones) and are .lean
  local f="$1"
  [[ "$f" == *.lean && -f "$f" ]] && files+=("$f")
}

if [[ -n "${FC_PATHS:-}" && -n "$(printf "%s" "${FC_PATHS:-}" | tr -d "[:space:]")" ]]; then
  while IFS= read -r p; do
    [[ -z "${p//[[:space:]]/}" ]] && continue
    if [[ -d "$p" ]]; then
      while IFS= read -r -d '' f; do files+=("$f"); done < <(find "$p" -name '*.lean' -type f -print0 | sort -z)
    elif [[ -f "$p" ]]; then
      files+=("$p")
    else
      echo "::warning title=fc-lint::path not found: $p"
    fi
  done < <(printf '%s\n' "${FC_PATHS:-}" | tr ' ' '\n')
  scope="given paths"
else
  base=""
  if [[ "${FC_CHANGED_ONLY:-true}" == "true" && -n "${GITHUB_EVENT_PATH:-}" && -f "${GITHUB_EVENT_PATH}" ]]; then
    base=$(python3 - "$GITHUB_EVENT_PATH" "${GITHUB_EVENT_NAME:-}" <<'PY'
import json, sys
try:
    ev = json.load(open(sys.argv[1], encoding="utf-8"))
except Exception:
    sys.exit(0)
name = sys.argv[2]
if name == "pull_request" or name == "pull_request_target":
    print((ev.get("pull_request") or {}).get("base", {}).get("sha", ""))
elif name == "push":
    b = ev.get("before", "")
    print("" if set(b) <= {"0"} else b)
PY
)
  fi
  if [[ -n "$base" ]] && git cat-file -e "$base^{commit}" 2>/dev/null; then
    head="HEAD"
    if [[ "${GITHUB_EVENT_NAME:-}" == pull_request* ]]; then
      merge_base=$(git merge-base "$base" HEAD 2>/dev/null || echo "$base")
    else
      merge_base="$base"
    fi
    while IFS= read -r f; do add_existing "$f"; done < <(git diff --name-only --diff-filter=ACMR "$merge_base" "$head" -- '*.lean' 2>/dev/null)
    scope="changed .lean files"
  else
    if [[ "${FC_CHANGED_ONLY:-true}" == "true" && -n "${GITHUB_ACTIONS:-}" && -n "$base" ]]; then
      echo "::notice title=fc-lint::could not find the base commit $base (use actions/checkout with fetch-depth: 0); linting all .lean files instead"
    fi
    while IFS= read -r f; do files+=("$f"); done < <(git ls-files -- '*.lean' 2>/dev/null || find . -name '*.lean' -type f | sed 's|^\./||' | sort)
    scope="all .lean files"
  fi
fi

if [[ ${#files[@]} -eq 0 ]]; then
  echo "fc-lint: no .lean files to lint ($scope)"
  {
    echo "files=0"; echo "errors=0"; echo "warnings=0"
  } >> "${GITHUB_OUTPUT:-/dev/null}"
  exit 0
fi

echo "fc-lint: linting ${#files[@]} file(s) ($scope)"
args=(--format github --color never)
[[ "${FC_STRICT:-false}" == "true" ]] && args+=(--strict)
[[ "${FC_SHOW_INFO:-false}" == "true" ]] && args+=(--show-info)

out=$(python3 "$linter" "${args[@]}" "${files[@]}" 2>&1)
rc=$?
printf '%s\n' "$out"

summary=$(printf '%s\n' "$out" | grep '^fc-lint: ' | tail -n 1)
nfiles=$(printf '%s' "$summary" | sed -n 's/^fc-lint: \([0-9]*\) file(s).*/\1/p')
errors=$(printf '%s' "$summary" | sed -n 's/.* \([0-9]*\) error(s).*/\1/p')
warnings=$(printf '%s' "$summary" | sed -n 's/.* \([0-9]*\) warning(s).*/\1/p')
{
  echo "files=${nfiles:-0}"; echo "errors=${errors:-0}"; echo "warnings=${warnings:-0}"
} >> "${GITHUB_OUTPUT:-/dev/null}"

if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  {
    echo "### fc-lint"
    echo
    echo "${summary:-no summary} ($scope)"
  } >> "$GITHUB_STEP_SUMMARY"
fi
exit $rc
