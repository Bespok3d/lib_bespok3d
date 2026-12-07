// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import type { AdapterStepContext } from './api.js'
import { parseStepPatch, pickStepContext } from './context.js'

describe('pickStepContext', () => {
  it('copies only the step fields and never an extra secret', () => {
    const appContext = {
      printerId: 'printer-1',
      ip: '192.0.2.10',
      runtimeUser: 'lava',
      daemonToken: 'token',
      overlayWasActive: false,
      credentials: { user: 'root', password: 'secret' },
      onProgress: () => undefined,
    } as AdapterStepContext

    expect(pickStepContext(appContext)).toEqual({
      printerId: 'printer-1',
      ip: '192.0.2.10',
      runtimeUser: 'lava',
      daemonToken: 'token',
      overlayWasActive: false,
    })
  })

  it('drops a field whose value has the wrong type', () => {
    const appContext = { printerId: 'printer-1', ip: '192.0.2.10', runtimeUser: 'lava', daemonCert: 42 }

    expect(pickStepContext(appContext as unknown as AdapterStepContext)).not.toHaveProperty('daemonCert')
  })
})

describe('parseStepPatch', () => {
  it('accepts the patchable fields with their types', () => {
    expect(parseStepPatch({ daemonCert: 'cert', overlayWasActive: true })).toEqual({ daemonCert: 'cert', overlayWasActive: true })
  })

  it('treats a missing patch as an empty one', () => {
    expect(parseStepPatch(undefined)).toEqual({})
    expect(parseStepPatch(null)).toEqual({})
  })

  it('drops a patchable field the step left undefined', () => {
    expect(parseStepPatch({ daemonCert: undefined, overlayWasActive: true })).toStrictEqual({ overlayWasActive: true })
  })

  it('refuses the whole patch when any field is unknown', () => {
    expect(parseStepPatch({ daemonCert: 'cert', ip: '192.0.2.99' })).toBeNull()
    expect(parseStepPatch({ ip: undefined })).toBeNull()
  })

  it('refuses any other field, a wrong type or a non-object', () => {
    expect(parseStepPatch({ ip: '192.0.2.99' })).toBeNull()
    expect(parseStepPatch({ toString: 'x' })).toBeNull()
    expect(parseStepPatch({ overlayWasActive: 'yes' })).toBeNull()
    expect(parseStepPatch(['daemonCert'])).toBeNull()
    expect(parseStepPatch('patch')).toBeNull()
  })
})
