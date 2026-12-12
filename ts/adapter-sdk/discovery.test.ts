// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { adapterDiscoveryOf, bestAdapterMatch, matchedAdapterId } from './discovery.js'
import type { DiscoverableAdapter, DiscoveredDevice } from './discovery.js'

const SNAPMAKER_U1: DiscoverableAdapter = { id: 'snapmaker-u1', discovery: [{ vendor: 'snapmaker' }, { model: 'snapmaker' }] }
const VORON_24: DiscoverableAdapter = { id: 'voron-24', discovery: [{ model: 'voron 2.4' }, { host: 'voron2.4' }] }
const ANY_MOONRAKER: DiscoverableAdapter = { id: 'klipper-generic', discovery: [{ service: '_moonraker._tcp' }] }

function device(fields: Partial<DiscoveredDevice>): DiscoveredDevice {
  return { vendor: 'Unknown', model: 'Network device', host: 'printer', services: ['_http._tcp'], ...fields }
}

describe('adapterDiscoveryOf', () => {
  it('reads a manifest without discovery as recognizing no device', () => {
    expect(adapterDiscoveryOf(undefined)).toEqual([])
  })

  it('keeps the rules as written', () => {
    const rules = [{ vendor: 'snapmaker' }, { model: 'voron', host: 'v2.4' }]

    expect(adapterDiscoveryOf(rules)).toEqual(rules)
  })

  it.each([
    ['a list that is not a list', { vendor: 'snapmaker' }],
    ['a rule that is not an object', ['snapmaker']],
    ['a rule that is a list', [['snapmaker']]],
    ['a field the app does not read', [{ mdns: '_moonraker._tcp' }]],
    ['the device list name instead of the rule field', [{ services: '_moonraker._tcp' }]],
    ['a pattern that is not text', [{ model: 4 }]],
    ['an empty pattern', [{ model: '' }]],
    ['a rule naming no field, which would claim every device', [{}]],
  ])('refuses %s', (_case, raw) => {
    expect(adapterDiscoveryOf(raw)).toBeNull()
  })
})

describe('matchedAdapterId', () => {
  it('offers the U1 adapter for a U1 the scan found', () => {
    const scannedU1 = device({ model: 'Snapmaker U1', host: 'U1-ABC123', services: ['_moonraker._tcp'] })

    expect(matchedAdapterId([ANY_MOONRAKER, VORON_24, SNAPMAKER_U1], scannedU1)).toBe('snapmaker-u1')
  })

  it('matches ignoring case', () => {
    expect(matchedAdapterId([SNAPMAKER_U1], device({ vendor: 'SNAPMAKER' }))).toBe('snapmaker-u1')
  })

  it('matches a rule by any of its fields, the host included', () => {
    expect(matchedAdapterId([SNAPMAKER_U1, VORON_24], device({ host: 'voron2.4-garage' }))).toBe('voron-24')
  })

  it('matches only when every field a rule names matches', () => {
    const twoFieldAdapter: DiscoverableAdapter = { id: 'acme-moonraker', discovery: [{ vendor: 'acme', service: '_moonraker' }] }

    expect(matchedAdapterId([twoFieldAdapter], device({ vendor: 'Acme', services: ['_http._tcp'] }))).toBeUndefined()
    expect(matchedAdapterId([twoFieldAdapter], device({ vendor: 'Acme', services: ['_moonraker._tcp'] }))).toBe('acme-moonraker')
  })

  it('prefers the rule naming more fields over a generic one', () => {
    const acmeOnMoonraker: DiscoverableAdapter = { id: 'acme', discovery: [{ vendor: 'acme', service: '_moonraker' }] }

    expect(matchedAdapterId([ANY_MOONRAKER, acmeOnMoonraker], device({ vendor: 'Acme', services: ['_moonraker._tcp'] }))).toBe('acme')
  })

  it('prefers a rule naming the printer over a rule naming only the service', () => {
    const scannedU1 = device({ model: 'Snapmaker U1', services: ['_moonraker._tcp'] })

    expect(matchedAdapterId([ANY_MOONRAKER, SNAPMAKER_U1], scannedU1)).toBe('snapmaker-u1')
  })

  it('gives a tie to the adapter listed first', () => {
    const otherSnapmaker: DiscoverableAdapter = { id: 'snapmaker-other', discovery: [{ model: 'snapmaker' }] }
    const scannedU1 = device({ model: 'Snapmaker U1' })

    expect(matchedAdapterId([otherSnapmaker, SNAPMAKER_U1], scannedU1)).toBe('snapmaker-other')
    expect(matchedAdapterId([SNAPMAKER_U1, otherSnapmaker], scannedU1)).toBe('snapmaker-u1')
  })

  // The word is plain text: a dot is a dot, and a pattern-looking word matches only itself.
  it('matches the word as written, never as a pattern', () => {
    expect(matchedAdapterId([VORON_24], device({ model: 'Voron 2x4' }))).toBeUndefined()
    expect(matchedAdapterId([{ id: 'odd', discovery: [{ model: 'x(1+)+' }] }], device({ model: 'Acme X(1+)+ Pro' }))).toBe('odd')
  })

  it('matches a service rule against any service the device announced', () => {
    const webPageFirst = device({ services: ['_http._tcp', '_moonraker._tcp'] })

    expect(matchedAdapterId([ANY_MOONRAKER], webPageFirst)).toBe('klipper-generic')
    expect(matchedAdapterId([ANY_MOONRAKER], device({ services: ['_http._tcp', '_Moonraker._TCP'] }))).toBe('klipper-generic')
  })

  it('names no adapter when none recognizes the device', () => {
    expect(matchedAdapterId([SNAPMAKER_U1, VORON_24], device({ model: 'Prusa MK4' }))).toBeUndefined()
    expect(matchedAdapterId([], device({}))).toBeUndefined()
  })
})

