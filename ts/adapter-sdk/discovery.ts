// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// How an adapter tells the app which printers on the network are its kind: the manifest's `discovery`
// list. The app reads it from each adapter it holds, so a new printer kind is recognized without an
// app release. One copy of the rules, so an adapter author and the app agree on what a rule matches.
import { isRecord } from './record.js'

export interface DiscoveredDevice {
  vendor: string
  model: string
  host: string
  service: string
}

export type DiscoveryField = keyof DiscoveredDevice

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
export function matchedAdapterId(adapters: DiscoverableAdapter[], device: DiscoveredDevice): string | undefined {
  const scored = adapters.map((adapter) => ({ id: adapter.id, score: adapterMatchScore(adapter.discovery, device) }))
  const best = scored.reduce((leader, candidate) => (candidate.score > leader.score ? candidate : leader), { id: '', score: NO_MATCH })

  return best.score === NO_MATCH ? undefined : best.id
}

function adapterMatchScore(rules: AdapterDiscoveryRule[], device: DiscoveredDevice): number {
  const matchedWeights = rules.filter((rule) => ruleMatches(rule, device)).map(ruleWeight)

  return Math.max(NO_MATCH, ...matchedWeights)
}

function ruleWeight(rule: AdapterDiscoveryRule): number {
  return Object.keys(rule).reduce((weight, field) => weight + (field === 'service' ? SERVICE_FIELD_WEIGHT : PRINTER_FIELD_WEIGHT), 0)
}

function ruleMatches(rule: AdapterDiscoveryRule, device: DiscoveredDevice): boolean {
  return Object.entries(rule).every(([field, word]) => device[field as DiscoveryField].toLowerCase().includes(String(word).toLowerCase()))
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
