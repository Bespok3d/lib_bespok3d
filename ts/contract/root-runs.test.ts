// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import vectors from '../../vectors/runas/root-runs.json'
import { rootRunsPluginFiles } from './index.js'

describe('whether root runs what a plugin ships', () => {
  it.each(vectors.cases)('answers for $label', ({ manifest, root_runs }) => {
    expect(rootRunsPluginFiles(manifest)).toBe(root_runs)
  })
})
