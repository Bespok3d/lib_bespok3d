// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const RUFF_CONFIG = readFileSync(new URL('./ruff.toml', import.meta.url), 'utf8')

describe('shared ruff config', () => {
  it('targets the printer Python 3.11, so ruff never falls back to its own default', () => {
    assert.match(RUFF_CONFIG, /^target-version = "py311"$/m)
  })
})
