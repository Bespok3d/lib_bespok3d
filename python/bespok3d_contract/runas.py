# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Who a plugin's service runs as on the printer.

A manifest service names a CLASS in ``runas``, never a real user: each printer's jinni maps the
class to a user that exists there, and a printer with no user for a class refuses the plugin before
anything is placed. A service with no ``runas`` runs as root, so a plugin written before the field
existed keeps working. The TypeScript half (``@bespok3d/contract``) holds the same list and rules;
the shared vectors in ``vectors/runas/`` hold both halves to them.
"""

from collections.abc import Collection, Mapping, Sequence

from .json_record import records_in

RUNAS_CLASSES = ("root", "klipper", "default", "web", "service", "unprivileged", "guest", "nobody")

ROOT_RUNAS_CLASS = "root"

RUNAS_WHEN_UNDECLARED = ROOT_RUNAS_CLASS


def declared_runas(service: Mapping[str, object]) -> object:
    """What a service declared, with the undeclared default filled in.

    Not checked: a value naming no class comes back as written, for the caller to report."""
    declared = service.get("runas")
    return RUNAS_WHEN_UNDECLARED if declared is None else declared


def is_runas_class(declared: object) -> bool:
    return isinstance(declared, str) and declared in RUNAS_CLASSES


def _declared_runas_values(services: Sequence[object]) -> list[object]:
    """What each declared service runs as, in order, with the undeclared default filled in."""
    return [declared_runas(service) for service in records_in(services)]


def unknown_runas_declarations(services: Sequence[object]) -> list[object]:
    """Every ``runas`` value among the services that names no class, in order, as written."""
    return [runas for runas in _declared_runas_values(services) if not is_runas_class(runas)]


def declares_root(services: Sequence[object]) -> bool:
    """True when at least one service asks for the root class.

    It reads the manifest only, and it holds only once ``unknown_runas_declarations`` found nothing.
    A printer whose Klipper user is root runs a ``klipper`` service as root too: ``may_run_as_root``
    counts that."""
    return ROOT_RUNAS_CLASS in _declared_runas_values(services)


# Root, and the classes a Klipper printer maps to the user that runs Klipper: ``klipper``, and
# ``default``, which it maps to the same user. That user is root on some printers.
MAYBE_ROOT_RUNAS_CLASSES = frozenset({ROOT_RUNAS_CLASS, "klipper", "default"})


def may_run_as_root(services: Sequence[object]) -> bool:
    """True when at least one service may run as root on some printer: the permission shown before
    install.

    A listing is read before anyone knows which printer the plugin lands on, so a service of a class
    a printer may map to root counts."""
    return any(
        isinstance(declared, str) and declared in MAYBE_ROOT_RUNAS_CLASSES
        for declared in _declared_runas_values(services)
    )


def declared_runas_classes(services: Sequence[object]) -> list[str]:
    """The classes this plugin's services run as, each once, in the order first declared.

    The undeclared default is filled in; a value naming no class is left out, for
    ``unknown_runas_declarations`` to report, and the builder refuses such a plugin before it stamps
    this list on the catalog entry, so a printer can be weighed against a plugin before the package
    is downloaded."""
    declared = _declared_runas_values(services)
    return list(dict.fromkeys(str(runas) for runas in declared if is_runas_class(runas)))


# A printer's jinni advertises one capability flag per class it maps to a user there. The daemon
# builds the same flag to refuse a plugin at install.
RUNAS_FLAG_PREFIX = "runas:"


def runas_flag(runas_class: str) -> str:
    return f"{RUNAS_FLAG_PREFIX}{runas_class}"


def _printer_maps_runas(runas_class: str, printer_flags: Collection[str]) -> bool:
    return runas_class == ROOT_RUNAS_CLASS or runas_flag(runas_class) in printer_flags


def unmapped_runas_classes(
    runas_classes: Sequence[str], printer_flags: Collection[str]
) -> list[str]:
    """The classes, as ``declared_runas_classes`` lists them, that a printer with these capability
    flags cannot run a service as, each once. Root runs on every printer and needs no flag."""
    unmapped = (
        runas_class for runas_class in runas_classes
        if not _printer_maps_runas(runas_class, printer_flags)
    )
    return list(dict.fromkeys(unmapped))
