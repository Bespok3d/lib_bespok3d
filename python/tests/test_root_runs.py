# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Holds the Python half of the root-run rule to the vectors the TypeScript half reads."""

import json
from pathlib import Path

import pytest
from bespok3d_contract import root_runs_plugin_files

VECTORS_FILE = Path(__file__).resolve().parents[2] / "vectors" / "runas" / "root-runs.json"
VECTORS = json.loads(VECTORS_FILE.read_text(encoding="utf-8"))


@pytest.mark.parametrize("case", VECTORS["cases"], ids=lambda case: case["label"])
def test_it_says_whether_root_runs_what_a_plugin_ships(case: dict) -> None:
    assert root_runs_plugin_files(case["manifest"]) is case["root_runs"]
