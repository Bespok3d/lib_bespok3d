# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""How a plugin setting is filled before anyone chooses a value, and whether it must be given one.

The app shows this value on the install form and the printer uses it for an install with no form
(an update that adds the setting, a recovery), so both must start a setting at the same text or the
printer refuses as missing what the app considered answered. Every key of a declared setting is
whatever the manifest wrote, so nothing is trusted to be the right kind. The TypeScript half
(``@bespok3d/contract``) holds the same rule, and the shared vectors in ``vectors/setting-fill/``
hold both halves to it.
"""

import math
from collections.abc import Callable, Mapping
from typing import TypeGuard

from .setting_text import setting_as_text

_TOGGLE_OFF_WHEN_UNDECLARED = "false"
_NO_TEXT = ""
_PLAIN_VALUE_TYPES = (str, int, float)


def is_plain_setting_value(declared: object) -> TypeGuard[str | int | float]:
    """Text, a number or a switch state: the values a config file can hold. Anything else, None
    included, reads as not declared, and so does NaN or Infinity, which Python's JSON reader takes
    and the app's refuses."""
    if isinstance(declared, float):
        return math.isfinite(declared)
    return isinstance(declared, _PLAIN_VALUE_TYPES)


def _toggle_off_text(setting: Mapping[str, object]) -> str:
    off_value = setting.get("offValue")
    if not is_plain_setting_value(off_value):
        return _TOGGLE_OFF_WHEN_UNDECLARED
    return setting_as_text(off_value)


def _first_option_text(setting: Mapping[str, object]) -> str:
    options = setting.get("options")
    first_option = options[0] if isinstance(options, list) and options else None
    return setting_as_text(first_option) if is_plain_setting_value(first_option) else _NO_TEXT


_UNTOUCHED_TEXT_BY_KIND: dict[str, Callable[[Mapping[str, object]], str]] = {
    "toggle": _toggle_off_text,
    "select": _first_option_text,
}


def untouched_setting_text(setting: Mapping[str, object]) -> str:
    """What a setting means when nobody ever chose a value: a switch is off, a dropdown shows its
    first option, and any other setting is empty."""
    kind = setting.get("type")
    if not isinstance(kind, str) or kind not in _UNTOUCHED_TEXT_BY_KIND:
        return _NO_TEXT
    return _UNTOUCHED_TEXT_BY_KIND[kind](setting)


def starting_setting_text(setting: Mapping[str, object]) -> str:
    declared_default = setting.get("default")
    if is_plain_setting_value(declared_default):
        return setting_as_text(declared_default)
    return untouched_setting_text(setting)


def is_required_setting(setting: Mapping[str, object]) -> bool:
    """Any value JavaScript reads as true asks for the setting, a "true" written as text included,
    so the setting is asked for at install instead of the plugin failing later without it. Python's
    own truthiness differs on an empty list or object and on NaN, so it is spelled out."""
    required_marker = setting.get("required")
    if required_marker is None or required_marker is False or required_marker == "":
        return False
    if isinstance(required_marker, int | float):
        return required_marker != 0 and not math.isnan(required_marker)
    return True
