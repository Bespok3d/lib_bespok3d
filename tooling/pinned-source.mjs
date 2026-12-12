#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A gate that checks this repo against another repo's source reads that source at a pinned commit,
// never at whatever a sibling checkout happens to hold. Each repo keeps its pins in ONE file,
// pinned-sources.json at its root, which its tests and its CI both read, so moving a pin is one edit:
//
//   { "daemon": { "repository": "Bespok3d/daemon", "commit": "<40-hex sha>", "sibling": "../daemon" } }
//
// The commit is read from the sibling clone when that clone has it (no network, and it carries the
// owner's bakes). Otherwise it is fetched once into <repo>/.pinned-sources/<name>-<commit>, which the
// repo gitignores, so a bare clone in CI checks the same source and never skips.
//
// As a command, `b3d-pinned-source <pins-file> <name>` prints the clone's path, so a CI step can bake
// into it before the tests run.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const GITHUB_BASE = 'https://github.com/'
const CACHE_DIR_NAME = '.pinned-sources'
const COMMIT_SHA = /^[0-9a-f]{40}$/
const REPOSITORY_NAME = /^[\w.-]+\/[\w.-]+$/
const OUTPUT_BUFFER_BYTES = 64 * 1024 * 1024
// Another test worker that fetched the same pin first already put the finished clone in place.
const CLONE_ALREADY_PLACED = new Set(['EEXIST', 'ENOTEMPTY'])
// A baked payload (a sha-pinned download, a cross-built kernel module) is never committed, so the
// archive carries none: every untracked file under a plugin's files/ is laid over the extracted tree.
const BAKED_PAYLOAD_PATHSPEC = ':(glob)*/files/**'

function gitOutput(args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: OUTPUT_BUFFER_BYTES })
}

// The .git check comes first because git -C on a folder that is not a clone walks up to the repo
// around it, and would answer for that repo instead.
function hasCommit(cloneDir, commit) {
  if (!existsSync(join(cloneDir, '.git'))) return false
  try {
    gitOutput(['-C', cloneDir, 'cat-file', '-e', `${commit}^{commit}`])
    return true
  } catch {
    return false
  }
}

function readPin(pinsFile, name) {
  const pin = JSON.parse(readFileSync(pinsFile, 'utf8'))[name]
  if (pin === undefined || pin === null) throw new Error(`${pinsFile} has no pin named ${name}`)
  if (!REPOSITORY_NAME.test(pin.repository)) throw new Error(`${pinsFile}: the ${name} pin must name its repository as owner/name, found ${pin.repository}`)
  if (!COMMIT_SHA.test(pin.commit)) throw new Error(`${pinsFile}: the ${name} pin must be a full 40-hex commit, found ${pin.commit}`)
  return pin
}

function fetchCommit(cloneDir, repositoryUrl, commit) {
  gitOutput(['init', '-q', cloneDir])
  gitOutput(['-C', cloneDir, 'fetch', '-q', '--depth', '1', repositoryUrl, commit])
  gitOutput(['-C', cloneDir, '-c', 'advice.detachedHead=false', 'checkout', '-q', '--detach', commit])
}

function placeClone(fetchedDir, cloneDir, commit) {
  try {
    renameSync(fetchedDir, cloneDir)
  } catch (error) {
    rmSync(fetchedDir, { recursive: true, force: true })
    if (!CLONE_ALREADY_PLACED.has(error.code)) throw error
    if (!hasCommit(cloneDir, commit)) throw new Error(`${cloneDir} is in the way and is not a clone holding ${commit}: delete it`)
  }
}

// Fetched beside its final place and renamed in, so a test worker never sees a half-made clone.
function fetchIntoCache(cacheRoot, cloneName, repositoryUrl, commit) {
  const cloneDir = join(cacheRoot, cloneName)
  if (hasCommit(cloneDir, commit)) return cloneDir
  mkdirSync(cacheRoot, { recursive: true })
  const fetchedDir = mkdtempSync(join(cacheRoot, `.${cloneName}-`))
  try {
    fetchCommit(fetchedDir, repositoryUrl, commit)
  } catch (cause) {
    rmSync(fetchedDir, { recursive: true, force: true })
    throw new Error(`could not fetch ${commit} from ${repositoryUrl}`, { cause })
  }
  placeClone(fetchedDir, cloneDir, commit)
  return cloneDir
}

