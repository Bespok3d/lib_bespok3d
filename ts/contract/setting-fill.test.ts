// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import textVectors from '../../vectors/setting-fill/settings-as-text.json'
import startingVectors from '../../vectors/setting-fill/starting-text.json'
import requiredVectors from '../../vectors/setting-fill/required.json'
import {
  isPlainSettingValue,
  isRequiredSetting,
  settingAsText,
  startingSettingText,
  untouchedSettingText,
} from './index.js'

describe('a setting written as text', () => {
  it.each(textVectors.cases)('$label', ({ value, text }) => {
    expect(settingAsText(value)).toBe(text)
  })
})

describe('a setting before anyone chose a value', () => {
  it.each(startingVectors.cases)('$label is untouched', ({ setting, untouched }) => {
    expect(untouchedSettingText(setting)).toBe(untouched)
  })

  it.each(startingVectors.cases)('$label starts', ({ setting, starting }) => {
    expect(startingSettingText(setting)).toBe(starting)
  })
})

describe('a setting that must be given a value', () => {
  it.each(requiredVectors.cases)('$label', ({ setting, required }) => {
    expect(isRequiredSetting(setting)).toBe(required)
  })

  // JSON has no NaN, so this case cannot live in the shared vectors.
  it('is not asked for by a mark that is not a number', () => {
    expect(isRequiredSetting({ required: Number.NaN })).toBe(false)
  })
})

describe('a plain setting value', () => {
  it.each([['box.local'], [2.5], [false]])('%j is one a config file can hold', (declared) => {
    expect(isPlainSettingValue(declared)).toBe(true)
  })

  it.each([[null], [undefined], [[]], [{}], [Number.NaN], [Number.POSITIVE_INFINITY]])('%j is not', (declared) => {
    expect(isPlainSettingValue(declared)).toBe(false)
  })
})
