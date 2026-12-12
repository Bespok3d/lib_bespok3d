// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Whether root runs anything a plugin ships: the root permission the store shows before install,
// and the rule the daemon keeps such a plugin's files root's by. A service with no `runas` (or
// `root`) runs as root, a kernel module is loaded by root, the older `start` and `stop` commands
// are run as root, a link into an init.d folder is a boot script, a link into a system folder (a
// udev rule, a program on root's path, a cron table) is read or run by root, and so is a placed
// `system-bin` program, a `kernel-module` (root loads it at boot) or a `web-location` (the root web
// server reads it), in any of their variants. A web interface module (`ui-module`) is not: the
// browser runs it, and the printer serves it as the Klipper user. A link target is judged where it
// lands, its `..` steps resolved first. A folder above a system folder holds it, and a target that
// steps above its start or is not a full path could land anywhere, so both count as read by root
// too. A target that opens on a layout name, such as `$BESPOK3D`, is judged by the Bespok3d folders
// root runs or reads: its `etc` (boot scripts and web server settings), `bin`, `sbin`, `lib`,
// Python environments and the daemon's own code in `var/lib/daemon`, and the folders above them;
// the printer fills the name in and judges the rest. The Python half
// (`bespok3d_contract.root_runs`) holds the same rule, and `vectors/runas/root-runs.json` holds
// both halves to it.
import { isJsonRecord, type JsonRecord } from './json-record.js'
import { declaresRoot } from './runas.js'

const INIT_D_FOLDER = 'init.d'
const ROOT_READ_CLASSES = new Set(['system-bin', 'kernel-module', 'web-location'])
const PARENT_FOLDER = '..'
const LAYOUT_NAME_SIGN = '$'
const ROOT_READ_FOLDERS = ['etc', 'usr', 'bin', 'sbin', 'lib', 'lib64', 'boot', 'root', 'var/spool/cron'].map(
  (folder) => folder.split('/'),
)
const LAYOUT_ROOT_FOLDERS = ['bin', 'sbin', 'etc', 'lib', 'venv', 'venv-plugins', 'var/lib/daemon'].map(
  (folder) => ['$BESPOK3D', ...folder.split('/')],
)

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

// The segments of a full path or a layout-named one, its `.` and `..` steps resolved. A `..` above `/`
// stays at `/`, as Linux resolves it; one above the layout name is null: where it lands is unknown.
function resolvedSegments(target: string): string[] | null {
  const written = target.split('/').filter((segment) => segment !== '' && segment !== '.')
  const start = target.startsWith(LAYOUT_NAME_SIGN) ? written.slice(0, 1) : []
  return written.slice(start.length).reduce<string[] | null>(
    (resolved, segment) => resolvedStep(resolved, segment, start.length),
    start,
  )
}

function resolvedStep(resolved: string[] | null, segment: string, anchorLength: number): string[] | null {
  if (resolved === null) return null
  if (segment !== PARENT_FOLDER) return [...resolved, segment]
  if (resolved.length > anchorLength) return resolved.slice(0, -1)
  return anchorLength === 0 ? resolved : null
}

function startsWith(segments: readonly string[], prefix: readonly string[]): boolean {
  return prefix.every((segment, index) => segments[index] === segment)
}

function holds(folder: readonly string[], target: readonly string[]): boolean {
  return startsWith(target, folder) || startsWith(folder, target)
}

function isReadByRoot(target: string): boolean {
  const opensOnLayoutName = target.startsWith(LAYOUT_NAME_SIGN)
  const segments = opensOnLayoutName || target.startsWith('/') ? resolvedSegments(target) : null
  if (segments === null || segments.includes(INIT_D_FOLDER)) return true
  if (opensOnLayoutName) return LAYOUT_ROOT_FOLDERS.some((folder) => holds(folder, segments))
  return ROOT_READ_FOLDERS.some((folder) => holds(folder, segments))
}

function linksWhereRootReads(links: readonly JsonRecord[]): boolean {
  return links.some((link) => typeof link.to === 'string' && isReadByRoot(link.to))
}

function placesWhatRootReads(placements: readonly JsonRecord[]): boolean {
  const placedClasses = placements.flatMap((placement) => [placement, ...recordsIn(placement.variants)])
  return placedClasses.some((placed) => typeof placed.class === 'string' && ROOT_READ_CLASSES.has(placed.class))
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
    placesWhatRootReads(recordsIn(install.place))
  )
}
