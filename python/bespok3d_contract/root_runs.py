# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Whether root runs anything a plugin ships.

It is the root permission the store shows before install, and the rule the daemon keeps such a
plugin's files root's by. A service with no ``runas`` (or ``root``) runs as root, a kernel module is
loaded by root, the older ``start`` and ``stop`` commands are run as root, a link into an init.d
folder is a boot script, a link into a system folder (a udev rule, a program on root's path, a cron
table) is read or run by root, and so is a placed ``system-bin`` program, a ``kernel-module`` (root
loads it at boot) or a ``web-location`` (the root web server reads it), in any of their variants. A
web interface module (``ui-module``) is not: the browser runs it, and the printer serves it as the
Klipper user. A link target is judged where it lands, its ``..`` steps resolved first. A folder
above a system folder holds it, and a target that steps above its start or is not a full path could
land anywhere, so both count as read by root too. A target that opens on a layout name, such as
``$BESPOK3D``, is judged by the Bespok3d folders root runs or reads: its ``etc`` (boot scripts and
web server settings), ``bin``, ``sbin``, ``lib``, Python environments and the daemon's own code in
``var/lib/daemon``, and the folders above them; the printer fills the name in and judges the rest.
The TypeScript half (``@bespok3d/contract``) holds the same rule, and ``vectors/runas/root-
runs.json`` holds both halves to it.
"""

from collections.abc import Mapping, Sequence

from .json_record import records_in
from .runas import declares_root

INIT_D_FOLDER = "init.d"
ROOT_READ_CLASSES = frozenset({"system-bin", "kernel-module", "web-location"})
PARENT_FOLDER = ".."
LAYOUT_NAME_SIGN = "$"
ROOT_READ_FOLDERS = tuple(
    folder.split("/")
    for folder in ("etc", "usr", "bin", "sbin", "lib", "lib64", "boot", "root", "var/spool/cron")
)
LAYOUT_ROOT_FOLDERS = tuple(
    ["$BESPOK3D", *folder.split("/")]
    for folder in ("bin", "sbin", "etc", "lib", "venv", "venv-plugins", "var/lib/daemon")
)


def _section_of(value: object) -> Mapping[str, object]:
    return value if isinstance(value, Mapping) else {}


def _list_of(value: object) -> Sequence[object]:
    return value if isinstance(value, list) else []


def _resolved_segments(target: str) -> list[str] | None:
    """The segments of a full path or a layout-named one, its ``.`` and ``..`` steps resolved.

    A ``..`` above ``/`` stays at ``/``, as Linux resolves it; one above the layout name is None:
    where it lands is unknown.
    """
    written = [segment for segment in target.split("/") if segment not in ("", ".")]
    anchor = written[:1] if target.startswith(LAYOUT_NAME_SIGN) else []
    resolved: list[str] | None = list(anchor)
    for segment in written[len(anchor):]:
        resolved = _resolved_step(resolved, segment, len(anchor))
    return resolved


def _resolved_step(
    resolved: list[str] | None, segment: str, anchor_length: int
) -> list[str] | None:
    if resolved is None:
        return None
    if segment != PARENT_FOLDER:
        return [*resolved, segment]
    if len(resolved) > anchor_length:
        return resolved[:-1]
    return resolved if anchor_length == 0 else None


def _holds(folder: list[str], target: list[str]) -> bool:
    return target[: len(folder)] == folder or folder[: len(target)] == target


def is_read_by_root(target: str) -> bool:
    opens_on_layout_name = target.startswith(LAYOUT_NAME_SIGN)
    absolute = opens_on_layout_name or target.startswith("/")
    segments = _resolved_segments(target) if absolute else None
    if segments is None or INIT_D_FOLDER in segments:
        return True
    if opens_on_layout_name:
        return any(_holds(folder, segments) for folder in LAYOUT_ROOT_FOLDERS)
    return any(_holds(folder, segments) for folder in ROOT_READ_FOLDERS)


def _links_where_root_reads(links: Sequence[object]) -> bool:
    targets = [link.get("to") for link in records_in(links)]
    return any(isinstance(target, str) and is_read_by_root(target) for target in targets)


def _places_what_root_reads(placements: Sequence[object]) -> bool:
    placed = [
        entry
        for placement in records_in(placements)
        for entry in (placement, *records_in(_list_of(placement.get("variants"))))
    ]
    return any(entry.get("class") in ROOT_READ_CLASSES for entry in placed)


def root_runs_plugin_files(manifest: object) -> bool:
    plugin = _section_of(manifest)
    install = _section_of(plugin.get("install"))
    return (
        declares_root(_list_of(install.get("service")))
        or bool(install.get("kmodule"))
        or bool(install.get("start"))
        or bool(plugin.get("stop"))
        or _links_where_root_reads(_list_of(install.get("symlinks")))
        or _places_what_root_reads(_list_of(install.get("place")))
    )
