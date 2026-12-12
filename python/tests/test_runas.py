# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Holds the Python half of the runas rules to the vectors the TypeScript half reads."""

import json
from pathlib import Path

import pytest
from bespok3d_contract import (
    RUNAS_CLASSES,
    RUNAS_WHEN_UNDECLARED,
    declares_root,
    unknown_runas_declarations,
)

VECTORS_FILE = Path(__file__).resolve().parents[2] / "vectors" / "runas" / "services.json"
VECTORS = json.loads(VECTORS_FILE.read_text(encoding="utf-8"))


def test_the_classes_are_the_shared_list() -> None:
    assert list(RUNAS_CLASSES) == VECTORS["classes"]


def test_a_service_with_no_runas_runs_as_the_shared_class() -> None:
    assert RUNAS_WHEN_UNDECLARED == VECTORS["when_undeclared"]


@pytest.mark.parametrize("case", VECTORS["cases"], ids=lambda case: case["label"])
def test_it_says_whether_a_plugin_asks_for_root(case: dict) -> None:
    assert declares_root(case["services"]) is case["declares_root"]


@pytest.mark.parametrize("case", VECTORS["cases"], ids=lambda case: case["label"])
def test_it_reports_the_runas_that_names_no_class(case: dict) -> None:
    assert unknown_runas_declarations(case["services"]) == case["unknown"]
