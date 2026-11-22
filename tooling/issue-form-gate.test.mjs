// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The bodies below are written the way GitHub stores a submitted issue form: `### <label>`, a blank
// line, the answer, `_No response_` for an empty answer and `- [x]` / `- [ ]` for checkboxes.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { GATE_CLOSED_MARKER, GATE_COMMENT_MARKER, closestForm, gateAction, gateCommentBody, gateVerdict, missingFormParts } from './issue-form-gate.mjs'

const CHOOSER_URL = 'https://github.com/Bespok3d/example-plugin/issues/new/choose'

const PROBLEM_FORM = {
  name: 'Report a problem',
  body: [
    { type: 'markdown', attributes: { value: 'Bespok3d is the store.' } },
    {
      type: 'checkboxes',
      attributes: {
        label: 'Before you start',
        options: [
          { label: 'This is the right repository', required: true },
          { label: 'This is not a duplicate', required: true },
        ],
      },
    },
    { type: 'textarea', attributes: { label: 'What is wrong' }, validations: { required: true } },
    { type: 'input', attributes: { label: 'Plugin version' }, validations: { required: true } },
    { type: 'textarea', attributes: { label: 'Anything else' } },
  ],
}

const COMMENT_FORM = {
  name: 'General comment',
  body: [{ type: 'textarea', attributes: { label: 'Your comment' }, validations: { required: true } }],
}

const ISSUE_FORMS = [PROBLEM_FORM, COMMENT_FORM]

function problemBody({ rightRepo = 'x', notDuplicate = 'x', whatIsWrong = 'The camera stays black.', pluginVersion = '1.2.3' } = {}) {
  return [
    '### Before you start',
    '',
    `- [${rightRepo}] This is the right repository`,
    `- [${notDuplicate}] This is not a duplicate`,
    '',
    '### What is wrong',
    '',
    whatIsWrong,
    '',
    '### Plugin version',
    '',
    pluginVersion,
    '',
    '### Anything else',
    '',
    '_No response_',
  ].join('\n')
}

function openedEvent(issueBody, issueChanges = {}) {
  return {
    action: 'opened',
    sender: { login: 'reporter' },
    issue: { number: 7, body: issueBody, author_association: 'NONE', user: { login: 'reporter', type: 'User' }, ...issueChanges },
  }
}

describe('issue form gate: a filled-in form passes', () => {
  it('passes a complete body, with an optional answer left empty', () => {
    assert.deepEqual(gateVerdict(ISSUE_FORMS, openedEvent(problemBody())), { outcome: 'complete', formName: 'Report a problem' })
  })

  it('accepts an upper-case X and Windows line ends', () => {
    const issueBody = problemBody({ rightRepo: 'X' }).replace(/\n/g, '\r\n')
    assert.deepEqual(missingFormParts(PROBLEM_FORM, issueBody), [])
  })

  it('passes a body that leaves out an optional heading', () => {
    const issueBody = problemBody().replace('\n\n### Anything else\n\n_No response_', '')
    assert.deepEqual(missingFormParts(PROBLEM_FORM, issueBody), [])
  })

  it('keeps a ### line typed inside an answer as part of that answer', () => {
    const issueBody = problemBody({ whatIsWrong: '### my own heading\nthe log' })
    assert.deepEqual(missingFormParts(PROBLEM_FORM, issueBody), [])
  })
})

describe('issue form gate: a missing part is named', () => {
  it('names a required answer left as _No response_', () => {
    assert.deepEqual(missingFormParts(PROBLEM_FORM, problemBody({ pluginVersion: '_No response_' })), ['Plugin version'])
  })

  it('names a required answer left blank', () => {
    assert.deepEqual(missingFormParts(PROBLEM_FORM, problemBody({ whatIsWrong: '' })), ['What is wrong'])
  })

  it('names each required checkbox left unticked', () => {
    assert.deepEqual(missingFormParts(PROBLEM_FORM, problemBody({ rightRepo: ' ', notDuplicate: ' ' })), [
      'This is the right repository',
      'This is not a duplicate',
    ])
  })

  it('names a heading that was deleted from the body', () => {
    const issueBody = problemBody().replace('### Plugin version\n\n1.2.3\n', '')
    assert.deepEqual(missingFormParts(PROBLEM_FORM, issueBody), ['Plugin version'])
  })

  it('reports the form and the parts in the verdict', () => {
    assert.deepEqual(gateVerdict(ISSUE_FORMS, openedEvent(problemBody({ pluginVersion: '_No response_' }))), {
      outcome: 'incomplete',
      formName: 'Report a problem',
      missing: ['Plugin version'],
    })
  })
})

