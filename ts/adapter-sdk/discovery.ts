// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// How an adapter tells the app which printers on the network are its kind: the manifest's `discovery`
// list. The app reads it from each adapter it holds, so a new printer kind is recognized without an
// app release. One copy of the rules, so an adapter author and the app agree on what a rule matches.
import type { ComparableRule, RuleMatch } from './adapter-ranking.js'
import { namesThePrinter, ruleWeight, winningAdapterIndex } from './adapter-ranking.js'
import { comparableFieldText, comparableWord, typedText } from './comparable-text.js'
import { isRecord } from './record.js'
import type { SplitText } from './whole-word.js'
import { holdsWholeWord, splitTextOf, takesARevision } from './whole-word.js'

// A device announces one service per sighting and often several over a scan (a web page first, then
// moonraker), so it carries every service seen, and a service rule matches any of them.
export interface DiscoveredDevice {
  vendor: string
  model: string
  host: string
  services: string[]
}

export type DiscoveryField = 'vendor' | 'model' | 'host' | 'service'

export interface AdapterMatch {
  adapterId: string
  // True when a rule names the printer itself, not only the software it runs: the device is surely a
  // printer, while a service alone could also be some other box running the same software.
  namesThePrinter: boolean
}

// One rule: each field it names holds a word that field of the device must hold as a whole word,
// ignoring case, so "ender" never matches "extender". A plain word and not a pattern: the fields come
// from any device on the network, and a pattern an adapter ships could be made to stall the app on a
// crafted name.
export type AdapterDiscoveryRule = Readonly<Partial<Record<DiscoveryField, string>>>

export interface DiscoverableAdapter {
  id: string
  discovery: readonly AdapterDiscoveryRule[]
}

const READABLE_FIELDS: Record<DiscoveryField, true> = { vendor: true, model: true, host: true, service: true }
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u
const OPENING_MARK = /^\p{M}/u
const WORD_SEPARATORS = /[^\p{L}\p{N}]+/u
const PROTOCOL_WORD = /^(?:tcp|udp|local)$/
// The ranking compares each matching rule with every other, for every device seen, so a list or a word
// past these sizes refuses the adapter instead of slowing down every scan. A printer needs a handful of
// short words.
const MOST_DISCOVERY_RULES = 64
const LONGEST_RULE_WORD = 64
// A word is refused as typed past this size before any work is spent comparing it: room for accents
// typed as marks and invisible characters around 64 characters, no more.
const LONGEST_TYPED_RULE_WORD = 4 * LONGEST_RULE_WORD
// The network carries a name or a value of at most 255 bytes, so a longer announced text came from
// nowhere real and matches nothing instead of costing every rule a long scan.
const LONGEST_ANNOUNCED_TEXT = 255
// The compatibility form spells some characters as many, so the compared text gets the same room the
// typed rule words get over their compared size.
const LONGEST_COMPARED_ANNOUNCED_TEXT = 4 * LONGEST_ANNOUNCED_TEXT

// Each announced text in its comparable form, split once per device instead of once per rule. The rule
// words are short and few, so they are put in their comparable form at each match.
type ComparableDevice = Record<DiscoveryField, SplitText[]>

// A manifest without the key recognizes no device; anything unreadable in it refuses the package.
export function adapterDiscoveryOf(raw: unknown): readonly AdapterDiscoveryRule[] | null {
  if (raw === undefined) return []
  if (!Array.isArray(raw) || raw.length > MOST_DISCOVERY_RULES) return null
  const rules = raw.map(discoveryRuleOf)

  return rules.every((rule) => rule !== null) ? rules : null
}

// The adapter whose matching rule says most about the device wins: the fields it names first. Between
// rules naming the same fields, the one whose words hold the other's wins, so "voron 2.4r2" beats
// "voron 2.4", which beats "voron". A tie goes to the adapter listed first.
export function bestAdapterMatch(adapters: DiscoverableAdapter[], device: DiscoveredDevice): AdapterMatch | undefined {
  const comparableDevice = comparableDeviceOf(device)
  const matches = adapters.flatMap((adapter, adapterIndex) => matchesOf(adapter, adapterIndex, comparableDevice))
  const winnerIndex = winningAdapterIndex(matches)
  if (winnerIndex === undefined) return undefined

  return { adapterId: adapters[winnerIndex].id, namesThePrinter: matches.some((match) => match.adapterIndex === winnerIndex && namesThePrinter(match.rule)) }
}

