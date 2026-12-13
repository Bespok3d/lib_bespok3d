# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Holds the Python half of the setting fill rule to the vectors the TypeScript half reads."""

import json
import math
from pathlib import Path

import pytest
from bespok3d_contract import (
    is_plain_setting_value,
    is_required_setting,
    setting_as_text,
    starting_setting_text,
    untouched_setting_text,
)

VECTORS_DIR = Path(__file__).resolve().parents[2] / "vectors" / "setting-fill"


def _cases(vectors_file: str) -> list[dict]:
    return json.loads((VECTORS_DIR / vectors_file).read_text(encoding="utf-8"))["cases"]


@pytest.mark.parametrize("case", _cases("settings-as-text.json"), ids=lambda case: case["label"])
def test_a_setting_is_written_as_the_app_writes_it(case: dict) -> None:
    assert setting_as_text(case["value"]) == case["text"]


@pytest.mark.parametrize("case", _cases("starting-text.json"), ids=lambda case: case["label"])
def test_an_untouched_setting_reads_as_the_app_shows_it(case: dict) -> None:
    assert untouched_setting_text(case["setting"]) == case["untouched"]


@pytest.mark.parametrize("case", _cases("starting-text.json"), ids=lambda case: case["label"])
def test_a_setting_starts_where_the_app_starts_it(case: dict) -> None:
    assert starting_setting_text(case["setting"]) == case["starting"]


@pytest.mark.parametrize("case", _cases("required.json"), ids=lambda case: case["label"])
def test_a_setting_is_required_as_the_app_reads_it(case: dict) -> None:
    assert is_required_setting(case["setting"]) is case["required"]


def test_a_mark_that_is_not_a_number_does_not_ask_for_the_setting() -> None:
    # JSON has no NaN, so this case cannot live in the shared vectors.
    assert is_required_setting({"required": math.nan}) is False


@pytest.mark.parametrize(
    ("non_finite", "text"),
    [(math.nan, "NaN"), (math.inf, "Infinity"), (-math.inf, "-Infinity")],
)
def test_a_value_json_cannot_hold_is_written_as_javascript_does(
    non_finite: float, text: str
) -> None:
    assert setting_as_text(non_finite) == text


def test_a_whole_number_past_the_largest_double_is_written_as_the_app_reads_it() -> None:
    # The app's JSON reader reads it as Infinity; written here, the vector would be 400 digits long.
    assert setting_as_text(10**400) == "Infinity"


@pytest.mark.parametrize("declared", ["box.local", 2.5, False])
def test_a_plain_value_is_one_a_config_file_can_hold(declared: object) -> None:
    assert is_plain_setting_value(declared) is True


@pytest.mark.parametrize("declared", [None, [], {}, math.nan, math.inf])
def test_anything_else_is_not(declared: object) -> None:
    assert is_plain_setting_value(declared) is False
