// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The step context crosses into the sandbox by structured clone, which copies every own field. An
// app-side context carries credentials, so only these named fields are ever copied across.
import type { AdapterStepContext, AdapterStepPatch } from './api.js'

const STEP_CONTEXT_TEXT_KEYS = [
  'printerId', 'ip', 'runtimeUser', 'daemonToken', 'daemonCert',
  'clientPublicKey', 'clientFingerprint', 'clientId', 'clientLabel',
] as const
const STEP_CONTEXT_FLAG_KEYS = ['overlayWasActive', 'sendChangedFilesOnly'] as const

function pickTypedFields(source: AdapterStepContext, keys: readonly string[], fieldType: string): object {
  const sourceFields = new Map<string, unknown>(Object.entries(source))
  const keptKeys = keys.filter((key) => typeof sourceFields.get(key) === fieldType)

  return Object.fromEntries(keptKeys.map((key) => [key, sourceFields.get(key)]))
}

export function pickStepContext(source: AdapterStepContext): AdapterStepContext {
  const textFields = pickTypedFields(source, STEP_CONTEXT_TEXT_KEYS, 'string')
  const flagFields = pickTypedFields(source, STEP_CONTEXT_FLAG_KEYS, 'boolean')

  return { ...textFields, ...flagFields } as AdapterStepContext
}

const PATCH_FIELD_TYPES: Record<keyof AdapterStepPatch, string> = {
  daemonCert: 'string',
  overlayWasActive: 'boolean',
}

// A known field left undefined is an optional field the step did not set; structured clone keeps it.
function isPatchField(key: string, value: unknown): boolean {
  if (!Object.hasOwn(PATCH_FIELD_TYPES, key)) return false
  if (value === undefined) return true

  return typeof value === PATCH_FIELD_TYPES[key as keyof AdapterStepPatch]
}

// A patch comes from untrusted client code: any unknown key or wrong type refuses the whole patch.
export function parseStepPatch(value: unknown): AdapterStepPatch | null {
  if (value === undefined || value === null) return {}
  if (typeof value !== 'object' || Array.isArray(value)) return null
  const entries = Object.entries(value)
  if (!entries.every(([key, fieldValue]) => isPatchField(key, fieldValue))) return null
  const setEntries = entries.filter(([, fieldValue]) => fieldValue !== undefined)

  return Object.fromEntries(setEntries) as AdapterStepPatch
}
