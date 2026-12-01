# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Reads the unified hunks of a diff the way GNU patch 2.8 (another_hunk, pch_swap) reads them."""
from dataclasses import dataclass, replace

from bespok3d_patch._strict_lines import (
    BLANKS,
    DIGITS,
    MalformedDiffError,
    char_at,
    consume_no_newline_marker,
    read_line,
    skip_while,
)

HUNK_START = "@@ -"
SHORTEST_HUNK_HEADER = len(HUNK_START) + 1
ASSUMED_BLANK_LINE = " \n"
MOST_CHOPPED_BLANK_LINES = 3
CONTEXT_TAG = " "
REMOVED_TAG = "-"
ADDED_TAG = "+"
EQUAL_TAG = "="
TAG_FREE_STARTS = ("\t", "\n")


@dataclass(frozen=True)
class StrictLine:
    """One hunk line: its tag (' ', '-' or '+') and its text, newline included when it has one."""

    tag: str
    text: str


@dataclass(frozen=True)
class StrictHunk:
    """One hunk. A count of 0 moves its first line on by one, as GNU does to append."""

    old_first: int
    new_first: int
    old_lines: tuple[StrictLine, ...]
    new_lines: tuple[StrictLine, ...]
    prefix_context: int
    suffix_context: int


@dataclass(frozen=True)
class _HunkRanges:
    old_first: int
    old_count: int
    new_first: int
    new_count: int


@dataclass(frozen=True)
class _HunkBody:
    position: int
    old_lines: tuple[StrictLine, ...] = ()
    new_lines: tuple[StrictLine, ...] = ()
    context: int = 0
    prefix_context: int | None = None


def read_hunks(diff_text: str, position: int) -> tuple[tuple[StrictHunk, ...], int]:
    """Every hunk from `position`, and where the text after the last hunk starts."""
    hunks: list[StrictHunk] = []
    while True:
        header = _read_hunk_header(diff_text, position)
        if header is None:
            return tuple(hunks), position
        ranges, body_start = header
        hunk, position = _read_hunk_body(diff_text, body_start, ranges)
        hunks.append(hunk)


def swap_sides(hunk: StrictHunk) -> StrictHunk:
    """The hunk read backwards, for undoing a patch. The context counts stay as they are."""
    return StrictHunk(
        old_first=hunk.new_first,
        new_first=hunk.old_first,
        old_lines=_retag(hunk.new_lines, ADDED_TAG, REMOVED_TAG),
        new_lines=_retag(hunk.old_lines, REMOVED_TAG, ADDED_TAG),
        prefix_context=hunk.prefix_context,
        suffix_context=hunk.suffix_context,
    )


def _retag(lines: tuple[StrictLine, ...], from_tag: str, to_tag: str) -> tuple[StrictLine, ...]:
    return tuple(replace(line, tag=to_tag) if line.tag == from_tag else line for line in lines)


def _read_hunk_header(diff_text: str, position: int) -> tuple[_HunkRanges, int] | None:
    line, after = read_line(diff_text, position)
    if line is None or len(line) < SHORTEST_HUNK_HEADER or not line.startswith(HUNK_START):
        return None
    return _parse_ranges(line), after


def _parse_ranges(header: str) -> _HunkRanges:
    old_first, at = _scan_line_number(header, len(HUNK_START))
    old_count, at = _scan_count(header, at)
    at = _skip_one_space(header, at)
    if char_at(header, at) != "+":
        raise MalformedDiffError(f"a hunk header with no new range: {header.strip()}")
    new_first, at = _scan_line_number(header, at + 1)
    new_count, at = _scan_count(header, at)
    if char_at(header, _skip_one_space(header, at)) != "@":
        raise MalformedDiffError(f"a hunk header with no closing '@': {header.strip()}")
    return _HunkRanges(
        old_first + (old_count == 0), old_count, new_first + (new_count == 0), new_count
    )


def _scan_line_number(header: str, position: int) -> tuple[int, int]:
    number_start = skip_while(header, position, BLANKS)
    number_end = skip_while(header, number_start, DIGITS)
    if number_end == number_start:
        raise MalformedDiffError(f"a hunk header with a missing line number: {header.strip()}")
    return int(header[number_start:number_end]), skip_while(header, number_end, BLANKS)


def _scan_count(header: str, position: int) -> tuple[int, int]:
    if char_at(header, position) != ",":
        return 1, position
    return _scan_line_number(header, position + 1)


def _skip_one_space(header: str, position: int) -> int:
    return position + 1 if char_at(header, position) == " " else position


