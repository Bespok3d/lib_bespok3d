# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
from pathlib import Path

import pytest
import tomllib

PYTHON_ROOT = Path(__file__).resolve().parent.parent
PYPROJECT = tomllib.loads((PYTHON_ROOT / "pyproject.toml").read_text())
SHIPPED_PACKAGES = PYPROJECT["tool"]["setuptools"]["packages"]
PACKAGE_DATA = PYPROJECT["tool"]["setuptools"]["package-data"]


@pytest.mark.parametrize("package_name", SHIPPED_PACKAGES)
def test_every_shipped_package_carries_its_typed_marker(package_name: str) -> None:
    assert (PYTHON_ROOT / package_name / "py.typed").is_file()


@pytest.mark.parametrize("package_name", SHIPPED_PACKAGES)
def test_every_shipped_package_puts_its_typed_marker_in_the_wheel(package_name: str) -> None:
    assert "py.typed" in PACKAGE_DATA[package_name]
