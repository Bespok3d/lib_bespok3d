// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import type {
  CapabilitiesResult,
  DaemonStatusResult,
  FileHashesResult,
  InstallLog,
  KeyRecord,
  PluginConfigResult,
  RecoverResult,
  RestoreFilesResult,
} from './index.js'

// @bespok3d/contract is a pure-type package: there is no runtime surface to unit-test. These cases
// pin the exported shapes at compile time (a removed or renamed field fails tsc on the `satisfies`)
// and give the package a runnable vitest so its own hygiene gate has something green to assert.

describe('@bespok3d/contract shapes are constructible', () => {
  it('builds a CapabilitiesResult', () => {
    const caps = {
      adapter: 'snapmaker-u1',
      hardware: [],
      installed: {},
      firmware_version: 'unknown',
      arch: 'aarch64',
      board_class: 'standard',
      kernel: { release: '0.0.0-test', vermagic: '0.0.0-test SMP preempt mod_unload aarch64' },
      klipper_version: 'unknown',
      jinni_version: 'unknown',
      capability_flags: [],
      interface_extras: [],
      preferred_registries: [],
      endpoints: [{ label: 'Spoolman', url: 'http://{host}:7912' }],
    } satisfies CapabilitiesResult
    expect(caps.endpoints[0].label).toBe('Spoolman')
  })

  it('builds a CapabilitiesResult carrying the fingerprint maps', () => {
    const caps = {
      adapter: 'snapmaker-u1',
      hardware: [],
      installed: { spoolman: '1.0.0' },
      installed_fingerprints: { spoolman: 'ab'.repeat(32) },
      machinery_fingerprints: { 'bespok3d-daemon': 'cd'.repeat(32) },
      firmware_version: 'unknown',
      arch: 'aarch64',
      board_class: 'standard',
      kernel: { release: '0.0.0-test', vermagic: '0.0.0-test SMP preempt mod_unload aarch64' },
      klipper_version: 'unknown',
      jinni_version: 'unknown',
      capability_flags: [],
      interface_extras: [],
      preferred_registries: [],
      endpoints: [],
    } satisfies CapabilitiesResult
    expect(caps.installed_fingerprints.spoolman).toHaveLength(64)
    expect(caps.machinery_fingerprints['bespok3d-daemon']).toHaveLength(64)
  })

  it('builds an InstallLog and a RecoverResult', () => {
    const log = {
      pluginId: 'spoolman',
      timestamp: 0,
      ok: true,
      phases: [{ id: 'extract', label: 'Extract', ok: true, items: [] }],
    } satisfies InstallLog
    const recover = { ok: true, results: [] } satisfies RecoverResult
    expect(log.phases[0].id).toBe('extract')
    expect(recover.ok).toBe(true)
  })

  it('builds a DaemonStatusResult and a PluginConfigResult', () => {
    const bareStatus: DaemonStatusResult = { ok: true, version: '0.12.11-dev' }
    const identifiedStatus = {
      ok: true,
      version: '0.12.12-dev',
      printer_uuid: '11111111-2222-3333-4444-555555555555',
    } satisfies DaemonStatusResult
    const config = { vars: { SPOOLMAN_SERVER: '192.0.2.10:8000' } } satisfies PluginConfigResult
    expect(bareStatus.printer_uuid).toBeUndefined()
    expect(identifiedStatus.printer_uuid).toContain('-')
    expect(config.vars.SPOOLMAN_SERVER).toBe('192.0.2.10:8000')
  })

  it('builds a FileHashesResult and a RestoreFilesResult', () => {
    const hashes = { files: { 'files/spoolman.cfg': 'ab'.repeat(32), 'files/gone.cfg': null } } satisfies FileHashesResult
    const restored = { restored: ['files/spoolman.cfg'] } satisfies RestoreFilesResult
    expect(hashes.files['files/spoolman.cfg']).toHaveLength(64)
    expect(restored.restored).toEqual(['files/spoolman.cfg'])
  })

  it('builds a KeyRecord', () => {
    const key = {
      id: 'k1',
      label: 'release',
      isDefault: false,
      assignments: [{ purpose: 'packages', entityId: 'spoolman' }],
      type: 'rsa',
      fingerprint: 'ABCD',
      fingerprintShort: 'CD',
      publicKey: '-----',
      addedAt: '2026-01-01',
    } satisfies KeyRecord
    expect(key.assignments[0].purpose).toBe('packages')
  })
})
