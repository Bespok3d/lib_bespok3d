// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The rules an adapter's own manifest must meet before the app runs any of its code. One copy, so the
// app refusing a package at load and the adapters repo checking a pull request agree on what passes.
// The signature, the files list, title and fingerprint are not here: the release build adds them, so
// only the app can check them, on the built package.
// Each problem reads as the end of "the adapter <name> ...", the sentence the app refuses with.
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

export type AdapterManifestCheck = { problem: string } | { checked: CheckedAdapterManifest }

export function checkAdapterManifest(manifest: unknown): AdapterManifestCheck {
  if (!isRecord(manifest)) return { problem: 'has an unreadable manifest' }
  if (manifest.kind !== 'adapter') return { problem: 'package is not an adapter' }
  if (!isPayloadPath(manifest.client)) return { problem: 'names no client bundle in its files' }
  if (!isAdapterSdkSupported(manifest.sdk_version)) return { problem: `needs adapter SDK ${String(manifest.sdk_version)}, which this app cannot serve` }
  const discovery = adapterDiscoveryOf(manifest.discovery)
  if (!discovery) return { problem: 'has an unreadable discovery list' }

  return checkedDescription({ client: manifest.client, sdkVersion: Number(manifest.sdk_version), discovery }, manifest.adapter)
}

function isPayloadPath(clientPath: unknown): clientPath is string {
  return typeof clientPath === 'string' && clientPath.startsWith(ADAPTER_PAYLOAD_PREFIX)
}

function checkedDescription(manifestFacts: Omit<CheckedAdapterManifest, 'metadata'>, adapterKey: unknown): AdapterManifestCheck {
  const metadata = adapterMetadataOf(adapterKey)
  if (!metadata) return { problem: 'carries no readable adapter description' }
  const unservedId = unservedStepId(metadata)
  if (unservedId !== undefined) return { problem: `names a step ${unservedId} its client does not serve` }

  return { checked: { ...manifestFacts, metadata } }
}
