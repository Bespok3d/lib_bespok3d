// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Whether a comparable name holds a comparable rule word as a whole word: where words start and end,
// in any script, so "ender" never matches "extender".

const NO_MATCH = -1
const SEPARATOR_CODE = ' '
const SCRIPTLESS_CODE = 's'
const LATIN_CODE = 'l'
const UNLISTED_SCRIPT_CODE = 'o'
const SHARED_LETTER_CODE = 'w'
// Digits, letters that belong to no script (a modifier prime), letters Latin shares with other scripts
// (an apostrophe letter) and a mark with nothing to sit on join the characters around them, whatever
// the script. Latin is tried before the other scripts, so a letter Latin shares with one stays Latin.
const SCRIPTLESS_CHARACTER = /^(?:\p{N}|\p{M}|(?=\p{L})[\p{scx=Zyyy}\p{scx=Zinh}]|(?=\p{L})(?=[\p{sc=Zyyy}\p{sc=Zinh}])\p{scx=Latn})/u
// A letter other scripts share, such as the Arabic and Syriac stretching line or the Japanese long
// vowel mark, joins the script around it but never Latin, so it neither splits a word of its own
// script nor glues one onto a Latin name.
const SHARED_LETTER = /^(?=\p{L})[\p{sc=Zyyy}\p{sc=Zinh}]/u
const LATIN_LETTER = /^(?=\p{L})\p{sc=Latn}/u
// Where one script meets another a word ends, so "创想" is a word in "创想Привет". Japanese writes one
// word in Chinese characters, Hiragana and Katakana together, and Korean mixes Chinese characters into
// Hangul, so all of them are one script here, with the Bopomofo that spells Chinese out. The codes avoid
// the separator, scriptless and Latin codes.
const SCRIPTS_BY_CODE: Array<[string, string[]]> = [
  ['g', ['Grek']],
  ['c', ['Cyrl']],
  ['a', ['Armn']],
  ['h', ['Hebr']],
  ['r', ['Arab']],
  ['y', ['Syrc']],
  ['j', ['Hani', 'Hira', 'Kana', 'Bopo', 'Hang']],
  ['t', ['Thai']],
  ['L', ['Laoo']],
  ['K', ['Khmr']],
  ['m', ['Mymr']],
  ['G', ['Geor']],
  ['e', ['Ethi']],
  ['d', ['Deva']],
  ['b', ['Beng']],
  ['u', ['Guru']],
  ['J', ['Gujr']],
  ['O', ['Orya']],
  ['T', ['Taml']],
  ['E', ['Telu']],
  ['N', ['Knda']],
  ['M', ['Mlym']],
  ['S', ['Sinh']],
  ['B', ['Tibt']],
  ['n', ['Mong']],
  ['v', ['Thaa']],
]
const SCRIPT_LETTERS: Array<[string, RegExp]> = SCRIPTS_BY_CODE.map(([code, scripts]) => [code, scriptLetterPattern(scripts)])
const ANY_LETTER = /^\p{L}/u
// An accent must never split a word. A stray one stays off the sign before it, so a rule word ending on
// that sign still finds it.
const CHARACTER_WITH_ITS_MARKS = /[\p{L}\p{N}]\p{M}*|[^]/gu
// A run of digits takes the script of the letters of its own word, so "A1" in "拓竹A1打印机" is one Latin
// word between Chinese ones. Latin wins, because names in other scripts run into Latin model names
// with no space; between two other scripts the one before wins. The lookbehinds keep a long run from
// being scanned again from each of its characters.
const SCRIPTLESS_TOUCHING_LATIN = /(?<=l)s+|(?<!s)s+(?=l)/g
const SCRIPTLESS_AFTER_A_SCRIPT = /(?<=([^ swl]))[sw]+/g
const SCRIPTLESS_BEFORE_A_SCRIPT = /(?<![sw])[sw]+(?=([^ swl]))/g
// A printer's revision ("Voron 2.4r2") stays the printer the rule names, so an "r" and a number after a
// rule word ending in a digit belong to the word.
const DIGIT = /^\p{Nd}$/u
const FIELDS_WITH_A_REVISION: ReadonlySet<string> = new Set(['model', 'host'])
const REVISION_MARK = 'r'
const DIGIT_CODE = 'd'
const NOT_DIGIT_CODE = 'x'

// A revision belongs to a printer's name, so a vendor or a service never carries one.
export function takesARevision(field: string): boolean {
  return FIELDS_WITH_A_REVISION.has(field)
}

// A comparable text split into its characters, the word kind of each and where its digits are: a name
// is split once per device and a rule word once per rule, never once per comparison.
export interface SplitText {
  text: string
  characters: string[]
  kinds: string
  digits: string
  startsByCharacter: Map<string, number[]>
}

