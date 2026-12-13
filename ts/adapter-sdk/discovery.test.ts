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

  it('counts a word as compared, so a word of wide characters is short enough', () => {
    const rules = [{ model: `${'\u{1F5A8}'.repeat(33)}x` }]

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
    ['a word opening on the combining mark case folding turns into a letter', [{ model: '\u0345ender' }]],
    ['a host word that is only the local domain, which would claim every host', [{ host: '.local' }]],
    ['a host word that is only the local domain between spaces', [{ host: ' .local ' }]],
    ['a service word that is only the local domain, which would claim every service', [{ service: '.local.' }]],
    ['a service word that is only the protocol, which would claim every service', [{ service: '_tcp.local.' }]],
    ['a service word naming only two protocols', [{ service: '_tcp._udp' }]],
    ['a service word naming only the protocol and the local domain between spaces', [{ service: 'tcp local' }]],
    ['a service word that is only the bare protocol', [{ service: 'UDP' }]],
    ['a word opening on a combining mark after a space', [{ model: '\u00A0\u0301ender' }]],
    ['more rules than an adapter needs', Array.from({ length: 65 }, (_, ruleNumber) => ({ model: `voron ${ruleNumber}` }))],
    ['a word longer than any printer name', [{ model: 'v'.repeat(65) }]],
    ['a short word the compatibility form spells as a long one', [{ model: '\uFDFA'.repeat(4) }]],
    ['a long typed word that compares short', [{ host: `x${'.local'.repeat(100)}` }]],
    ['a word opening on a combining mark after a zero-width space', [{ model: '\u200B\u0E31x' }]],
    ['a word whose half-width sound mark becomes a combining mark', [{ model: '\uFF9Eender' }]],
    ['a word whose Thai vowel opens on a combining mark once compared', [{ model: '\u0E33x' }]],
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

  it('prefers the rule naming more fields before comparing the words', () => {
    const voronOnMoonraker: DiscoverableAdapter = { id: 'voron-moonraker', discovery: [{ model: 'voron', service: '_moonraker._tcp' }] }
    const exactVoron: DiscoverableAdapter = { id: 'voron-24r2', discovery: [{ model: 'voron 2.4r2' }] }
    const scannedVoron = device({ model: 'Voron 2.4r2', services: ['_moonraker._tcp'] })

    expect(matchedAdapterId([exactVoron, voronOnMoonraker], scannedVoron)).toBe('voron-moonraker')
  })

  it('matches every device of a scan against the same adapter list on its own', () => {
    const adapters = [VORON_24, ENDER_BY_MODEL]

    expect(matchedAdapterId(adapters, device({ model: 'Voron 2.4' }))).toBe('voron-24')
    expect(matchedAdapterId(adapters, device({ model: 'Ender 3' }))).toBe('ender')
    expect(matchedAdapterId(adapters, device({ model: 'Prusa MK4' }))).toBeUndefined()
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

  it('prefers the rule whose words hold the other rule words, the revision included', () => {
    const voron24r2: DiscoverableAdapter = { id: 'voron-24r2', discovery: [{ model: 'voron 2.4r2' }] }
    const anyVoron: DiscoverableAdapter = { id: 'voron', discovery: [{ model: 'voron' }] }

    expect(matchedAdapterId([anyVoron, VORON_24, voron24r2], device({ model: 'Voron 2.4R2' }))).toBe('voron-24r2')
    expect(matchedAdapterId([voron24r2, VORON_24, anyVoron], device({ model: 'Voron 2.4R2' }))).toBe('voron-24r2')
    expect(matchedAdapterId([anyVoron, VORON_24], device({ model: 'Voron 2.4R2' }))).toBe('voron-24')
    expect(matchedAdapterId([anyVoron, VORON_24, voron24r2], device({ model: 'Voron 2.4' }))).toBe('voron-24')
    expect(matchedAdapterId([anyVoron, VORON_24], device({ model: 'Voron Trident' }))).toBe('voron')
  })

  it('lets a refined rule outdo the whole adapter, whatever its other matching rules', () => {
    const anyVoron: DiscoverableAdapter = { id: 'voron', discovery: [{ model: 'voron' }, { host: 'voron' }] }
    const voron24r2: DiscoverableAdapter = { id: 'voron-24r2', discovery: [{ model: 'voron 2.4r2' }] }

    expect(matchedAdapterId([anyVoron, VORON_24], device({ model: 'Voron 2.4', host: 'voron-garage.local' }))).toBe('voron-24')
    expect(matchedAdapterId([VORON_24, voron24r2], device({ model: 'Voron 2.4R2', host: 'voron2.4r2' }))).toBe('voron-24r2')
  })

  it('keeps an adapter whose own precise rule is as precise as the rival rule', () => {
    const voronFamily: DiscoverableAdapter = { id: 'voron-family', discovery: [{ model: 'voron' }, { model: 'voron 2.4' }] }

    expect(matchedAdapterId([voronFamily, VORON_24], device({ model: 'Voron 2.4' }))).toBe('voron-family')
    expect(matchedAdapterId([VORON_24, voronFamily], device({ model: 'Voron 2.4' }))).toBe('voron-24')
  })

  it('never gives the device to an adapter outdone by one it does not outdo in return', () => {
    const plainVoron: DiscoverableAdapter = { id: 'plain-voron', discovery: [{ model: 'voron' }] }
    const modelFirst: DiscoverableAdapter = { id: 'model-first', discovery: [{ model: 'voron' }, { host: 'voron 2.4' }] }
    const hostFirst: DiscoverableAdapter = { id: 'host-first', discovery: [{ model: 'voron 2.4' }, { host: 'voron' }] }

    expect(matchedAdapterId([plainVoron, modelFirst, hostFirst], device({ model: 'Voron 2.4', host: 'voron 2.4' }))).toBe('model-first')
  })

  it('never gives the device to a broad adapter when precise ones outdo each other in a ring', () => {
    const plainVoron: DiscoverableAdapter = { id: 'plain-voron', discovery: [{ model: 'voron' }] }
    const preciseModel: DiscoverableAdapter = { id: 'precise-model', discovery: [{ model: 'voron 2.4' }, { host: 'voron' }] }
    const preciseHost: DiscoverableAdapter = { id: 'precise-host', discovery: [{ host: 'voron 2.4' }, { vendor: 'voron' }] }
    const preciseVendor: DiscoverableAdapter = { id: 'precise-vendor', discovery: [{ vendor: 'voron 2.4' }, { model: 'voron' }] }
    const ringOfVorons = [plainVoron, preciseModel, preciseHost, preciseVendor]

    expect(matchedAdapterId(ringOfVorons, device({ vendor: 'Voron 2.4', model: 'Voron 2.4', host: 'voron 2.4' }))).toBe('precise-model')
  })

  it('judges two adapters sharing an id each on their own rules', () => {
    const broadTwin: DiscoverableAdapter = { id: 'twin', discovery: [{ model: 'voron' }] }
    const preciseRival: DiscoverableAdapter = { id: 'rival', discovery: [{ model: 'voron 2.4' }] }
    const preciseTwin: DiscoverableAdapter = { id: 'twin', discovery: [{ model: 'voron 2.4' }] }

    expect(matchedAdapterId([broadTwin, preciseRival, preciseTwin], device({ model: 'Voron 2.4' }))).toBe('rival')
  })

  it('gives the first listed adapter the device when each one outdoes the other', () => {
    const modelFirst: DiscoverableAdapter = { id: 'model-first', discovery: [{ model: 'voron' }, { host: 'voron 2.4' }] }
    const hostFirst: DiscoverableAdapter = { id: 'host-first', discovery: [{ model: 'voron 2.4' }, { host: 'voron' }] }
    const crossedVoron = device({ model: 'Voron 2.4', host: 'voron 2.4' })

    expect(matchedAdapterId([modelFirst, hostFirst], crossedVoron)).toBe('model-first')
    expect(matchedAdapterId([hostFirst, modelFirst], crossedVoron)).toBe('host-first')
  })

  it('keeps the list order between rules naming different fields', () => {
    const anySnapmaker: DiscoverableAdapter = { id: 'snapmaker-generic', discovery: [{ vendor: 'snapmaker' }] }
    const u1ByModel: DiscoverableAdapter = { id: 'snapmaker-u1', discovery: [{ model: 'u1' }] }
    const scannedU1 = device({ vendor: 'Snapmaker', model: 'U1' })

    expect(matchedAdapterId([u1ByModel, anySnapmaker], scannedU1)).toBe('snapmaker-u1')
    expect(matchedAdapterId([anySnapmaker, u1ByModel], scannedU1)).toBe('snapmaker-generic')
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
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: '\u02B9Ender' }))).toBeUndefined()
    expect(matchedAdapterId([{ id: 'prusa', discovery: [{ model: 'prusa' }] }], device({ model: 'Prusa\u02BCs' }))).toBeUndefined()
    expect(matchedAdapterId([{ id: 'm', discovery: [{ model: '\u043C' }] }], device({ model: '\u043C\u02BC\u044F\u0442\u0430' }))).toBeUndefined()
  })

  it('ignores invisible formatting, so it neither splits nor glues a word', () => {
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: 'WiFi Ext\u00ADender' }))).toBeUndefined()
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: 'Ender\u200F 3' }))).toBe('ender')
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: 'Ender\u034F 3' }))).toBe('ender')
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: 'WiFi Ext\u3164ender' }))).toBeUndefined()
    expect(matchedAdapterId([{ id: 'alpha', discovery: [{ model: '\u1FB3' }] }], device({ model: '\u03B1\u00AD\u0345' }))).toBe('alpha')
  })

  it('matches a rule word with a space at either end as the word alone', () => {
    expect(matchedAdapterId([{ id: 'u1', discovery: [{ vendor: ' snapmaker\u200B' }] }], device({ vendor: 'Snapmaker' }))).toBe('u1')
  })

  it('takes a revision only in a model or a host name', () => {
    const a1Everywhere: DiscoverableAdapter = { id: 'a1', discovery: [{ vendor: 'a1' }, { service: '_a1' }] }
    const a1ByModel: DiscoverableAdapter = { id: 'a1', discovery: [{ model: 'a1' }] }

    expect(matchedAdapterId([a1Everywhere], device({ vendor: 'A1r5', services: ['_a1r5._tcp'] }))).toBeUndefined()
    expect(matchedAdapterId([a1ByModel], device({ model: 'A1r5' }))).toBe('a1')
  })

  it('keeps a mark that case folding would turn into a letter inside its word', () => {
    expect(matchedAdapterId([{ id: 'voron', discovery: [{ model: 'voron' }] }], device({ model: 'Voron\u0345trident' }))).toBeUndefined()
  })

  it('keeps a mark with nothing to sit on inside the word after it', () => {
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: '\u0301ender' }))).toBeUndefined()
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: 'x-\u0301ender' }))).toBeUndefined()
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: 'x \u0301ender' }))).toBeUndefined()
  })

  it('takes any kind of space as a space, the zero-width space of Thai included', () => {
    const thaiPrinter: DiscoverableAdapter = { id: 'thai', discovery: [{ model: '\u0E1E\u0E34\u0E21\u0E1E\u0E4C' }] }

    expect(matchedAdapterId([VORON_24], device({ model: 'Voron\u00A02.4' }))).toBe('voron-24')
    expect(matchedAdapterId([VORON_24], device({ model: 'Voron \u3000 2.4' }))).toBe('voron-24')
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: 'Ender\u200B3' }))).toBe('ender')
    expect(matchedAdapterId([thaiPrinter], device({ model: '\u0E40\u0E04\u0E23\u0E37\u0E48\u0E2D\u0E07\u200B\u0E1E\u0E34\u0E21\u0E1E\u0E4C' }))).toBe('thai')
  })

  it('takes a revision after a rule word ending in a digit as part of the printer it names', () => {
    expect(matchedAdapterId([VORON_24], device({ model: 'Voron 2.4r2' }))).toBe('voron-24')
    expect(matchedAdapterId([VORON_24], device({ model: 'VORON 2.4R2 Pro' }))).toBe('voron-24')
    expect(matchedAdapterId([VORON_24], device({ host: 'voron2.4r12-garage' }))).toBe('voron-24')
    expect(matchedAdapterId([VORON_24], device({ model: 'Voron 2.4r' }))).toBeUndefined()
    expect(matchedAdapterId([VORON_24], device({ model: 'Voron 2.4rx' }))).toBeUndefined()
    expect(matchedAdapterId([VORON_24], device({ model: 'Voron 2.4r2b' }))).toBeUndefined()
    expect(matchedAdapterId([{ id: 'ender', discovery: [{ model: 'ender' }] }], device({ model: 'Enderr2' }))).toBeUndefined()
  })

  it('leaves the local domain out of a host name and a service', () => {
    const localHost: DiscoverableAdapter = { id: 'local', discovery: [{ host: 'local' }] }
    const localService: DiscoverableAdapter = { id: 'local', discovery: [{ service: 'local' }] }

    expect(matchedAdapterId([localHost], device({ host: 'printer.local' }))).toBeUndefined()
    expect(matchedAdapterId([localHost], device({ host: 'printer.LOCAL.' }))).toBeUndefined()
    expect(matchedAdapterId([localHost], device({ host: 'printer.local.local' }))).toBeUndefined()
    expect(matchedAdapterId([localHost], device({ host: 'local-printer.local' }))).toBe('local')
    expect(matchedAdapterId([{ id: 'u1', discovery: [{ host: 'u1-abc.local' }] }], device({ host: 'U1-ABC.local' }))).toBe('u1')
    expect(matchedAdapterId([{ id: 'u1', discovery: [{ model: 'local' }] }], device({ model: 'Printer.local' }))).toBe('u1')
    expect(matchedAdapterId([{ id: 'u1', discovery: [{ host: 'u1.local ' }] }], device({ host: 'u1.local' }))).toBe('u1')
    expect(matchedAdapterId([localHost], device({ host: 'printer.local .' }))).toBeUndefined()
    expect(matchedAdapterId([{ id: 'u1', discovery: [{ host: 'u1.' }] }], device({ host: 'u1.local' }))).toBe('u1')
    expect(matchedAdapterId([{ id: 'moonraker', discovery: [{ service: '_moonraker._tcp.' }] }], device({ services: ['_moonraker._tcp.local'] }))).toBe('moonraker')
    expect(matchedAdapterId([{ id: 'u1', discovery: [{ host: 'u1.local' }] }], device({ host: 'my-u1-printer.local' }))).toBe('u1')
    expect(matchedAdapterId([localService], device({ services: ['_moonraker._tcp.local.'] }))).toBeUndefined()
    expect(matchedAdapterId([ANY_MOONRAKER], device({ services: ['_moonraker._tcp.local.'] }))).toBe('klipper-generic')
  })

  it('matches nothing on an announced text longer than the network carries', () => {
    const voron: DiscoverableAdapter = { id: 'voron', discovery: [{ model: 'voron' }] }

    expect(matchedAdapterId([voron], device({ model: `Voron ${'x'.repeat(249)}` }))).toBe('voron')
    expect(matchedAdapterId([voron], device({ model: `Voron ${'x'.repeat(250)}` }))).toBeUndefined()
    expect(matchedAdapterId([voron], device({ model: `Voron ${'\uFDFA'.repeat(249)}` }))).toBeUndefined()
  })

  it('reads a long run of local domain endings in one pass', () => {
    const host = `${'.local'.repeat(100_000)}x`

    expect(matchedAdapterId([{ id: 'x', discovery: [{ host: 'x' }] }], device({ host }))).toBeUndefined()
  })

  it('reads full-width letters, ligatures and accents typed either way as the plain letters', () => {
    const cafe: DiscoverableAdapter = { id: 'cafe', discovery: [{ model: 'caf\u00E9' }] }

    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: '\uFF25\uFF4E\uFF44\uFF45\uFF52 3' }))).toBe('ender')
    expect(matchedAdapterId([{ id: 'fi', discovery: [{ model: 'fila' }] }], device({ model: '\uFB01la' }))).toBe('fi')
    expect(matchedAdapterId([cafe], device({ model: 'Cafe\u0301 3D' }))).toBe('cafe')
    expect(matchedAdapterId([{ id: 'cafe', discovery: [{ model: 'cafe\u0301' }] }], device({ model: 'CAF\u00C9' }))).toBe('cafe')
    expect(matchedAdapterId([{ id: 'mu', discovery: [{ model: '\u03BC' }] }], device({ model: '\u00B5 printer' }))).toBe('mu')
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: '\u00B5Ender' }))).toBe('ender')
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: 'Ender\u2122 3' }))).toBe('ender')
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: 'Ender\u{1F16A}' }))).toBe('ender')
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: '\u24BA\u24C3\u24B9\u24BA\u24C7 3' }))).toBe('ender')
    expect(matchedAdapterId([CREALITY_IN_CHINESE], device({ vendor: '\u521B\u60F3\u2162' }))).toBeUndefined()
    expect(matchedAdapterId([CREALITY_IN_CHINESE], device({ vendor: '\u521B\u60F3\u337F' }))).toBe('creality')
    expect(matchedAdapterId([VORON_24], device({ model: 'My \u00B4Voron 2.4\u00B4' }))).toBe('voron-24')
    expect(matchedAdapterId([VORON_24], device({ model: '\uFE70Voron 2.4' }))).toBe('voron-24')
  })

  it('folds case fully: sharp s, Turkish I and the final sigma', () => {
    const street: DiscoverableAdapter = { id: 'street', discovery: [{ model: 'stra\u00DFe' }] }
    const izmir: DiscoverableAdapter = { id: 'izmir', discovery: [{ model: 'izmir' }] }
    const greek: DiscoverableAdapter = { id: 'greek', discovery: [{ model: '\u03A4\u03A5\u03A0\u039F\u03A3' }] }

    expect(matchedAdapterId([street], device({ model: 'STRASSE 3' }))).toBe('street')
    expect(matchedAdapterId([street], device({ model: 'STRA\u1E9EE' }))).toBe('street')
    expect(matchedAdapterId([izmir], device({ model: '\u0130ZM\u0130R' }))).toBe('izmir')
    expect(matchedAdapterId([izmir], device({ model: '\u0131zm\u0131r' }))).toBe('izmir')
    expect(matchedAdapterId([greek], device({ model: '\u03C4\u03C5\u03C0\u03BF\u03C3' }))).toBe('greek')
    expect(matchedAdapterId([greek], device({ model: '\u03C4\u03C5\u03C0\u03BF\u03C2 3D' }))).toBe('greek')
  })

  it('ends a word where one script meets another, Japanese and Korean scripts staying one', () => {
    expect(matchedAdapterId([CREALITY_IN_CHINESE], device({ vendor: '\u521B\u60F3\u041F\u0440\u0438\u043D\u0442\u0435\u0440' }))).toBe('creality')
    expect(matchedAdapterId([{ id: 'ru', discovery: [{ model: '\u043F\u0440\u0438\u043D\u0442\u0435\u0440' }] }], device({ model: '\u03B1\u03B2\u041F\u0440\u0438\u043D\u0442\u0435\u0440' }))).toBe('ru')
    expect(matchedAdapterId([{ id: 'katakana', discovery: [{ model: '\u30D7\u30EA\u30F3\u30BF\u30FC' }] }], device({ model: '\u5370\u5237\u30D7\u30EA\u30F3\u30BF\u30FC' }))).toBeUndefined()
    expect(matchedAdapterId([CREALITY_IN_CHINESE], device({ vendor: '\u521B\u60F3\u0033\u0394\u0394' }))).toBeUndefined()
    expect(matchedAdapterId([CREALITY_IN_CHINESE], device({ vendor: '\u0394\u0394\u0033\u521B\u60F3' }))).toBe('creality')
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: 'Ender\u30FC\u30D7\u30EA\u30F3\u30BF' }))).toBe('ender')
    expect(matchedAdapterId([ENDER_BY_MODEL], device({ model: '\u30FCEnder' }))).toBe('ender')
    expect(matchedAdapterId([{ id: 'syriac', discovery: [{ model: '\u0710\u0640\u0712' }] }], device({ model: '\u0710\u0640\u0712' }))).toBe('syriac')
    expect(matchedAdapterId([{ id: 'syriac', discovery: [{ model: '\u0710' }] }], device({ model: '\u0710\u0640\u0712' }))).toBeUndefined()
    expect(matchedAdapterId([{ id: 'hangul', discovery: [{ model: '\uD504\uB9B0\uD130' }] }], device({ model: '\u5370\uD504\uB9B0\uD130' }))).toBeUndefined()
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
