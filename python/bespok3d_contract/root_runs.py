# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Whether root runs anything a plugin ships.

It is the root permission the store shows before install, and the rule the daemon keeps such a
plugin's files root's by. A service with no ``runas`` (or ``root``) runs as root, a kernel module is
loaded by root, the older ``start`` and ``stop`` commands are run as root, a link into an init.d
folder is a boot script, a link into a system folder (a udev rule, a program on root's path, a cron
table) is read or run by root, and so is a ``system-bin`` program, in any of its variants. A folder
above a system folder holds it, and a target that steps up with ``..`` or is not a full path could
land anywhere, so both count as read by root too. A target that opens on a layout name, such as
``$BESPOK3D``, is judged by its init.d folder only: the printer fills the name in and judges the
rest. The TypeScript half (``@bespok3d/contract``) holds the same rule, and
``vectors/runas/root-runs.json`` holds both halves to it.
"""

from collections.abc import Mapping, Sequence

from .json_record import records_in
from .runas import declares_root

INIT_D_FOLDER = "init.d"
SYSTEM_BIN_CLASS = "system-bin"
PARENT_FOLDER = ".."
LAYOUT_NAME_SIGN = "$"
ROOT_READ_FOLDERS = (
    "/etc", "/usr", "/bin", "/sbin", "/lib", "/lib64", "/boot", "/root", "/var/spool/cron",
)


def _section_of(value: object) -> Mapping[str, object]:
    return value if isinstance(value, Mapping) else {}


def _list_of(value: object) -> Sequence[object]:
    return value if isinstance(value, list) else []


def _path_segments(path: str) -> list[str]:
    return [segment for segment in path.split("/") if segment not in ("", ".")]


def _lies_in(target: str, folder: str) -> bool:
    folder_segments = _path_segments(folder)
    return _path_segments(target)[: len(folder_segments)] == folder_segments


def _holds(folder: str, target: str) -> bool:
    return _lies_in(target, folder) or _lies_in(folder, target)


def is_read_by_root(target: str) -> bool:
    segments = _path_segments(target)
    if INIT_D_FOLDER in segments or PARENT_FOLDER in segments:
        return True
    if target.startswith(LAYOUT_NAME_SIGN):
        return False
    return not target.startswith("/") or any(_holds(folder, target) for folder in ROOT_READ_FOLDERS)


def _links_where_root_reads(links: Sequence[object]) -> bool:
    targets = [link.get("to") for link in records_in(links)]
    return any(isinstance(target, str) and is_read_by_root(target) for target in targets)


def _places_a_system_program(placements: Sequence[object]) -> bool:
    placed = [
        entry
        for placement in records_in(placements)
        for entry in (placement, *records_in(_list_of(placement.get("variants"))))
    ]
    return any(entry.get("class") == SYSTEM_BIN_CLASS for entry in placed)


def root_runs_plugin_files(manifest: object) -> bool:
    plugin = _section_of(manifest)
    install = _section_of(plugin.get("install"))
    return (
        declares_root(_list_of(install.get("service")))
        or bool(install.get("kmodule"))
        or bool(install.get("start"))
        or bool(plugin.get("stop"))
        or _links_where_root_reads(_list_of(install.get("symlinks")))
        or _places_a_system_program(_list_of(install.get("place")))
    )