export function splitTextOf(comparable: string): SplitText {
  const characters = comparable.match(CHARACTER_WITH_ITS_MARKS) ?? []

  return { text: comparable, characters, kinds: kindCodesOf(characters), digits: characters.map(digitCodeOf).join(''), startsByCharacter: startsByCharacterOf(characters) }
}

// Every place the word's first character sits is tried: "extender ender" holds "ender" twice and only
// the second stands alone. A text that does not even contain the word skips the scan.
export function holdsWholeWord(announced: SplitText, wanted: SplitText, withRevision: boolean): boolean {
  if (!announced.text.includes(wanted.text)) return false
  const starts = announced.startsByCharacter.get(wanted.characters[0] ?? '') ?? []

  return starts.some((start) => holdsWordAt(announced.characters, wanted.characters, start) && standsAlone(announced.kinds, start, wordEndAt(announced, wanted.characters, start, withRevision)))
}

function wordEndAt(announced: SplitText, wantedCharacters: string[], start: number, withRevision: boolean): number {
  if (!withRevision) return start + wantedCharacters.length

  return wordEndWithRevision(announced, wantedCharacters, start)
}

function startsByCharacterOf(characters: string[]): Map<string, number[]> {
  return Map.groupBy(characters.keys(), (start) => characters[start])
}

function digitCodeOf(character: string): string {
  return DIGIT.test(character) ? DIGIT_CODE : NOT_DIGIT_CODE
}

function wordEndWithRevision(announced: SplitText, wantedCharacters: string[], start: number): number {
  const end = start + wantedCharacters.length
  if (!DIGIT.test(wantedCharacters.at(-1) ?? '') || announced.characters[end] !== REVISION_MARK) return end
  const revisionDigits = digitRunLength(announced.digits, end + 1)

  return revisionDigits === 0 ? end : end + 1 + revisionDigits
}

function digitRunLength(digitCodes: string, start: number): number {
  const firstNonDigit = digitCodes.indexOf(NOT_DIGIT_CODE, start)

  return (firstNonDigit === NO_MATCH ? digitCodes.length : firstNonDigit) - start
}

function holdsWordAt(announcedCharacters: string[], wantedCharacters: string[], start: number): boolean {
  return wantedCharacters.every((character, offset) => announcedCharacters[start + offset] === character)
}

function standsAlone(announcedKinds: string, start: number, end: number): boolean {
  return isWordBoundary(announcedKinds[start - 1], announcedKinds[start]) && isWordBoundary(announcedKinds[end - 1], announcedKinds[end])
}

function kindCodesOf(characters: string[]): string {
  const kindCodes = characters.map(kindCodeOf).join('')

  return kindCodes
    .replace(SCRIPTLESS_TOUCHING_LATIN, asLatinCodes)
    .replace(SCRIPTLESS_AFTER_A_SCRIPT, asNeighbourScriptCodes)
    .replace(SCRIPTLESS_BEFORE_A_SCRIPT, asNeighbourScriptCodes)
}

function asLatinCodes(scriptlessRun: string): string {
  return LATIN_CODE.repeat(scriptlessRun.length)
}

function asNeighbourScriptCodes(scriptlessRun: string, neighbourCode: string): string {
  return neighbourCode.repeat(scriptlessRun.length)
}

// Letters and digits in a row are one word, so "a1" never claims the "3a1f2b" of a gadget's serial. The
// edge of the name stands for a separator.
function isWordBoundary(leftKindCode: string | undefined, rightKindCode: string | undefined): boolean {
  if (leftKindCode === undefined || rightKindCode === undefined) return true
  if (leftKindCode === SEPARATOR_CODE || rightKindCode === SEPARATOR_CODE) return true
  if (leftKindCode === SCRIPTLESS_CODE || rightKindCode === SCRIPTLESS_CODE) return false

  return leftKindCode !== rightKindCode
}

function scriptLetterPattern(scripts: string[]): RegExp {
  const scriptClasses = scripts.map((script) => `\\p{scx=${script}}`).join('')

  return new RegExp(`^(?=\\p{L})[${scriptClasses}]`, 'u')
}

function kindCodeOf(character: string): string {
  if (SCRIPTLESS_CHARACTER.test(character)) return SCRIPTLESS_CODE
  if (SHARED_LETTER.test(character)) return SHARED_LETTER_CODE
  if (LATIN_LETTER.test(character)) return LATIN_CODE
  if (!ANY_LETTER.test(character)) return SEPARATOR_CODE

  return SCRIPT_LETTERS.find(([, pattern]) => pattern.test(character))?.[0] ?? UNLISTED_SCRIPT_CODE
}
