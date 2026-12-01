# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""How the strict applier reads a diff line by line, the way GNU patch 2.8 reads it.

Every rule here is a port of a GNU routine (pget_line, incomplete_line, get_ed_command_letter and
the indent and command checks of intuit_diff_type), because a plugin patch must land byte for byte
where the `patch` program put it. Character sets are frozensets, not strings: `"" in "abc"` is True,
and an out-of-range read here yields ""."""
from functools import reduce

DIGITS = frozenset("0123456789")
DIGITS_AND_COMMA = DIGITS | {","}
BLANKS = frozenset(" \t")
C_SPACES = frozenset(" \t\n\v\f\r")
HEX_DIGITS = frozenset("0123456789abcdef")
NORMAL_COMMAND_LETTERS = frozenset("dca")
INDENT_CHARACTERS = " \tX"
TAB_WIDTH = 8
COMMENT_MARK = "#"
NO_NEWLINE_MARK = "\\"
ED_SUBSTITUTE_TAIL = "/.//"


class MalformedDiffError(ValueError):
    """The diff is one GNU patch would reject, or one the strict applier refuses to guess about."""


def char_at(text: str, index: int) -> str:
    return text[index] if 0 <= index < len(text) else ""


def skip_while(text: str, start: int, allowed: frozenset[str]) -> int:
    end = start
    while char_at(text, end) in allowed:
        end += 1
    return end


def read_raw_line(diff_text: str, position: int) -> tuple[str | None, int]:
    """One line with its newline. A last line with no newline is lost, as GNU drops it."""
    newline_at = diff_text.find("\n", position)
    if newline_at < 0:
        return None, len(diff_text)
    return diff_text[position : newline_at + 1], newline_at + 1


def read_line(diff_text: str, position: int) -> tuple[str | None, int]:
    """The next line that is not a '#' comment, which GNU skips in every diff kind we accept."""
    line, after = read_raw_line(diff_text, position)
    while line is not None and line.startswith(COMMENT_MARK):
        line, after = read_raw_line(diff_text, after)
    return line, after


def consume_no_newline_marker(diff_text: str, position: int) -> tuple[bool, int]:
    """A '\\' line right after a hunk line says that line has no newline. GNU reads it raw."""
    if char_at(diff_text, position) != NO_NEWLINE_MARK:
        return False, position
    newline_at = diff_text.find("\n", position)
    return True, len(diff_text) if newline_at < 0 else newline_at + 1


def strip_indent(line: str) -> tuple[int, str]:
    body = line.lstrip(INDENT_CHARACTERS)
    return reduce(_widen_indent, line[: len(line) - len(body)], 0), body


def _widen_indent(indent: int, character: str) -> int:
    if character == "\t":
        return (indent + TAB_WIDTH) & ~(TAB_WIDTH - 1)
    return indent + 1


def command_flag(body: str, previous_flag: bool) -> bool:
    """A normal-diff command line such as '12,14c12'. GNU only ever sets this flag, never clears it
    on a line that does not start like a command, so the previous value carries over."""
    if char_at(body, 0) not in DIGITS:
        return previous_flag
    letter_at = skip_while(body, 1, DIGITS_AND_COMMA)
    if char_at(body, letter_at) not in NORMAL_COMMAND_LETTERS:
        return previous_flag
    after_numbers = skip_while(body, letter_at + 1, DIGITS_AND_COMMA)
    return char_at(body, skip_while(body, after_numbers, BLANKS)) == "\n"


def ed_command_letter(body: str) -> str:
    """The ed command a line is ('a', 'c', 'd', 'i' or 's'), or "" when it is none."""
    letter_at, is_range = _skip_line_range(body)
    letter = char_at(body, letter_at)
    tail_at = _command_tail(body, letter_at + 1, letter, is_range)
    if tail_at < 0:
        return ""
    return letter if char_at(body, skip_while(body, tail_at, BLANKS)) == "\n" else ""


def _skip_line_range(body: str) -> tuple[int, bool]:
    """Skips 'N' or 'N,M'. A comma with no digit after it gives an index past any letter."""
    if char_at(body, 0) not in DIGITS:
        return 0, False
    after_first = skip_while(body, 1, DIGITS)
    if char_at(body, after_first) != ",":
        return after_first, False
    if char_at(body, after_first + 1) not in DIGITS:
        return len(body), False
    return skip_while(body, after_first + 2, DIGITS), True


def _command_tail(body: str, tail_at: int, letter: str, is_range: bool) -> int:
    """Where the blanks before the newline start, or -1 when the letter is no ed command."""
    if letter == "s":
        has_tail = body.startswith(ED_SUBSTITUTE_TAIL, tail_at)
        return tail_at + len(ED_SUBSTITUTE_TAIL) if has_tail else -1
    is_plain_command = letter in ("c", "d") or (letter in ("a", "i") and not is_range)
    return tail_at if is_plain_command else -1