describe('bestAdapterMatch', () => {
  it('says the device is surely a printer when a rule names the printer', () => {
    expect(bestAdapterMatch([SNAPMAKER_U1], device({ model: 'Snapmaker U1' }))).toEqual({ adapterId: 'snapmaker-u1', namesThePrinter: true })
  })

  it('says only the software matched when the rule names just a service', () => {
    const moonrakerBox = device({ services: ['_moonraker._tcp'] })

    expect(bestAdapterMatch([ANY_MOONRAKER], moonrakerBox)).toEqual({ adapterId: 'klipper-generic', namesThePrinter: false })
  })

  it('says the device is surely a printer when a rule names the printer and its service', () => {
    const acmeOnMoonraker: DiscoverableAdapter = { id: 'acme', discovery: [{ vendor: 'acme', service: '_moonraker' }] }
    const scannedAcme = device({ vendor: 'Acme', services: ['_moonraker._tcp'] })

    expect(bestAdapterMatch([acmeOnMoonraker], scannedAcme)).toEqual({ adapterId: 'acme', namesThePrinter: true })
  })

  it('says the device is surely a printer when a rule names its host', () => {
    expect(bestAdapterMatch([VORON_24], device({ host: 'voron2.4-garage' }))).toEqual({ adapterId: 'voron-24', namesThePrinter: true })
  })

  it('says only the software matched when a printer rule of the same adapter did not match', () => {
    const acme: DiscoverableAdapter = { id: 'acme', discovery: [{ model: 'acme' }, { service: '_moonraker' }] }
    const moonrakerBox = device({ services: ['_moonraker._tcp'] })

    expect(bestAdapterMatch([acme], moonrakerBox)).toEqual({ adapterId: 'acme', namesThePrinter: false })
  })

  it('takes the verdict from the winning adapter', () => {
    const moonrakerBox = device({ services: ['_moonraker._tcp'] })
    const scannedU1 = device({ model: 'Snapmaker U1', services: ['_moonraker._tcp'] })

    expect(bestAdapterMatch([ANY_MOONRAKER, SNAPMAKER_U1], scannedU1)).toEqual({ adapterId: 'snapmaker-u1', namesThePrinter: true })
    expect(bestAdapterMatch([SNAPMAKER_U1, ANY_MOONRAKER], moonrakerBox)).toEqual({ adapterId: 'klipper-generic', namesThePrinter: false })
  })

  it('finds no match when no adapter recognizes the device', () => {
    expect(bestAdapterMatch([SNAPMAKER_U1], device({}))).toBeUndefined()
    expect(bestAdapterMatch([ANY_MOONRAKER], device({ services: [] }))).toBeUndefined()
  })
})
