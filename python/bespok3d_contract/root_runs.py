# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Whether root runs anything a plugin ships.

It is the root permission the store shows before install, and the rule the daemon keeps such a
plugin's files root's by. A service with no ``runas`` (or ``root``) runs as root, and so does a
``klipper`` or ``default`` one on a printer whose Klipper user is root (the store cannot tell which
printer a plugin lands on; the daemon, which knows its printer, judges such a service by the
printer's Klipper user), a kernel module is loaded by root, the older ``start`` and ``stop``
commands are run as root, a link into an init.d folder is a boot script, a link into a system folder
(a udev rule, a program on root's path, a cron table) is read or run by root, and so is a placed
``system-bin`` program, a ``kernel-module`` (root loads it at boot) or a ``web-location`` (the root
web server reads it), in any of their variants. A web interface module (``ui-module``) is not: the
browser runs it, and the printer serves it as the Klipper user. A link target is judged by the path
the manifest writes. A ``..`` step counts as read by root: the printer may hold a link on the way
(its DHCP lease folder links into the Bespok3d tree), so where the step lands cannot be read from
the text. A folder above a system folder holds it, and a target that is not a full path could land
anywhere, so both count too. A target that opens on ``$BESPOK3D`` is judged by the Bespok3d folders
root runs or reads: its ``etc`` (boot scripts and web server settings), ``bin``, ``sbin``, ``lib``,
Python environments, the daemon's own code in ``var/lib/daemon``, the access list in ``auth``, the
process numbers in ``run``, the ``var/db`` and ``var/active-watch`` folders, every plugin's folder
in ``usr/local/plugins`` (a link there takes the place of a plugin's file, or of its manifest, which
names what root starts), and the folders above them. One that opens on the Klipper or Moonraker
config folder is read as the Klipper user. Any other name (a plugin setting, ``$PLUGIN_VENV``) or a
``$`` past the first step is filled in only on the printer, so the store counts it as read by root
and the printer judges the filled-in path.
The TypeScript half (``@bespok3d/contract``) holds the same rule, and ``vectors/runas/root-
runs.json`` holds both halves to it.
"""

from collections.abc import Mapping, Sequence

from .json_record import records_in
from .runas import may_run_as_root

INIT_D_FOLDER = "init.d"
ROOT_READ_CLASSES = frozenset({"system-bin", "kernel-module", "web-location"})
PARENT_FOLDER = ".."
LAYOUT_NAME_SIGN = "$"
LAYOUT_ROOT_NAME = "$BESPOK3D"
KLIPPER_USER_LAYOUT_NAMES = frozenset({"$BESPOK3D_KLIPPER", "$BESPOK3D_MOONRAKER"})
ROOT_READ_FOLDERS = tuple(
    folder.split("/")
    for folder in ("etc", "usr", "bin", "sbin", "lib", "lib64", "boot", "root", "var/spool/cron")
)
LAYOUT_ROOT_FOLDERS = tuple(
    [LAYOUT_ROOT_NAME, *folder.split("/")]
    for folder in (
        "bin", "sbin", "etc", "lib", "venv", "venv-plugins", "var/lib/daemon", "auth", "run",
        "var/db", "var/active-watch", "usr/local/plugins",
    )
)


def _section_of(value: object) -> Mapping[str, object]:
    return value if isinstance(value, Mapping) else {}


def _list_of(value: object) -> Sequence[object]:
    return value if isinstance(value, list) else []


def _holds(folder: list[str], target: list[str]) -> bool:
    return target[: len(folder)] == folder or folder[: len(target)] == target


def _read_by_root_wherever_it_lands(target: str, segments: list[str]) -> bool:
    opens_on_layout_name = target.startswith(LAYOUT_NAME_SIGN)
    later_steps = segments[1:] if opens_on_layout_name else segments
    return (
        not (opens_on_layout_name or target.startswith("/"))
        or PARENT_FOLDER in segments
        or INIT_D_FOLDER in segments
        or any(LAYOUT_NAME_SIGN in step for step in later_steps)
    )


def _is_read_by_root_from(layout_name: str, segments: list[str]) -> bool:
    if layout_name == LAYOUT_ROOT_NAME:
        return any(_holds(folder, segments) for folder in LAYOUT_ROOT_FOLDERS)
    return layout_name not in KLIPPER_USER_LAYOUT_NAMES


def is_read_by_root(target: str) -> bool:
    segments = [segment for segment in target.split("/") if segment not in ("", ".")]
    if _read_by_root_wherever_it_lands(target, segments):
        return True
    if target.startswith(LAYOUT_NAME_SIGN):
        return _is_read_by_root_from(segments[0], segments)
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
    classes = [entry.get("class") for entry in placed]
    return any(isinstance(placed_class, str) and placed_class in ROOT_READ_CLASSES
               for placed_class in classes)


def root_runs_plugin_files(manifest: object) -> bool:
    plugin = _section_of(manifest)
    install = _section_of(plugin.get("install"))
    return (
        may_run_as_root(_list_of(install.get("service")))
        or bool(install.get("kmodule"))
        or bool(install.get("start"))
        or bool(plugin.get("stop"))
        or _links_where_root_reads(_list_of(install.get("symlinks")))
        or _places_what_root_reads(_list_of(install.get("place")))
    )
