# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""A JSON object read from the outside: a manifest section, or an entry of one of its lists."""

from collections.abc import Mapping, Sequence


def records_in(entries: Sequence[object]) -> list[Mapping[str, object]]:
    """The entries that are objects. Any other entry declares nothing, as the daemon reads it."""
    return [entry for entry in entries if isinstance(entry, Mapping)]
