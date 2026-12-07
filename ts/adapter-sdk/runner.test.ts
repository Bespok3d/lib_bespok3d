// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import type { AdapterClient } from './api.js'
import { PORT_HANDOFF_MESSAGE, type SandboxMessage } from './messages.js'
import { serveAdapter, type PortHandoffEvent, type SandboxPage, type SandboxPort } from './runner.js'

interface FakeHost {
  page: SandboxPage
  port: SandboxPort
  sentToHost: SandboxMessage[]
  handOver(event: PortHandoffEvent): void
  deliver(message: unknown): void
}

function fakeHost(): FakeHost {
  const sentToHost: SandboxMessage[] = []
  const pageListeners = new Set<(event: PortHandoffEvent) => void>()
  const portListeners: Array<(event: { data: unknown }) => void> = []
  const port: SandboxPort = {
    postMessage: (message) => { sentToHost.push(message as SandboxMessage) },
    addEventListener: (_type, listener) => { portListeners.push(listener) },
    start: () => undefined,
  }
  const page: SandboxPage = {
    addEventListener: (_type, listener) => { pageListeners.add(listener) },
    removeEventListener: (_type, listener) => { pageListeners.delete(listener) },
  }

  return {
    page,
    port,
    sentToHost,
    handOver: (event) => { [...pageListeners].forEach((listener) => listener(event)) },
    deliver: (message) => { portListeners.forEach((listener) => listener({ data: message })) },
  }
}

// This contract builds without the DOM and Node libraries; the test runner provides the timer.
declare function setTimeout(callback: () => void, delayMs: number): unknown

const CTX = { printerId: 'printer-1', ip: '192.0.2.10', runtimeUser: 'lava' }

function settle(): Promise<void> {
  return new Promise((resolve) => { setTimeout(resolve, 0) })
}

const HOSTNAME_CLIENT: AdapterClient = {
  sdkVersion: 1,
  steps: [{
    id: 'read-hostname',
    label: 'Read hostname',
    detail: 'Asks the printer its name',
    run: async (sdk) => {
      const hostname = await sdk.printer.exec('hostname')

      return { daemonCert: hostname }
    },
  }],
}

describe('serveAdapter', () => {
  it('says hello with its version and steps once the port is handed over', () => {
    const host = fakeHost()
    serveAdapter(HOSTNAME_CLIENT, host.page)
    host.handOver({ data: 'something else', ports: [host.port] })
    expect(host.sentToHost).toEqual([])
    host.handOver({ data: PORT_HANDOFF_MESSAGE, ports: [host.port] })

    expect(host.sentToHost).toEqual([{
      kind: 'hello',
      sdkVersion: 1,
      steps: [{ id: 'read-hostname', label: 'Read hostname', detail: 'Asks the printer its name' }],
    }])
  })

  it('turns an SDK call into a call message and returns the step patch', async () => {
    const host = fakeHost()
    serveAdapter(HOSTNAME_CLIENT, host.page)
    host.handOver({ data: PORT_HANDOFF_MESSAGE, ports: [host.port] })
    host.deliver({ kind: 'run-step', runId: 1, stepId: 'read-hostname', ctx: CTX })
    await settle()
    expect(host.sentToHost[1]).toEqual({ kind: 'call', callId: 1, method: 'printer.exec', args: ['hostname'] })
    host.deliver({ kind: 'call-result', callId: 1, ok: true, value: 'u1-test' })
    await settle()

    expect(host.sentToHost[2]).toEqual({ kind: 'step-done', runId: 1, patch: { daemonCert: 'u1-test' } })
    expect(host.sentToHost).toHaveLength(3)
  })

  it('reports a failed call as a failed step', async () => {
    const host = fakeHost()
    serveAdapter(HOSTNAME_CLIENT, host.page)
    host.handOver({ data: PORT_HANDOFF_MESSAGE, ports: [host.port] })
    host.deliver({ kind: 'run-step', runId: 1, stepId: 'read-hostname', ctx: CTX })
    await settle()
    host.deliver({ kind: 'call-result', callId: 1, ok: false, error: 'permission denied' })
    await settle()

    expect(host.sentToHost.slice(2)).toEqual([{ kind: 'step-failed', runId: 1, error: 'permission denied' }])
  })

  it('ends a step only after the calls it did not await are answered', async () => {
    const host = fakeHost()
    const loggingClient: AdapterClient = {
      sdkVersion: 1,
      steps: [{ id: 'log-only', label: 'Log', detail: 'Logs without waiting', run: async (sdk) => { void sdk.log('info', 'started') } }],
    }
    serveAdapter(loggingClient, host.page)
    host.handOver({ data: PORT_HANDOFF_MESSAGE, ports: [host.port] })
    host.deliver({ kind: 'run-step', runId: 1, stepId: 'log-only', ctx: CTX })
    await settle()
    expect(host.sentToHost.slice(1)).toEqual([{ kind: 'call', callId: 1, method: 'log', args: ['info', 'started'] }])
    host.deliver({ kind: 'call-result', callId: 1, ok: true, value: undefined })
    await settle()

    expect(host.sentToHost.slice(2)).toEqual([{ kind: 'step-done', runId: 1, patch: {} }])
  })

  it('fails a call whose arguments the port cannot send, and the step with it', async () => {
    const host = fakeHost()
    host.port.postMessage = (message) => {
      if ((message as SandboxMessage).kind === 'call') throw new Error('could not be cloned')
      host.sentToHost.push(message as SandboxMessage)
    }
    serveAdapter(HOSTNAME_CLIENT, host.page)
    host.handOver({ data: PORT_HANDOFF_MESSAGE, ports: [host.port] })
    host.deliver({ kind: 'run-step', runId: 1, stepId: 'read-hostname', ctx: CTX })
    await settle()

    expect(host.sentToHost.slice(1)).toEqual([{ kind: 'step-failed', runId: 1, error: 'could not be cloned' }])
  })

  it('reports an unknown step as a failed step', async () => {
    const host = fakeHost()
    serveAdapter(HOSTNAME_CLIENT, host.page)
    host.handOver({ data: PORT_HANDOFF_MESSAGE, ports: [host.port] })
    host.deliver({ kind: 'run-step', runId: 2, stepId: 'missing', ctx: CTX })
    await settle()

    expect(host.sentToHost.slice(1)).toEqual([{ kind: 'step-failed', runId: 2, error: 'Unknown step missing' }])
  })
})
