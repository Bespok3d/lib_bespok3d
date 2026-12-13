# Shared gate tooling

Every repo in the workspace gates itself: `cd <repo> && ./scripts/check.sh`, green from its own root,
with no reach into a sibling. Three things would otherwise have to be copied into all of them: the
detectors that enforce project-wide rules, the plumbing every gate needs (a pass/fail reporter and
a Python 3.11 toolchain), and the shared TypeScript lint rules. They live here once.

This directory is not part of the `lib_bespok3d` library. Nothing here imports from
`ts/` or `python/`, and nothing there imports from here. It ships as the npm package
`@bespok3d/tooling`, so the coupling is held to one line per repo.

## How a repo consumes it

Pin `@bespok3d/tooling` as a dev dependency in the repo's `package.json`, run `npm ci`, and put one line
at the top of the repo's `scripts/check.sh`:

```sh
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
B3D_TOOLING="${B3D_TOOLING:-$(cd "$REPO_ROOT" && npx --no-install b3d-tooling-path || true)}"
if [ ! -f "$B3D_TOOLING/gate-lib.sh" ]; then
    echo "The shared gate helpers (@bespok3d/tooling) are missing or out of date. Run: npm ci" >&2
    exit 1
fi
. "$B3D_TOOLING/gate-lib.sh"
```

That is the only line that knows where the tooling is. Override `B3D_TOOLING` in the environment to
point a gate somewhere else.

`b3d-tooling-path` prints nothing and exits 1 when the copy in `node_modules` is not the version
`package.json` pins, and says which two versions differ. So a gate never runs old checks after a pull
moved the pin: it stops and asks for `npm ci`.

## What `gate-lib.sh` gives you

| Call | What it does |
| --- | --- |
| `run_check <label> <cmd...>` | runs the command quietly, prints `ok` or `FAIL`, keeps the output for the summary |
| `skip_check <label> <why>` | records a check that could not run, with the reason on screen |
| `gate_summary` | prints the tally and every failure's output; returns non-zero if anything failed |
| `em_dash_check <path>...` | RULE ZERO over the paths given (see below) |
| `workflow_pinning_check <dir>...` | the signing-key closure over the repo's own `.github/workflows` |
| `manifest_origin_check <dir>...` | a manifest `source` or `homepage` under our own account is this repo |
| `b3d_python_tools` | builds the shared Python 3.11 tool venv if it is missing or `python-tools.txt` changed; call once before any Python check |
| `ruff_in_dir <dir> <paths...>` | ruff with the shared config, run FROM `<dir>` |
| `pytest_in_dir <dir> <paths...>` | pytest with the shared config, run FROM `<dir>` |
| `mypy_in_dir <dir> <paths...>` | mypy with the shared config, run FROM `<dir>` |

The three `_in_dir` helpers run from the target directory on purpose: ruff's per-file-ignores and
pytest's `conftest.py` collection are both resolved relative to the working directory, so an absolute
path from elsewhere silently changes what is checked.

A repo's gate ends with `gate_summary` and exits on its status:

```sh
gate_summary || exit 1
```

Sourcing `gate-lib.sh` sets an `EXIT` trap that removes the file each check's output goes to, plus
`HUP`, `INT` and `TERM` traps that send those signals through it. A gate that sets its own `EXIT`
trap replaces that one, so its trap must also run `rm -f "$B3D_CHECK_OUT"`.

## The detectors

**`em-dash-guard.mjs`** fails on an em-dash or en-dash in any authored file (RULE ZERO). Scope comes
from the caller, detection does not:

```sh
em_dash_check "$REPO_ROOT/src" "$REPO_ROOT/doc" "$REPO_ROOT/README.md"
em_dash_check "$REPO_ROOT" --name S99bespok3d --suffix .cfg
```

Directories are walked, a named file is always read. Dependency, build and cache directories are
skipped by name; inside a walked tree only authored suffixes are read. `--suffix` and `--name` ADD to
the defaults. A path that does not exist is skipped, so a gate can name an optional tree without a
conditional.

**`workflow-pinning-detector.mjs`** fails on a workflow that lets mutable code near the org signing
key: an action (the org's or anyone's) not pinned to a commit SHA, an unpinned cross-repo
checkout, a secret in a `pr-build.yml`, a
`pull_request`-triggered `release.yml`. Each repo scans its own checkout:

```sh
workflow_pinning_check "$REPO_ROOT"
```

**`manifest-origin-detector.mjs`** fails when a `manifest.json` declares a `source` or `homepage` that
reads as one of our own addresses and is not the repo the manifest lives in. The app shows both to the
user as the plugin's links, and 25 manifests once shipped an invented
`github.com/bespok3d-org/plugin-<name>` address that had never existed. The repo's own git origin is
the truth, so the check is offline and exact:

```sh
manifest_origin_check "$REPO_ROOT"
```

