// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Drives b3d_python_tools from gate-lib.sh against a stand-in interpreter and a stand-in venv, so the
// rebuild decision is checked without installing anything.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const TOOLING_DIR = dirname(fileURLToPath(import.meta.url))
const PINNED_TOOLS = 'ruff==0.17.7\n'
const REBUILD_MARKER = 'tool venv rebuilt'
const EXACT_PIN = /^[A-Za-z0-9_.-]+==[0-9][0-9A-Za-z.]*$/

// Answers `--version` as Python 3.11 and reports its own path as the real interpreter.
const STAND_IN_PYTHON = `#!/bin/sh
if [ "$1" = "--version" ]; then echo "Python 3.11.9"; else echo "$0"; fi
`

// Stands in for `python -m venv <dir>`: lays down a venv whose pip accepts any install.
const STAND_IN_VENV_MAKER = `#!/bin/sh
mkdir -p "$3/bin"
printf '#!/bin/sh\\n' > "$3/bin/pip"
chmod +x "$3/bin/pip"
`

function writeExecutable(path, content) {
  writeFileSync(path, content)
  chmodSync(path, 0o755)
}

function makeSandbox(testContext) {
  const sandboxDir = mkdtempSync(join(tmpdir(), 'b3d-tool-venv-'))
  testContext.after(() => rmSync(sandboxDir, { recursive: true, force: true }))
  return sandboxDir
}

function makeToolingCopy(sandboxDir) {
  const toolingCopy = join(sandboxDir, 'tooling')
  mkdirSync(toolingCopy)
  copyFileSync(join(TOOLING_DIR, 'gate-lib.sh'), join(toolingCopy, 'gate-lib.sh'))
  writeFileSync(join(toolingCopy, 'python-tools.txt'), PINNED_TOOLS)
  return toolingCopy
}

function makeBuiltVenv(toolingCopy, builtFromList) {
  const venvBin = join(toolingCopy, '.venv-tools', 'bin')
  mkdirSync(venvBin, { recursive: true })
  writeExecutable(join(venvBin, 'python'), STAND_IN_PYTHON)
  writeExecutable(join(venvBin, 'ruff'), '#!/bin/sh\n')
  if (builtFromList !== null) {
    writeFileSync(join(toolingCopy, '.venv-tools', 'python-tools.txt'), builtFromList)
  }
}

function makeInterpreterOnPath(sandboxDir) {
  const pathDir = join(sandboxDir, 'path-bin')
  mkdirSync(pathDir)
  writeExecutable(join(pathDir, 'python3.11'), STAND_IN_PYTHON)
  return pathDir
}

function runToolVenvSetup(toolingCopy, pathDir) {
  const script = `. "${toolingCopy}/gate-lib.sh"
b3d_build_tool_venv() { echo "${REBUILD_MARKER}"; }
b3d_python_tools`
  const run = spawnSync('bash', ['-c', script], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${pathDir}:${process.env.PATH}` },
  })
  assert.equal(run.status, 0, run.stderr)
  return run.stdout.includes(REBUILD_MARKER)
}

describe('shared tool venv', () => {
  it('keeps a venv built from the current tool list', (testContext) => {
    const sandboxDir = makeSandbox(testContext)
    const toolingCopy = makeToolingCopy(sandboxDir)
    makeBuiltVenv(toolingCopy, PINNED_TOOLS)
    assert.equal(runToolVenvSetup(toolingCopy, makeInterpreterOnPath(sandboxDir)), false)
  })

  it('rebuilds a venv built from an older tool list', (testContext) => {
    const sandboxDir = makeSandbox(testContext)
    const toolingCopy = makeToolingCopy(sandboxDir)
    makeBuiltVenv(toolingCopy, 'ruff==0.16.0\n')
    assert.equal(runToolVenvSetup(toolingCopy, makeInterpreterOnPath(sandboxDir)), true)
  })

  it('rebuilds a venv that does not record its tool list', (testContext) => {
    const sandboxDir = makeSandbox(testContext)
    const toolingCopy = makeToolingCopy(sandboxDir)
    makeBuiltVenv(toolingCopy, null)
    assert.equal(runToolVenvSetup(toolingCopy, makeInterpreterOnPath(sandboxDir)), true)
  })

  it('records the tool list a build used', (testContext) => {
    const sandboxDir = makeSandbox(testContext)
    const toolingCopy = makeToolingCopy(sandboxDir)
    const venvMaker = join(sandboxDir, 'venv-maker')
    writeExecutable(venvMaker, STAND_IN_VENV_MAKER)
    const run = spawnSync('bash', ['-c', `. "${toolingCopy}/gate-lib.sh"
b3d_build_tool_venv "${venvMaker}"`], { encoding: 'utf8' })
    assert.equal(run.status, 0, run.stderr)
    const builtList = readFileSync(join(toolingCopy, '.venv-tools', 'python-tools.txt'), 'utf8')
    assert.equal(builtList, PINNED_TOOLS)
  })

  it('pins every shared tool to an exact version', () => {
    const toolLines = readFileSync(join(TOOLING_DIR, 'python-tools.txt'), 'utf8')
      .split('\n')
      .filter((line) => line.trim() !== '' && !line.startsWith('#'))
    assert.ok(toolLines.length > 0)
    const unpinnedTools = toolLines.filter((line) => !EXACT_PIN.test(line))
    assert.deepEqual(unpinnedTools, [])
  })
})
