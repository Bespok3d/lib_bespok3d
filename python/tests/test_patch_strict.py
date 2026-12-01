# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Every expected text in vectors/patch-strict was written by GNU patch 2.8 (`patch -f -F0`), not
by hand, so these cases pin the strict applier to what the `patch` program does."""
from typing import Any

import pytest
from bespok3d_patch import apply_strict
from bespok3d_patch.corpus import VECTOR_DIR, load_patch_vectors

STRICT_VECTOR_DIR = VECTOR_DIR.parent / "patch-strict"
STRICT_VECTORS = load_patch_vectors(STRICT_VECTOR_DIR)
FEWEST_STRICT_CASES = 26


def test_every_strict_vector_file_parses() -> None:
    assert len(STRICT_VECTORS) >= FEWEST_STRICT_CASES


@pytest.mark.parametrize("case", STRICT_VECTORS, ids=lambda case: str(case["name"]))
def test_strict_applier_writes_what_gnu_patch_writes(case: dict[str, Any]) -> None:
    outcome = apply_strict(case["source"], case["diff"], reverse=case["reverse"])
    assert outcome.text == case["expect"]["text"]
    assert outcome.applied == case["expect"]["applied"]
    assert (outcome.malformed is not None) == case["expect"]["malformed"]


def test_failed_hunk_numbers_name_the_hunk_that_did_not_apply() -> None:
    source = "".join(f"line {number}\n" for number in range(1, 11))
    diff = (
        "--- a/f\n+++ b/f\n@@ -2,3 +2,3 @@\n line 2\n-line 3\n+LINE 3\n line 4\n"
        "@@ -6,3 +6,3 @@\n line 6\n-missing\n+MISSING\n line 8\n"
    )
    assert apply_strict(source, diff).failed_hunks == (2,)


def test_a_diff_nested_thousands_of_pairs_deep_is_refused_not_crashed() -> None:
    nesting_depth = 5000
    diff = "- " * nesting_depth + "--- a/f\n+++ b/f\n@@ -1 +1 @@\n-old\n+new\n"
    outcome = apply_strict("old\n", diff)
    assert outcome.text == "old\n"
    assert outcome.malformed is not None
