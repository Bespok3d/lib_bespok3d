// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The file each check's output lands in was once named after the gate's process id and removed only
// by gate_summary. Anyone could guess the name and plant a link there first, and a gate stopped
// halfway left the file behind. This proves the name is random and the file goes however the gate
// ends, under the bash on PATH and under the macOS /bin/bash 3.2, which skips an EXIT trap on a signal.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const GATE_LIB = join(dirname(fileURLToPath(import.meta.url)), 'gate-lib.sh')
const OUTPUT_FILE_LINE = /^output file: (.+)$/m
const PROCESS_ID_LINE = /^process id: (\d+)$/m
const SYSTEM_BASH = '/bin/bash'
const BASH_BUILDS = existsSync(SYSTEM_BASH) ? ['bash', SYSTEM_BASH] : ['bash']
const TERMINATED_EXIT_STATUS = 143

function runGate(testContext, bashBuild, gateBody) {
  const scratchTmp = mkdtempSync(join(tmpdir(), 'gate-lib-test-'))
  testContext.after(() => rmSync(scratchTmp, { recursive: true, force: true }))
  const gateScript = `. "$1"
echo "output file: $B3D_CHECK_OUT"
echo "process id: $$"
${gateBody}`
  const gateRun = spawnSync(bashBuild, ['-c', gateScript, 'gate-under-test', GATE_LIB], {
    encoding: 'utf8',
    env: { ...process.env, TMPDIR: scratchTmp },
  })
  const outputFileMatch = gateRun.stdout.match(OUTPUT_FILE_LINE)
  assert.ok(outputFileMatch, `gate-lib.sh did not load: ${gateRun.stderr}`)
  return { gateRun, outputFile: outputFileMatch[1] }
}

function describeOutputFile(bashBuild) {
  it('has a random name, not the gate process id', (testContext) => {
    const { gateRun, outputFile } = runGate(testContext, bashBuild, '[ -f "$B3D_CHECK_OUT" ]')
    assert.equal(gateRun.status, 0, gateRun.stderr)
    const processId = gateRun.stdout.match(PROCESS_ID_LINE)[1]
    assert.doesNotMatch(basename(outputFile), new RegExp(`\\.${processId}$`))
  })

  it('is removed when the gate ends without reaching gate_summary', (testContext) => {
    const { gateRun, outputFile } = runGate(testContext, bashBuild, 'run_check "a failing check" false\nexit 1')
    assert.equal(gateRun.status, 1, gateRun.stderr)
    assert.equal(existsSync(outputFile), false)
  })

  it('is removed when the gate is stopped by a signal', (testContext) => {
    const { gateRun, outputFile } = runGate(testContext, bashBuild, 'run_check "a passing check" true\nkill -TERM $$')
    assert.equal(gateRun.status, TERMINATED_EXIT_STATUS, gateRun.stderr)
    assert.equal(existsSync(outputFile), false)
  })

  it('is removed when gate_summary reports', (testContext) => {
    const { gateRun, outputFile } = runGate(testContext, bashBuild, 'run_check "a passing check" true\ngate_summary')
    assert.equal(gateRun.status, 0, gateRun.stderr)
    assert.equal(existsSync(outputFile), false)
  })
}

BASH_BUILDS.forEach((bashBuild) => describe(`the gate output file under ${bashBuild}`, () => describeOutputFile(bashBuild)))

// The summary once printed failures through printf %b, so a backslash in a check's output turned into
// a line break, a tab or, at \c, the end of the report.
const OUTPUT_WITH_BACKSLASHES = String.raw`C:\new\tests failed\c and the rest`

function describeFailureSummary(bashBuild) {
  it("prints a failing check's output exactly as the check wrote it", (testContext) => {
    const failingCheck = `run_check "a failing check" sh -c 'printf "%s\\n" "$0"; exit 1' '${OUTPUT_WITH_BACKSLASHES}'\ngate_summary`
    const { gateRun } = runGate(testContext, bashBuild, failingCheck)
    assert.equal(gateRun.status, 1, gateRun.stderr)
    assert.match(gateRun.stdout, /^--- a failing check ---$/m)
    assert.ok(gateRun.stdout.includes(`${OUTPUT_WITH_BACKSLASHES}\n`), gateRun.stdout)
  })
}

BASH_BUILDS.forEach((bashBuild) => describe(`the failure summary under ${bashBuild}`, () => describeFailureSummary(bashBuild)))
