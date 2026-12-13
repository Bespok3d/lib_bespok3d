// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// How a plugin setting is filled before anyone chooses a value, and whether it must be given one.
// The app shows this value on the install form and the printer uses it for an install with no form
// (an update that adds the setting, a recovery), so both must start a setting at the same text or the
// printer refuses as missing what the app considered answered. The Python half
// (`bespok3d_contract.setting_fill`) holds the same rule, and the shared vectors in
// `vectors/setting-fill/` hold both halves to it.

// A setting as a manifest declares it. Every key is whatever the manifest wrote, so nothing is
// trusted to be the right kind.
export interface DeclaredSetting {
  type?: unknown
  default?: unknown
  options?: unknown
  offValue?: unknown
  required?: unknown
}

const TOGGLE_OFF_WHEN_UNDECLARED = 'false'
const NO_TEXT = ''

export type PlainSettingValue = string | number | boolean

// Text, a number or a switch state: the values a config file can hold. Anything else, null included,
// reads as not declared, and so does NaN or Infinity, which no JSON manifest can hold.
export function isPlainSettingValue(declared: unknown): declared is PlainSettingValue {
  if (typeof declared === 'number') return Number.isFinite(declared)

  return typeof declared === 'string' || typeof declared === 'boolean'
}

// A switch state is the manifest's lowercase "true" or "false", a missing value is empty, and a
// number is written as JavaScript writes it.
export function settingAsText(value: PlainSettingValue | null | undefined): string {
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (value === null || value === undefined) return NO_TEXT

  return String(value)
}

function toggleOffText(setting: DeclaredSetting): string {
  return isPlainSettingValue(setting.offValue) ? settingAsText(setting.offValue) : TOGGLE_OFF_WHEN_UNDECLARED
}

function firstOptionText(setting: DeclaredSetting): string {
  const firstOption: unknown = Array.isArray(setting.options) ? setting.options[0] : undefined

  return isPlainSettingValue(firstOption) ? settingAsText(firstOption) : NO_TEXT
}

// What a setting means when nobody ever chose a value: a switch is off, a dropdown shows its first
// option, and any other setting is empty.
export function untouchedSettingText(setting: DeclaredSetting): string {
  if (setting.type === 'toggle') return toggleOffText(setting)
  if (setting.type === 'select') return firstOptionText(setting)

  return NO_TEXT
}

export function startingSettingText(setting: DeclaredSetting): string {
  return isPlainSettingValue(setting.default) ? settingAsText(setting.default) : untouchedSettingText(setting)
}

// Any value JavaScript reads as true asks for the setting, a "true" written as text included, so the
// setting is asked for at install instead of the plugin failing later without it.
export function isRequiredSetting(setting: DeclaredSetting): boolean {
  return Boolean(setting.required)
}
