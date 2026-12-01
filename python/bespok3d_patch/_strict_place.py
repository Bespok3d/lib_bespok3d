# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Places hunks into a file the way GNU patch 2.8 does with no fuzz (locate_hunk, patch_match,
apply_hunk, copy_till, spew_output).

GNU merges with a little state that every hunk moves on: the last input line already written
(`last_frozen`), the offset earlier hunks were found at (`in_offset`) and whether the output so far
ends with a newline. `_Merge` holds that state while the hunks of one diff are placed, in order."""
import re
from dataclasses import dataclass, field
from itertools import takewhile

from bespok3d_patch._strict_hunks import ADDED_TAG, REMOVED_TAG, StrictHunk, StrictLine

INPUT_LINE = re.compile(r"[^\n]*\n|[^\n]+")


@dataclass
class _Merge:
    input_lines: tuple[str, ...]
    output: list[str] = field(default_factory=list)
    last_frozen: int = 0
    in_offset: int = 0
    after_newline: bool = True


@dataclass(frozen=True)
class _SearchWindow:
    first_guess: int
    most_forward: int
    most_backward: int
    farthest: int
    max_where: int
    min_where: int


@dataclass(frozen=True)
class _HunkCursor:
    """The 1-based old and new hunk lines `apply_hunk` looks at next."""

    old: int = 1
    new: int = 1


def split_lines(text: str) -> tuple[str, ...]:
    """Lines with their newline; a last line without one stays as it is."""
    return tuple(INPUT_LINE.findall(text))


def place_hunks(source_text: str, hunks: tuple[StrictHunk, ...]) -> tuple[str, tuple[int, ...]]:
    """The patched text and the 1-based numbers of the hunks that did not apply. Like GNU, the
    hunks that did apply stay applied."""
    merge = _Merge(split_lines(source_text))
    failed_hunks: list[int] = []
    for hunk_number, hunk in enumerate(hunks, start=1):
        if not _place_hunk(merge, hunk):
            failed_hunks.append(hunk_number)
    _copy_till(merge, len(merge.input_lines))
    return "".join(merge.output), tuple(failed_hunks)


def _place_hunk(merge: _Merge, hunk: StrictHunk) -> bool:
    where = _locate_hunk(merge, hunk)
    return where > 0 and _apply_hunk(merge, hunk, where)


def _input_line(merge: _Merge, line_number: int) -> str:
    if not 1 <= line_number <= len(merge.input_lines):
        return ""
    return merge.input_lines[line_number - 1]


def _matches_at(merge: _Merge, hunk: StrictHunk, where: int) -> bool:
    return all(
        _input_line(merge, where + index) == line.text
        for index, line in enumerate(hunk.old_lines)
    )


def _locate_hunk(merge: _Merge, hunk: StrictHunk) -> int:
    """The input line the hunk applies at, or 0. GNU only ever moves `in_offset` on a match."""
    window = _search_window(merge, hunk)
    if not hunk.old_lines:
        return window.first_guess
    if hunk.prefix_context < hunk.suffix_context and hunk.old_first <= 1:
        return _locate_at_start(merge, hunk, window)
    if hunk.suffix_context < hunk.prefix_context:
        return _locate_at_end(merge, hunk, window)
    return _locate_nearest(merge, hunk, window)


def _search_window(merge: _Merge, hunk: StrictHunk) -> _SearchWindow:
    first_guess = hunk.old_first + merge.in_offset
    suffix_fuzz = hunk.suffix_context - max(hunk.prefix_context, hunk.suffix_context)
    max_where = len(merge.input_lines) - (len(hunk.old_lines) - suffix_fuzz) + 1
    min_where = merge.last_frozen + 1
    most_forward = max_where - first_guess
    most_backward = first_guess - min_where
    farthest = max(most_forward, most_backward)
    if first_guess <= most_backward:
        most_backward = first_guess - 1
    return _SearchWindow(
        first_guess, most_forward, most_backward, farthest, max_where, min_where
    )


def _locate_at_start(merge: _Merge, hunk: StrictHunk, window: _SearchWindow) -> int:
    """Less leading than trailing context at line 1: the hunk sits at the top or nowhere."""
    offset = 1 - window.first_guess
    fits = merge.last_frozen <= hunk.prefix_context and offset <= window.most_forward
    if not (fits and _matches_at(merge, hunk, 1)):
        return 0
    merge.in_offset += offset
    return 1


def _locate_at_end(merge: _Merge, hunk: StrictHunk, window: _SearchWindow) -> int:
    """Less trailing than leading context: the hunk sits at the end of the file or nowhere."""
    end_where = len(merge.input_lines) - len(hunk.old_lines) + 1
    offset = window.first_guess - end_where
    if offset > window.most_backward or not _matches_at(merge, hunk, end_where):
        return 0
    merge.in_offset -= offset
    return end_where


def _locate_nearest(merge: _Merge, hunk: StrictHunk, window: _SearchWindow) -> int:
    """Tries the guessed line, then one line further each way, forward first, as GNU does."""
    for distance in range(_nearest_offset(window), window.farthest + 1):
        where = _match_at_distance(merge, hunk, window, distance)
        if where:
            return where
    return 0


def _match_at_distance(
    merge: _Merge, hunk: StrictHunk, window: _SearchWindow, distance: int
) -> int:
    forward = window.first_guess + distance
    if distance <= window.most_forward and _matches_at(merge, hunk, forward):
        merge.in_offset += distance
        return forward
    backward = window.first_guess - distance
    if distance <= window.most_backward and _matches_at(merge, hunk, backward):
        merge.in_offset -= distance
        return backward
    return 0


def _nearest_offset(window: _SearchWindow) -> int:
    if window.most_forward < 0:
        return window.first_guess - window.max_where
    if window.most_backward < 0:
        return window.first_guess - window.min_where
    return 0


def _apply_hunk(merge: _Merge, hunk: StrictHunk, where: int) -> bool:
    """Writes the hunk at input line `where`. False when the hunk lands before text already
    written (GNU's "misordered hunks"); what was written so far stays, as in GNU."""
    before_where = where - 1
    cursor = _HunkCursor()
    while cursor.old <= len(hunk.old_lines):
        if _new_side_done(hunk, cursor):
            break
        next_cursor = _apply_step(merge, hunk, before_where, cursor)
        if next_cursor is None:
            return False
        cursor = next_cursor
    return _append_trailing_additions(merge, hunk, before_where, cursor)


def _new_side_done(hunk: StrictHunk, cursor: _HunkCursor) -> bool:
    is_removal = hunk.old_lines[cursor.old - 1].tag == REMOVED_TAG
    return not is_removal and cursor.new > len(hunk.new_lines)


def _apply_step(
    merge: _Merge, hunk: StrictHunk, before_where: int, cursor: _HunkCursor
) -> _HunkCursor | None:
    if hunk.old_lines[cursor.old - 1].tag == REMOVED_TAG:
        return _drop_removed_line(merge, before_where, cursor)
    added_line = hunk.new_lines[cursor.new - 1]
    if added_line.tag == ADDED_TAG:
        return _write_added_line(merge, before_where, cursor, added_line)
    return _HunkCursor(cursor.old + 1, cursor.new + 1)


def _drop_removed_line(
    merge: _Merge, before_where: int, cursor: _HunkCursor
) -> _HunkCursor | None:
    if not _copy_till(merge, before_where + cursor.old - 1):
        return None
    merge.last_frozen += 1
    return _HunkCursor(cursor.old + 1, cursor.new)


def _write_added_line(
    merge: _Merge, before_where: int, cursor: _HunkCursor, added_line: StrictLine
) -> _HunkCursor | None:
    if not _copy_till(merge, before_where + cursor.old - 1):
        return None
    _write(merge, added_line.text)
    return _HunkCursor(cursor.old, cursor.new + 1)


def _append_trailing_additions(
    merge: _Merge, hunk: StrictHunk, before_where: int, cursor: _HunkCursor
) -> bool:
    """Additions after the last old line. Only here GNU first ends an unterminated line."""
    trailing = tuple(
        takewhile(lambda line: line.tag == ADDED_TAG, hunk.new_lines[cursor.new - 1 :])
    )
    if not trailing:
        return True
    if not _copy_till(merge, before_where + cursor.old - 1):
        return False
    for added_line in trailing:
        _write_on_new_line(merge, added_line.text)
    return True


def _copy_till(merge: _Merge, last_line: int) -> bool:
    """Copies input lines up to `last_line`. False when that line was already passed."""
    if merge.last_frozen > last_line:
        return False
    for line_number in range(merge.last_frozen + 1, last_line + 1):
        _copy_input_line(merge, _input_line(merge, line_number))
    merge.last_frozen = last_line
    return True


def _copy_input_line(merge: _Merge, input_line: str) -> None:
    if input_line:
        _write_on_new_line(merge, input_line)


def _write_on_new_line(merge: _Merge, text: str) -> None:
    if not merge.after_newline:
        merge.output.append("\n")
    _write(merge, text)


def _write(merge: _Merge, text: str) -> None:
    merge.output.append(text)
    merge.after_newline = text.endswith("\n")
