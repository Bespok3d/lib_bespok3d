// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The app<->daemon response contract: the shapes the daemon returns over HTTP, declared once and
// collected here in @bespok3d/contract (the SDK's shared layer, ADR-0038). The daemon mirrors these
// as FastAPI Pydantic models (daemon api/schemas/*.py); a golden-fixture round-trip test pins the two
// halves so a field added on one side without the other fails a test rather than drifting silently
// (the fixture fixtures/daemon-contract.json, checked here by contract/daemon-fixture.test.ts and by the
// daemon-side test_contract_fixture.py).
//
// NAMING NOTE (deferred reconciliation): the daemon wire is snake_case Pydantic; some shapes here are
// the app's post-parse projection (camelCase, e.g. InstallLog.pluginId, built by client.ts toInstallLog)
// while others mirror the wire snake_case verbatim (CapabilitiesResult.firmware_version). The two
// conventions are not yet unified; the consistent target is decided once the whole contract lives here.
//
// Types only, no runtime deps, so the import is erased from every bundle (use import type at call sites).

// One browser-openable endpoint a managed printer exposes (a plugin's web UI, the camera stream): a
// human label and the resolved URL. Shared by the live capabilities read and the persisted record.
export interface Endpoint {
  label: string
  url: string
}

// GET /status: liveness, version, and (daemon >= 0.12.12-dev) the stable printer identity, minted
// once at first startup and persisted in the data root. Optional AND nullable on purpose: an older
// daemon omits the key entirely, a daemon without a persistent data root reports null.
export interface DaemonStatusResult {
  ok: boolean
  version: string
  printer_uuid?: string | null
}

// GET /plugins/{id}/config (daemon >= 0.12.12-dev): the user variables persisted next to the plugin
// at install/reconfigure time. Empty for a plugin that took none; the route 404s on an unknown id.
export interface PluginConfigResult {
  vars: Record<string, string>
  // (daemon >= 0.16.0) The names of the settings the installed version declares, from its manifest:
  // its config field keys and every requires.variables name, optional ones too. A setting the
  // catalog offers that is not in here is one a newer version added. Optional AND nullable on
  // purpose: an older daemon omits the key, and a daemon that cannot read the installed manifest
  // reports null.
  declared_settings?: string[] | null
}

// GET /plugins/{id}/file-hashes (daemon >= 0.15.0): the sha256 (hex) of each file the installed
// manifest lists as kept on disk exactly as packed, by its path inside the plugin dir. A doc/ entry
// and a file a template renders over are never listed. A kept file that is missing, unreadable, or
// not the plugin's own regular file is null. The error answers are in the daemon's OpenAPI
// description of the route.
export interface FileHashesResult {
  files: Record<string, string | null>
}

// POST /plugins/{id}/restore-files (daemon >= 0.15.0): the paths written back from the zip sent as
// the multipart field `file`, sorted. The error answers are in the daemon's OpenAPI description of
// the route.
export interface RestoreFilesResult {
  restored: string[]
}

// The running kernel's identity, read from a loaded module via modinfo: the ground truth a
// kernel-module plugin builds a .ko against. Both fields default to 'unknown' on a box reporting none.
export interface KernelInfo {
  release: string
  vermagic: string
}

export interface CapabilitiesResult {
  adapter: string
  hardware: string[]
  installed: Record<string, string>
  deactivated?: string[]
  // Installed plugins still holding the manifest signature their package shipped. Presence on disk
  // ONLY: the daemon does not verify signatures, so this never says a plugin is trusted, only that the
  // evidence for a later verification survived the install. Optional: a daemon older than 0.12.19-dev
  // omits it entirely, which is not the same claim as an empty list.
  stored_signatures?: string[]
  // The fingerprint (sha256 hex) each installed plugin's package carried, by plugin id, and the same
  // for the daemon and jinni by package name. A same-version rebuild differs only here. Optional: an
  // older daemon omits both maps, and a package packed before fingerprints existed is left out.
  installed_fingerprints?: Record<string, string>
  machinery_fingerprints?: Record<string, string>
  firmware_version: string
  // arch (aarch64, ...) and board_class (standard | constrained | unknown) are the device facts the
  // variant engine selects native artifacts on; the daemon always emits them (defaulting to unknown).
  arch: string
  board_class: string
  // The running kernel release + version magic (modinfo ground truth), the finer variant dimension a
  // .ko selects on and the reference the load-failure classifier compares a stale module against.
  kernel: KernelInfo
  klipper_version: string
  jinni_version: string
  // The oldest jinni this daemon will drive: the daemon's half of the two compatibility floors, and
  // the only one the app cannot read from a manifest. Optional because a daemon older than 0.12.24-dev
  // declares no floor at all, which is silence and not a demand for version zero.
  min_jinni_version?: string
  capability_flags: string[]
  interface_extras: string[]
  preferred_registries: string[]
  endpoints: Endpoint[]
}

export interface InstallLogItem {
  label: string
  ok: boolean
  output: string
}

export interface InstallLogPhase {
  id: string
  label: string
  ok: boolean
  items: InstallLogItem[]
}

export interface InstallLog {
  pluginId: string
  timestamp: number
  ok: boolean
  phases: InstallLogPhase[]
}

export interface PluginRecoveryResult {
  pluginId: string
  ok: boolean
  skipped: boolean
  reason: string
  log: InstallLogPhase[]
  autoDeactivated?: string
  fixDetail?: string
  // The plugin's own files that no longer hold the bytes it shipped, because another installed
  // plugin edits them on the printer. Recovery reports them and leaves the plugin running.
  changedFiles?: string[]
}

export interface RecoverResult {
  ok: boolean
  results: PluginRecoveryResult[]
}
