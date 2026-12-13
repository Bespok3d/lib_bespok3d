// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import vectors from '../../vectors/refusal/refusals.json'
import {
  REFUSAL_CODE_PARAMS,
  REFUSAL_KINDS,
  REFUSAL_PARAM_SHAPES,
  REFUSAL_PREFIX,
  CODED_REFUSALS_HEADER,
  codedRefusal,
  decodedRefusal,
  isKnownRefusal,
  isRefusalCode,
  type RefusalCode,
} from './index.js'

// The vectors' parameters are one JSON type for every code, so they reach the typed writer unchecked.
function writtenRefusal(code: string, params: object, message: string): string {
  if (!isRefusalCode(code)) throw new Error(`no refusal code ${code}`)
  return codedRefusal<RefusalCode>(code, params as never, message)
}

describe('refusal kinds and codes', () => {
  it('are the kinds the Python half declares', () => {
    expect(REFUSAL_KINDS).toEqual(vectors.kinds)
  })

  it('are the codes and parameters the Python half declares', () => {
    expect(REFUSAL_CODE_PARAMS).toEqual(vectors.codes)
    expect(REFUSAL_PARAM_SHAPES).toEqual(vectors.shapes)
    expect(REFUSAL_PREFIX).toBe(vectors.prefix)
    expect(CODED_REFUSALS_HEADER).toBe(vectors.header)
  })

  it('knows only the declared codes', () => {
    expect(isRefusalCode('conflict')).toBe(true)
    expect(isRefusalCode('toString')).toBe(false)
  })
})

describe('coded refusal', () => {
  it.each(vectors.encoded)('writes $code byte for byte as the Python half', ({ code, params, message, text }) => {
    expect(writtenRefusal(code, params, message)).toBe(text)
  })

  it.each(vectors.encoded)('reads back $code', ({ code, params, message, text }) => {
    expect(decodedRefusal(text)).toEqual({ code, params, message })
  })

  it.each(vectors.decoded)('reads $text', ({ text, refusal }) => {
    expect(decodedRefusal(text)).toEqual(refusal)
  })

  it.each(vectors.decoded.filter((entry) => entry.refusal !== null))('knows whether it can translate $text', ({ text, known }) => {
    const refusal = decodedRefusal(text)

    expect(refusal !== null && isKnownRefusal(refusal)).toBe(known)
  })

  it('reads a refusal followed by a long log at once', () => {
    const refusal = { code: 'conflict', params: { plugins: ['fluidd'] }, message: 'm' }
    const log = '{"line": {"step": 1}}\n'.repeat(100_000)

    expect(decodedRefusal(`${REFUSAL_PREFIX}${JSON.stringify(refusal)} ${log}`)).toEqual(refusal)
    expect(decodedRefusal(`${REFUSAL_PREFIX}{"code":"conflict" ${log}`)).toBeNull()
  })

  it.each([
    ['an unknown parameter', 'conflict', { plugins: ['x'], plugin: 'x' }],
    ['a missing parameter', 'ui_module_misnamed', { plugin: 'x' }],
    ['one name for a list', 'runas_unmapped', { plugin: 'x', users: 'klipper' }],
  ])('refuses to write %s, as the Python half does', (_case, code, params) => {
    expect(() => writtenRefusal(code, params, 'm')).toThrow(code)
  })
})
