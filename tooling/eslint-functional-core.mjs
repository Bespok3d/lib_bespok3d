// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The functional-core lint rules every Bespok3d TypeScript codebase holds: no let, no imperative
// loops, function declarations, shallow nesting, short functions. One copy, so the app and every
// adapter client lint by the same rules. Plain rule data with no imports: the consumer brings
// eslint and typescript-eslint, and spreads this into the `rules` of its TypeScript block.

const IMPERATIVE_LOOP_MESSAGE =
  'No imperative loop: use map/reduce/forEach, a stream/async-iterator for large data, or bounded recursion. If a loop is genuinely right here, disable with a reason.'

export const functionalCoreRules = {
  'func-style': ['error', 'declaration'],
  'no-restricted-syntax': [
    'error',
    { selector: "VariableDeclaration[kind='let']", message: 'Use const for immutable bindings, var for mutable.' },
    { selector: 'ForStatement', message: IMPERATIVE_LOOP_MESSAGE },
    { selector: 'ForInStatement', message: IMPERATIVE_LOOP_MESSAGE },
    { selector: 'ForOfStatement', message: IMPERATIVE_LOOP_MESSAGE },
    { selector: 'WhileStatement', message: IMPERATIVE_LOOP_MESSAGE },
    { selector: 'DoWhileStatement', message: IMPERATIVE_LOOP_MESSAGE },
    {
      selector:
        "CallExpression[callee.property.name='catch'] > ArrowFunctionExpression[body.type='BlockStatement'][body.body.length=0]",
      message:
        'No silent catch: surface the error or log it. If the rejection is genuinely benign and handled another way, disable with a reason.',
    },
    {
      // async .map is left out on purpose: Promise.all(items.map(async ...)) is the concurrent-data idiom.
      selector: 'CallExpression[callee.property.name=/^(forEach|reduce|reduceRight)$/] > :function[async=true]',
      message:
        'Async forEach/reduce is orchestration disguised as a data combinator (forEach does not await; reduce is for data, not sequencing). Use a recursive helper, or Promise.all(items.map(async ...)) for concurrent data.',
    },
    {
      selector: 'ExpressionStatement > CallExpression[callee.property.name=/^(map|filter)$/]',
      message: 'map/filter result is unused: a side-effect loop in disguise. Use forEach for side effects.',
    },
  ],
  'vars-on-top': 'error',
  'no-var': 'off',
  'id-length': ['error', { min: 2, exceptions: ['_', 't', 'x', 'y', 'z'] }],
  '@typescript-eslint/no-unused-vars': [
    'error',
    { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
  ],
  'no-nested-ternary': 'error',
  'max-depth': ['error', { max: 2 }],
  'max-lines-per-function': ['error', { max: 40, skipBlankLines: true, skipComments: true }],
  'padding-line-between-statements': ['error', { blankLine: 'always', prev: '*', next: 'return' }],
}
