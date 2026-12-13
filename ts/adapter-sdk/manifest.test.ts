// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { checkAdapterManifest } from './manifest.js'
import { adapterMetadataOf } from './metadata.js'
import { adapterDescriptionKey, adapterManifestFixture } from './metadata.test.helpers.js'
import { ADAPTER_SDK_VERSION } from './version.js'

describe('checkAdapterManifest', () => {
  it('passes a complete adapter manifest and hands back what it read', () => {
    expect(checkAdapterManifest(adapterManifestFixture())).toEqual({
      checked: { client: 'files/client.js', sdkVersion: 1, metadata: adapterMetadataOf(adapterDescriptionKey()), discovery: [] },
    })
  })

  it('hands back the discovery rules the manifest carries', () => {
    const discovery = [{ vendor: 'acme' }, { model: 'acme', service: '_moonraker._tcp' }]

    expect(checkAdapterManifest({ ...adapterManifestFixture(), discovery })).toMatchObject({ checked: { discovery } })
  })

  it.each([
    ['a manifest that is not an object', 'acme', 'unreadable_manifest', {}, 'has an unreadable manifest'],
    ['a plugin manifest', { kind: 'plugin' }, 'not_an_adapter', {}, 'package is not an adapter'],
    ['no client', { client: undefined }, 'no_client', {}, 'names no client bundle in its files'],
    ['a client outside the package files', { client: 'client.js' }, 'no_client', {}, 'names no client bundle in its files'],
    [
      'an SDK this build does not speak',
      { sdk_version: ADAPTER_SDK_VERSION + 1 },
      'unsupported_sdk',
      { sdk: String(ADAPTER_SDK_VERSION + 1) },
      `needs adapter SDK ${ADAPTER_SDK_VERSION + 1}, which this app cannot serve`,
    ],
    ['no SDK version', { sdk_version: undefined }, 'unreadable_sdk', {}, 'has no readable adapter SDK version'],
    ['an SDK version written as text', { sdk_version: '1' }, 'unreadable_sdk', {}, 'has no readable adapter SDK version'],
    ['an SDK version that is not a whole number', { sdk_version: 1.5 }, 'unreadable_sdk', {}, 'has no readable adapter SDK version'],
    ['no adapter description', { adapter: undefined }, 'no_description', {}, 'carries no readable adapter description'],
    ['a discovery list that is not a list', { discovery: { vendor: 'acme' } }, 'unreadable_discovery', {}, 'has an unreadable discovery list'],
    ['a discovery rule on a field the app does not read', { discovery: [{ mdns: '_acme._tcp' }] }, 'unreadable_discovery', {}, 'has an unreadable discovery list'],
    ['a discovery rule naming no field', { discovery: [{}] }, 'unreadable_discovery', {}, 'has an unreadable discovery list'],
  ])('refuses %s', (_case, override, code, params, problem) => {
    const manifest = typeof override === 'string' ? override : { ...adapterManifestFixture(), ...override }

    expect(checkAdapterManifest(manifest)).toEqual({ code, params, problem })
  })

  it('refuses a job step the client does not serve, naming the step', () => {
    const adapter = { ...adapterDescriptionKey(), enroll_steps: ['preflight', 'flash-firmware'] }

    expect(checkAdapterManifest({ ...adapterManifestFixture(), adapter })).toEqual({
      code: 'unserved_step',
      params: { step: 'flash-firmware' },
      problem: 'names a step flash-firmware its client does not serve',
    })
  })
})
