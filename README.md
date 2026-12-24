# formal-conjectures-lint

A small, **zero-dependency** Python 3 linter that checks Lean 4 files against the
conventions of [google-deepmind/formal-conjectures](https://github.com/google-deepmind/formal-conjectures)
*before* you push a pull request. It only reads files and never modifies them.

It is a fast text-level pre-flight check. It does not replace `lake build`, the
repository's own Lean linters, or CI.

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

## Tests

```bash
python3 -m unittest discover -s tests -v
```

## Limitations

- This is a syntactic checker. It cannot tell whether a statement is *correct*,
  whether a link resolves, or whether a proof compiles.
- Rules follow the formal-conjectures `CONTRIBUTING.md` as of December 2026. If the
  upstream conventions change, please open an issue or pull request.

## License

[MIT](LICENSE). This project is not affiliated with Google DeepMind.
