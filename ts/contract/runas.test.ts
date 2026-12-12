// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import vectors from '../../vectors/runas/services.json'
import { RUNAS_CLASSES, RUNAS_WHEN_UNDECLARED, declaresRoot, unknownRunasDeclarations } from './index.js'

describe('runas classes', () => {
  it('lists the classes the shared vectors list', () => {
    expect([...RUNAS_CLASSES]).toEqual(vectors.classes)
  })

  it('runs a service with no runas as the class the vectors name', () => {
    expect(RUNAS_WHEN_UNDECLARED).toBe(vectors.when_undeclared)
  })

  it.each(vectors.cases)('says whether $label asks for root', ({ services, declares_root }) => {
    expect(declaresRoot(services)).toBe(declares_root)
  })

  it.each(vectors.cases)('reports the runas of $label that names no class', ({ services, unknown }) => {
    expect(unknownRunasDeclarations(services)).toEqual(unknown)
  })
})
