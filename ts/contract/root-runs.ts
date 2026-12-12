// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Whether root runs anything a plugin ships: the root permission the store shows before install, and
// the rule the daemon keeps such a plugin's files root's by. A service with no `runas` (or `root`) runs
// as root, a kernel module is loaded by root, the older `start` and `stop` commands are run as root, a
// link into an init.d folder is a boot script, a link into a system folder (a udev rule, a program on
// root's path, a cron table) is read or run by root, and so is a `system-bin` program, in any of its
// variants. The Python half (`bespok3d_contract.root_runs`) holds the same rule, and
// `vectors/runas/root-runs.json` holds both halves to it.
import { isJsonRecord, type JsonRecord } from './json-record.js'
import { declaresRoot } from './runas.js'

const INIT_D_FOLDER = 'init.d'
const SYSTEM_BIN_CLASS = 'system-bin'
const ROOT_READ_FOLDERS = ['/etc', '/usr', '/bin', '/sbin', '/lib', '/lib64', '/boot', '/root', '/var/spool/cron']

function sectionOf(value: unknown): JsonRecord {
  return isJsonRecord(value) ? value : {}
}

function recordsIn(value: unknown): JsonRecord[] {
  return Array.isArray(value) ? value.filter(isJsonRecord) : []
}

// A key counts when it holds something, the way the daemon reads it: Python truthiness over JSON.
function holdsSomething(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0
  if (isJsonRecord(value)) return Object.keys(value).length > 0
  return Boolean(value)
}

function pathSegments(path: string): string[] {
  return path.split('/').filter((segment) => segment !== '' && segment !== '.')
}

function liesIn(target: string, folder: string): boolean {
  const targetSegments = pathSegments(target)
  return pathSegments(folder).every((segment, index) => targetSegments[index] === segment)
}

function isReadByRoot(target: string): boolean {
  if (pathSegments(target).includes(INIT_D_FOLDER)) return true
  return target.startsWith('/') && ROOT_READ_FOLDERS.some((folder) => liesIn(target, folder))
}

function linksWhereRootReads(links: readonly JsonRecord[]): boolean {
  return links.some((link) => typeof link.to === 'string' && isReadByRoot(link.to))
}

function placesASystemProgram(placements: readonly JsonRecord[]): boolean {
  const placedClasses = placements.flatMap((placement) => [placement, ...recordsIn(placement.variants)])
  return placedClasses.some((placed) => placed.class === SYSTEM_BIN_CLASS)
}

export function rootRunsPluginFiles(manifest: unknown): boolean {
  const plugin = sectionOf(manifest)
  const install = sectionOf(plugin.install)

  return (
    declaresRoot(Array.isArray(install.service) ? install.service : []) ||
    holdsSomething(install.kmodule) ||
    holdsSomething(install.start) ||
    holdsSomething(plugin.stop) ||
    linksWhereRootReads(recordsIn(install.symlinks)) ||
    placesASystemProgram(recordsIn(install.place))
  )
}
