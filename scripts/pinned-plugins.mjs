#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The patch-parity proof reads every plugin patch at the commit pinned-sources.json names, so a bare
// clone in CI checks the same patches the owner's tree does, and the check never skips for want of a
// plugins checkout. This lays each pinned plugin repo out as <plugins-dir>/<pin name>, the layout the
// proof reads:
//
//   node scripts/pinned-plugins.mjs pinned-sources.json <plugins-dir>
import { existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { pinnedSource, writePinnedTree } from '../tooling/pinned-source.mjs'

// Only the committed tree, so a draft patch in the owner's clone never gets checked here and not in
// CI. The pin's folder must not exist yet: a tree laid over an older one would keep its deleted patches.
function placePinnedPlugin(pinsFile, pluginsDir, pinName, remoteBase) {
  const source = pinnedSource(pinsFile, pinName, remoteBase)
  const pinDir = join(pluginsDir, pinName)
  mkdirSync(pinDir)
  writePinnedTree(source, pinDir)
}

// remoteBase is the host a pin missing from its sibling clone is fetched from; only a test sets it.
export function placePinnedPlugins(pinsFile, pluginsDir, remoteBase) {
  const pinNames = Object.keys(JSON.parse(readFileSync(pinsFile, 'utf8')))
  pinNames.forEach((pinName) => placePinnedPlugin(pinsFile, pluginsDir, pinName, remoteBase))
}

function main(commandArgs) {
  if (commandArgs.length !== 2) {
    process.stderr.write('usage: pinned-plugins.mjs <pins-file> <plugins-dir>\n')
    process.exitCode = 2
    return
  }
  placePinnedPlugins(commandArgs[0], commandArgs[1])
}

function isRunAsCommand() {
  const scriptPath = process.argv[1]
  if (scriptPath === undefined || !existsSync(scriptPath)) return false
  return import.meta.url === pathToFileURL(realpathSync(scriptPath)).href
}

if (isRunAsCommand()) main(process.argv.slice(2))
