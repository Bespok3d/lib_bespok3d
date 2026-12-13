// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The rules an adapter's own manifest must meet before the app runs any of its code. One copy, so the
// app refusing a package at load and the adapters repo checking a pull request agree on what passes.
// The signature, the files list, title and fingerprint are not here: the release build adds them, so
// only the app can check them, on the built package.
// Each problem carries a code and its parameters, so the app writes the refusal in the user's
// language, and the English end of "the adapter <name> ...", which the adapters repo prints.
import { adapterDiscoveryOf } from './discovery.js'
import type { AdapterDiscoveryRule } from './discovery.js'
import { adapterMetadataOf, unservedStepId } from './metadata.js'
import type { AdapterMetadata } from './metadata.js'
import { isRecord } from './record.js'
import { isAdapterSdkSupported } from './version.js'

// The package folder the client bundle and every other shipped file live under.
export const ADAPTER_PAYLOAD_PREFIX = 'files/'

export interface CheckedAdapterManifest {
  client: string
  sdkVersion: number
  metadata: AdapterMetadata
  discovery: readonly AdapterDiscoveryRule[]
}

export const ADAPTER_MANIFEST_PROBLEM_CODES = [
  'unreadable_manifest',
  'not_an_adapter',
  'no_client',
  'unreadable_sdk',
  'unsupported_sdk',
  'unreadable_discovery',
  'no_description',
  'unserved_step',
] as const

export type AdapterManifestProblemCode = (typeof ADAPTER_MANIFEST_PROBLEM_CODES)[number]

type NamelessProblemCode = Exclude<AdapterManifestProblemCode, 'unsupported_sdk' | 'unserved_step'>

export type AdapterManifestProblem = { problem: string } & (
  | { code: NamelessProblemCode; params: Record<string, never> }
  | { code: 'unsupported_sdk'; params: { sdk: string } }
  | { code: 'unserved_step'; params: { step: string } }
)

export type AdapterManifestCheck = AdapterManifestProblem | { checked: CheckedAdapterManifest }

export function checkAdapterManifest(manifest: unknown): AdapterManifestCheck {
  if (!isRecord(manifest)) return namelessProblem('unreadable_manifest', 'has an unreadable manifest')
  if (manifest.kind !== 'adapter') return namelessProblem('not_an_adapter', 'package is not an adapter')
  if (!isPayloadPath(manifest.client)) return namelessProblem('no_client', 'names no client bundle in its files')
  if (!Number.isInteger(manifest.sdk_version)) return namelessProblem('unreadable_sdk', 'has no readable adapter SDK version')
  if (!isAdapterSdkSupported(manifest.sdk_version)) return unsupportedSdkProblem(String(manifest.sdk_version))
  const discovery = adapterDiscoveryOf(manifest.discovery)
  if (!discovery) return namelessProblem('unreadable_discovery', 'has an unreadable discovery list')

  return checkedDescription({ client: manifest.client, sdkVersion: Number(manifest.sdk_version), discovery }, manifest.adapter)
}

function isPayloadPath(clientPath: unknown): clientPath is string {
  return typeof clientPath === 'string' && clientPath.startsWith(ADAPTER_PAYLOAD_PREFIX)
}

function checkedDescription(manifestFacts: Omit<CheckedAdapterManifest, 'metadata'>, adapterKey: unknown): AdapterManifestCheck {
  const metadata = adapterMetadataOf(adapterKey)
  if (!metadata) return namelessProblem('no_description', 'carries no readable adapter description')
  const unservedId = unservedStepId(metadata)
  if (unservedId !== undefined) return { code: 'unserved_step', params: { step: unservedId }, problem: `names a step ${unservedId} its client does not serve` }

  return { checked: { ...manifestFacts, metadata } }
}

function unsupportedSdkProblem(sdk: string): AdapterManifestProblem {
  return { code: 'unsupported_sdk', params: { sdk }, problem: `needs adapter SDK ${sdk}, which this app cannot serve` }
}

function namelessProblem(code: NamelessProblemCode, problem: string): AdapterManifestProblem {
  return { code, params: {}, problem }
}