// remoteBase is the host the pin's repository is fetched from; only a test points it elsewhere.
export function pinnedSource(pinsFile, name, remoteBase = GITHUB_BASE) {
  const pin = readPin(pinsFile, name)
  const repoRoot = dirname(resolve(pinsFile))
  const siblingDir = pin.sibling === undefined ? undefined : resolve(repoRoot, pin.sibling)
  const cloneDir = siblingDir !== undefined && hasCommit(siblingDir, pin.commit)
    ? siblingDir
    : fetchIntoCache(join(repoRoot, CACHE_DIR_NAME), `${name}-${pin.commit}`, `${remoteBase}${pin.repository}.git`, pin.commit)
  return { repository: pin.repository, commit: pin.commit, cloneDir }
}

function hasPinnedFile(source, filePath) {
  try {
    gitOutput(['-C', source.cloneDir, 'cat-file', '-e', `${source.commit}:${filePath}`])
    return true
  } catch {
    return false
  }
}

export function readPinnedFile(source, filePath) {
  if (!hasPinnedFile(source, filePath)) {
    throw new Error(`${filePath} is missing from ${source.repository} at ${source.commit}: if ${source.repository} moved it, follow the file and move the pin`)
  }
  return gitOutput(['-C', source.cloneDir, 'show', `${source.commit}:${filePath}`])
}

export function listPinnedFiles(source) {
  return gitOutput(['-C', source.cloneDir, 'ls-tree', '-r', '--name-only', '-z', source.commit])
    .split('\0')
    .filter((relativePath) => relativePath !== '')
}

function bakedPayloadPaths(cloneDir) {
  return gitOutput(['-C', cloneDir, 'ls-files', '-z', '--others', '--', BAKED_PAYLOAD_PATHSPEC])
    .split('\0')
    .filter((relativePath) => relativePath !== '')
}

function overlayBakedPayloads(cloneDir, treeDir) {
  bakedPayloadPaths(cloneDir).forEach((relativePath) => cpSync(join(cloneDir, relativePath), join(treeDir, relativePath)))
}

// The committed tree at the pin alone, into an existing empty folder: what a fresh clone in CI holds.
export function writePinnedTree(source, treeDir) {
  const archiveDir = mkdtempSync(join(tmpdir(), 'b3-pinned-archive-'))
  const archivePath = join(archiveDir, 'pinned.tar')
  try {
    gitOutput(['-C', source.cloneDir, 'archive', '--format=tar', `--output=${archivePath}`, source.commit])
    execFileSync('tar', ['-xf', archivePath, '-C', treeDir], { stdio: 'pipe' })
  } finally {
    rmSync(archiveDir, { recursive: true, force: true })
  }
}

// A temporary copy of the committed tree at the pin, with the clone's baked payloads laid over it.
// The caller removes it with removePinnedTree.
export function extractPinnedTree(source) {
  const treeDir = mkdtempSync(join(tmpdir(), 'b3-pinned-tree-'))
  try {
    writePinnedTree(source, treeDir)
    overlayBakedPayloads(source.cloneDir, treeDir)
  } catch (error) {
    removePinnedTree(treeDir)
    throw error
  }
  return treeDir
}

export function removePinnedTree(treeDir) {
  rmSync(treeDir, { recursive: true, force: true })
}

function main(commandArgs) {
  if (commandArgs.length !== 2) {
    process.stderr.write('usage: b3d-pinned-source <pins-file> <name>\n')
    process.exitCode = 2
    return
  }
  process.stdout.write(`${pinnedSource(commandArgs[0], commandArgs[1]).cloneDir}\n`)
}

// npm runs a bin through a symlink in node_modules/.bin, while import.meta.url names the real file.
function isRunAsCommand() {
  const scriptPath = process.argv[1]
  if (scriptPath === undefined || !existsSync(scriptPath)) return false
  return import.meta.url === pathToFileURL(realpathSync(scriptPath)).href
}

if (isRunAsCommand()) main(process.argv.slice(2))
