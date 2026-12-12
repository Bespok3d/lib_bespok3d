# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Holds the Python half of the missing-setting reason to the vectors the TypeScript half reads."""

import json
from pathlib import Path

import pytest
from bespok3d_contract import MISSING_SETTING_CODE, missing_setting_batch_reason

VECTORS = json.loads(
    (Path(__file__).resolve().parents[2] / "vectors" / "missing-setting" / "batch-reasons.json")
    .read_text(encoding="utf-8"),
)


def test_the_code_is_the_one_the_app_reads() -> None:
    assert MISSING_SETTING_CODE == "missing_setting"


@pytest.mark.parametrize("vector", VECTORS["encoded"], ids=lambda vector: vector["reason"])
def test_the_reason_is_byte_for_byte_the_shared_vector(vector: dict) -> None:
    assert missing_setting_batch_reason(vector["settings"]) == vector["reason"]
