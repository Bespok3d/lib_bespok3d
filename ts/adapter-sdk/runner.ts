// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The client side of the sandbox port. An adapter client bundle calls serveAdapter(client) once;
// it waits for the port the preload hands over, introduces the client, then runs the steps the app
// asks for and turns every SDK call into a message.
import type { AdapterClient, AdapterClientStep, AdapterLogLevel, AdapterSdk, AdapterStepInfo } from './api.js'
import {
  PORT_HANDOFF_MESSAGE,
  parseHostMessage,
  type CallResultMessage,
  type RunStepMessage,
  type SandboxMessage,
  type SdkMethod,
} from './messages.js'

// Structural stand-ins for the DOM types, so this contract builds without the DOM library.
export interface SandboxPort {
  postMessage(message: unknown): void
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void
  start(): void
}

export interface PortHandoffEvent { data: unknown; ports: readonly SandboxPort[] }

export interface SandboxPage {
  addEventListener(type: 'message', listener: (event: PortHandoffEvent) => void): void
  removeEventListener(type: 'message', listener: (event: PortHandoffEvent) => void): void
}

interface PendingCall {
  resolve(value: unknown): void
  reject(error: Error): void
}

type HostCall = (method: SdkMethod, args: unknown[]) => Promise<unknown>

function stepInfo({ id, label, detail }: AdapterStepInfo): AdapterStepInfo {
  return { id, label, detail }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

// The host answers each method with the type the contract names, so the casts below only restate it.
function buildSdk(call: HostCall): AdapterSdk {
  return {
    printer: {
      exec: (command) => call('printer.exec', [command]) as Promise<string>,
      execWithInput: (command, input) => call('printer.execWithInput', [command, input]) as Promise<string>,
      read: (remotePath) => call('printer.read', [remotePath]) as Promise<string>,
      write: async (remotePath, content) => { await call('printer.write', [remotePath, content]) },
      waitBack: () => call('printer.waitBack', []) as Promise<{ ip: string }>,
    },
    package: {
      read: (packagePath) => call('package.read', [packagePath]) as Promise<Uint8Array>,
      list: (packageDirectory) => call('package.list', [packageDirectory]) as Promise<string[]>,
    },
    daemonPackage: {
      read: (packagePath) => call('daemonPackage.read', [packagePath]) as Promise<Uint8Array>,
    },
    progress: async (hint, stepFraction) => { await call('progress', [hint, stepFraction]) },
    log: async (level: AdapterLogLevel, text) => { await call('log', [level, text]) },
  }
}

class AdapterServer {
  private readonly client: AdapterClient
  private readonly page: SandboxPage
  private port: SandboxPort | null = null
  private lastCallId = 0
  private readonly pendingCalls = new Map<number, PendingCall>()
  private readonly callsInFlight = new Set<Promise<void>>()
  private readonly sdk = buildSdk((method, args) => this.call(method, args))

  constructor(client: AdapterClient, page: SandboxPage) {
    this.client = client
    this.page = page
  }

  listen(): void {
    this.page.addEventListener('message', this.onHandoff)
  }

  private readonly onHandoff = (event: PortHandoffEvent): void => {
    if (event.data !== PORT_HANDOFF_MESSAGE || event.ports.length !== 1) return
    this.page.removeEventListener('message', this.onHandoff)
    this.port = event.ports[0]
    this.port.addEventListener('message', this.onHostMessage)
    this.port.start()
    this.send({ kind: 'hello', sdkVersion: this.client.sdkVersion, steps: this.client.steps.map(stepInfo) })
  }

  private readonly onHostMessage = (event: { data: unknown }): void => {
    const message = parseHostMessage(event.data)
    if (message === null) return
    if (message.kind === 'call-result') {
      this.settleCall(message)

      return
    }
    void this.runStep(message)
  }

  private settleCall(result: CallResultMessage): void {
    const pending = this.pendingCalls.get(result.callId)
    if (pending === undefined) return
    this.pendingCalls.delete(result.callId)
    if (result.ok) pending.resolve(result.value)
    else pending.reject(new Error(result.error))
  }

  private async runStep(message: RunStepMessage): Promise<void> {
    const step = this.client.steps.find((candidate) => candidate.id === message.stepId)
    if (step === undefined) {
      this.send({ kind: 'step-failed', runId: message.runId, error: `Unknown step ${message.stepId}` })

      return
    }
    const stepEnd = await this.runClientStep(step, message)
    // The app refuses a step that ends while its calls still run; a call the step did not await
    // is let finish first.
    await Promise.all([...this.callsInFlight])
    this.send(stepEnd)
  }

  private async runClientStep(step: AdapterClientStep, message: RunStepMessage): Promise<SandboxMessage> {
    try {
      const patch = await step.run(this.sdk, Object.freeze({ ...message.ctx }))

      return { kind: 'step-done', runId: message.runId, patch: patch ?? {} }
    } catch (error) {
      return { kind: 'step-failed', runId: message.runId, error: errorText(error) }
    }
  }

  private call(method: SdkMethod, args: unknown[]): Promise<unknown> {
    this.lastCallId += 1
    const callId = this.lastCallId
    const result = new Promise((resolve, reject) => {
      this.pendingCalls.set(callId, { resolve, reject })
      this.sendCall(callId, method, args)
    })
    this.trackCall(result)

    return result
  }

  private trackCall(result: Promise<unknown>): void {
    const settled = result.then(() => undefined, () => undefined)
    this.callsInFlight.add(settled)
    void settled.then(() => this.callsInFlight.delete(settled))
  }

  // Arguments the port cannot clone make postMessage throw; the call then fails and is forgotten.
  private sendCall(callId: number, method: SdkMethod, args: unknown[]): void {
    try {
      this.send({ kind: 'call', callId, method, args })
    } catch (sendError) {
      const pending = this.pendingCalls.get(callId)
      this.pendingCalls.delete(callId)
      pending?.reject(sendError instanceof Error ? sendError : new Error(String(sendError)))
    }
  }

  private send(message: SandboxMessage): void {
    this.port?.postMessage(message)
  }
}

function currentPage(): SandboxPage {
  return globalThis as unknown as SandboxPage
}

// Call it while the client script first runs: the preload hands the port over once, right after load.
export function serveAdapter(client: AdapterClient, page: SandboxPage = currentPage()): void {
  new AdapterServer(client, page).listen()
}
