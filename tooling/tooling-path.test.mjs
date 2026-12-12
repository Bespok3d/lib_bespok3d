// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Runs b3d-tooling-path from a copy laid out the way npm installs it in a consumer repo, so the stale
// copy check is proven against the real file layout.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const TOOLING_DIR = dirname(fileURLToPath(import.meta.url))
const INSTALLED_VERSION = '0.1.4'

// Real path, because node reports a script's directory with symlinks resolved (macOS /var is one).
function makeSandbox(testContext) {
  const sandboxDir = realpathSync(mkdtempSync(join(tmpdir(), 'b3d-tooling-path-')))
  testContext.after(() => rmSync(sandboxDir, { recursive: true, force: true }))
  return sandboxDir
}

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value)}\n`)
}

function installToolingCopy(toolingCopy) {
  mkdirSync(toolingCopy, { recursive: true })
  copyFileSync(join(TOOLING_DIR, 'tooling-path.mjs'), join(toolingCopy, 'tooling-path.mjs'))
  writeJson(join(toolingCopy, 'package.json'), { name: '@bespok3d/tooling', version: INSTALLED_VERSION })
}

// A consumer repo whose package.json carries the given devDependencies, with the tooling installed.
function makeConsumerRepo(sandboxDir, devDependencies) {
  const repoDir = join(sandboxDir, 'consumer')
  const toolingCopy = join(repoDir, 'node_modules', '@bespok3d', 'tooling')
  installToolingCopy(toolingCopy)
  writeJson(join(repoDir, 'package.json'), { name: 'consumer', private: true, devDependencies })
  return toolingCopy
}

function runToolingPath(toolingCopy) {
  return spawnSync(process.execPath, [join(toolingCopy, 'tooling-path.mjs')], { encoding: 'utf-8' })
}

describe('b3d-tooling-path', () => {
  it('prints the install directory when the copy is the pinned version', (testContext) => {
    const toolingCopy = makeConsumerRepo(makeSandbox(testContext), {
      '@bespok3d/tooling': INSTALLED_VERSION,
    })
    const result = runToolingPath(toolingCopy)
    assert.equal(result.status, 0)
    assert.equal(result.stdout, `${toolingCopy}\n`)
  })

  it('refuses a copy older than the pin, naming both versions', (testContext) => {
    const toolingCopy = makeConsumerRepo(makeSandbox(testContext), {
      '@bespok3d/tooling': '0.1.5',
    })
    const result = runToolingPath(toolingCopy)
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.match(result.stderr, /0\.1\.4 is installed, package\.json wants 0\.1\.5: run npm ci/)
  })

  it('refuses a copy newer than the pin', (testContext) => {
    const toolingCopy = makeConsumerRepo(makeSandbox(testContext), {
      '@bespok3d/tooling': '0.1.3',
    })
    assert.equal(runToolingPath(toolingCopy).status, 1)
  })

  it('reads a pin under dependencies too', (testContext) => {
    const sandboxDir = makeSandbox(testContext)
    const toolingCopy = makeConsumerRepo(sandboxDir, {})
    writeJson(join(sandboxDir, 'consumer', 'package.json'), {
      name: 'consumer',
      dependencies: { '@bespok3d/tooling': '0.1.5' },
    })
    assert.equal(runToolingPath(toolingCopy).status, 1)
  })

  it('leaves a range pin alone, since it cannot be compared exactly', (testContext) => {
    const toolingCopy = makeConsumerRepo(makeSandbox(testContext), {
      '@bespok3d/tooling': '^0.1.3',
    })
    assert.equal(runToolingPath(toolingCopy).status, 0)
  })

  it('prints its own directory when no manifest sits above node_modules', (testContext) => {
    const sandboxDir = makeSandbox(testContext)
    const toolingCopy = join(sandboxDir, 'store', 'node_modules', '@bespok3d', 'tooling')
    installToolingCopy(toolingCopy)
    const result = runToolingPath(toolingCopy)
    assert.equal(result.status, 0)
    assert.equal(result.stdout, `${toolingCopy}\n`)
  })

  it('prints its own directory when it is not an npm install', (testContext) => {
    const toolingCopy = join(makeSandbox(testContext), 'tooling')
    installToolingCopy(toolingCopy)
    const result = runToolingPath(toolingCopy)
    assert.equal(result.status, 0)
    assert.equal(result.stdout, `${toolingCopy}\n`)
  })
})