export function matchedAdapterId(adapters: DiscoverableAdapter[], device: DiscoveredDevice): string | undefined {
  return bestAdapterMatch(adapters, device)?.adapterId
}

function comparableDeviceOf(device: DiscoveredDevice): ComparableDevice {
  return {
    vendor: [announcedTextOf('vendor', device.vendor)],
    model: [announcedTextOf('model', device.model)],
    host: [announcedTextOf('host', device.host)],
    service: device.services.map((service) => announcedTextOf('service', service)),
  }
}

function announcedTextOf(field: DiscoveryField, text: string): SplitText {
  if (text.length > LONGEST_ANNOUNCED_TEXT) return splitTextOf('')
  const comparedText = comparableFieldText(field, text)

  return splitTextOf(comparedText.length > LONGEST_COMPARED_ANNOUNCED_TEXT ? '' : comparedText)
}

function matchesOf(adapter: DiscoverableAdapter, adapterIndex: number, comparableDevice: ComparableDevice): RuleMatch[] {
  const matchedRules = adapter.discovery.map(comparableRuleOf).filter((rule) => ruleMatches(rule, comparableDevice))

  return matchedRules.map((rule) => ({ adapterIndex, rule, weight: ruleWeight(rule) }))
}

function comparableRuleOf(rule: AdapterDiscoveryRule): ComparableRule {
  return Object.fromEntries(Object.entries(rule).map(([field, word]) => [field, splitTextOf(comparableWord(field, String(word)))]))
}

function ruleMatches(rule: ComparableRule, comparableDevice: ComparableDevice): boolean {
  return Object.entries(rule).every(([field, wantedWord]) => fieldMatches(field, comparableDevice[field as DiscoveryField], wantedWord))
}

function fieldMatches(field: string, announcedTexts: SplitText[], wantedWord: SplitText | undefined): boolean {
  if (wantedWord === undefined) return false
  const withRevision = takesARevision(field)

  return announcedTexts.some((announcedText) => holdsWholeWord(announcedText, wantedWord, withRevision))
}

// A rule with no field would claim every device on the network, so it is as unreadable as a wrong one.
function discoveryRuleOf(raw: unknown): AdapterDiscoveryRule | null {
  if (!isRecord(raw) || Array.isArray(raw)) return null
  const entries = Object.entries(raw)
  if (entries.length === 0) return null

  return entries.every(isReadableCondition) ? Object.fromEntries(entries) : null
}

// A word with nothing but separators or invisible characters would claim every name holding them, such
// as every ".local" host for a word ".". A host or service word that is only the local domain is no name
// at all, and a service word naming only protocols would claim every service. A word opening on a
// combining mark could only match a stray accent, never the letter the author meant it to sit on. It is
// checked as typed and as compared, since the compatibility form turns some marks into a space and
// some letters into a mark. Its length is counted as compared, since the compatibility form spells some
// characters as many.
function isReadableCondition([field, word]: [string, unknown]): boolean {
  if (!Object.hasOwn(READABLE_FIELDS, field) || typeof word !== 'string' || word.length > LONGEST_TYPED_RULE_WORD) return false
  const wantedText = comparableWord(field, word)
  if ([...wantedText].length > LONGEST_RULE_WORD) return false
  if (field === 'service' && namesOnlyTheProtocol(wantedText)) return false

  return LETTER_OR_DIGIT.test(wantedText) && !opensOnAMark(typedText(word).trim()) && !opensOnAMark(wantedText)
}

function namesOnlyTheProtocol(serviceWord: string): boolean {
  return serviceWord.split(WORD_SEPARATORS).filter(Boolean).every((part) => PROTOCOL_WORD.test(part))
}

function opensOnAMark(word: string): boolean {
  return OPENING_MARK.test(word)
}
