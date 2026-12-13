// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Which adapter gets a device when the rules of several match it: the one saying most about it.
import type { SplitText } from './whole-word.js'
import { holdsWholeWord, takesARevision } from './whole-word.js'

// The service says which software a device runs, the other fields say which printer it is. A field that
// names the printer weighs more than the service, so a printer's own adapter always beats a generic one
// that matches every Klipper host.
const PRINTER_FIELD_WEIGHT = 2
const SERVICE_FIELD_WEIGHT = 1
const SERVICE_FIELD = 'service'

// A rule with each word in its comparable form, split once per rule instead of once per comparison.
export type ComparableRule = Partial<Record<string, SplitText>>

// The adapter is its place in the list, so two adapters sharing an id never pool their rules.
export interface RuleMatch {
  adapterIndex: number
  rule: ComparableRule
  weight: number
}

export function ruleWeight(rule: ComparableRule): number {
  return Object.keys(rule).reduce((weight, field) => weight + (field === SERVICE_FIELD ? SERVICE_FIELD_WEIGHT : PRINTER_FIELD_WEIGHT), 0)
}

export function namesThePrinter(rule: ComparableRule): boolean {
  return Object.keys(rule).some((field) => field !== SERVICE_FIELD)
}

// Only the heaviest matches count, so a rule naming more fields wins before any word is compared. Among
// those, of each adapter only the ones none of its own rules refines count, so a broad rule beside the
// adapter's own rule refining it never drags the adapter down. An adapter outdoes another when one of
// its rules refines any one of the other's, whatever the other's remaining rules: a "voron 2.4" adapter
// outdoes one matching on "voron" and a host name. Rules on different fields never refine each other,
// so between those the list order decides. The first listed adapter wins among those that outdo,
// directly or through others, every adapter that outdoes them, so the device never goes to one that only
// loses, even when the others outdo each other in a ring.
export function winningAdapterIndex(matches: RuleMatch[]): number | undefined {
  const heaviestWeight = Math.max(...matches.map((match) => match.weight))
  const heaviest = matches.filter((match) => match.weight === heaviestWeight)
  const heaviestByAdapter = Map.groupBy(heaviest, (match) => match.adapterIndex)
  const mostSpecific = heaviest.filter((match) => !isRefinedByItsOwnAdapter(match, heaviestByAdapter.get(match.adapterIndex) ?? []))
  const adapterIndexes = [...new Set(mostSpecific.map((match) => match.adapterIndex))]
  const rivalsOutdoneByEach = new Map(adapterIndexes.map((adapterIndex) => [adapterIndex, rivalsOutdoneBy(adapterIndex, adapterIndexes, mostSpecific)]))
  const reachedByEach = new Map(adapterIndexes.map((adapterIndex) => [adapterIndex, reachedFrom(new Set([adapterIndex]), rivalsOutdoneByEach)]))

  return adapterIndexes.find((adapterIndex) => outdoesEveryOutdoer(adapterIndex, reachedByEach))
}

function isRefinedByItsOwnAdapter(match: RuleMatch, ownMatches: RuleMatch[]): boolean {
  return ownMatches.some((ownMatch) => strictlyRefines(ownMatch.rule, match.rule))
}

function rivalsOutdoneBy(adapterIndex: number, adapterIndexes: number[], matches: RuleMatch[]): number[] {
  const ownRules = rulesOf(adapterIndex, matches)

  return adapterIndexes.filter((rivalIndex) => rivalIndex !== adapterIndex && rulesOf(rivalIndex, matches).some((rivalRule) => isRefinedByAny(rivalRule, ownRules)))
}

function isRefinedByAny(rule: ComparableRule, refiningRules: ComparableRule[]): boolean {
  return refiningRules.some((refiningRule) => strictlyRefines(refiningRule, rule))
}

// Every adapter outdone by those reached, directly or through others; it grows by at least one adapter
// a step, so it ends within one step per adapter.
function reachedFrom(reached: Set<number>, rivalsOutdoneByEach: Map<number, number[]>): Set<number> {
  const grown = new Set([...reached, ...[...reached].flatMap((adapterIndex) => rivalsOutdoneByEach.get(adapterIndex) ?? [])])

  return grown.size === reached.size ? reached : reachedFrom(grown, rivalsOutdoneByEach)
}

function outdoesEveryOutdoer(adapterIndex: number, reachedByEach: Map<number, Set<number>>): boolean {
  const reachedByThisOne = reachedByEach.get(adapterIndex) ?? new Set<number>()

  return [...reachedByEach].every(([rivalIndex, reachedByRival]) => !reachedByRival.has(adapterIndex) || reachedByThisOne.has(rivalIndex))
}

function rulesOf(adapterIndex: number, matches: RuleMatch[]): ComparableRule[] {
  return matches.filter((match) => match.adapterIndex === adapterIndex).map((match) => match.rule)
}

function strictlyRefines(specificRule: ComparableRule, generalRule: ComparableRule): boolean {
  return refines(specificRule, generalRule) && !refines(generalRule, specificRule)
}

// A rule refines another naming the same fields when each of its words holds the other's word whole.
function refines(specificRule: ComparableRule, generalRule: ComparableRule): boolean {
  const generalFields = Object.keys(generalRule)
  if (generalFields.length !== Object.keys(specificRule).length) return false

  return generalFields.every((field) => wordHolds(specificRule[field], generalRule[field], takesARevision(field)))
}

function wordHolds(specificWord: SplitText | undefined, generalWord: SplitText | undefined, withRevision: boolean): boolean {
  if (specificWord === undefined || generalWord === undefined) return false

  return holdsWholeWord(specificWord, generalWord, withRevision)
}
