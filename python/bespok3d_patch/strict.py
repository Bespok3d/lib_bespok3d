# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""The strict applier: a unified diff applied byte for byte as `patch -f -F0` (GNU 2.8) applies
it, with no fuzz and no guessing. The daemon uses it so a plugin patch lands exactly where the
`patch` program used to put it, without the program on the printer."""
from dataclasses import dataclass

from bespok3d_patch._strict_hunks import read_hunks, swap_sides
from bespok3d_patch._strict_lines import MalformedDiffError
from bespok3d_patch._strict_place import place_hunks
from bespok3d_patch._strict_preamble import find_unified_start

REFUSED_DIFF_CHARACTERS = ("\r", "\0")


@dataclass(frozen=True)
class StrictOutcome:
    """The text after the patch. When hunks fail, the others stay applied, as with `patch -f`.
    A malformed diff leaves the source untouched and says why."""

    text: str
    failed_hunks: tuple[int, ...] = ()
    malformed: str | None = None

    @property
    def applied(self) -> bool:
        return not self.failed_hunks and self.malformed is None


def apply_strict(source_text: str, diff_text: str, reverse: bool = False) -> StrictOutcome:
    """Applies `diff_text` to `source_text`, or undoes it when `reverse` is set (`patch -R`)."""
    try:
        text, failed_hunks = _apply_or_raise(source_text, diff_text, reverse)
    except MalformedDiffError as refusal:
        return StrictOutcome(source_text, malformed=str(refusal))
    return StrictOutcome(text, failed_hunks)


def _apply_or_raise(
    source_text: str, diff_text: str, reverse: bool
) -> tuple[str, tuple[int, ...]]:
    if any(character in diff_text for character in REFUSED_DIFF_CHARACTERS):
        raise MalformedDiffError("a diff with carriage returns or NUL bytes")
    hunks_start = find_unified_start(diff_text, 0)
    if hunks_start is None:
        raise MalformedDiffError("no unified diff")
    hunks, hunks_end = read_hunks(diff_text, hunks_start)
    if find_unified_start(diff_text, hunks_end) is not None:
        raise MalformedDiffError("more than one file in the diff")
    placed_hunks = tuple(swap_sides(hunk) for hunk in hunks) if reverse else hunks
    return place_hunks(source_text, placed_hunks)