describe('issue form gate: which form a body was written with', () => {
  it('picks the form whose headings the body carries', () => {
    assert.equal(closestForm(ISSUE_FORMS, '### Your comment\n\nNice app.').name, 'General comment')
  })

  it('on a tie, picks the form with the fewest headings left over', () => {
    const sharedStart = { type: 'checkboxes', attributes: { label: 'Before you start', options: [{ label: 'Right repo', required: true }] } }
    const longForm = { name: 'Long', body: [sharedStart, ...PROBLEM_FORM.body.slice(2)] }
    const shortForm = { name: 'Short', body: [sharedStart, COMMENT_FORM.body[0]] }
    assert.equal(closestForm([longForm, shortForm], '### Before you start\n\n- [x] Right repo').name, 'Short')
  })

  it('finds no form in a free-text body', () => {
    assert.equal(closestForm(ISSUE_FORMS, 'my printer does not enroll, help'), undefined)
    assert.deepEqual(gateVerdict(ISSUE_FORMS, openedEvent('my printer does not enroll, help')), { outcome: 'no-form' })
  })

  it('treats an empty body as no form', () => {
    assert.deepEqual(gateVerdict(ISSUE_FORMS, openedEvent(null)), { outcome: 'no-form' })
  })
})

describe('issue form gate: who is left alone', () => {
  it('skips a maintainer', () => {
    assert.deepEqual(gateVerdict(ISSUE_FORMS, openedEvent('free text', { author_association: 'MEMBER' })), { outcome: 'skip' })
  })

  it('skips a bot', () => {
    const botIssue = { user: { login: 'dependabot[bot]', type: 'Bot' } }
    assert.deepEqual(gateVerdict(ISSUE_FORMS, openedEvent('free text', botIssue)), { outcome: 'skip' })
  })

  it('skips an edit made by someone other than the author', () => {
    const triageEdit = { ...openedEvent('free text'), action: 'edited', sender: { login: 'helper' } }
    assert.deepEqual(gateVerdict(ISSUE_FORMS, triageEdit), { outcome: 'skip' })
  })

  it('checks an edit made by the author', () => {
    const authorEdit = { ...openedEvent(problemBody()), action: 'edited' }
    assert.equal(gateVerdict(ISSUE_FORMS, authorEdit).outcome, 'complete')
  })
})

describe('issue form gate: the comment it leaves', () => {
  it('lists the missing parts and marks the issue as closed by the gate', () => {
    const commentBody = gateCommentBody({ outcome: 'incomplete', missing: ['Plugin version'] }, CHOOSER_URL)
    assert.ok(commentBody.startsWith(GATE_COMMENT_MARKER))
    assert.ok(commentBody.includes(GATE_CLOSED_MARKER))
    assert.ok(commentBody.includes('- Plugin version'))
    assert.ok(commentBody.includes('Bespok3d is the store'))
  })

  it('points a free-text issue at the form chooser', () => {
    const commentBody = gateCommentBody({ outcome: 'no-form' }, CHOOSER_URL)
    assert.ok(commentBody.includes(CHOOSER_URL))
    assert.ok(commentBody.includes(GATE_CLOSED_MARKER))
  })

  it('drops the closed marker once the issue is complete', () => {
    const commentBody = gateCommentBody({ outcome: 'complete' }, CHOOSER_URL)
    assert.ok(commentBody.startsWith(GATE_COMMENT_MARKER))
    assert.ok(!commentBody.includes(GATE_CLOSED_MARKER))
  })
})

describe('issue form gate: what it does to the issue', () => {
  const incomplete = { outcome: 'incomplete', missing: ['Plugin version'] }
  const complete = { outcome: 'complete' }

  it('closes an open issue it never closed before', () => {
    assert.equal(gateAction(incomplete, { open: true, gateMarkedClosed: false, closedByGateBot: false }), 'comment-and-close')
  })

  it('only updates its comment on an issue it keeps closed', () => {
    assert.equal(gateAction(incomplete, { open: false, gateMarkedClosed: true, closedByGateBot: true }), 'comment')
  })

  it('leaves alone an issue a maintainer reopened after the gate closed it', () => {
    assert.equal(gateAction(incomplete, { open: true, gateMarkedClosed: true, closedByGateBot: false }), 'none')
  })

  it('leaves alone an issue a maintainer closed', () => {
    assert.equal(gateAction(incomplete, { open: false, gateMarkedClosed: false, closedByGateBot: false }), 'none')
    assert.equal(gateAction(complete, { open: false, gateMarkedClosed: true, closedByGateBot: false }), 'none')
  })

  it('reopens a fixed issue the gate closed', () => {
    assert.equal(gateAction(complete, { open: false, gateMarkedClosed: true, closedByGateBot: true }), 'comment-and-reopen')
  })

  it('updates its comment when a fixed issue is already open again', () => {
    assert.equal(gateAction(complete, { open: true, gateMarkedClosed: true, closedByGateBot: false }), 'comment')
  })

  it('does nothing to a complete issue it never touched', () => {
    assert.equal(gateAction(complete, { open: true, gateMarkedClosed: false, closedByGateBot: false }), 'none')
  })

  it('does nothing on a skipped issue', () => {
    assert.equal(gateAction({ outcome: 'skip' }, { open: true, gateMarkedClosed: false, closedByGateBot: false }), 'none')
  })
})
