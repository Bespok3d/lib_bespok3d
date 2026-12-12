// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The printer declining a plugin because a setting it needs has no value. The daemon tells the app in
// two places: the `error` of a single install's or reconfigure's 409, and the reason of a batch row,
// which then carries the setting names as JSON. The Python half (`bespok3d_contract.missing_setting`)
// writes the same reason, byte for byte, and the shared vectors in `vectors/missing-setting/` hold
// both halves to it.

export const MISSING_SETTING_CODE = 'missing_setting'

const BATCH_REASON_PREFIX = `${MISSING_SETTING_CODE}: `

export function missingSettingBatchReason(settingNames: readonly string[]): string {
  return `${BATCH_REASON_PREFIX}${JSON.stringify(settingNames)}`
}

// The names of the settings a batch row says the printer refused its plugin for. Null for any other
// reason, and for a reason whose names do not read as a JSON list, so the caller shows it as written.
export function batchReasonMissingSettings(reason: string): string[] | null {
  if (!reason.startsWith(BATCH_REASON_PREFIX)) return null
  const parsed = parsedJsonOrNull(reason.slice(BATCH_REASON_PREFIX.length))

  return Array.isArray(parsed) ? parsed.map(String) : null
}

function parsedJsonOrNull(encoded: string): unknown {
  try {
    return JSON.parse(encoded)
  } catch {
    return null
  }
}