A plugin that wraps somebody else's project points its homepage at that project, so only an address
under our own account is judged: `octoeverywhere.com` passes, and `bespok3d-org` is caught because it
is a near miss on our account name rather than a different account. Built copies under `dist/` and
vendored ones under `node_modules/` are skipped, an ssh origin and an https manifest compare equal,
and a checkout with no origin at all is reported and passed because there is nothing on disk to
compare against.

## The shared lint rules

**`eslint-functional-core.mjs`** holds the functional-core rules every TypeScript codebase lints by:
no `let`, no imperative loops, function declarations, nesting held to two levels, functions held to
40 lines. It is plain rule data with no imports, so the repo brings its own `eslint` and
`typescript-eslint` and spreads the rules into the block that covers its TypeScript files (`*.tsx`
too, where it has them; a looser `*.tsx` length cap goes in a later block, so it wins):

```js
import { functionalCoreRules } from '@bespok3d/tooling/eslint-functional-core.mjs'

export default tseslint.config(js.configs.recommended, tseslint.configs.recommended, {
  files: ['**/*.ts'],
  rules: { ...functionalCoreRules },
})
```

The app and every adapter client import this one copy, so an adapter lints by the same rules the app
does. The import resolves from the folder of the `eslint.config.mjs`, so `@bespok3d/tooling` must be
installed there or in a folder above it.

## The issue-form gate

**`issue-form-gate.mjs`** (pure) and **`issue-form-gate-run.mjs`** (the GitHub edge) are not part of
`check.sh`. They run in a repo's own `issue-gate.yml` workflow on every opened or edited issue.
GitHub only enforces a form's required fields in the browser, so an issue opened by API, CLI or a
`?body=` link skips them; the gate reads the body GitHub stored and checks it against the repo's own
`.github/ISSUE_TEMPLATE/*.yml`.

| Issue | What the gate does |
| --- | --- |
| written with a form, every required part filled | nothing; if the gate had closed it, it reopens it |
| a required part empty or a required box unticked | one comment listing the parts, then closed as not planned |
| not written with any form | one comment pointing at the form chooser, then closed as not planned |
| opened by a maintainer or a bot, or edited by someone else | left alone |

The gate edits its one comment instead of adding new ones. A maintainer always wins: it never
reopens an issue a maintainer closed, and never closes again an issue a maintainer reopened. The runner needs `yq` (on every GitHub Ubuntu runner) and `issues: write`:

```sh
node "$B3D_TOOLING/issue-form-gate-run.mjs" .github/ISSUE_TEMPLATE
```

## Reading another repo at a pinned commit

**`pinned-source.mjs`** lets a repo's tests check it against another repo's source, the daemon's
or a plugin's, at a pinned commit. A bare clone in CI reads the same source the owner's tree does,
and the check never skips. The pins live in one file at the repo root, `pinned-sources.json`, which
the tests and the CI workflow both read, so moving a pin is one edit:

```json
{
  "daemon": { "repository": "Bespok3d/daemon", "commit": "<40-hex sha>", "sibling": "../daemon" }
}
```

| Function | What it does |
| --- | --- |
| `pinnedSource(pinsFile, name)` | the clone that holds the pin: the sibling clone if it has the commit, otherwise a copy fetched once from GitHub into `.pinned-sources/` (gitignore it) |
| `readPinnedFile(source, path)` | one file at the pinned commit; a missing file says to follow it and move the pin |
| `listPinnedFiles(source)` | every file the pinned commit tracks, as paths from the repo root |
| `writePinnedTree(source, treeDir)` | the committed tree at the pin alone, into an existing empty folder: what a fresh clone in CI holds |
| `extractPinnedTree(source)` | a temporary copy of the whole tree at the pin, with the clone's baked payloads (untracked files under a plugin's `files/`) laid over it |
| `removePinnedTree(treeDir)` | removes that copy |

A fetched copy is kept for the next run, and a moved pin fetches a new one beside it, so
`.pinned-sources/` only grows: delete it whenever you like. The em-dash guard never walks it.

A CI step that must bake into the clone before the tests run gets its path from the command:

```sh
clone_dir="$(npx --no-install b3d-pinned-source pinned-sources.json networking)"
```

## Running the tooling's own tests

```sh
node --test lib_bespok3d/tooling/*.test.mjs
```

Plain `node`, no framework: node is the one runtime every repo's gate already needs, so the tooling
adds no dependency to any repo that uses it. `lib_bespok3d`'s own `scripts/check.sh` runs this suite.

## The Python config files

`ruff.toml`, `mypy.ini` and `pytest.ini` configure the Python that ships inside plugin and adapter
packages. They are kept in step with `daemon/pyproject.toml` **by hand**: the daemon gates standalone
and therefore owns its own config, but the rules are meant to be identical everywhere, so a rule change
belongs in both places.

`python-tools.txt` pins every tool to an exact version, so a new release of ruff or mypy cannot turn a
gate red on its own. Move a pin on purpose, like any other dependency. The tool venv remembers the list
it was built from and rebuilds itself when the list changes. The daemon installs this same file into
its own venv, so the tool versions have one source; its `requirements-dev.txt` holds only what the
daemon needs beyond it.