def _read_hunk_body(diff_text: str, position: int, ranges: _HunkRanges) -> tuple[StrictHunk, int]:
    body = _HunkBody(position)
    while len(body.old_lines) < ranges.old_count or len(body.new_lines) < ranges.new_count:
        body = _read_body_line(diff_text, body, ranges)
    if body.prefix_context is None:
        raise MalformedDiffError("a hunk that changes nothing")
    hunk = StrictHunk(
        ranges.old_first, ranges.new_first, body.old_lines, body.new_lines,
        body.prefix_context, body.context,
    )
    return hunk, body.position


def _read_body_line(diff_text: str, body: _HunkBody, ranges: _HunkRanges) -> _HunkBody:
    line, after = read_line(diff_text, body.position)
    if line is None:
        line = _assumed_blank_line(body, ranges)
    tag, text = _split_tag(line)
    tag_reader = _TAG_READERS.get(tag)
    if tag_reader is None:
        raise MalformedDiffError(f"a hunk line that is not context, removal or addition: {line!r}")
    return tag_reader(diff_text, replace(body, position=after), ranges, text)


def _assumed_blank_line(body: _HunkBody, ranges: _HunkRanges) -> str:
    """GNU assumes an editor chopped up to three trailing blank context lines off the diff."""
    if ranges.new_count - len(body.new_lines) > MOST_CHOPPED_BLANK_LINES:
        raise MalformedDiffError("the diff ends in the middle of a hunk")
    return ASSUMED_BLANK_LINE


def _split_tag(line: str) -> tuple[str, str]:
    """A line starting with a tab or a newline is context whose leading space got eaten."""
    if line.startswith(TAG_FREE_STARTS):
        return CONTEXT_TAG, line
    tag = CONTEXT_TAG if line[0] == EQUAL_TAG else line[0]
    return tag, line[1:]


def _read_removed(diff_text: str, body: _HunkBody, ranges: _HunkRanges, text: str) -> _HunkBody:
    body, _ = _store_old(diff_text, body, ranges, StrictLine(REMOVED_TAG, text))
    return _mark_change(body)


def _read_context(diff_text: str, body: _HunkBody, ranges: _HunkRanges, text: str) -> _HunkBody:
    body, stored_text = _store_old(diff_text, body, ranges, StrictLine(CONTEXT_TAG, text))
    body = replace(body, context=body.context + 1)
    return _store_new(diff_text, body, ranges, StrictLine(CONTEXT_TAG, stored_text))


def _read_added(diff_text: str, body: _HunkBody, ranges: _HunkRanges, text: str) -> _HunkBody:
    body = _store_new(diff_text, body, ranges, StrictLine(ADDED_TAG, text))
    return _mark_change(body)


_TAG_READERS = {REMOVED_TAG: _read_removed, CONTEXT_TAG: _read_context, ADDED_TAG: _read_added}


def _store_old(
    diff_text: str, body: _HunkBody, ranges: _HunkRanges, line: StrictLine
) -> tuple[_HunkBody, str]:
    if len(body.old_lines) >= ranges.old_count:
        raise MalformedDiffError("a hunk with more old lines than its header says")
    is_last = len(body.old_lines) == ranges.old_count - 1
    text, position = _drop_marked_newline(diff_text, body.position, line.text, is_last)
    old_lines = (*body.old_lines, StrictLine(line.tag, text))
    return replace(body, old_lines=old_lines, position=position), text


def _store_new(diff_text: str, body: _HunkBody, ranges: _HunkRanges, line: StrictLine) -> _HunkBody:
    if len(body.new_lines) >= ranges.new_count:
        raise MalformedDiffError("a hunk with more new lines than its header says")
    is_last = len(body.new_lines) == ranges.new_count - 1
    text, position = _drop_marked_newline(diff_text, body.position, line.text, is_last)
    new_lines = (*body.new_lines, StrictLine(line.tag, text))
    return replace(body, new_lines=new_lines, position=position)


def _drop_marked_newline(
    diff_text: str, position: int, text: str, is_last: bool
) -> tuple[str, int]:
    """Only the last line of a side may carry the '\\ No newline' marker, as in GNU."""
    if not is_last:
        return text, position
    has_marker, position = consume_no_newline_marker(diff_text, position)
    return (text[:-1] if has_marker else text), position


def _mark_change(body: _HunkBody) -> _HunkBody:
    prefix_context = body.context if body.prefix_context is None else body.prefix_context
    return replace(body, prefix_context=prefix_context, context=0)
