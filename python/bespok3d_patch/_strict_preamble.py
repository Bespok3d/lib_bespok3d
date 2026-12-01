# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Finds where the unified hunks of a diff start, the way GNU patch 2.8 (intuit_diff_type) does.

The strict applier only takes what it can reproduce byte for byte: one unified diff that edits an
existing file in place. Any other kind GNU would recognise (ed, normal, context, git binary, file
creation or removal, mode changes, indented or nested diffs) is refused instead of guessed at."""
import re
from dataclasses import dataclass

from bespok3d_patch._strict_lines import (
    BLANKS,
    C_SPACES,
    DIGITS,
    HEX_DIGITS,
    MalformedDiffError,
    char_at,
    command_flag,
    ed_command_letter,
    read_line,
    skip_while,
    strip_indent,
)

HUNK_START = "@@ -"
GIT_DIFF_HEADER = "diff --git "
INDEX_HEADER = "index "
HASH_SEPARATOR = ".."
STARS_LINE = "********"
CONTEXT_HEADER = "***"
OLD_FILE_HEADER = "---"
NESTING_PAIR = "- "
# A line may carry thousands of pairs, so they are skipped in one match, not one call each.
_NESTING_PAIRS = re.compile(f"(?:{NESTING_PAIR})*")
NORMAL_DIFF_MARKS = ("< ", "> ")
ED_SCRIPT_END = ".\n"
EMPTY_FILE_SHA = "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391"
REFUSED_GIT_HEADERS = (
    "old mode ",
    "new mode ",
    "deleted file mode ",
    "new file mode ",
    "rename from ",
    "rename to ",
    "copy from ",
    "copy to ",
    "GIT binary patch",
)


@dataclass(frozen=True)
class _ScanState:
    """What GNU remembers from one line to the next while it looks for the diff kind."""

    is_command: bool = False
    has_stars: bool = False
    indent: int = 0
    first_command_seen: bool = False
    first_ed_letter: str = ""
    git_diff: bool = False
    extended_headers: bool = False


def find_unified_start(diff_text: str, start: int) -> int | None:
    """Where the first unified hunk starts, or None when the text from `start` holds no diff."""
    state = _ScanState()
    position = start
    while True:
        line, after = read_line(diff_text, position)
        if line is None:
            _end_of_input(state)
            return None
        state, is_hunk_start = _scan_line(state, line)
        if is_hunk_start:
            return position
        position = after


def _end_of_input(state: _ScanState) -> None:
    if state.first_ed_letter:
        raise MalformedDiffError("an ed script")
    if state.extended_headers:
        raise MalformedDiffError("a git header with no hunks")


def _scan_line(state: _ScanState, line: str) -> tuple[_ScanState, bool]:
    indent, body = strip_indent(line)
    is_command = command_flag(body, state.is_command)
    first_command_seen, first_ed_letter = _first_command(state, body, is_command)
    git_diff, extended_headers = _read_header(state, body)
    if first_command_seen and body == ED_SCRIPT_END:
        raise MalformedDiffError("an ed script")
    if body.startswith(HUNK_START):
        _refuse_unsafe_hunk_start(body, indent)
        return state, True
    _refuse_other_diff_kinds(state, body, indent)
    has_stars = body.startswith(STARS_LINE)
    next_state = _ScanState(
        is_command, has_stars, indent, first_command_seen, first_ed_letter, git_diff,
        extended_headers,
    )
    return next_state, False


def _first_command(state: _ScanState, body: str, is_command: bool) -> tuple[bool, str]:
    """GNU keeps only the first command-looking line, and the ed letter of that line."""
    if state.first_command_seen:
        return True, state.first_ed_letter
    letter = ed_command_letter(body)
    return bool(letter) or is_command, letter


def _read_header(state: _ScanState, body: str) -> tuple[bool, bool]:
    if body.startswith(GIT_DIFF_HEADER):
        if state.extended_headers:
            raise MalformedDiffError("a git header with no hunks")
        return True, False
    is_git_header = state.git_diff and _git_extended(body)
    if not is_git_header:
        _refuse_nested_header(body)
    return state.git_diff, state.extended_headers or is_git_header


def _git_extended(body: str) -> bool:
    """True for a git line GNU counts as an extended header. Lines GNU acts on are refused."""
    if body.startswith(REFUSED_GIT_HEADERS):
        raise MalformedDiffError(f"a git header the strict applier cannot honour: {body.strip()}")
    if not body.startswith(INDEX_HEADER):
        return False
    hashes = _index_line_hashes(body)
    if hashes is None:
        return False
    if any(_sha_says_nonexistent(sha) for sha in hashes):
        raise MalformedDiffError("a git diff that creates, empties or removes the file")
    return True


def _index_line_hashes(body: str) -> tuple[str, str] | None:
    old_start = len(INDEX_HEADER)
    old_end = skip_while(body, old_start, HEX_DIGITS)
    if old_end == old_start or not body.startswith(HASH_SEPARATOR, old_end):
        return None
    new_start = old_end + len(HASH_SEPARATOR)
    new_end = skip_while(body, new_start, HEX_DIGITS)
    if new_end == new_start or char_at(body, new_end) not in C_SPACES:
        return None
    return body[old_start:old_end], body[new_start:new_end]


def _sha_says_nonexistent(sha: str) -> bool:
    """An all-zero hash is a missing file; a prefix of the empty blob's hash is an empty one."""
    return set(sha) == {"0"} or EMPTY_FILE_SHA.startswith(sha)


def _refuse_nested_header(body: str) -> None:
    """A '---' header behind '- ' pairs is an RFC 934 nested diff, which GNU unwraps."""
    pairs_end = _skip_nesting_pairs(body, 0)
    is_header = body.startswith(OLD_FILE_HEADER, pairs_end)
    if pairs_end > 0 and is_header and char_at(body, pairs_end + 3) in BLANKS:
        raise MalformedDiffError("a nested (RFC 934) diff")


def _skip_nesting_pairs(body: str, position: int) -> int:
    pairs = _NESTING_PAIRS.match(body, position)
    return pairs.end() if pairs else position


def _refuse_unsafe_hunk_start(body: str, indent: int) -> None:
    if indent > 0:
        raise MalformedDiffError("an indented diff")
    old_range_at = len(HUNK_START)
    new_range_at = skip_while(body, _end_of_word(body, old_range_at), frozenset(" "))
    old_is_missing = _is_zero_start(body, old_range_at)
    new_is_missing = char_at(body, new_range_at) == "+" and _is_zero_start(body, new_range_at + 1)
    if old_is_missing or new_is_missing:
        raise MalformedDiffError("a hunk that creates or removes the file")


def _end_of_word(body: str, start: int) -> int:
    stops = [index for index in (body.find(" ", start), body.find("\n", start)) if index >= 0]
    return min(stops, default=len(body))


def _is_zero_start(body: str, position: int) -> bool:
    return char_at(body, position) == "0" and char_at(body, position + 1) not in DIGITS


def _refuse_other_diff_kinds(state: _ScanState, body: str, indent: int) -> None:
    is_context_header = body.startswith(CONTEXT_HEADER) and char_at(body, 3) in BLANKS
    if state.has_stars and state.indent == indent and is_context_header:
        raise MalformedDiffError("a context diff")
    if state.is_command and body.startswith(NORMAL_DIFF_MARKS):
        raise MalformedDiffError("a normal diff")
