// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Issue-form gate, the pure part (no deps, no I/O). It decides whether a new or edited issue was
// written with one of the repo's issue forms and has every required part filled in.
//
// The forms only enforce their required fields in the browser. An issue opened through the API, the
// gh CLI or a prefilled `issues/new?body=` link skips them, so this check reads the body GitHub stored.
// GitHub writes a form answer as `### <field label>`, a blank line, then the answer; an empty answer
// is `_No response_`, and a checkbox is `- [x] <option>` or `- [ ] <option>`.
//
// The required parts are read from the form YAML itself (parsed to plain objects by the caller), so
// a form edit never needs a matching edit here.

export const GATE_COMMENT_MARKER = '<!-- bespok3d-issue-gate -->'
export const GATE_CLOSED_MARKER = '<!-- bespok3d-issue-gate:closed -->'

const EMPTY_ANSWER = '_No response_'
const MAINTAINER_ASSOCIATIONS = ['OWNER', 'MEMBER', 'COLLABORATOR']
const SECTION_PREFIX = '### '

function isAnswerField(formField) {
  return formField.type !== 'markdown'
}

function fieldLabel(formField) {
  return formField.attributes.label
}

function isRequiredOption(checkboxOption) {
  return checkboxOption.required === true
}

function requiredOptionLabels(formField) {
  return (formField.attributes.options ?? []).filter(isRequiredOption).map((checkboxOption) => checkboxOption.label)
}

function isRequiredAnswer(formField) {
  return formField.type !== 'checkboxes' && formField.validations?.required === true
}

function isRequiredField(formField) {
  return isRequiredAnswer(formField) || requiredOptionLabels(formField).length > 0
}

export function answerFields(issueForm) {
  return (issueForm.body ?? []).filter(isAnswerField)
}

// Splits the body at the `### <label>` lines of THIS form only, so a `###` line a person typed inside
// an answer stays part of that answer.
export function parseFormSections(issueBody, fieldLabels) {
  const sectionStarts = new Set(fieldLabels.map((label) => `${SECTION_PREFIX}${label}`))
  const bodyLines = (issueBody ?? '').replace(/\r\n/g, '\n').split('\n')
  const startIndexes = sectionStartIndexes(bodyLines, sectionStarts)

  return new Map(startIndexes.map((lineIndex, position) => sectionEntry(bodyLines, lineIndex, startIndexes[position + 1])))
}

function sectionStartIndexes(bodyLines, sectionStarts) {
  return bodyLines.flatMap((bodyLine, lineIndex) => (sectionStarts.has(bodyLine.trimEnd()) ? [lineIndex] : []))
}

function sectionEntry(bodyLines, headingIndex, nextHeadingIndex) {
  const label = bodyLines[headingIndex].trimEnd().slice(SECTION_PREFIX.length)

  return [label, bodyLines.slice(headingIndex + 1, nextHeadingIndex ?? bodyLines.length)]
}

function answerText(sections, label) {
  return (sections.get(label) ?? []).join('\n').trim()
}

function isEmptyAnswer(answer) {
  return answer === '' || answer === EMPTY_ANSWER
}

function isOptionTicked(answer, optionLabel) {
  const tickedLine = `- [x] ${optionLabel}`

  return answer.split('\n').some((answerLine) => answerLine.trim().toLowerCase() === tickedLine.toLowerCase())
}

function missingInField(formField, sections) {
  const label = fieldLabel(formField)
  if (!sections.has(label)) return isRequiredField(formField) ? [label] : []
  const answer = answerText(sections, label)
  if (isRequiredAnswer(formField) && isEmptyAnswer(answer)) return [label]

  return requiredOptionLabels(formField).filter((optionLabel) => !isOptionTicked(answer, optionLabel))
}

export function missingFormParts(issueForm, issueBody) {
  const formFields = answerFields(issueForm)
  const sections = parseFormSections(issueBody, formFields.map(fieldLabel))

  return formFields.flatMap((formField) => missingInField(formField, sections))
}

function formMatch(issueForm, issueBody) {
  const labels = answerFields(issueForm).map(fieldLabel)
  const sections = parseFormSections(issueBody, labels)

  const matched = labels.filter((label) => sections.has(label)).length

  return { issueForm, matched, unmatched: labels.length - matched }
}

