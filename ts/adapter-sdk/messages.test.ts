// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { parseHostMessage, parseSandboxMessage } from './messages.js'

const STEP = { id: 'write-layer', label: 'Write layer', detail: 'Unlock the overlay' }

describe('parseSandboxMessage', () => {
  it('parses each sandbox message kind', () => {
    expect(parseSandboxMessage({ kind: 'sandbox-report', sandboxed: true })).toEqual({ kind: 'sandbox-report', sandboxed: true })
    expect(parseSandboxMessage({ kind: 'hello', sdkVersion: 1, steps: [STEP] })).toEqual({ kind: 'hello', sdkVersion: 1, steps: [STEP] })
    expect(parseSandboxMessage({ kind: 'call', callId: 1, method: 'printer.exec', args: ['hostname'] }))
      .toEqual({ kind: 'call', callId: 1, method: 'printer.exec', args: ['hostname'] })
    expect(parseSandboxMessage({ kind: 'step-done', runId: 2, patch: {} })).toEqual({ kind: 'step-done', runId: 2, patch: {} })
    expect(parseSandboxMessage({ kind: 'step-failed', runId: 2, error: 'boom' })).toEqual({ kind: 'step-failed', runId: 2, error: 'boom' })
  })

  it('keeps only the three step fields a client declares', () => {
    const parsed = parseSandboxMessage({ kind: 'hello', sdkVersion: 1, steps: [{ ...STEP, run: 'x' }] })

    expect(parsed).toEqual({ kind: 'hello', sdkVersion: 1, steps: [STEP] })
  })

  it('drops malformed or unknown messages', () => {
    expect(parseSandboxMessage(null)).toBeNull()
    expect(parseSandboxMessage({ kind: 'toString' })).toBeNull()
    expect(parseSandboxMessage({ kind: 'call', callId: 1, method: 'fs.read', args: [] })).toBeNull()
    expect(parseSandboxMessage({ kind: 'call', callId: 0, method: 'printer.exec', args: [] })).toBeNull()
    expect(parseSandboxMessage({ kind: 'call', callId: 1, method: 'printer.exec', args: 'ls' })).toBeNull()
    expect(parseSandboxMessage({ kind: 'hello', sdkVersion: 1, steps: [STEP, STEP] })).toBeNull()
    expect(parseSandboxMessage({ kind: 'hello', sdkVersion: 1, steps: [] })).toBeNull()
    const tooManySteps = Array.from({ length: 101 }, (_unused, index) => ({ ...STEP, id: `step-${index}` }))
    expect(parseSandboxMessage({ kind: 'hello', sdkVersion: 1, steps: tooManySteps })).toBeNull()
    expect(parseSandboxMessage({ kind: 'hello', sdkVersion: 1, steps: [{ ...STEP, id: '' }] })).toBeNull()
    expect(parseSandboxMessage({ kind: 'hello', sdkVersion: 1, steps: [{ ...STEP, label: 'x'.repeat(1001) }] })).toBeNull()
    expect(parseSandboxMessage({ kind: 'hello', sdkVersion: 1, steps: [{ ...STEP, detail: 'x'.repeat(1001) }] })).toBeNull()
    expect(parseSandboxMessage({ kind: 'sandbox-report', sandboxed: 'yes' })).toBeNull()
    expect(parseSandboxMessage({ kind: 'step-failed', runId: 1 })).toBeNull()
  })
})

describe('parseHostMessage', () => {
  it('parses a run-step and both call results', () => {
    const ctx = { printerId: 'printer-1', ip: '192.0.2.10', runtimeUser: 'lava' }

    expect(parseHostMessage({ kind: 'run-step', runId: 1, stepId: 'write-layer', ctx })).toEqual({ kind: 'run-step', runId: 1, stepId: 'write-layer', ctx })
    expect(parseHostMessage({ kind: 'call-result', callId: 3, ok: true, value: 'u1' })).toEqual({ kind: 'call-result', callId: 3, ok: true, value: 'u1' })
    expect(parseHostMessage({ kind: 'call-result', callId: 3, ok: false, error: 'no' })).toEqual({ kind: 'call-result', callId: 3, ok: false, error: 'no' })
  })

  it('drops malformed host messages', () => {
    expect(parseHostMessage({ kind: 'run-step', runId: 1, stepId: 'x' })).toBeNull()
    expect(parseHostMessage({ kind: 'call-result', callId: 3, ok: false })).toBeNull()
    expect(parseHostMessage('run-step')).toBeNull()
  })
})
