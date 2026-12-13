# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""The printer declining what it was asked to do.

A refusal reaches the app two ways: the ``error`` KIND of a 409, and a CODED refusal, a code with
its parameters plus the printer's English sentence, in a 409's message, a batch row's reason or a
failed step's label. The app writes the sentence from the code and its parameters in the user's
language, and shows the English one only for a code it does not know. The TypeScript half
(``@bespok3d/contract``) reads what this half writes; the shared vectors in ``vectors/refusal/``
hold both halves to the same bytes.
"""

import json
import re
from collections.abc import Mapping
from types import MappingProxyType

from .missing_setting import MISSING_SETTING_CODE

REFUSAL_KIND_INCOMPATIBLE_PAIR = "incompatible_pair"
REFUSAL_KIND_BLOCKED = "blocked"
REFUSAL_KIND_CONFLICT = "conflict"
REFUSAL_KIND_DEPENDENTS = "dependents"
REFUSAL_KIND_REQUIREMENT = "requirement"
REFUSAL_KIND_MISSING_SETTING = MISSING_SETTING_CODE
REFUSAL_KIND_INTEGRITY = "integrity"
REFUSAL_KIND_PLACEMENT = "placement"
REFUSAL_KIND_NEEDS_RECOVER = "needs_recover"

REFUSAL_KINDS = (
    REFUSAL_KIND_INCOMPATIBLE_PAIR,
    REFUSAL_KIND_BLOCKED,
    REFUSAL_KIND_CONFLICT,
    REFUSAL_KIND_DEPENDENTS,
    REFUSAL_KIND_REQUIREMENT,
    REFUSAL_KIND_MISSING_SETTING,
    REFUSAL_KIND_INTEGRITY,
    REFUSAL_KIND_PLACEMENT,
    REFUSAL_KIND_NEEDS_RECOVER,
)

# Each parameter carries one name, or a list of names. A name means the same thing in every code.
REFUSAL_PARAM_SHAPES: Mapping[str, str] = MappingProxyType({
    "side": "one",
    "required": "one",
    "running": "one",
    "actions": "list",
    "plugins": "list",
    "services": "list",
    "plugin": "one",
    "module": "one",
    "users": "list",
    "script": "one",
    "user": "one",
})

# Each code with the names of the parameters it carries, in the order they are written.
REFUSAL_CODE_PARAMS: Mapping[str, tuple[str, ...]] = MappingProxyType({
    "incompatible_pair": ("side", "required", "running"),
    "blocked": ("actions",),
    "conflict": ("plugins",),
    "dependents": ("plugins",),
    "requirement": ("services",),
    "undeclared_permission": ("plugin",),
    "unreadable_install": ("plugin",),
    "ui_modules_unsupported": (),
    "ui_module_misnamed": ("plugin", "module"),
    "runas_unmapped": ("plugin", "users"),
    "managed_services_unsupported": ("script",),
    "service_user_unmapped": ("script", "user"),
    "kernel_modules_unsupported": ("script",),
    "dependency_not_installed": ("plugin",),
    "dependency_not_updated": ("plugin",),
})

REFUSAL_PREFIX = "refusal: "

# An app that reads coded refusals sends this header with every request. A request without it
# comes from an older app, so the daemon sends it the English sentence alone instead.
CODED_REFUSALS_HEADER = "X-Bespok3d-Coded-Refusals"

# A Python string holds a surrogate only when it is a lone one, such as a name read from "\ud800"
# in a manifest. JSON.stringify writes it escaped, and it cannot be sent as UTF-8 raw.
_LONE_SURROGATE = re.compile("[\ud800-\udfff]")

RefusalParam = str | list[str] | tuple[str, ...]


def coded_refusal(code: str, params: Mapping[str, RefusalParam], message: str) -> str:
    """The text carrying a refusal's code, its parameters and the English sentence.

    Raises ValueError for a code the app does not know or parameters other than the code's own: the
    app would then show the English sentence, so the mistake is caught here instead. The JSON is
    written as JavaScript's JSON.stringify writes it, no space after the separators, non-ASCII
    letters kept and a lone surrogate escaped, so both halves write the same bytes."""
    param_names = REFUSAL_CODE_PARAMS.get(code)
    if param_names is None:
        raise ValueError(f"no refusal has the code {code!r}")
    if not _has_declared_params(param_names, params):
        given = dict(params)
        raise ValueError(f"refusal {code!r} takes the parameters {param_names}, not {given}")
    ordered_params = {name: _json_param(params[name]) for name in param_names}
    payload = {"code": code, "params": ordered_params, "message": message}
    encoded = json.dumps(payload, separators=(",", ":"), ensure_ascii=False)
    return REFUSAL_PREFIX + _LONE_SURROGATE.sub(_escaped_surrogate, encoded)


def _has_declared_params(param_names: tuple[str, ...], params: Mapping[str, object]) -> bool:
    if set(params) != set(param_names):
        return False
    return all(_fits_shape(name, params[name]) for name in param_names)


def _fits_shape(name: str, value: object) -> bool:
    if REFUSAL_PARAM_SHAPES[name] == "one":
        return isinstance(value, str)
    return isinstance(value, list | tuple) and all(isinstance(entry, str) for entry in value)


def _json_param(param: RefusalParam) -> str | list[str]:
    return param if isinstance(param, str) else list(param)


def _escaped_surrogate(surrogate: re.Match[str]) -> str:
    return f"\\u{ord(surrogate.group()):04x}"
