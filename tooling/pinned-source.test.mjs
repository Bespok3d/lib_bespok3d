// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Every pinned repo here is a local git repo; the fetch tests serve one over file://, the way GitHub
// serves a commit by its sha.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { extractPinnedTree, listPinnedFiles, pinnedSource, readPinnedFile, removePinnedTree, writePinnedTree } from './pinned-source.mjs'

const PINNED_SOURCE_SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'pinned-source.mjs')
const REPOSITORY = 'Bespok3d/daemon'

function makeSandbox(testContext) {
  const sandboxDir = realpathSync(mkdtempSync(join(tmpdir(), 'b3d-pinned-source-')))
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

// A repo whose pinned commit holds version.txt "pinned", with a later commit on top.
function makeUpstream(repoDir) {
  mkdirSync(repoDir, { recursive: true })
  git(repoDir, ['init', '-q'])
  git(repoDir, ['config', 'uploadpack.allowAnySHA1InWant', 'true'])
  writeRepoFile(repoDir, 'version.txt', 'pinned\n')
  const commit = commitAll(repoDir, 'pinned')
  writeRepoFile(repoDir, 'version.txt', 'later\n')
  commitAll(repoDir, 'later')
  return commit
}

// A consumer repo whose pins file names the daemon at the commit, beside the sibling path.
function makeConsumer(sandboxDir, commit, sibling = '../daemon') {
  const consumerDir = join(sandboxDir, 'consumer')
  mkdirSync(consumerDir, { recursive: true })
  const pinsFile = join(consumerDir, 'pinned-sources.json')
  writeFileSync(pinsFile, `${JSON.stringify({ daemon: { repository: REPOSITORY, commit, sibling } })}\n`)
  return pinsFile
}

// The remote base that serves the upstream as <base>Bespok3d/daemon.git.
function serveUpstream(sandboxDir) {
  const commit = makeUpstream(join(sandboxDir, 'remote', `${REPOSITORY}.git`))
  return { commit, remoteBase: pathToFileURL(join(sandboxDir, 'remote')).href + '/' }
}

function runPinnedSourceCommand(pinsFile, remoteBase) {
  const importLine = `import { pinnedSource } from ${JSON.stringify(pathToFileURL(PINNED_SOURCE_SCRIPT).href)}`
  const program = `${importLine}\nprocess.stdout.write(pinnedSource(process.argv[1], 'daemon', process.argv[2]).cloneDir)`
  const child = spawn(process.execPath, ['--input-type=module', '-e', program, pinsFile, remoteBase])
  const chunks = []
  child.stdout.on('data', (chunk) => chunks.push(chunk))
  return new Promise((resolveRun, rejectRun) => {
    child.on('error', rejectRun)
    child.on('close', (exitCode) => (exitCode === 0 ? resolveRun(Buffer.concat(chunks).toString()) : rejectRun(new Error(`exit ${exitCode}`))))
  })
}

describe('pinnedSource', () => {
  it('reads the sibling clone when it holds the pinned commit', (testContext) => {
    const sandboxDir = makeSandbox(testContext)
    const commit = makeUpstream(join(sandboxDir, 'daemon'))
    const source = pinnedSource(makeConsumer(sandboxDir, commit), 'daemon', 'file:///nowhere/')
    assert.equal(source.cloneDir, join(sandboxDir, 'daemon'))
    assert.equal(readPinnedFile(source, 'version.txt'), 'pinned\n')
  })

  it('fetches the pinned commit when there is no sibling clone', (testContext) => {
    const sandboxDir = makeSandbox(testContext)
    const { commit, remoteBase } = serveUpstream(sandboxDir)
    const pinsFile = makeConsumer(sandboxDir, commit)
    const source = pinnedSource(pinsFile, 'daemon', remoteBase)
    assert.equal(source.cloneDir, join(sandboxDir, 'consumer', '.pinned-sources', `daemon-${commit}`))
    assert.equal(readPinnedFile(source, 'version.txt'), 'pinned\n')
    assert.equal(readFileSync(join(source.cloneDir, 'version.txt'), 'utf8'), 'pinned\n')
  })

  it('fetches the pinned commit when the sibling clone does not hold it', (testContext) => {
    const sandboxDir = makeSandbox(testContext)
    const { commit, remoteBase } = serveUpstream(sandboxDir)
    mkdirSync(join(sandboxDir, 'daemon'))
    git(join(sandboxDir, 'daemon'), ['init', '-q'])
    const source = pinnedSource(makeConsumer(sandboxDir, commit), 'daemon', remoteBase)
    assert.equal(readPinnedFile(source, 'version.txt'), 'pinned\n')
  })

  it('reuses a fetched clone without the network', (testContext) => {
    const sandboxDir = makeSandbox(testContext)
    const { commit, remoteBase } = serveUpstream(sandboxDir)
    const pinsFile = makeConsumer(sandboxDir, commit)
    const firstSource = pinnedSource(pinsFile, 'daemon', remoteBase)
    rmSync(join(sandboxDir, 'remote'), { recursive: true })
    assert.deepEqual(pinnedSource(pinsFile, 'daemon', remoteBase), firstSource)
  })

  it('leaves one finished clone when two test workers fetch the same pin at once', async (testContext) => {
    const sandboxDir = makeSandbox(testContext)
    const { commit, remoteBase } = serveUpstream(sandboxDir)
    const pinsFile = makeConsumer(sandboxDir, commit)
    const clonePaths = await Promise.all([runPinnedSourceCommand(pinsFile, remoteBase), runPinnedSourceCommand(pinsFile, remoteBase)])
    assert.equal(clonePaths[0], clonePaths[1])
    assert.deepEqual(readdirSync(join(sandboxDir, 'consumer', '.pinned-sources')), [`daemon-${commit}`])
  })

  it('names the commit it could not fetch', (testContext) => {
    const sandboxDir = makeSandbox(testContext)
    const { remoteBase } = serveUpstream(sandboxDir)
    const missingCommit = 'f'.repeat(40)
    assert.throws(() => pinnedSource(makeConsumer(sandboxDir, missingCommit), 'daemon', remoteBase), new RegExp(`could not fetch ${missingCommit}`))
    assert.deepEqual(readdirSync(join(sandboxDir, 'consumer', '.pinned-sources')), [])
  })

  it('refuses a cache folder that is not a clone of the pin', (testContext) => {
    const sandboxDir = makeSandbox(testContext)
    const { commit, remoteBase } = serveUpstream(sandboxDir)
    const pinsFile = makeConsumer(sandboxDir, commit)
    writeRepoFile(join(sandboxDir, 'consumer', '.pinned-sources', `daemon-${commit}`), 'left-over.txt', 'half restored\n')
    assert.throws(() => pinnedSource(pinsFile, 'daemon', remoteBase), /is in the way and is not a clone holding [0-9a-f]{40}: delete it/)
  })

  it('refuses a pin that names no repository', (testContext) => {
    const sandboxDir = makeSandbox(testContext)
    const pinsFile = join(sandboxDir, 'pinned-sources.json')
    writeFileSync(pinsFile, JSON.stringify({ daemon: { repo: REPOSITORY, commit: 'f'.repeat(40) } }))
    assert.throws(() => pinnedSource(pinsFile, 'daemon'), /must name its repository as owner\/name, found undefined/)
  })

  it('refuses a pin that is not a full commit', (testContext) => {
    const sandboxDir = makeSandbox(testContext)
    assert.throws(() => pinnedSource(makeConsumer(sandboxDir, 'main'), 'daemon'), /must be a full 40-hex commit, found main/)
  })

  it('refuses a name the pins file does not hold', (testContext) => {
    const sandboxDir = makeSandbox(testContext)
    assert.throws(() => pinnedSource(makeConsumer(sandboxDir, 'f'.repeat(40)), 'adapters'), /has no pin named adapters/)
  })
})

describe('readPinnedFile', () => {
  it('tells the reader to follow a file the pinned repo moved', (testContext) => {
    const sandboxDir = makeSandbox(testContext)
    const commit = makeUpstream(join(sandboxDir, 'daemon'))
    const source = pinnedSource(makeConsumer(sandboxDir, commit), 'daemon')
    assert.throws(() => readPinnedFile(source, 'gone.txt'), /gone\.txt is missing from Bespok3d\/daemon at [0-9a-f]{40}: if Bespok3d\/daemon moved it, follow the file and move the pin/)
  })
})

describe('listPinnedFiles', () => {
  it('lists the files the pinned commit tracks, not the clone\'s edits or bakes', (testContext) => {
    const source = bakedPluginClone(makeSandbox(testContext))
    writeRepoFile(source.cloneDir, 'zerotier/doc/untracked.md', 'not committed\n')
    assert.deepEqual(listPinnedFiles(source), ['.gitignore', 'zerotier/manifest.json'])
  })

  it('lists a file whose name git would quote, as its plain name', (testContext) => {
    const sandboxDir = makeSandbox(testContext)
    const repoDir = join(sandboxDir, 'networking')
    mkdirSync(repoDir)
    git(repoDir, ['init', '-q'])
    writeRepoFile(repoDir, 'zerotier/doc/café.md', 'committed\n')
    const commit = commitAll(repoDir, 'pinned')
    assert.deepEqual(listPinnedFiles({ repository: 'Bespok3d/networking', commit, cloneDir: repoDir }), ['zerotier/doc/café.md'])
  })
})

describe('b3d-pinned-source', () => {
  it('prints the clone path of the named pin', (testContext) => {
    const sandboxDir = makeSandbox(testContext)
    const commit = makeUpstream(join(sandboxDir, 'daemon'))
    const printed = execFileSync(process.execPath, [PINNED_SOURCE_SCRIPT, makeConsumer(sandboxDir, commit), 'daemon'], { encoding: 'utf8' })
    assert.equal(printed, `${join(sandboxDir, 'daemon')}\n`)
  })

  it('prints the clone path when npm runs it through a bin symlink', (testContext) => {
    const sandboxDir = makeSandbox(testContext)
    const commit = makeUpstream(join(sandboxDir, 'daemon'))
    const binLink = join(sandboxDir, 'b3d-pinned-source')
    symlinkSync(PINNED_SOURCE_SCRIPT, binLink)
    const printed = execFileSync(binLink, [makeConsumer(sandboxDir, commit), 'daemon'], { encoding: 'utf8' })
    assert.equal(printed, `${join(sandboxDir, 'daemon')}\n`)
  })
})

// A plugin clone at its pinned commit, then baked and edited in place, the way an owner's clone is.
function bakedPluginClone(sandboxDir) {
  const repoDir = join(sandboxDir, 'networking')
  mkdirSync(repoDir)
  git(repoDir, ['init', '-q'])
  writeRepoFile(repoDir, '.gitignore', '*/files/bin/\nnode_modules/\n')
  writeRepoFile(repoDir, 'zerotier/manifest.json', '{"version":"0.1.0"}\n')
  const commit = commitAll(repoDir, 'pinned')
  writeRepoFile(repoDir, 'zerotier/files/bin/zerotier-one-aarch64', 'baked binary')
  execFileSync('chmod', ['0755', join(repoDir, 'zerotier/files/bin/zerotier-one-aarch64')])
  writeRepoFile(repoDir, 'zerotier/files/bin/café.so', 'baked library')
  writeRepoFile(repoDir, 'zerotier/files/wheels/dep.whl', 'baked wheel')
  writeRepoFile(repoDir, 'node_modules/some-dep/files/bin/tool', 'not a payload')
  writeRepoFile(repoDir, 'zerotier/manifest.json', '{"version":"9.9.9"}\n')
  return { repository: 'Bespok3d/networking', commit, cloneDir: repoDir }
}

function extractedTree(testContext) {
  const source = bakedPluginClone(makeSandbox(testContext))
  const treeDir = extractPinnedTree(source)
  testContext.after(() => removePinnedTree(treeDir))
  return treeDir
}

describe('extractPinnedTree', () => {
  it('lays the clone\'s baked payload over the pinned tree, mode included', (testContext) => {
    const payloadPath = join(extractedTree(testContext), 'zerotier/files/bin/zerotier-one-aarch64')
    assert.equal(readFileSync(payloadPath, 'utf8'), 'baked binary')
    assert.equal(statSync(payloadPath).mode & 0o777, 0o755)
  })

  it('copies a baked file whose name git would quote', (testContext) => {
    assert.equal(readFileSync(join(extractedTree(testContext), 'zerotier/files/bin/café.so'), 'utf8'), 'baked library')
  })

  it('copies baked output the clone does not ignore', (testContext) => {
    assert.equal(readFileSync(join(extractedTree(testContext), 'zerotier/files/wheels/dep.whl'), 'utf8'), 'baked wheel')
  })

  it('keeps tracked files at the pinned commit, not the checked-out edit', (testContext) => {
    assert.equal(readFileSync(join(extractedTree(testContext), 'zerotier/manifest.json'), 'utf8'), '{"version":"0.1.0"}\n')
  })

  it('copies no ignored file outside a plugin\'s files folder', (testContext) => {
    assert.equal(existsSync(join(extractedTree(testContext), 'node_modules')), false)
  })
})

describe('writePinnedTree', () => {
  it('writes the committed tree at the pin and none of the clone\'s bakes or edits', (testContext) => {
    const sandboxDir = makeSandbox(testContext)
    const source = bakedPluginClone(sandboxDir)
    const treeDir = join(sandboxDir, 'committed')
    mkdirSync(treeDir)
    writePinnedTree(source, treeDir)
    assert.equal(readFileSync(join(treeDir, 'zerotier/manifest.json'), 'utf8'), '{"version":"0.1.0"}\n')
    assert.equal(existsSync(join(treeDir, 'zerotier/files')), false)
  })
})
