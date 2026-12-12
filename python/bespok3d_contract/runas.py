# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Who a plugin's service runs as on the printer.

A manifest service names a CLASS in ``runas``, never a real user: each printer's jinni maps the
class to a user that exists there, and a printer with no user for a class refuses the plugin before
anything is placed. A service with no ``runas`` runs as root, so a plugin written before the field
existed keeps working. The TypeScript half (``@bespok3d/contract``) holds the same list and rules;
the shared vectors in ``vectors/runas/`` hold both halves to them.
"""

from collections.abc import Mapping, Sequence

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


def _declared_services(entries: Sequence[object]) -> list[Mapping[str, object]]:
    """An entry of ``install.service`` that is not a mapping declares no service, as the daemon
    reads it."""
    return [entry for entry in entries if isinstance(entry, Mapping)]


def unknown_runas_declarations(services: Sequence[object]) -> list[object]:
    """Every ``runas`` value among the services that names no class, in order, as written."""
    declared = map(declared_runas, _declared_services(services))
    return [runas for runas in declared if not is_runas_class(runas)]


def declares_root(services: Sequence[object]) -> bool:
    """True when at least one service asks for the root class: the permission shown before install.

    It reads the manifest only. A printer whose Klipper user is root runs a ``klipper`` service as
    root too, and it holds only once ``unknown_runas_declarations`` found nothing."""
    return any(
        declared_runas(service) == ROOT_RUNAS_CLASS for service in _declared_services(services)
    )
