# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""The printer declining a plugin because a setting it needs has no value.

The daemon sends ``MISSING_SETTING_CODE`` as the ``error`` of a single install's or reconfigure's
409, and as the start of a batch row's reason, which then carries the setting names as JSON. The
TypeScript half (``@bespok3d/contract``) reads that reason; the shared vectors in
``vectors/missing-setting/`` hold both halves to the same bytes.
"""

import json

MISSING_SETTING_CODE = "missing_setting"


def missing_setting_batch_reason(setting_names: list[str]) -> str:
    """The batch row reason naming the settings the printer refused a plugin for.

    No space after the commas and non-ASCII letters kept as they are: that is what JavaScript's
    JSON.stringify writes, so this side sends the reason the app's half would write for the same
    names."""
    encoded_names = json.dumps(setting_names, separators=(",", ":"), ensure_ascii=False)
    return f"{MISSING_SETTING_CODE}: {encoded_names}"
