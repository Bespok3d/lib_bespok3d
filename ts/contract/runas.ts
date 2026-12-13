// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Who a plugin's service runs as on the printer. A manifest service names a CLASS in `runas`, never a
// real user: each printer's jinni maps the class to a user that exists there, and a printer that has
// no user for a class refuses the plugin before anything is placed. A service with no `runas` runs as
// root, so a plugin written before the field existed keeps working. The Python half
// (`bespok3d_contract.runas`) holds the same list and rules, and the shared vectors in `vectors/runas/`
// hold both halves to them.
import { isJsonRecord } from './json-record.js'

export const RUNAS_CLASSES = ['root', 'klipper', 'default', 'web', 'service', 'unprivileged', 'guest', 'nobody'] as const

export type RunasClass = (typeof RUNAS_CLASSES)[number]

export const ROOT_RUNAS_CLASS: RunasClass = 'root'

export const RUNAS_WHEN_UNDECLARED: RunasClass = ROOT_RUNAS_CLASS

export interface DeclaredService {
  readonly runas?: unknown
}

// What a service declared, with the undeclared default filled in. Not checked: a value that names no
// class comes back as written, for `unknownRunasDeclarations` to report.
export function declaredRunas(service: DeclaredService): unknown {
  return service.runas ?? RUNAS_WHEN_UNDECLARED
}

export function isRunasClass(declared: unknown): declared is RunasClass {
  return RUNAS_CLASSES.some((runasClass) => runasClass === declared)
}

// What each declared service runs as, in order, with the undeclared default filled in.
function declaredRunasValues(services: readonly unknown[]): unknown[] {
  return services.filter(isJsonRecord).map(declaredRunas)
}

// Every `runas` value among the services that names no class, in order, as written.
export function unknownRunasDeclarations(services: readonly unknown[]): unknown[] {
  return declaredRunasValues(services).filter((declared) => !isRunasClass(declared))
}

// True when at least one service asks for the root class. It reads the manifest only, and it holds
// only once `unknownRunasDeclarations` found nothing. A printer whose Klipper user is root runs a
// `klipper` service as root too: `mayRunAsRoot` counts that.
export function declaresRoot(services: readonly unknown[]): boolean {
  return declaredRunasValues(services).includes(ROOT_RUNAS_CLASS)
}

// Root, and the classes a Klipper printer maps to the user that runs Klipper: `klipper`, and `default`,
// which it maps to the same user. That user is root on some printers.
const MAYBE_ROOT_RUNAS_CLASSES = new Set<unknown>([ROOT_RUNAS_CLASS, 'klipper', 'default'])

// True when at least one service may run as root on some printer: the permission the store shows
// before install. A listing is read before anyone knows which printer the plugin lands on, so a
// service of a class a printer may map to root counts.
export function mayRunAsRoot(services: readonly unknown[]): boolean {
  return declaredRunasValues(services).some((declared) => MAYBE_ROOT_RUNAS_CLASSES.has(declared))
}

// The classes this plugin's services run as, each once, in the order first declared, with the
// undeclared default filled in. A value that names no class is left out: `unknownRunasDeclarations`
// reports it, and the builder refuses such a plugin before it stamps this list on the catalog entry,
// so a printer can be weighed against a plugin before the package is downloaded.
export function declaredRunasClasses(services: readonly unknown[]): RunasClass[] {
  return [...new Set(declaredRunasValues(services).filter(isRunasClass))]
}

// A printer's jinni advertises one capability flag per class it maps to a user there. The daemon
// builds the same flag to refuse a plugin at install.
export const RUNAS_FLAG_PREFIX = 'runas:'

export function runasFlag(runasClass: string): string {
  return `${RUNAS_FLAG_PREFIX}${runasClass}`
}

function printerMapsRunas(runasClass: string, printerFlags: readonly string[]): boolean {
  return runasClass === ROOT_RUNAS_CLASS || printerFlags.includes(runasFlag(runasClass))
}

// The classes, as `declaredRunasClasses` lists them, that a printer with these capability flags
// cannot run a service as, each once. Root runs on every printer and needs no flag.
export function unmappedRunasClasses(runasClasses: readonly string[], printerFlags: readonly string[]): string[] {
  const unmapped = runasClasses.filter((runasClass) => !printerMapsRunas(runasClass, printerFlags))

  return [...new Set(unmapped)]
}
