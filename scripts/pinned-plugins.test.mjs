// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Each plugin repo here is a local git repo beside the consumer, the way an owner's plugins/ sits
// beside lib_bespok3d.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { placePinnedPlugins } from './pinned-plugins.mjs'

const PINNED_PLUGINS_SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'pinned-plugins.mjs')
const PATCH_PATH = 'klipper/01_fix.patch'

function makeSandbox(testContext) {
  const sandboxDir = realpathSync(mkdtempSync(join(tmpdir(), 'b3d-pinned-plugins-')))
  testContext.after(() => rmSync(sandboxDir, { recursive: true, force: true }))
  return sandboxDir
}

function writeRepoFile(repoDir, relativePath, content) {
  mkdirSync(dirname(join(repoDir, relativePath)), { recursive: true })
  writeFileSync(join(repoDir, relativePath), content)
}

function git(repoDir, args) {
  return execFileSync('git', ['-C', repoDir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

function commitAll(repoDir, message) {
  git(repoDir, ['add', '-A'])
  git(repoDir, ['-c', 'user.name=rail', '-c', 'user.email=rail@example.invalid', 'commit', '-qm', message])
  return git(repoDir, ['rev-parse', 'HEAD'])
}

// A plugin repo whose pinned commit holds the patch "pinned", with a later commit and an uncommitted
// edit on top.
function makePluginRepo(repoDir) {
  mkdirSync(repoDir, { recursive: true })
  git(repoDir, ['init', '-q'])
  writeRepoFile(repoDir, PATCH_PATH, 'pinned\n')
  const commit = commitAll(repoDir, 'pinned')
  writeRepoFile(repoDir, PATCH_PATH, 'later\n')
  commitAll(repoDir, 'later')
  writeRepoFile(repoDir, PATCH_PATH, 'edited\n')
  writeRepoFile(repoDir, 'klipper/02_draft.patch', 'not committed\n')
  writeRepoFile(repoDir, 'spoolman/files/patches/03_draft.patch', 'not committed\n')
  return commit
}

// Two pinned plugin repos beside a consumer repo, and the consumer's pins file naming them.
function makePinnedPlugins(sandboxDir) {
  const pins = Object.fromEntries(['u1-base', 'spoolman-klipper-helper'].map((pinName) => [pinName, {
    repository: `Bespok3d/${pinName}`,
    commit: makePluginRepo(join(sandboxDir, 'plugins', pinName)),
    sibling: `../plugins/${pinName}`,
  }]))
  mkdirSync(join(sandboxDir, 'consumer'))
  const pinsFile = join(sandboxDir, 'consumer', 'pinned-sources.json')
  writeFileSync(pinsFile, `${JSON.stringify(pins)}\n`)
  mkdirSync(join(sandboxDir, 'laid-out'))
  return { pinsFile, pluginsDir: join(sandboxDir, 'laid-out') }
}

describe('placePinnedPlugins', () => {
  it('lays each pinned repo out under its pin name', (testContext) => {
    const { pinsFile, pluginsDir } = makePinnedPlugins(makeSandbox(testContext))
    placePinnedPlugins(pinsFile, pluginsDir)
    assert.deepEqual(readdirSync(pluginsDir).sort(), ['spoolman-klipper-helper', 'u1-base'])
  })

  it('holds each patch as the pinned commit has it, not the later commit or the edit', (testContext) => {
    const { pinsFile, pluginsDir } = makePinnedPlugins(makeSandbox(testContext))
    placePinnedPlugins(pinsFile, pluginsDir)
    assert.equal(readFileSync(join(pluginsDir, 'u1-base', PATCH_PATH), 'utf8'), 'pinned\n')
  })

  it('leaves out a patch the pinned commit does not hold', (testContext) => {
    const { pinsFile, pluginsDir } = makePinnedPlugins(makeSandbox(testContext))
    placePinnedPlugins(pinsFile, pluginsDir)
    assert.equal(existsSync(join(pluginsDir, 'u1-base', 'klipper/02_draft.patch')), false)
  })

  it('leaves out a draft patch under a plugin\'s files folder', (testContext) => {
    const { pinsFile, pluginsDir } = makePinnedPlugins(makeSandbox(testContext))
    placePinnedPlugins(pinsFile, pluginsDir)
    assert.equal(existsSync(join(pluginsDir, 'u1-base', 'spoolman/files/patches/03_draft.patch')), false)
  })

  it('refuses to lay a pin over a folder already there', (testContext) => {
    const { pinsFile, pluginsDir } = makePinnedPlugins(makeSandbox(testContext))
    placePinnedPlugins(pinsFile, pluginsDir)
    assert.throws(() => placePinnedPlugins(pinsFile, pluginsDir), { code: 'EEXIST' })
  })

  it('names the pin whose commit it could not fetch', (testContext) => {
    const { pinsFile, pluginsDir } = makePinnedPlugins(makeSandbox(testContext))
    const missingCommit = 'f'.repeat(40)
    const pins = JSON.parse(readFileSync(pinsFile, 'utf8'))
    writeFileSync(pinsFile, JSON.stringify({ ...pins, 'u1-base': { ...pins['u1-base'], commit: missingCommit } }))
    assert.throws(() => placePinnedPlugins(pinsFile, pluginsDir, 'file:///nowhere/'), new RegExp(`could not fetch ${missingCommit}`))
  })
})

describe('pinned-plugins.mjs', () => {
  it('lays the pinned repos out when run as a command', (testContext) => {
    const { pinsFile, pluginsDir } = makePinnedPlugins(makeSandbox(testContext))
    execFileSync(process.execPath, [PINNED_PLUGINS_SCRIPT, pinsFile, pluginsDir])
    assert.equal(readFileSync(join(pluginsDir, 'spoolman-klipper-helper', PATCH_PATH), 'utf8'), 'pinned\n')
  })
})
