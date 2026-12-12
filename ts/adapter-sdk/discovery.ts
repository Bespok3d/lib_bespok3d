// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// How an adapter tells the app which printers on the network are its kind: the manifest's `discovery`
// list. The app reads it from each adapter it holds, so a new printer kind is recognized without an
// app release. One copy of the rules, so an adapter author and the app agree on what a rule matches.
import { isRecord } from './record.js'

// A device announces one service per sighting and often several over a scan (a web page first, then
// moonraker), so it carries every service seen, and a service rule matches any of them.
export interface DiscoveredDevice {
  vendor: string
  model: string
  host: string
  services: string[]
}

export type DiscoveryField = 'vendor' | 'model' | 'host' | 'service'

type CharacterKind = 'latin' | 'otherScript' | 'scriptless' | 'separator'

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
export type AdapterDiscoveryRule = Partial<Record<DiscoveryField, string>>

export interface DiscoverableAdapter {
  id: string
  discovery: AdapterDiscoveryRule[]
}

const READABLE_FIELDS: Record<DiscoveryField, true> = { vendor: true, model: true, host: true, service: true }
const NO_MATCH = -1
// Digits, letters that belong to no script (a micro sign), letters Latin shares with other scripts (an
// apostrophe letter) and a mark with nothing to sit on join the characters around them, whatever the
// script. A Roman numeral is a digit, even though Unicode files it under the Latin script. Latin stands
// apart from the other scripts because names in those scripts run into Latin with no space.
const CHARACTER_KINDS: Array<[CharacterKind, RegExp]> = [
  ['scriptless', /^(?:\p{N}|\p{M}|(?=\p{L})[\p{scx=Zyyy}\p{scx=Zinh}]|(?=\p{L})(?=[\p{sc=Zyyy}\p{sc=Zinh}])\p{scx=Latn})/u],
  ['latin', /^(?=\p{L})\p{sc=Latn}/u],
  ['otherScript', /^\p{L}/u],
]
// An accent must never split a word. A stray one stays off the sign before it, so a rule word ending on
// that sign still finds it.
const CHARACTER_WITH_ITS_MARKS = /[\p{L}\p{N}]\p{M}*|[^]/gu
const KIND_CODES: Record<CharacterKind, string> = { latin: 'l', otherScript: 'o', scriptless: 's', separator: ' ' }
// A run of digits takes the script of the letters of its own word, so "A1" in "拓竹A1打印机" is one Latin
// word between Chinese ones. Latin wins, because names in other scripts run into Latin model names
// with no space. The lookbehinds keep a long run from being scanned again from each of its characters.
const SCRIPTLESS_TOUCHING_LATIN = /(?<=l)s+|(?<!s)s+(?=l)/g
const SCRIPTLESS_TOUCHING_OTHER_SCRIPT = /(?<=o)s+|(?<!s)s+(?=o)/g
// A soft hyphen, a direction mark or a Hangul filler is invisible on screen, so it must not split or
// glue a word.
const INVISIBLE_CHARACTERS = /[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu
// Thai, Khmer and Burmese split words with a zero-width space, so it is a space, not an invisible
// character. Any kind of space in a rule matches any kind in a name.
const SPACES = /[\p{White_Space}\u200B]+/gu
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u
const OPENING_MARK = /^\p{M}/u
const NO_ADAPTER: DiscoverableAdapter = { id: '', discovery: [] }
// The service says which software a device runs, the other fields say which printer it is. A field that
// names the printer weighs more than the service, so a printer's own adapter always beats a generic one
// that matches every Klipper host.
const PRINTER_FIELD_WEIGHT = 2
const SERVICE_FIELD_WEIGHT = 1

// A manifest without the key recognizes no device; anything unreadable in it refuses the package.
export function adapterDiscoveryOf(raw: unknown): AdapterDiscoveryRule[] | null {
  if (raw === undefined) return []
  if (!Array.isArray(raw)) return null
  const rules = raw.map(discoveryRuleOf)

  return rules.every((rule) => rule !== null) ? rules : null
}

// The adapter whose matching rule says most about the device wins. A tie goes to the adapter listed first.
export function bestAdapterMatch(adapters: DiscoverableAdapter[], device: DiscoveredDevice): AdapterMatch | undefined {
  const scored = adapters.map((adapter) => ({ adapter, score: adapterMatchScore(adapter.discovery, device) }))
  const best = scored.reduce((leader, candidate) => (candidate.score > leader.score ? candidate : leader), { adapter: NO_ADAPTER, score: NO_MATCH })
  if (best.score === NO_MATCH) return undefined

  return { adapterId: best.adapter.id, namesThePrinter: best.adapter.discovery.some((rule) => ruleNamesThePrinter(rule, device)) }
}

export function matchedAdapterId(adapters: DiscoverableAdapter[], device: DiscoveredDevice): string | undefined {
  return bestAdapterMatch(adapters, device)?.adapterId
}

function adapterMatchScore(rules: AdapterDiscoveryRule[], device: DiscoveredDevice): number {
  const matchedWeights = rules.filter((rule) => ruleMatches(rule, device)).map(ruleWeight)

  return Math.max(NO_MATCH, ...matchedWeights)
}

function ruleWeight(rule: AdapterDiscoveryRule): number {
  return Object.keys(rule).reduce((weight, field) => weight + (field === 'service' ? SERVICE_FIELD_WEIGHT : PRINTER_FIELD_WEIGHT), 0)
}

function ruleNamesThePrinter(rule: AdapterDiscoveryRule, device: DiscoveredDevice): boolean {
  return ruleMatches(rule, device) && Object.keys(rule).some((field) => field !== 'service')
}

function ruleMatches(rule: AdapterDiscoveryRule, device: DiscoveredDevice): boolean {
  return Object.entries(rule).every(([field, word]) => fieldMatches(device, field as DiscoveryField, String(word)))
}

function fieldMatches(device: DiscoveredDevice, field: DiscoveryField, word: string): boolean {
  const announcedTexts = field === 'service' ? device.services : [device[field]]
  const wantedText = comparableWord(word)
  const wantedCharacters = charactersOf(wantedText)

  return announcedTexts.some((announcedText) => holdsWholeWord(comparableText(announcedText), wantedText, wantedCharacters))
}

function charactersOf(comparable: string): string[] {
  return comparable.match(CHARACTER_WITH_ITS_MARKS) ?? []
}

// A space at either end of a rule word would ask for a space the edge of a name never has.
function comparableWord(word: string): string {
  return comparableText(word).trim()
}

function comparableText(text: string): string {
  return text.replace(SPACES, ' ').replace(INVISIBLE_CHARACTERS, '').replace(SPACES, ' ').toLowerCase().normalize('NFC')
}

// Every start is tried: "extender ender" holds "ender" twice and only the second stands alone. A text
// that does not even contain the word skips the split into characters, the costly part on a huge name.
function holdsWholeWord(announcedText: string, wantedText: string, wantedCharacters: string[]): boolean {
  if (!announcedText.includes(wantedText)) return false
  const announcedCharacters = charactersOf(announcedText)
  const announcedKinds = kindCodesOf(announcedCharacters)
  const starts = [...announcedCharacters.keys()]

  return starts.some((start) => holdsWordAt(announcedCharacters, wantedCharacters, start) && standsAlone(announcedKinds, start, start + wantedCharacters.length))
}

function holdsWordAt(announcedCharacters: string[], wantedCharacters: string[], start: number): boolean {
  return wantedCharacters.every((character, offset) => announcedCharacters[start + offset] === character)
}

function standsAlone(announcedKinds: string, start: number, end: number): boolean {
  return isWordBoundary(announcedKinds[start - 1], announcedKinds[start]) && isWordBoundary(announcedKinds[end - 1], announcedKinds[end])
}

function kindCodesOf(characters: string[]): string {
  const kindCodes = characters.map((character) => KIND_CODES[characterKindOf(character)]).join('')

  return kindCodes.replace(SCRIPTLESS_TOUCHING_LATIN, asLatinCodes).replace(SCRIPTLESS_TOUCHING_OTHER_SCRIPT, asOtherScriptCodes)
}

function asLatinCodes(scriptlessRun: string): string {
  return KIND_CODES.latin.repeat(scriptlessRun.length)
}

function asOtherScriptCodes(scriptlessRun: string): string {
  return KIND_CODES.otherScript.repeat(scriptlessRun.length)
}

// Letters and digits in a row are one word, so "a1" never claims the "3a1f2b" of a gadget's serial. The
// edge of the name stands for a separator.
function isWordBoundary(leftKindCode: string | undefined, rightKindCode: string | undefined): boolean {
  if (leftKindCode === undefined || rightKindCode === undefined) return true
  if (leftKindCode === KIND_CODES.separator || rightKindCode === KIND_CODES.separator) return true
  if (leftKindCode === KIND_CODES.scriptless || rightKindCode === KIND_CODES.scriptless) return false

  return leftKindCode !== rightKindCode
}

function characterKindOf(character: string): CharacterKind {
  return CHARACTER_KINDS.find(([, pattern]) => pattern.test(character))?.[0] ?? 'separator'
}

// A rule with no field would claim every device on the network, so it is as unreadable as a wrong one.
function discoveryRuleOf(raw: unknown): AdapterDiscoveryRule | null {
  if (!isRecord(raw) || Array.isArray(raw)) return null
  const entries = Object.entries(raw)
  if (entries.length === 0) return null

  return entries.every(isReadableCondition) ? Object.fromEntries(entries) : null
}

// A word with nothing but separators or invisible characters would claim every name holding them, such
// as every ".local" host for a word ".". A word opening on a combining mark could only match a stray
// accent, never the letter the author meant it to sit on.
function isReadableCondition([field, word]: [string, unknown]): boolean {
  if (!Object.hasOwn(READABLE_FIELDS, field) || typeof word !== 'string') return false
  const wantedText = comparableWord(word)

  return LETTER_OR_DIGIT.test(wantedText) && !OPENING_MARK.test(wantedText)
}
