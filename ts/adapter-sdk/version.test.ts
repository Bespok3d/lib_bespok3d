// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { ADAPTER_SDK_VERSION, isAdapterSdkSupported } from './version.js'

describe('isAdapterSdkSupported', () => {
  it('accepts every version up to the current one', () => {
    expect(isAdapterSdkSupported(1)).toBe(true)
    expect(isAdapterSdkSupported(ADAPTER_SDK_VERSION)).toBe(true)
  })

  it('refuses a newer version than this build speaks', () => {
    expect(isAdapterSdkSupported(ADAPTER_SDK_VERSION + 1)).toBe(false)
  })

  it('refuses anything that is not a positive whole version', () => {
    expect(isAdapterSdkSupported(0)).toBe(false)
    expect(isAdapterSdkSupported(1.5)).toBe(false)
    expect(isAdapterSdkSupported('1')).toBe(false)
    expect(isAdapterSdkSupported(undefined)).toBe(false)
  })
})
