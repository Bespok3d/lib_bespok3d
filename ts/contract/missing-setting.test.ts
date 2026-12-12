// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import vectors from '../../vectors/missing-setting/batch-reasons.json'
import { MISSING_SETTING_CODE, batchReasonMissingSettings, missingSettingBatchReason } from './index.js'

describe('missing-setting batch reason', () => {
  it('is the code the daemon sends', () => {
    expect(MISSING_SETTING_CODE).toBe('missing_setting')
  })

  it.each(vectors.encoded)('writes $reason', ({ settings, reason }) => {
    expect(missingSettingBatchReason(settings)).toBe(reason)
  })

  it.each(vectors.encoded)('reads back the names of $reason', ({ settings, reason }) => {
    expect(batchReasonMissingSettings(reason)).toEqual(settings)
  })

  it.each(vectors.decoded)('reads $reason', ({ reason, settings }) => {
    expect(batchReasonMissingSettings(reason)).toEqual(settings)
  })
})
