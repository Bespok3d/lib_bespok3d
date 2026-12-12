#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Prints the directory this package is installed in, so a consumer's check.sh can point its one
// B3D_TOOLING line at an npm-installed copy:  B3D_TOOLING="$(npx --no-install b3d-tooling-path)"
//
// A copy that is not the version the repo pins prints nothing and exits 1. Only npm ci moves the copy
// in node_modules, and nothing runs it when a pull brings a new pin, so without this a local gate
// would keep running the old checks while CI runs the new ones. The consumer's check.sh then stops
// with its "run npm ci" message.
import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'

const PACKAGE_NAME = '@bespok3d/tooling'
const EXACT_VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/

function readManifest(dir) {
  return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf-8'))
}

// The repo that installed this copy: <repo>/node_modules/@bespok3d/tooling. Undefined when this copy
// is not an npm install with a manifest above it, such as the source tree in lib_bespok3d.
function installingRepoDir(toolingDir) {
  const scopeDir = dirname(toolingDir)
  const nodeModulesDir = dirname(scopeDir)
  const repoDir = dirname(nodeModulesDir)
  if (basename(scopeDir) !== '@bespok3d' || basename(nodeModulesDir) !== 'node_modules') {
    return undefined
  }
  return existsSync(join(repoDir, 'package.json')) ? repoDir : undefined
}

// Only an exact pin can be compared without a semver parser; every Bespok3d repo pins exactly.
function pinnedVersion(repoDir) {
  const manifest = readManifest(repoDir)
  const pin = manifest.devDependencies?.[PACKAGE_NAME] ?? manifest.dependencies?.[PACKAGE_NAME]
  return EXACT_VERSION.test(pin ?? '') ? pin : undefined
}

function staleCopyMessage(toolingDir) {
  const repoDir = installingRepoDir(toolingDir)
  if (repoDir === undefined) return undefined
  const wantedVersion = pinnedVersion(repoDir)
  const installedVersion = readManifest(toolingDir).version
  if (wantedVersion === undefined || wantedVersion === installedVersion) return undefined
  return `${PACKAGE_NAME} ${installedVersion} is installed, package.json wants ${wantedVersion}: run npm ci\n`
}

// exitCode rather than process.exit, so a piped stderr is flushed before node ends.
function main() {
  const staleMessage = staleCopyMessage(import.meta.dirname)
  if (staleMessage !== undefined) {
    process.stderr.write(staleMessage)
    process.exitCode = 1
    return
  }
  process.stdout.write(`${import.meta.dirname}\n`)
}

main()
