# lib_bespok3d

[![licence](https://img.shields.io/badge/licence-AGPL--3.0-blue)](LICENSE)
[![release](https://img.shields.io/github/v/release/Bespok3d/lib_bespok3d)](https://github.com/Bespok3d/lib_bespok3d/releases)
![runtime](https://img.shields.io/badge/runtime-TypeScript%20and%20Python-informational)
![stock firmware](https://img.shields.io/badge/stock%20firmware-no%20flashing-brightgreen)

[Website](https://bespok3d.app/) · [Docs](https://bespok3d.app/docs/) · [Release announcements](https://bespok3d.app/docs/releases/)

The home for genuinely-common, cross-boundary code (TypeScript and Python) shared across Bespok3d
repos. It is a curated collection, not a dumping ground: code that belongs to a single app stays in
that app, and the build and packaging toolchain lives in its own repo, neither belongs here.

## Layout (language-split top-level dirs)

```text
lib_bespok3d/
  ts/                     TypeScript package: @bespok3d/contract (types, the one shared comparator, the adapter SDK)
    package.json          name "@bespok3d/contract", published to npm, type:module
    tsconfig.json         standalone typecheck (noEmit)
    tsconfig.build.json   the publish build: JS and .d.ts into dist/ (run by prepack)
    vitest.config.ts      standalone test
    contract/
      index.ts            barrel: the public @bespok3d/contract surface
      wire.ts             app<->daemon HTTP response shapes
      keys.ts             GPG key types shared across the app main<->renderer boundary
      boundary.ts         shapes crossing the app main<->renderer boundary
      version.ts          the one version comparator (runtime, not a type)
      missing-setting.ts  the missing-setting refusal: its code and the batch reason (runtime)
      runas.ts            the classes a plugin service may run as, whether a plugin asks for root, and which classes a printer maps (runtime)
      root-runs.ts        whether root runs anything a plugin ships: a service, a kernel module, a boot script, a file in a system folder (runtime)
      refusal.ts          the printer's refusals: their kinds, and the codes with parameters the app translates (runtime)
      setting-fill.ts     the text a plugin setting starts at before anyone chose a value, and whether it must be given one (runtime)
      json-record.ts      the guard for a JSON object read from the outside (runtime)
      contract.test.ts    compile-time shape pins + a runnable vitest
    adapter-sdk/          @bespok3d/contract/adapter-sdk: what an adapter client sees from its sandbox
      index.ts            barrel: the public adapter SDK surface
      api.ts              the SDK calls a client can make, and the client shape
      version.ts          the SDK version this build speaks; a newer client is refused
      messages.ts         the messages over the one sandbox port, and their guards (runtime)
      context.ts          the step context fields allowed into the sandbox (runtime)
      runner.ts           serveAdapter: the client side of the port (runtime)
      metadata.ts         the manifest's adapter description, read and checked, with the SSH host key check an adapter may ask for (runtime)
      manifest.ts         the rules an adapter manifest must meet before the app runs it; each refusal carries a code and its params (runtime)
      discovery.ts        the manifest's discovery rules: which adapter a found device matches, and whether it is surely a printer (runtime)
      comparable-text.ts  text as discovery compares it: compatibility form, full case folding, no .local on a host or a service (runtime)
      whole-word.ts       whether a word sits whole in a field: script changes split words, a revision suffix stays with its version (runtime)
      adapter-ranking.ts  which matching adapter gets the device: the one whose rules say most about it (runtime)
      *.test.ts           vitest; discovery.test.ts also covers the three files discovery.ts splits into
  python/                 Python packages: bespok3d_contract and bespok3d_patch
    pyproject.toml
    conftest.py           pytest setup for the Python tests
    bespok3d_contract/    the contract's Python half
      missing_setting.py  the missing-setting refusal: its code and the batch reason the daemon writes
      runas.py            the classes a plugin service may run as, whether a plugin asks for root, and which classes a printer maps
      root_runs.py        whether root runs anything a plugin ships: a service, a kernel module, a boot script, a file in a system folder
      refusal.py          the printer's refusals: their kinds, and the coded refusals the daemon writes
      setting_fill.py     the text a plugin setting starts at before anyone chose a value, and whether it must be given one
      setting_text.py     a plugin setting's value written as text, as the app writes it
      json_record.py      the entries of a JSON list that are objects
    bespok3d_patch/       the patch engine the daemon applies plugin patches with
      engine.py           matcher and applier with confidence scores (port of the app's TS engine)
      _diff.py            unified diff text into hunks
      _scoring.py         how well a hunk matches the source at each line
      _splice.py          puts the matched hunks on the source
      _js_text.py         JS string trim, so the port scores lines as the TS engine does
      strict.py           apply_strict: byte for byte what `patch -f -F0` (GNU 2.8) writes
      _strict_preamble.py where the hunks start, and which diffs are refused
      _strict_hunks.py    the hunks, read as GNU reads them
      _strict_lines.py    GNU's line and blank rules
      _strict_place.py    where each hunk goes and what it writes
      corpus.py           loads the shared patch cases
      types.py            the engine's data shapes
    tests/                pytest for the Python packages
      test_patch_engine.py  the shared cases through the ported engine
      test_patch_corpus.py  the shared case files are whole
      test_patch_strict.py  the GNU-written cases through apply_strict
      test_patch_package.py the package's public surface
      test_patch_parity.py  every plugin patch: apply_strict and GNU patch leave the same bytes
      test_missing_setting.py the missing-setting reason against its shared cases
      test_runas.py       the runas classes and rules against their shared cases
      test_root_runs.py   the root-run rule against its shared cases
      test_refusal.py     the refusal kinds and coded refusals against their shared cases
      test_setting_fill.py the setting fill rule against its shared cases
  scripts/                this repo's gate, and the plugin repos laid out at their pins for the parity proof
  pinned-sources.json     the plugin repos holding patches, at the commits the parity proof checks
  vectors/patch/          shared patch cases, read by the Python tests
  vectors/missing-setting/ the missing-setting reasons both halves write and read, byte for byte
  vectors/runas/          the runas classes, the class when none is named, plugins that do or do not ask for root, printer flags, and what root runs
  vectors/refusal/        the refusal kinds and codes, and the coded refusals both halves write and read, byte for byte
  vectors/setting-fill/   the text a setting is written as and starts at, and which settings must be given a value
  vectors/patch-strict/   cases whose expected text GNU patch 2.8 wrote, for apply_strict
```

## Packages and releases

| Package | Registry | Built from |
| --- | --- | --- |
| `@bespok3d/contract` | npm | `ts/`, compiled to JS and `.d.ts` by `npm run build` (prepack runs it) |
| `@bespok3d/tooling` | npm | `tooling/`, shipped as is; `npx b3d-tooling-path` prints where it is installed |
| `bespok3d-contract` | PyPI | `python/`, sdist and wheel by `python -m build` |

The three share one version. Pushing a tag `v<version>` runs `.github/workflows/release.yml`, which
checks that every manifest carries that version and then publishes all three through trusted
publishing (OIDC), so no registry token is stored in the repo. Relative imports in `ts/` end in `.js`
so the compiled package also loads in plain Node; TypeScript and Vite resolve them to the `.ts` file.

## How the app consumes it

The Electron app installs `@bespok3d/contract` from npm, at an exact version, like every other
consumer; no repo reaches into this one by path. The wire and boundary exports are pure types, so
consumers `import type` and those imports are erased from every bundle. `contract/version.ts` is the
one exception in `contract/`: the single version comparator the app's main process, its renderer and
the plugin install path all read, because a version string that means one thing on one path and
something else on the next is how a compatibility floor stops holding. `contract/missing-setting.ts`
is runtime code for the same reason across the wire: the daemon writes the missing-setting reason with
the Python half, the app reads it with this one, and the shared cases in `vectors/missing-setting/`
fail either half that drifts. `contract/runas.ts` is runtime code too: the classes a plugin service
may run as, the rule that a service naming none runs as root, and the flag a printer advertises
for each class it maps, held to the Python half by the shared cases in `vectors/runas/`.
`contract/root-runs.ts` widens that to everything root runs from a plugin: a root service, a
service as the Klipper user (`klipper` or `default`, root on some printers), a kernel module, the
older start and stop commands, a boot script, a link into a system folder (a udev rule, a program on
root's path, a cron table), a link into a Bespok3d folder root runs or reads,
and a placed `system-bin` program, `kernel-module` or `web-location` in any variant. A link to a
folder above a system folder, one that steps up with `..` and one that is not a full path count too.
It reads the link target as the manifest writes it: a target that opens on `$BESPOK3D` is judged by
the Bespok3d folders, and one built from any other setting is counted as root's, since only the
printer knows where it lands. `contract/refusal.ts` is runtime code for the
same reason: the daemon writes a refusal as a code with its parameters plus the English sentence,
and the app writes the sentence in the user's language from the code, showing the English one only
for a code or parameters it does not know. The shared cases in `vectors/refusal/` hold both halves
to the same bytes.
`contract/setting-fill.ts` is runtime code for the same reason: the text a plugin setting starts at
before anyone chose a value (a switch off, a dropdown at its first option, anything else empty, a
declared default over all of them) and whether the manifest asks for a value. The app shows it on
the install form and the daemon uses it for an install with no form, so the shared cases in
`vectors/setting-fill/` hold both halves to the same text.

`adapter-sdk/` is runtime code, imported as `@bespok3d/contract/adapter-sdk`. The app's main process
uses its message guards and version check to host an adapter sandbox, and an adapter client bundle
uses its runner inside that sandbox. One published package for both sides is what keeps the port's
messages from drifting.

This repo's own gate typechecks and tests the package (`ts/` carries its own `package.json`,
`tsconfig` and `vitest.config`), including `contract/daemon-fixture.test.ts`, which checks the wire
types against the daemon sample `fixtures/daemon-contract.json`. The daemon's own tests check that its
models still produce that same sample.

## TS<->Python contract (contract test now, codegen later)

The TypeScript wire types here are the app side. The daemon's FastAPI Pydantic models
(`daemon/api/schemas/*.py`) remain the Python wire source; a golden-fixture round-trip test keeps the
two halves from drifting (see `python/bespok3d_contract/__init__.py` for the loop). The Python package
carries five declarations so far, the missing-setting refusal, the runas classes, the root-run rule,
the printer's refusals and the setting fill rule, each held to
the TypeScript half by shared cases; the plan is to generate it and the TypeScript side from one shared source.

## Naming reconciliation (not yet done)

The wire shapes here mix conventions: some are the app's post-parse camelCase projection
(`InstallLog.pluginId`), others mirror the daemon snake_case verbatim (`CapabilitiesResult.firmware_version`).
Unifying them onto one convention waits until the whole contract lives here and one source generates
both sides.

## Licence

Copyright (C) 2026 unlucio and the Bespok3d contributors

This program is free software: you can redistribute it and/or modify it under the terms of the GNU
Affero General Public License as published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without
even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU Affero
General Public License for more details.

You should have received a copy of the GNU Affero General Public License along with this program. If
not, see <https://www.gnu.org/licenses/>. The full text is in [LICENSE](LICENSE).

Bespok3d is a project of the Bespok3d Organisation, which is not a legal entity. Copyright is held by
the individual authors named above.

## Questions and help

Talk about Bespok3d on the [Bespok3d Discord](https://discord.gg/ErHMzNCHrE).
Botspok3d is there: it knows all the docs, answers questions, helps sort issues and reports bugs.

## Support this project

Bespok3d is built and maintained in the open, on stock printer firmware. If it saved you an
afternoon, you can [buy me a coffee](https://buymeacoffee.com/unlucio).
