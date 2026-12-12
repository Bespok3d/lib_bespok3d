// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import fixture from '../fixtures/daemon-contract.json'
import type {
  CapabilitiesResult,
  DaemonStatusResult,
  Endpoint,
  FileHashesResult,
  InstallLogItem,
  InstallLogPhase,
  PluginConfigResult,
  RestoreFilesResult,
} from './index.js'

// The app<->daemon JSON contract, pinned in one place: fixtures/daemon-contract.json, shipped in this
// package as `@bespok3d/contract/fixtures/daemon-contract.json`. The daemon's own test rebuilds it
// from its Pydantic models and fails when they differ; this test fails when the wire types here stop
// accepting it. `satisfies` on imported JSON checks the fields the types require, not extra ones, so
// a new or renamed optional field is caught on the daemon side only.

// Compile-time pin: each wire section must satisfy its contract interface.
const capabilities = fixture.capabilities satisfies CapabilitiesResult
const installLog = fixture.install.log satisfies InstallLogPhase[]
const reconfigureLog = fixture.reconfigure.log satisfies InstallLogPhase[]
const recoveryLog = fixture.recover.results[0].log satisfies InstallLogPhase[]
const endpoints = fixture.capabilities.endpoints satisfies Endpoint[]
const firstItem = fixture.install.log[0].items[0] satisfies InstallLogItem
const daemonStatus = fixture.status satisfies DaemonStatusResult
const pluginConfig = fixture.plugin_config satisfies PluginConfigResult
const fileHashes = fixture.file_hashes satisfies FileHashesResult
const restoredFiles = fixture.restore_files satisfies RestoreFilesResult

describe('app<->daemon contract fixture', () => {
  it('carries the wire shapes the app parses raw', () => {
    expect(endpoints[0]).toEqual({ label: 'Spoolman', url: 'http://{host}:7912' })
    expect(firstItem).toMatchObject({ label: expect.any(String), ok: expect.any(Boolean) })
    expect(installLog[0]).toMatchObject({ id: expect.any(String), items: expect.any(Array) })
    expect(reconfigureLog).toEqual(installLog)
    expect(recoveryLog).toEqual(installLog)
    expect(capabilities.adapter).toBe('snapmaker-u1')
    expect(daemonStatus).toMatchObject({ ok: true, printer_uuid: expect.any(String) })
    expect(pluginConfig.vars).toMatchObject({ SPOOLMAN_SERVER: expect.any(String) })
    expect(pluginConfig.declared_settings).toEqual(['SPOOLMAN_SERVER'])
    expect(fileHashes.files).toMatchObject({ 'files/gone.cfg': null })
    expect(restoredFiles.restored).toEqual(['files/spoolman.cfg'])
  })
})
