// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Issue-form gate, the I/O edge. Runs inside a repo's `issues` workflow (opened, edited):
//
//   node <tooling>/issue-form-gate-run.mjs <issue-template-dir>
//
// It reads the forms from the repo's own issue-template directory, decides with issue-form-gate.mjs,
// then comments, closes or reopens through the GitHub REST API. The forms are YAML; they are turned
// into JSON by `yq`, which every GitHub-hosted Ubuntu runner carries, so this file needs no npm deps.
// Needs GITHUB_TOKEN with `issues: write`, plus the GITHUB_* variables Actions sets on every run.
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { GATE_CLOSED_MARKER, GATE_COMMENT_MARKER, gateAction, gateCommentBody, gateVerdict } from './issue-form-gate.mjs'

const CHOOSER_CONFIG_FILE = 'config.yml'
const COMMENTS_PAGE_SIZE = 100
// The login GitHub gives everything done with a workflow's GITHUB_TOKEN. Only its comments and closes
// count as the gate's: the markers are plain HTML comments anyone could type.
const GATE_BOT_LOGIN = 'github-actions[bot]'
const STATE_CHANGE_BY_ACTION = {
  'comment-and-close': { state: 'closed', state_reason: 'not_planned' },
  'comment-and-reopen': { state: 'open' },
}

function isFormFile(fileName) {
  return /\.ya?ml$/.test(fileName) && fileName !== CHOOSER_CONFIG_FILE
}

function readFormAsObject(formPath) {
  return JSON.parse(execFileSync('yq', ['eval', '--output-format=json', '.', formPath], { encoding: 'utf8' }))
}

function loadIssueForms(templateDir) {
  return readdirSync(templateDir).filter(isFormFile).map((fileName) => readFormAsObject(join(templateDir, fileName)))
}

async function githubRequest(method, apiPath, payload) {
  const response = await fetch(`${process.env.GITHUB_API_URL}${apiPath}`, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: payload ? JSON.stringify(payload) : undefined,
  })
  if (!response.ok) throw new Error(`${method} ${apiPath} failed: ${response.status} ${await response.text()}`)

  return response.json()
}

function issuePath(issueNumber) {
  return `/repos/${process.env.GITHUB_REPOSITORY}/issues/${issueNumber}`
}

function isGateComment(comment) {
  return comment.user?.login === GATE_BOT_LOGIN && comment.body?.includes(GATE_COMMENT_MARKER) === true
}

// Pages through every comment: the gate's comment can come after the first hundred replies.
async function findGateComment(issueNumber, pageNumber = 1) {
  const comments = await githubRequest('GET', `${issuePath(issueNumber)}/comments?per_page=${COMMENTS_PAGE_SIZE}&page=${pageNumber}`)
  const gateComment = comments.find(isGateComment)
  if (gateComment || comments.length < COMMENTS_PAGE_SIZE) return gateComment

  return findGateComment(issueNumber, pageNumber + 1)
}

async function writeGateComment(issueNumber, gateComment, commentBody) {
  if (gateComment) {
    await githubRequest('PATCH', `/repos/${process.env.GITHUB_REPOSITORY}/issues/comments/${gateComment.id}`, { body: commentBody })
    return
  }
  await githubRequest('POST', `${issuePath(issueNumber)}/comments`, { body: commentBody })
}

function liveIssueState(liveIssue, gateComment) {
  return {
    open: liveIssue.state === 'open',
    gateMarkedClosed: gateComment?.body?.includes(GATE_CLOSED_MARKER) === true,
    closedByGateBot: liveIssue.closed_by?.login === GATE_BOT_LOGIN,
  }
}

async function applyGateAction(chosenAction, issueNumber, gateComment, commentBody) {
  if (chosenAction === 'none') return
  await writeGateComment(issueNumber, gateComment, commentBody)
  const stateChange = STATE_CHANGE_BY_ACTION[chosenAction]
  if (stateChange) await githubRequest('PATCH', issuePath(issueNumber), stateChange)
}

// Runs queue per issue, so the event's own copy of the issue can be stale by the time this runs: the
// verdict and the action are taken from the issue as GitHub has it now.
async function runIssueGate(templateDir) {
  const issueEvent = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))
  const issueNumber = issueEvent.issue.number
  const liveIssue = await githubRequest('GET', issuePath(issueNumber))
  const verdict = gateVerdict(loadIssueForms(templateDir), { ...issueEvent, issue: liveIssue })
  if (verdict.outcome === 'skip') return
  const gateComment = await findGateComment(issueNumber)
  const chosenAction = gateAction(verdict, liveIssueState(liveIssue, gateComment))
  const chooserUrl = `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/issues/new/choose`
  console.log(`issue #${issueNumber}: ${verdict.outcome}${verdict.missing ? ` (missing: ${verdict.missing.join(', ')})` : ''}, action: ${chosenAction}`)
  await applyGateAction(chosenAction, issueNumber, gateComment, gateCommentBody(verdict, chooserUrl))
}

await runIssueGate(process.argv[2])
