// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The printer declining what it was asked to do. A refusal reaches the app two ways: the `error` KIND
// of a 409, and a CODED refusal, a code with its parameters plus the printer's English sentence, in a
// 409's message, a batch row's reason or a failed step's label. The app writes the sentence from the
// code and its parameters in the user's language, and shows the English one only for a code it does not
// know. The Python half (`bespok3d_contract.refusal`) writes the same bytes, and the shared vectors in
// `vectors/refusal/` hold both halves to them.
import { MISSING_SETTING_CODE } from './missing-setting.js'
import { isJsonRecord } from './json-record.js'

export const REFUSAL_KIND = {
  incompatiblePair: 'incompatible_pair',
  blocked: 'blocked',
  conflict: 'conflict',
  dependents: 'dependents',
  requirement: 'requirement',
  missingSetting: MISSING_SETTING_CODE,
  integrity: 'integrity',
  placement: 'placement',
  needsRecover: 'needs_recover',
} as const

export type RefusalKind = (typeof REFUSAL_KIND)[keyof typeof REFUSAL_KIND]

export const REFUSAL_KINDS: readonly RefusalKind[] = Object.values(REFUSAL_KIND)

// Each parameter carries one name, or a list of names. A name means the same thing in every code.
export const REFUSAL_PARAM_SHAPES = {
  side: 'one',
  required: 'one',
  running: 'one',
  actions: 'list',
  plugins: 'list',
  services: 'list',
  plugin: 'one',
  module: 'one',
  users: 'list',
  script: 'one',
  user: 'one',
} as const

export type RefusalParamName = keyof typeof REFUSAL_PARAM_SHAPES

// Each code with the names of the parameters it carries, in the order they are written.
export const REFUSAL_CODE_PARAMS = {
  incompatible_pair: ['side', 'required', 'running'],
  blocked: ['actions'],
  conflict: ['plugins'],
  dependents: ['plugins'],
  requirement: ['services'],
  undeclared_permission: ['plugin'],
  unreadable_install: ['plugin'],
  ui_modules_unsupported: [],
  ui_module_misnamed: ['plugin', 'module'],
  runas_unmapped: ['plugin', 'users'],
  managed_services_unsupported: ['script'],
  service_user_unmapped: ['script', 'user'],
  kernel_modules_unsupported: ['script'],
  dependency_not_installed: ['plugin'],
  dependency_not_updated: ['plugin'],
} as const satisfies Record<string, readonly RefusalParamName[]>

export type RefusalCode = keyof typeof REFUSAL_CODE_PARAMS

export type RefusalParam = string | readonly string[]

type RefusalParamValue<Name extends RefusalParamName> = (typeof REFUSAL_PARAM_SHAPES)[Name] extends 'list'
  ? readonly string[]
  : string

export type RefusalParamsOf<Code extends RefusalCode> = {
  readonly [Name in (typeof REFUSAL_CODE_PARAMS)[Code][number]]: RefusalParamValue<Name>
}

export interface CodedRefusal {
  readonly code: string
  readonly params: Readonly<Record<string, RefusalParam>>
  readonly message: string
}

// A refusal whose code is known and whose parameters are that code's own, narrowed by its code.
export type KnownRefusal = {
  [Code in RefusalCode]: { readonly code: Code; readonly params: RefusalParamsOf<Code>; readonly message: string }
}[RefusalCode]

export const REFUSAL_PREFIX = 'refusal: '

// An app that reads coded refusals sends this header with every request. A request without it
// comes from an older app, so the daemon sends it the English sentence alone instead.
export const CODED_REFUSALS_HEADER = 'X-Bespok3d-Coded-Refusals'

export function isRefusalCode(code: string): code is RefusalCode {
  return Object.hasOwn(REFUSAL_CODE_PARAMS, code)
}

// Throws for parameters other than the code's own, as the Python half does: the app would show the
// English sentence for them, so the mistake is caught where it is written.
export function codedRefusal<Code extends RefusalCode>(code: Code, params: RefusalParamsOf<Code>, message: string): string {
  if (!hasDeclaredParams(code, params)) throw new Error(`refusal ${code} takes the parameters ${REFUSAL_CODE_PARAMS[code].join(', ')}`)
  const paramNames: readonly RefusalParamName[] = REFUSAL_CODE_PARAMS[code]
  const writtenParams: Readonly<Record<string, RefusalParam>> = params
  const orderedParams = Object.fromEntries(paramNames.map((name) => [name, writtenParams[name]]))

  return `${REFUSAL_PREFIX}${JSON.stringify({ code, params: orderedParams, message })}`
}

// A refusal the app can write in the user's language. One from a newer or older printer, with a code
// or parameters this version does not declare, is not: the app shows its English message instead.
export function isKnownRefusal(refusal: CodedRefusal): refusal is KnownRefusal {
  return isRefusalCode(refusal.code) && hasDeclaredParams(refusal.code, refusal.params)
}

function hasDeclaredParams(code: RefusalCode, params: Readonly<Record<string, RefusalParam>>): boolean {
  const paramNames: readonly RefusalParamName[] = REFUSAL_CODE_PARAMS[code]

  return Object.keys(params).length === paramNames.length && paramNames.every((name) => fitsShape(name, params[name]))
}

function fitsShape(name: RefusalParamName, value: RefusalParam | undefined): boolean {
  if (REFUSAL_PARAM_SHAPES[name] === 'one') return typeof value === 'string'

  return Array.isArray(value) && value.every((entry) => typeof entry === 'string')
}

// The JSON object right after the prefix, up to the brace that closes it, so text after it is left out.
// A coded refusal nests one object, its parameters, so one nested level is all the pattern reads. A
// brace inside a string is part of the string. No two parts of the pattern can match the same
// character, so a long text after the refusal is read once, never retried.
const JSON_STRING = String.raw`"(?:[^"\\]|\\.)*"`
const BRACE_FREE_RUN = String.raw`(?:${JSON_STRING}|[^{}"])*`
const LEADING_REFUSAL_OBJECT = new RegExp(String.raw`^\s*(\{${BRACE_FREE_RUN}(?:\{${BRACE_FREE_RUN}\}${BRACE_FREE_RUN})*\})`)

// The coded refusal in a text, or null when it holds none. The text may carry something in front of it,
// such as the marker the app puts on a refusal or the wrapper an error gets crossing to the window, and
// something after it, such as the rest of a log. The code is not checked against the known ones: the
// caller shows the message for a code it does not know.
export function decodedRefusal(text: string): CodedRefusal | null {
  const start = text.indexOf(REFUSAL_PREFIX)
  if (start < 0) return null
  const encoded = LEADING_REFUSAL_OBJECT.exec(text.slice(start + REFUSAL_PREFIX.length))?.[1]
  const parsed = encoded === undefined ? null : parsedJsonOrNull(encoded)

  return isCodedRefusal(parsed) ? parsed : null
}

function isCodedRefusal(value: unknown): value is CodedRefusal {
  if (!isJsonRecord(value) || !isJsonRecord(value.params)) return false

  return typeof value.code === 'string' && typeof value.message === 'string' && Object.values(value.params).every(isRefusalParam)
}

function isRefusalParam(value: unknown): value is RefusalParam {
  return typeof value === 'string' || (Array.isArray(value) && value.every((entry) => typeof entry === 'string'))
}

function parsedJsonOrNull(encoded: string): unknown {
  try {
    return JSON.parse(encoded)
  } catch {
    return null
  }
}
