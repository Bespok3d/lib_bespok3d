// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { adapterDiscoveryOf, bestAdapterMatch, matchedAdapterId } from './discovery.js'
import type { DiscoverableAdapter, DiscoveredDevice } from './discovery.js'

const SNAPMAKER_U1: DiscoverableAdapter = { id: 'snapmaker-u1', discovery: [{ vendor: 'snapmaker' }, { model: 'snapmaker' }] }
const VORON_24: DiscoverableAdapter = { id: 'voron-24', discovery: [{ model: 'voron 2.4' }, { host: 'voron2.4' }] }
const ANY_MOONRAKER: DiscoverableAdapter = { id: 'klipper-generic', discovery: [{ service: '_moonraker._tcp' }] }
const ENDER_BY_MODEL: DiscoverableAdapter = { id: 'ender', discovery: [{ model: 'ender' }] }
const CREALITY_IN_CHINESE: DiscoverableAdapter = { id: 'creality', discovery: [{ vendor: '\u521B\u60F3' }] }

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
    ['a word of separators only, which would claim every host name', [{ host: '.' }]],
    ['a word of invisible letters only, which would claim every host name', [{ host: '\u3164.' }]],
    ['a word opening on a combining mark, which would match nothing', [{ model: '\u0301ender' }]],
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

  it('matches whole words only, never a word hidden inside a longer one', () => {
    const ender: DiscoverableAdapter = { id: 'ender', discovery: [{ model: 'ender' }, { host: 'ender' }] }

    expect(matchedAdapterId([ender], device({ model: 'WiFi Extender' }))).toBeUndefined()
    expect(matchedAdapterId([ender], device({ host: 'extender.local' }))).toBeUndefined()
    expect(matchedAdapterId([ender], device({ model: 'Enderman lamp' }))).toBeUndefined()
    expect(matchedAdapterId([ender], device({ model: 'Ender 3 V3' }))).toBe('ender')
    expect(matchedAdapterId([ender], device({ host: 'extender-ender.local' }))).toBe('ender')
    expect(matchedAdapterId([ender], device({ host: 'my_ender' }))).toBe('ender')
  })

  it('keeps letters and digits in a row in one word', () => {
    const bambuA1: DiscoverableAdapter = { id: 'a1', discovery: [{ host: 'a1' }] }

    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: 'Ender3' }))).toBeUndefined()
    expect(matchedAdapterId([bambuA1], device({ host: 'tasmota-3a1f2b.local' }))).toBeUndefined()
    expect(matchedAdapterId([VORON_24], device({ model: 'Voron 2.45' }))).toBeUndefined()
    expect(matchedAdapterId([VORON_24], device({ model: 'Voron 2.4r2' }))).toBeUndefined()
    expect(matchedAdapterId([{ id: 'voron-24r2', discovery: [{ model: 'voron 2.4r2' }] }], device({ model: 'Voron 2.4R2' }))).toBe('voron-24r2')
    expect(matchedAdapterId([{ id: 'voron', discovery: [{ model: 'voron' }] }], device({ model: 'Voron\u2161' }))).toBeUndefined()
    expect(matchedAdapterId([{ id: 'ender3', discovery: [{ model: 'ender3' }] }], device({ model: 'Ender3 V2' }))).toBe('ender3')
    expect(matchedAdapterId([{ id: 'ender-ru', discovery: [{ model: '\u044D\u043D\u0434\u0435\u0440' }] }], device({ model: '\u042D\u043D\u0434\u0435\u04403' }))).toBeUndefined()
    expect(matchedAdapterId([CREALITY_IN_CHINESE], device({ vendor: '\u521B\u60F33' }))).toBeUndefined()
  })

  it('takes Latin meeting another script as a word edge, and a run of another script as one word', () => {
    expect(matchedAdapterId([CREALITY_IN_CHINESE], device({ vendor: '\u521B\u60F3\u4E09\u7EF4' }))).toBeUndefined()
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: '\u521B\u60F3Ender-3' }))).toBe('ender')
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: '3D\u30D7\u30EA\u30F3\u30BF\u30FCEnder-3' }))).toBe('ender')
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: '\u0E1E\u0E34\u0E21\u0E1E\u0E4CEnder-3' }))).toBe('ender')
    expect(matchedAdapterId([CREALITY_IN_CHINESE], device({ vendor: '\u521B\u60F33D' }))).toBe('creality')
    expect(matchedAdapterId([{ id: 'a1', discovery: [{ model: 'a1' }] }], device({ model: '\u62D3\u7AF9A1\u6253\u5370\u673A' }))).toBe('a1')
    expect(matchedAdapterId([{ id: 'printer', discovery: [{ model: '\u6253\u5370\u673A' }] }], device({ model: '\u62D3\u7AF9A1\u6253\u5370\u673A' }))).toBe('printer')
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: 'Ender3\u6253\u5370\u673A' }))).toBeUndefined()
    expect(matchedAdapterId([{ id: 'a1', discovery: [{ model: 'a1' }] }], device({ model: 'A12\u6253\u5370\u673A' }))).toBeUndefined()
  })

  it('keeps accented and astral letters inside the word they belong to', () => {
    const ende: DiscoverableAdapter = { id: 'ende', discovery: [{ model: 'ende' }] }

    expect(matchedAdapterId([ende], device({ model: 'Ende\u0332r' }))).toBeUndefined()
    expect(matchedAdapterId([ende], device({ model: 'Ende\u{1DF00}' }))).toBeUndefined()
    expect(matchedAdapterId([ende], device({ model: '\u{1DF00}ende' }))).toBeUndefined()
    expect(matchedAdapterId([ende], device({ model: 'Die Ende' }))).toBe('ende')
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: '\u00B5Ender' }))).toBeUndefined()
    expect(matchedAdapterId([{ id: 'prusa', discovery: [{ model: 'prusa' }] }], device({ model: 'Prusa\u02BCs' }))).toBeUndefined()
    expect(matchedAdapterId([{ id: 'm', discovery: [{ model: '\u043C' }] }], device({ model: '\u043C\u02BC\u044F\u0442\u0430' }))).toBeUndefined()
  })

  it('ignores invisible formatting, so it neither splits nor glues a word', () => {
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: 'WiFi Ext\u00ADender' }))).toBeUndefined()
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: 'Ender\u200F 3' }))).toBe('ender')
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: 'Ender\u034F 3' }))).toBe('ender')
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: 'WiFi Ext\u3164ender' }))).toBeUndefined()
  })

  it('matches a rule word with a space at either end as the word alone', () => {
    expect(matchedAdapterId([{ id: 'u1', discovery: [{ vendor: ' snapmaker\u200B' }] }], device({ vendor: 'Snapmaker' }))).toBe('u1')
  })

  it('keeps a mark with nothing to sit on inside the word after it', () => {
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: '\u0301ender' }))).toBeUndefined()
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: 'x-\u0301ender' }))).toBeUndefined()
  })

  it('takes any kind of space as a space, the zero-width space of Thai included', () => {
    const thaiPrinter: DiscoverableAdapter = { id: 'thai', discovery: [{ model: '\u0E1E\u0E34\u0E21\u0E1E\u0E4C' }] }

    expect(matchedAdapterId([VORON_24], device({ model: 'Voron\u00A02.4' }))).toBe('voron-24')
    expect(matchedAdapterId([VORON_24], device({ model: 'Voron \u3000 2.4' }))).toBe('voron-24')
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: 'Ender\u200B3' }))).toBe('ender')
    expect(matchedAdapterId([thaiPrinter], device({ model: '\u0E40\u0E04\u0E23\u0E37\u0E48\u0E2D\u0E07\u200B\u0E1E\u0E34\u0E21\u0E1E\u0E4C' }))).toBe('thai')
  })

  it('matches a word made of separators at its edges inside a longer name', () => {
    expect(matchedAdapterId([{ id: 'moonraker', discovery: [{ service: '_moonraker' }] }], device({ services: ['_moonraker._tcp'] }))).toBe('moonraker')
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