function betterMatch(bestSoFar, candidate) {
  if (candidate.matched === 0) return bestSoFar
  if (candidate.matched !== bestSoFar.matched) return candidate.matched > bestSoFar.matched ? candidate : bestSoFar

  return candidate.unmatched < bestSoFar.unmatched ? candidate : bestSoFar
}

// The form the body was written with is the one whose field headings it carries the most of; on a
// tie, the one with the fewest headings left over, since every form shares "Before you start". None at
// all means the issue skipped the forms.
export function closestForm(issueForms, issueBody) {
  const noMatch = { issueForm: undefined, matched: 0, unmatched: Infinity }
  const best = issueForms.map((issueForm) => formMatch(issueForm, issueBody)).reduce(betterMatch, noMatch)

  return best.issueForm
}

// Maintainers file by hand on purpose and bots are not people to send back to a form. An edit by
// someone other than the author is triage, never the author fixing the report.
export function shouldSkipIssue(issueEvent) {
  const { action, issue, sender } = issueEvent
  if (issue.user?.type === 'Bot') return true
  if (MAINTAINER_ASSOCIATIONS.includes(issue.author_association)) return true

  return action === 'edited' && sender?.login !== issue.user?.login
}

export function gateVerdict(issueForms, issueEvent) {
  if (shouldSkipIssue(issueEvent)) return { outcome: 'skip' }
  const issueForm = closestForm(issueForms, issueEvent.issue.body)
  if (!issueForm) return { outcome: 'no-form' }
  const missing = missingFormParts(issueForm, issueEvent.issue.body)
  if (missing.length > 0) return { outcome: 'incomplete', formName: issueForm.name, missing }

  return { outcome: 'complete', formName: issueForm.name }
}

// What the runner does, from the verdict and the issue as it is now (never the event's stale copy).
// `gateMarkedClosed`: the gate's own comment says the gate closed it. `closedByGateBot`: the issue is
// closed and the gate's bot did it. A maintainer's reopen or close always wins over the gate.
function actionWhenComplete(issueState) {
  if (!issueState.gateMarkedClosed) return 'none'
  if (issueState.open) return 'comment'

  return issueState.closedByGateBot ? 'comment-and-reopen' : 'none'
}

function actionWhenIncomplete(issueState) {
  if (issueState.open) return issueState.gateMarkedClosed ? 'none' : 'comment-and-close'

  return issueState.gateMarkedClosed && issueState.closedByGateBot ? 'comment' : 'none'
}

export function gateAction(verdict, issueState) {
  if (verdict.outcome === 'skip') return 'none'

  return verdict.outcome === 'complete' ? actionWhenComplete(issueState) : actionWhenIncomplete(issueState)
}

const ROUTING_LINES = [
  'Bespok3d is the store. It is not the plugins, and it is not the printer support:',
  '- a problem with one plugin goes to that plugin\'s own repository',
  '- adding (enrolling) a printer, or a new printer, goes to https://github.com/Bespok3d/adapters/issues/new/choose',
  '- a request for a new plugin goes to https://github.com/Bespok3d/main-index/issues/new/choose',
]

function missingList(missing) {
  return missing.map((part) => `- ${part}`)
}

function noFormComment(chooserUrl) {
  return [
    'Hi! This issue was not written with one of our forms, so it is closed.',
    '',
    `Please open a new one here and pick a form: ${chooserUrl}`,
  ]
}

function incompleteComment(verdict) {
  return [
    'Hi! This issue is missing some parts, so it is closed for now:',
    '',
    ...missingList(verdict.missing),
    '',
    'Edit the issue (the ... menu at the top of it, then Edit) and fill them in. It opens again by itself.',
  ]
}

function completeComment() {
  return ['Thanks, everything is filled in now. The issue is open again.']
}

// Every gate comment carries the marker so a later run finds and edits it instead of adding another.
// The closed marker records that THIS gate closed the issue: only then may a fixed issue reopen.
export function gateCommentBody(verdict, chooserUrl) {
  if (verdict.outcome === 'complete') return [GATE_COMMENT_MARKER, ...completeComment()].join('\n')
  const explanation = verdict.outcome === 'no-form' ? noFormComment(chooserUrl) : incompleteComment(verdict)

  return [GATE_COMMENT_MARKER, GATE_CLOSED_MARKER, ...explanation, '', ...ROUTING_LINES].join('\n')
}
