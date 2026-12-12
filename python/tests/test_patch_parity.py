# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Every `.patch` in the plugin repos, applied by the strict applier and by GNU patch, must leave
the same bytes. The daemon stopped running the `patch` program, so this is what proves a plugin's
patched file on the printer is the file it always was.

Each patch goes on every stock Snapmaker source of the file it targets, comes back off when it went
on, and the patches of one directory that target the same file are also chained in name order,
because some only fit on the output of the one before. The gate lays the plugin repos out at the
commits pinned-sources.json names and points B3D_PLUGINS_DIR at them, so it never reads the
`plugins/` checkout beside this repo. Without GNU patch, or run outside the gate, the test skips,
and the gate prints that line as skipped rather than passed, except in CI, where it fails."""
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

import pytest
from bespok3d_patch import apply_strict

PLUGINS_DIR_SET = os.environ.get("B3D_PLUGINS_DIR")
PLUGINS_DIR = Path(PLUGINS_DIR_SET or ".")
STOCK_DIR = PLUGINS_DIR / "u1-base" / "tests_support" / "snapmaker_source"
GNU_PATCH_CANDIDATES = ("gpatch", "patch")
GNU_PATCH_BANNER = "GNU patch"
# The flags the daemon ran `patch` with: no fuzz, no questions, nothing written beside the file.
GNU_FLAGS = ("-f", "-F0", "-s", "--no-backup-if-mismatch", "-r", "-", "--strip=1")
CONFIG_SUFFIXES = (".cfg", ".conf")
# The config patches have no vendored stock file; a small config stands in for one.
STAND_IN_CONFIG = "[printer]\nkinematics: cartesian\n\n[include bespok3d/main.cfg]\n"
TEXT_ENCODING = ("utf-8", "surrogateescape")


def _gnu_patch_program() -> str | None:
    named = os.environ.get("B3D_GNU_PATCH")
    candidates = (named,) if named else GNU_PATCH_CANDIDATES
    return next((program for program in candidates if _is_gnu_patch(program)), None)


def _is_gnu_patch(program: str) -> bool:
    if shutil.which(program) is None:
        return False
    answer = subprocess.run([program, "--version"], capture_output=True, text=True, check=False)
    return answer.stdout.startswith(GNU_PATCH_BANNER)


GNU_PATCH = _gnu_patch_program()
PLUGIN_PATCHES = sorted(PLUGINS_DIR.glob("**/*.patch")) if PLUGINS_DIR_SET else []

pytestmark = pytest.mark.skipif(
    GNU_PATCH is None or PLUGINS_DIR_SET is None,
    reason="needs GNU patch and the pinned plugin repos check.sh lays out (B3D_PLUGINS_DIR)",
)


def _read_text(path: Path) -> str:
    return path.read_bytes().decode(*TEXT_ENCODING)


def _gnu_applied(source_text: str, diff_text: str, reverse: bool) -> tuple[str, bool]:
    assert GNU_PATCH is not None
    reversal = ("-R",) if reverse else ()
    with tempfile.TemporaryDirectory() as work_dir:
        target = Path(work_dir) / "target"
        target.write_bytes(source_text.encode(*TEXT_ENCODING))
        finished = subprocess.run(
            [GNU_PATCH, *GNU_FLAGS, *reversal, str(target)],
            input=diff_text.encode(*TEXT_ENCODING), capture_output=True, check=False,
        )
        return _read_text(target), finished.returncode == 0


def _target_name(diff_text: str) -> str:
    new_side = next(line for line in diff_text.splitlines() if line.startswith("+++ "))
    return new_side.removeprefix("+++ ").split("\t")[0].strip().rsplit("/", 1)[-1]


def _stock_sources(target_name: str) -> list[tuple[str, str]]:
    if target_name.endswith(CONFIG_SUFFIXES):
        return [("stand-in config", STAND_IN_CONFIG)]
    return [
        (stock_path.relative_to(STOCK_DIR).parts[0], _read_text(stock_path))
        for stock_path in sorted(STOCK_DIR.glob(f"*/klippy/**/{target_name}"))
    ]


def _both_appliers(source_text: str, diff_text: str, reverse: bool) -> tuple[str, bool]:
    """GNU's output, after asserting the strict applier wrote the same bytes and verdict."""
    gnu_text, gnu_applied = _gnu_applied(source_text, diff_text, reverse)
    outcome = apply_strict(source_text, diff_text, reverse)
    assert outcome.text == gnu_text
    assert outcome.applied == gnu_applied
    return gnu_text, gnu_applied


def _patch_id(plugin_patch: Path) -> str:
    return str(plugin_patch.relative_to(PLUGINS_DIR))


def _patch_chain_key(plugin_patch: Path) -> tuple[Path, str]:
    return plugin_patch.parent, _target_name(_read_text(plugin_patch))


def _patch_chains() -> list[list[Path]]:
    """The patches of one directory that edit the same file, in name order."""
    keys = sorted({_patch_chain_key(plugin_patch) for plugin_patch in PLUGIN_PATCHES})
    return [
        [plugin_patch for plugin_patch in PLUGIN_PATCHES if _patch_chain_key(plugin_patch) == key]
        for key in keys
    ]


def _chain_id(patch_chain: list[Path]) -> str:
    return f"{_patch_id(patch_chain[0].parent)}:{_target_name(_read_text(patch_chain[0]))}"


def test_the_plugin_patches_are_found() -> None:
    assert PLUGIN_PATCHES, f"no plugin patch in {PLUGINS_DIR}"
    assert all(_stock_sources(_target_name(_read_text(path))) for path in PLUGIN_PATCHES)


@pytest.mark.parametrize("plugin_patch", PLUGIN_PATCHES, ids=_patch_id)
def test_patch_goes_on_and_comes_off_as_gnu_patch_does(plugin_patch: Path) -> None:
    diff_text = _read_text(plugin_patch)
    for _firmware, stock_text in _stock_sources(_target_name(diff_text)):
        patched_text, applied = _both_appliers(stock_text, diff_text, reverse=False)
        if applied:
            _both_appliers(patched_text, diff_text, reverse=True)


@pytest.mark.parametrize("patch_chain", _patch_chains(), ids=_chain_id)
def test_patches_chained_in_name_order_match_gnu_patch(patch_chain: list[Path]) -> None:
    diff_texts = [_read_text(path) for path in patch_chain]
    for _firmware, stock_text in _stock_sources(_target_name(diff_texts[0])):
        _chained(stock_text, diff_texts)


def _chained(source_text: str, diff_texts: list[str]) -> str:
    if not diff_texts:
        return source_text
    patched_text, _applied = _both_appliers(source_text, diff_texts[0], reverse=False)
    return _chained(patched_text, diff_texts[1:])
