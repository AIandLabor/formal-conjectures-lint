# formal-conjectures-lint

[![tests](https://github.com/AIandLabor/formal-conjectures-lint/actions/workflows/tests.yml/badge.svg)](https://github.com/AIandLabor/formal-conjectures-lint/actions/workflows/tests.yml)
![Python 3.9+](https://img.shields.io/badge/python-3.9%2B-blue)
![dependencies: none](https://img.shields.io/badge/dependencies-none-brightgreen)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![web checker](https://img.shields.io/badge/web%20checker-fclint.pages.dev-1f6feb)](https://fclint.pages.dev/)
[![GitHub Action](https://img.shields.io/badge/GitHub%20Action-fc--lint-2088FF?logo=githubactions&logoColor=white)](#use-it-in-your-repo)

A small, **zero-dependency** Python 3 linter that checks Lean 4 files against the
conventions of [google-deepmind/formal-conjectures](https://github.com/google-deepmind/formal-conjectures)
*before* you push a pull request. It only reads files and never modifies them.

It is a fast text-level pre-flight check. It does not replace `lake build`, the
repository's own Lean linters, or CI.

## Use it in your repo

**GitHub Action.** Add this to `.github/workflows/fc-lint.yml`. It lints the `.lean` files changed in each pull request and shows every finding inline on the changed lines:

```yaml
steps:
  - uses: actions/checkout@v5
    with:
      fetch-depth: 0
  - uses: AIandLabor/formal-conjectures-lint@main
```

**Web checker.** No install needed: paste or upload a Lean file at **[fclint.pages.dev](https://fclint.pages.dev/)** and get the same results instantly, with an *Explain* button on each finding.

**Command line.** `python3 fc_lint.py FormalConjectures/` (see [Quick start](#quick-start)).

## Quick start

```bash
git clone https://github.com/AIandLabor/formal-conjectures-lint
cd formal-conjectures-lint
python3 fc_lint.py path/to/formal-conjectures/FormalConjectures/Wikipedia/TwinPrimes.lean
```

No dependencies, Python 3.9 or newer. See [Install](#install) for the `fc-lint` command.

## Quick demo (before / after)

The files below are in this repository, so you can reproduce the output exactly.

**Before.** [`examples/before/FormalConjectures/Wikipedia/TwinPrimes.lean`](examples/before/FormalConjectures/Wikipedia/TwinPrimes.lean)
is a first draft with mistakes that commonly come up in `formal-conjectures` pull requests:
no copyright header, no `module` / `@[expose] public section`, no source in the module
docstring, statements without `@[category ...]` or `@[AMS ...]`, and the deprecated
`answer(sorry)` syntax.

```lean
import FormalConjecturesUtil

/-!
# Twin prime conjecture
-/

namespace TwinPrimes

theorem twin_primes :
    {p : ℕ | p.Prime ∧ (p + 2).Prime}.Infinite := by
  sorry

theorem least_twin_prime : ℕ := answer(sorry)

end TwinPrimes
```

```console
$ cd examples/before
$ python3 ../../fc_lint.py FormalConjectures/Wikipedia/TwinPrimes.lean
FormalConjectures/Wikipedia/TwinPrimes.lean:1:1: error FC001: missing copyright header: the file must start with the Apache 2.0 header comment
FormalConjectures/Wikipedia/TwinPrimes.lean:1:1: warning FC207: missing `module` header after the copyright header
FormalConjectures/Wikipedia/TwinPrimes.lean:1:1: warning FC207: missing `@[expose] public section`; without it the module's declarations are private
FormalConjectures/Wikipedia/TwinPrimes.lean:3:1: warning FC206: module docstring has no reference; add a `*References:*` list linking the source of the problem
FormalConjectures/Wikipedia/TwinPrimes.lean:9:1: warning FC102: theorem twin_primes has no `@[category ...]` attribute
FormalConjectures/Wikipedia/TwinPrimes.lean:9:1: warning FC105: theorem twin_primes has no `@[AMS ...]` subject tag
FormalConjectures/Wikipedia/TwinPrimes.lean:13:1: warning FC102: theorem least_twin_prime has no `@[category ...]` attribute
FormalConjectures/Wikipedia/TwinPrimes.lean:13:1: warning FC105: theorem least_twin_prime has no `@[AMS ...]` subject tag
FormalConjectures/Wikipedia/TwinPrimes.lean:13:33: warning FC303: deprecated `answer(...)` syntax: state a yes/no question as a plain proposition tagged `@[question]`, or put the unknown of a value question in `def <theorem>.answer : T := sorry` tagged `@[question value]`
fc-lint: 1 file(s), 1 error(s), 8 warning(s)
$ echo $?
1
```

Each line names the rule that fired (see [What it checks](#what-it-checks)). Warnings do not
fail the run by default; add `--strict` to make them fail, which is what you want in CI.

**After.** [`examples/after/FormalConjectures/Wikipedia/TwinPrimes.lean`](examples/after/FormalConjectures/Wikipedia/TwinPrimes.lean)
fixes every finding: the Apache 2.0 header, `module`, `public import`, a module docstring
with `*References:*`, `@[expose] public section`, `@[category research open, question, AMS 11]`
on the yes/no question, and the value question written as
`def least_twin_prime.answer : ℕ := sorry` with `@[question value]`.

```console
$ cd ../after
$ python3 ../../fc_lint.py --strict FormalConjectures/Wikipedia/TwinPrimes.lean
fc-lint: 1 file(s), 0 error(s), 0 warning(s)
$ echo $?
0
```

The fixed file also compiles with `lean` against a `formal-conjectures` build with the
repository's style linters enabled; the only messages are the expected
`declaration uses 'sorry'` warnings. `fc-lint` itself is a text-level check and does not
run Lean.

## What it checks

| Code | Severity | Check |
| --- | --- | --- |
| FC001 | error | Apache 2.0 copyright header present, with owner exactly `The Formal Conjectures Authors.` and the standard license text |
| FC002 | error | Copyright year is a four-digit year (e.g. `2025`, `2026`) |
| FC101 | error | `@[category ...]` is one of `research open`, `research solved`, `textbook`, `API`, `test` |
| FC102 | warning | Every `theorem`, `lemma` and `example` statement has a `@[category ...]` attribute |
| FC103 | error | A statement has at most one `@[category ...]` attribute |
| FC104 | error | Every `AMS` code is a valid MSC2020 main subject code (e.g. `11` number theory, `5` combinatorics, `20` group theory) |
| FC105 | warning | Every statement has at least one `@[AMS ...]` subject tag |
| FC106 | warning | No duplicate AMS codes on one statement |
| FC107 | warning | `@[question]` / `@[question value]` only on `research open` or `research solved` problems |
| FC108 | error | `@[question ...]` is either `@[question]` or `@[question value]` |
| FC201 | warning | File has a module docstring (`/-! ... -/`)|
| FC202 | warning | File has at most one module docstring |
| FC203 | warning | `research open`, `research solved` and `textbook` statements have a declaration docstring (`/-- ... -/`) |
| FC204 | warning | Docstrings are not empty |
| FC205 | warning | Markdown reference links are well formed (non-empty text and URL, closed `)`, no stray spaces in URLs) |
| FC206 | warning | Module docstring cites a source (`*References:*` list or link) |
| FC207 | warning | File has the `module` header and `@[expose] public section` |
| FC301 | error | No `admit` |
| FC302 | error | No new `axiom` declarations |
| FC303 | warning | Deprecated `answer(...)` syntax (use `@[question]`, or `def <theorem>.answer : T := sorry` with `@[question value]`) |
| FC304 | warning | `sorry` appears only in proofs or in `<name>.answer` definitions, not in placeholder definitions |
| FC305 | info | A `research open` statement whose proof has no `sorry` (maybe it should be `research solved`) |
| FC306 | info | A `<name>.answer` definition with no matching `@[question value]` statement |
| FC401 | info | Module name component needs guillemets; prints the exact `lake build` command |
| FC402 | warning | OEIS file names have no leading zeros |

Comments (including nested block comments) and string literals are ignored, so words
like `sorry` or `admit` inside docstrings do not trigger findings.

## Install

No dependencies are needed. Either run the script directly:

```bash
git clone https://github.com/AIandLabor/formal-conjectures-lint
cd formal-conjectures-lint
python3 fc_lint.py path/to/File.lean
```

or install it to get an `fc-lint` command:

```bash
pip install .
fc-lint path/to/File.lean
```

Requires Python 3.9 or newer.

## Usage

```bash
# Lint one file
python3 fc_lint.py FormalConjectures/Wikipedia/TwinPrimes.lean

# Lint a directory recursively
python3 fc_lint.py FormalConjectures/OEIS

# Treat warnings as failures (useful in CI or a pre-commit hook)
python3 fc_lint.py --strict FormalConjectures/Kourovka/17_107.lean

# Show info notes too
python3 fc_lint.py --show-info FormalConjectures/OEIS/12345.lean

# Print only the guillemet build commands for digit-named modules
python3 fc_lint.py --build-commands FormalConjectures/OEIS FormalConjectures/Kourovka

# Machine-readable output
python3 fc_lint.py --format json FormalConjectures/OEIS/12345.lean
python3 fc_lint.py --format github FormalConjectures   # GitHub Actions annotations

# List all rule codes
python3 fc_lint.py --list-rules
```

Example output:

```text
$ python3 fc_lint.py FormalConjectures/Kourovka/17_107.lean
hint: lake build FormalConjectures.Kourovka.«17_107»
fc-lint: 1 file(s), 0 error(s), 0 warning(s)
```

### Digit-only module names

Lean module names cannot start with a digit, so files such as
`FormalConjectures/OEIS/12345.lean` or `FormalConjectures/Kourovka/17_1.lean` must be
built with guillemets around that component:

```bash
lake build FormalConjectures.OEIS.«12345»
lake build FormalConjectures.Kourovka.«17_1»
```

`fc-lint` works out this command from the file path (it anchors on the
`FormalConjectures*` library directory, so absolute paths work too).

### Exit codes

| Code | Meaning |
| --- | --- |
| 0 | No errors (warnings allowed unless `--strict`) |
| 1 | At least one error, or a warning with `--strict` |
| 2 | A file could not be read |

## Use as a pre-commit hook

Add to `.pre-commit-config.yaml` in your fork:

```yaml
repos:
  - repo: https://github.com/AIandLabor/formal-conjectures-lint
    rev: v0.1.0
    hooks:
      - id: fc-lint
```

## Use in GitHub Actions

The repository is a composite action, so no install step is needed. Add `.github/workflows/fc-lint.yml` to your fork:

```yaml
name: fc-lint

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  fc-lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
        with:
          fetch-depth: 0   # so the action can compare against the PR base
      - uses: AIandLabor/formal-conjectures-lint@main
        with:
          # paths: FormalConjectures   # optional: lint these files/directories instead of the changed files
          strict: "false"              # "true" also fails the check on warnings
          # show-info: "true"          # also annotate info notes, e.g. guillemet build commands
```

With `paths` left empty, the action lints only the `.lean` files added or changed in the pull request (or push), so existing findings elsewhere in the repository do not fail your PR. If the base commit is not available (for example a shallow checkout), or on other events, it lints all tracked `.lean` files.

Findings are emitted as workflow commands such as

```text
::error file=FormalConjectures/Wikipedia/TwinPrimes.lean,line=1,col=1,title=FC001::missing copyright header: ...
```

so they appear as annotations on the pull request's *Files changed* tab and in the Checks summary. The action sets the outputs `files`, `errors` and `warnings`.

| Input | Default | Meaning |
| --- | --- | --- |
| `paths` | *(empty)* | Files or directories to lint, separated by spaces or newlines |
| `changed-only` | `true` | When `paths` is empty, lint only changed `.lean` files on pull requests and pushes |
| `strict` | `false` | Fail on warnings as well as errors |
| `show-info` | `false` | Also emit info-level notes |
| `working-directory` | `.` | Directory to run in |

The older approach, installing with `pip install git+https://github.com/AIandLabor/formal-conjectures-lint@v0.1.0` and running `fc-lint --format github`, still works. A full example is in [`.github/workflows/example-usage.yml`](.github/workflows/example-usage.yml).

## Web checker

[fclint.pages.dev](https://fclint.pages.dev/) runs the same rules in the browser. The page uses a JavaScript port of `fc_lint.py` ([`web/fc_lint.js`](web/fc_lint.js)); `node tests/parity/run_parity.js` checks that both implementations produce identical diagnostics on shared fixtures, and can compare every file in a local `formal-conjectures` checkout. Files are linted locally in the browser. Pressing *Explain* on a finding sends only the rule code, the linter message and a few surrounding lines to a small Cloudflare Worker, which asks NVIDIA NIM for a 2-3 sentence plain-English explanation and falls back to a built-in explanation for that rule if the AI is unavailable or the daily per-visitor limit is reached.

## Tests

```bash
python3 -m unittest discover -s tests -v

# JavaScript port parity (needs Node.js)
node tests/parity/run_parity.js
node tests/parity/run_parity.js path/to/formal-conjectures/FormalConjectures

# GitHub Action runner, locally
FC_PATHS="examples/before" bash scripts/action.sh
```

## Limitations

- This is a syntactic checker. It cannot tell whether a statement is *correct*,
  whether a link resolves, or whether a proof compiles.
- Rules follow the formal-conjectures `CONTRIBUTING.md` as of December 2026. If the
  upstream conventions change, please open an issue or pull request.

## License

[MIT](LICENSE). This project is not affiliated with Google DeepMind.
