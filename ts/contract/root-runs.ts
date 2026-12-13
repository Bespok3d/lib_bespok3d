// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Whether root runs anything a plugin ships: the root permission the store shows before install,
// and the rule the daemon keeps such a plugin's files root's by. A service with no `runas` (or
// `root`) runs as root, and so does a `klipper` or `default` one on a printer whose Klipper user is
// root (the store cannot tell which printer a plugin lands on; the daemon, which knows its printer,
// judges such a service by the printer's Klipper user), a kernel module is loaded by root, the
// older `start` and `stop` commands are run as root, a link into an init.d folder is a boot script,
// a link into a system folder (a udev rule, a program on root's path, a cron table) is read or run
// by root, and so is a placed `system-bin` program, a `kernel-module` (root loads it at boot) or a
// `web-location` (the root web server reads it), in any of their variants. A web interface module
// (`ui-module`) is not: the browser runs it, and the printer serves it as the Klipper user. A link
// target is judged by the path the manifest writes. A `..` step counts as read by root: the printer
// may hold a link on the way (its DHCP lease folder links into the Bespok3d tree), so where the
// step lands cannot be read from the text. A folder above a system folder holds it, and a target
// that is not a full path could land anywhere, so both count too. A target that opens on
// `$BESPOK3D` is judged by the Bespok3d folders root runs or reads: its `etc` (boot scripts and web
// server settings), `bin`, `sbin`, `lib`, Python environments, the daemon's own code in
// `var/lib/daemon`, the access list in `auth`, the process numbers in `run`, the `var/db` and
// `var/active-watch` folders, every plugin's folder in `usr/local/plugins` (a link there takes the
// place of a plugin's file, or of its manifest, which names what root starts), and the folders
// above them. One that opens on the Klipper or Moonraker config folder is read as the Klipper user.
// Any other name (a plugin setting, `$PLUGIN_VENV`) or a `$` past the first step is filled in only
// on the printer, so the store counts it as read by root and the printer judges the filled-in path.
// The Python half (`bespok3d_contract.root_runs`) holds the same rule, and
// `vectors/runas/root-runs.json` holds both halves to it.
import { isJsonRecord, type JsonRecord } from './json-record.js'
import { mayRunAsRoot } from './runas.js'

const INIT_D_FOLDER = 'init.d'
const ROOT_READ_CLASSES = new Set(['system-bin', 'kernel-module', 'web-location'])
const PARENT_FOLDER = '..'
const LAYOUT_NAME_SIGN = '$'
const ROOT_READ_FOLDERS = ['etc', 'usr', 'bin', 'sbin', 'lib', 'lib64', 'boot', 'root', 'var/spool/cron'].map(
  (folder) => folder.split('/'),
)
const LAYOUT_ROOT_NAME = '$BESPOK3D'
const KLIPPER_USER_LAYOUT_NAMES = new Set(['$BESPOK3D_KLIPPER', '$BESPOK3D_MOONRAKER'])
const LAYOUT_ROOT_FOLDERS = [
  'bin',
  'sbin',
  'etc',
  'lib',
  'venv',
  'venv-plugins',
  'var/lib/daemon',
  'auth',
  'run',
  'var/db',
  'var/active-watch',
  'usr/local/plugins',
].map((folder) => [LAYOUT_ROOT_NAME, ...folder.split('/')])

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

function startsWith(segments: readonly string[], prefix: readonly string[]): boolean {
  return prefix.every((segment, index) => segments[index] === segment)
}

function holds(folder: readonly string[], target: readonly string[]): boolean {
  return startsWith(target, folder) || startsWith(folder, target)
}

function readByRootWhereverItLands(target: string, segments: readonly string[]): boolean {
  const opensOnLayoutName = target.startsWith(LAYOUT_NAME_SIGN)
  const laterSteps = opensOnLayoutName ? segments.slice(1) : segments
  return (
    !(opensOnLayoutName || target.startsWith('/')) ||
    segments.includes(PARENT_FOLDER) ||
    segments.includes(INIT_D_FOLDER) ||
    laterSteps.some((step) => step.includes(LAYOUT_NAME_SIGN))
  )
}

function isReadByRootFrom(layoutName: string, segments: readonly string[]): boolean {
  if (layoutName === LAYOUT_ROOT_NAME) return LAYOUT_ROOT_FOLDERS.some((folder) => holds(folder, segments))
  return !KLIPPER_USER_LAYOUT_NAMES.has(layoutName)
}

function isReadByRoot(target: string): boolean {
  const segments = target.split('/').filter((segment) => segment !== '' && segment !== '.')
  if (readByRootWhereverItLands(target, segments)) return true
  if (target.startsWith(LAYOUT_NAME_SIGN)) return isReadByRootFrom(segments[0] ?? '', segments)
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
    mayRunAsRoot(Array.isArray(install.service) ? install.service : []) ||
    holdsSomething(install.kmodule) ||
    holdsSomething(install.start) ||
    holdsSomething(plugin.stop) ||
    linksWhereRootReads(recordsIn(install.symlinks)) ||
    placesWhatRootReads(recordsIn(install.place))
  )
}
