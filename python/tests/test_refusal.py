# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Holds the Python half of the refusal kinds and codes to the vectors the TypeScript half reads."""

import json
from pathlib import Path

import pytest
from bespok3d_contract import (
    CODED_REFUSALS_HEADER,
    REFUSAL_CODE_PARAMS,
    REFUSAL_KINDS,
    REFUSAL_PARAM_SHAPES,
    REFUSAL_PREFIX,
    coded_refusal,
)

VECTORS_FILE = Path(__file__).resolve().parents[2] / "vectors" / "refusal" / "refusals.json"
VECTORS = json.loads(VECTORS_FILE.read_text(encoding="utf-8"))


def test_the_kinds_are_the_ones_the_app_reads() -> None:
    assert list(REFUSAL_KINDS) == VECTORS["kinds"]


def test_the_codes_and_parameters_are_the_ones_the_app_reads() -> None:
    assert {code: list(names) for code, names in REFUSAL_CODE_PARAMS.items()} == VECTORS["codes"]
    assert list(REFUSAL_CODE_PARAMS) == list(VECTORS["codes"])
    assert dict(REFUSAL_PARAM_SHAPES) == VECTORS["shapes"]
    assert REFUSAL_PREFIX == VECTORS["prefix"]
    assert CODED_REFUSALS_HEADER == VECTORS["header"]


@pytest.mark.parametrize("vector", VECTORS["encoded"], ids=lambda vector: vector["code"])
def test_the_refusal_is_byte_for_byte_the_shared_vector(vector: dict) -> None:
    assert coded_refusal(vector["code"], vector["params"], vector["message"]) == vector["text"]


def test_a_tuple_of_names_is_written_as_a_list() -> None:
    text = coded_refusal("conflict", {"plugins": ("fluidd",)}, "m")

    expected = '{"code":"conflict","params":{"plugins":["fluidd"]},"message":"m"}'
    assert text == REFUSAL_PREFIX + expected


def test_a_lone_surrogate_is_escaped_as_json_stringify_escapes_it() -> None:
    text = coded_refusal("undeclared_permission", {"plugin": "x\ud800"}, "m")

    expected = '{"code":"undeclared_permission","params":{"plugin":"x\\ud800"},"message":"m"}'
    assert text == REFUSAL_PREFIX + expected
    assert text.encode("utf-8")


def test_an_unknown_code_is_refused() -> None:
    with pytest.raises(ValueError, match="no refusal has the code"):
        coded_refusal("a_code_the_app_does_not_know", {"plugin": "x"}, "m")


@pytest.mark.parametrize(
    ("code", "params"),
    [
        ("conflict", {}),
        ("conflict", {"plugins": ["x"], "plugin": "x"}),
        ("ui_modules_unsupported", {"plugin": "x"}),
        ("runas_unmapped", {"plugin": "x", "users": "klipper"}),
        ("conflict", {"plugins": [None]}),
        ("conflict", {"plugins": b"ab"}),
        ("undeclared_permission", {"plugin": ["x"]}),
    ],
)
def test_parameters_other_than_the_codes_own_are_refused(code: str, params: dict) -> None:
    with pytest.raises(ValueError, match=code):
        coded_refusal(code, params, "m")
