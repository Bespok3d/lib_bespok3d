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

export interface AdapterMatch {
  adapterId: string
  // True when a rule names the printer itself, not only the software it runs: the device is surely a
  // printer, while a service alone could also be some other box running the same software.
  namesThePrinter: boolean
}

// One rule: each field it names holds a word that field of the device must contain, ignoring case. A
// plain word and not a pattern: the fields come from any device on the network, and a pattern an
// adapter ships could be made to stall the app on a crafted name.
export type AdapterDiscoveryRule = Partial<Record<DiscoveryField, string>>

export interface DiscoverableAdapter {
  id: string
  discovery: AdapterDiscoveryRule[]
}

const READABLE_FIELDS: Record<DiscoveryField, true> = { vendor: true, model: true, host: true, service: true }
const NO_MATCH = -1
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
  const announced = field === 'service' ? device.services : [device[field]]
  const wanted = word.toLowerCase()

  return announced.some((value) => value.toLowerCase().includes(wanted))
}

// A rule with no field would claim every device on the network, so it is as unreadable as a wrong one.
function discoveryRuleOf(raw: unknown): AdapterDiscoveryRule | null {
  if (!isRecord(raw) || Array.isArray(raw)) return null
  const entries = Object.entries(raw)
  if (entries.length === 0) return null

  return entries.every(isReadableCondition) ? Object.fromEntries(entries) : null
}

function isReadableCondition([field, word]: [string, unknown]): boolean {
  return Object.hasOwn(READABLE_FIELDS, field) && typeof word === 'string' && word !== ''
}
