// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The one form a discovery rule word and an announced name are compared in: as it reads on screen,
// whatever way it was typed, and with case folded away.

// A soft hyphen, a direction mark or a Hangul filler is invisible on screen, so it must not split or
// glue a word.
const INVISIBLE_CHARACTERS = /[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu
// Thai, Khmer and Burmese split words with a zero-width space, so it is a space, not an invisible
// character. Any kind of space in a rule matches any kind in a name.
const SPACES = /[\p{White_Space}\u200B]+/gu
// Case folding by hand, since JavaScript has none: lower case maps a capital sharp s to "ß", upper case
// then spells it "SS", and the last lower case gives "ss". The same trip turns a dotless "ı" into "i",
// since a name typed on a Turkish keyboard may hold either. Lower case writes a sigma ending a word as
// "ς" and a dotted capital I as "i" with a dot mark, so both are folded back to the plain letter.
const FINAL_SIGMA = /\u03C2/g
const I_WITH_DOT_MARK = /i\u0307/g
// A combining mark keeps its form: upper case would turn the Greek iota mark into a letter of its own,
// splitting the word it sits under.
const ALL_BUT_MARKS = /\P{M}+/gu
// A name or a service announced on the local network may end in ".local", so the domain is no part of
// either: a rule "local" would otherwise claim every device. A host rule "u1.local" asks for the word
// "u1", even with stray spaces or dots after it. The lookbehind lets the run of endings start only
// once, so a long run is scanned once.
const LOCAL_DOMAIN = /(?<!\.local)(?:\.local)+[\s.]*$/
// A name written in its full form ends in a dot ("u1." or "_moonraker._tcp."), which the announced name
// loses with its domain. The lookbehind lets the run start only once, so a long run is scanned once.
const TRAILING_DOTS = /(?<![\s.])[\s.]+$/
const FIELDS_IN_LOCAL_DOMAIN: ReadonlySet<string> = new Set(['host', 'service'])
// The compatibility form spells some symbols as a word ("™" as "TM", "㍿" as "株式会社") glued to the name
// beside them, so such a symbol is a space first, as it reads on screen. A symbol it spells as one letter,
// such as a circled "Ⓔ", is that letter.
const SYMBOL = /\p{S}/gu
const ANY_LETTER_ANYWHERE = /\p{L}/gu
const MOST_LETTERS_IN_ONE_SYMBOL = 1
// The compatibility form spells a spacing accent ("´") as a space and a mark. The mark would glue onto
// the word after it, so a spacing accent becomes the space it shows as, while a mark typed on its own
// stays in the word it sits in, whatever comes before it.
const BEYOND_ASCII = /[^\p{ASCII}]/gu
const SPACE = ' '
// The compatibility form spells a Roman numeral as Latin letters, which would end a word of another
// script that a digit would stay in, so a Roman numeral keeps its own form.
const ALL_BUT_NUMBER_LETTERS = /\P{Nl}+/gu

// A space at either end of a rule word would ask for a space the edge of a name never has.
export function comparableWord(field: string, word: string): string {
  return comparableFieldText(field, word).trim()
}

// Trimmed before the domain comes off, so a space after ".local" still lets it go.
export function comparableFieldText(field: string, text: string): string {
  const comparable = comparableText(text)
  if (!FIELDS_IN_LOCAL_DOMAIN.has(field)) return comparable

  return comparable.trim().replace(LOCAL_DOMAIN, '').replace(TRAILING_DOTS, '')
}

// The text as typed, with every space one plain space and the invisible characters gone.
export function typedText(text: string): string {
  return text.replace(SPACES, ' ').replace(INVISIBLE_CHARACTERS, '').replace(SPACES, ' ')
}

function comparableText(text: string): string {
  return compatibilityForm(foldedCase(visibleText(text)))
}

// The compatibility form first, so a full-width letter, a ligature or an accent typed as its own mark
// reads as the plain letter it shows. The invisible characters go before it, so a soft hyphen between a
// letter and its accent does not keep them apart.
function visibleText(text: string): string {
  return typedText(compatibilityForm(typedText(text.replace(SYMBOL, symbolAsShown).replace(BEYOND_ASCII, spacingAccentAsSpace))))
}

function spacingAccentAsSpace(character: string): string {
  return compatibilityForm(character).startsWith(SPACE) ? SPACE : character
}

function symbolAsShown(symbol: string): string {
  const spelledLetters = symbol.normalize('NFKC').match(ANY_LETTER_ANYWHERE)?.length ?? 0

  return spelledLetters > MOST_LETTERS_IN_ONE_SYMBOL ? ' ' : symbol
}

function compatibilityForm(text: string): string {
  return text.replace(ALL_BUT_NUMBER_LETTERS, (textWithoutNumberLetters) => textWithoutNumberLetters.normalize('NFKC'))
}

function foldedCase(text: string): string {
  return text.replace(ALL_BUT_MARKS, foldedLetters).replace(FINAL_SIGMA, '\u03C3').replace(I_WITH_DOT_MARK, 'i')
}

function foldedLetters(textWithoutMarks: string): string {
  return textWithoutMarks.toLowerCase().toUpperCase().toLowerCase()
}
