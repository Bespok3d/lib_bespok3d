// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { functionalCoreRules } from './eslint-functional-core.mjs'

function restrictedSelectors() {
  return functionalCoreRules['no-restricted-syntax'].slice(1).map((restriction) => restriction.selector)
}

describe('shared functional-core lint rules', () => {
  it('holds every rule of the functional core', () => {
    const ruleNames = [
      'func-style',
      'no-restricted-syntax',
      'vars-on-top',
      'no-var',
      'id-length',
      '@typescript-eslint/no-unused-vars',
      'no-nested-ternary',
      'max-depth',
      'max-lines-per-function',
      'padding-line-between-statements',
    ]

    assert.deepEqual(Object.keys(functionalCoreRules).sort(), ruleNames.sort())
  })

  it('bans let, every imperative loop, a silent catch and data combinators used as loops', () => {
    const banned = [
      "VariableDeclaration[kind='let']",
      'ForStatement',
      'ForInStatement',
      'ForOfStatement',
      'WhileStatement',
      'DoWhileStatement',
      "CallExpression[callee.property.name='catch'] > ArrowFunctionExpression[body.type='BlockStatement'][body.body.length=0]",
      'CallExpression[callee.property.name=/^(forEach|reduce|reduceRight)$/] > :function[async=true]',
      'ExpressionStatement > CallExpression[callee.property.name=/^(map|filter)$/]',
    ]

    assert.deepEqual(restrictedSelectors(), banned)
  })

  it('holds nesting to two levels and logic functions to 40 lines', () => {
    assert.deepEqual(functionalCoreRules['max-depth'], ['error', { max: 2 }])
    assert.equal(functionalCoreRules['max-lines-per-function'][1].max, 40)
  })

  it('reports every rule as an error, never a warning a gate would let through', () => {
    const severities = Object.values(functionalCoreRules).map((setting) => (Array.isArray(setting) ? setting[0] : setting))

    assert.deepEqual(severities.filter((severity) => severity !== 'error' && severity !== 'off'), [])
  })
})
