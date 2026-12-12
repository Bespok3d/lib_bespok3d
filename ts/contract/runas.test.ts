// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import vectors from '../../vectors/runas/services.json'
import printerVectors from '../../vectors/runas/printers.json'
import {
  RUNAS_CLASSES,
  RUNAS_FLAG_PREFIX,
  RUNAS_WHEN_UNDECLARED,
  declaredRunasClasses,
  declaresRoot,
  unknownRunasDeclarations,
  unmappedRunasClasses,
} from './index.js'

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

  it.each(vectors.cases)('lists the classes $label runs as', ({ services, classes }) => {
    expect(declaredRunasClasses(services)).toEqual(classes)
  })
})

describe('runas on a printer', () => {
  it('builds the flag the shared vectors name', () => {
    expect(RUNAS_FLAG_PREFIX).toBe(printerVectors.flag_prefix)
  })

  it.each(printerVectors.cases)('reports what is unmapped when $label', ({ classes, flags, unmapped }) => {
    expect(unmappedRunasClasses(classes, flags)).toEqual(unmapped)
  })
})
