// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The messages that cross the one port between an adapter sandbox and the app. Everything arriving
// from the sandbox is untrusted client output, so the app parses it with these guards and drops
// anything malformed.
import type { AdapterStepContext, AdapterStepInfo } from './api.js'

// The window message the sandbox preload uses to hand the port to the page.
export const PORT_HANDOFF_MESSAGE = 'adapter-sandbox:port'

export const SDK_METHODS = [
  'printer.exec',
  'printer.execWithInput',
  'printer.read',
  'printer.write',
  'printer.waitBack',
  'package.read',
  'package.list',
  'daemonPackage.read',
  'progress',
  'log',
] as const

export type SdkMethod = (typeof SDK_METHODS)[number]

// Sent by the preload, before the page can touch the port.
export interface SandboxReportMessage { kind: 'sandbox-report'; sandboxed: boolean }
export interface HelloMessage { kind: 'hello'; sdkVersion: unknown; steps: AdapterStepInfo[] }
export interface CallMessage { kind: 'call'; callId: number; method: SdkMethod; args: unknown[] }
export interface StepDoneMessage { kind: 'step-done'; runId: number; patch: unknown }
export interface StepFailedMessage { kind: 'step-failed'; runId: number; error: string }

export type SandboxMessage =
  | SandboxReportMessage
  | HelloMessage
  | CallMessage
  | StepDoneMessage
  | StepFailedMessage

export interface RunStepMessage { kind: 'run-step'; runId: number; stepId: string; ctx: AdapterStepContext }
export type CallResultMessage =
  | { kind: 'call-result'; callId: number; ok: true; value: unknown }
  | { kind: 'call-result'; callId: number; ok: false; error: string }

export type HostMessage = RunStepMessage | CallResultMessage

type MessageFields = Readonly<Record<string, unknown>>

function isMessageFields(data: unknown): data is MessageFields {
  return typeof data === 'object' && data !== null && !Array.isArray(data)
}

function isSequenceNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

// Step texts reach the app's screens; a client may not flood them.
const STEP_TEXT_MAX_LENGTH = 1000
const STEP_LIST_MAX_LENGTH = 100

function isStepText(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= STEP_TEXT_MAX_LENGTH
}

function isStepInfo(value: unknown): value is AdapterStepInfo {
  if (!isMessageFields(value)) return false

  return isStepText(value.id) && isStepText(value.label) && typeof value.detail === 'string' && value.detail.length <= STEP_TEXT_MAX_LENGTH
}

function hasUniqueIds(steps: AdapterStepInfo[]): boolean {
  return new Set(steps.map((step) => step.id)).size === steps.length
}

function isStepList(value: unknown): value is AdapterStepInfo[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > STEP_LIST_MAX_LENGTH || !value.every(isStepInfo)) return false

  return hasUniqueIds(value)
}

function isSdkMethod(value: unknown): value is SdkMethod {
  return SDK_METHODS.some((method) => method === value)
}

function parseHello(fields: MessageFields): HelloMessage | null {
  if (!isStepList(fields.steps)) return null
  const steps = fields.steps.map(({ id, label, detail }) => ({ id, label, detail }))

  return { kind: 'hello', sdkVersion: fields.sdkVersion, steps }
}

function parseCall(fields: MessageFields): CallMessage | null {
  if (!isSequenceNumber(fields.callId) || !isSdkMethod(fields.method) || !Array.isArray(fields.args)) return null

  return { kind: 'call', callId: fields.callId, method: fields.method, args: fields.args }
}

function parseStepEnd(fields: MessageFields): StepDoneMessage | StepFailedMessage | null {
  if (!isSequenceNumber(fields.runId)) return null
  if (fields.kind === 'step-done') return { kind: 'step-done', runId: fields.runId, patch: fields.patch }
  if (typeof fields.error !== 'string') return null

  return { kind: 'step-failed', runId: fields.runId, error: fields.error }
}

function parseSandboxReport(fields: MessageFields): SandboxReportMessage | null {
  if (typeof fields.sandboxed !== 'boolean') return null

  return { kind: 'sandbox-report', sandboxed: fields.sandboxed }
}

const SANDBOX_MESSAGE_PARSERS: Record<SandboxMessage['kind'], (fields: MessageFields) => SandboxMessage | null> = {
  'sandbox-report': parseSandboxReport,
  hello: parseHello,
  call: parseCall,
  'step-done': parseStepEnd,
  'step-failed': parseStepEnd,
}

export function parseSandboxMessage(data: unknown): SandboxMessage | null {
  if (!isMessageFields(data) || typeof data.kind !== 'string') return null
  if (!Object.hasOwn(SANDBOX_MESSAGE_PARSERS, data.kind)) return null

  return SANDBOX_MESSAGE_PARSERS[data.kind as SandboxMessage['kind']](data)
}

function parseCallResult(fields: MessageFields): CallResultMessage | null {
  if (!isSequenceNumber(fields.callId)) return null
  if (fields.ok === true) return { kind: 'call-result', callId: fields.callId, ok: true, value: fields.value }
  if (typeof fields.error !== 'string') return null

  return { kind: 'call-result', callId: fields.callId, ok: false, error: fields.error }
}

function parseRunStep(fields: MessageFields): RunStepMessage | null {
  if (!isSequenceNumber(fields.runId) || typeof fields.stepId !== 'string' || !isMessageFields(fields.ctx)) return null

  return { kind: 'run-step', runId: fields.runId, stepId: fields.stepId, ctx: fields.ctx as unknown as AdapterStepContext }
}

export function parseHostMessage(data: unknown): HostMessage | null {
  if (!isMessageFields(data)) return null
  if (data.kind === 'call-result') return parseCallResult(data)
  if (data.kind === 'run-step') return parseRunStep(data)

  return null
}
