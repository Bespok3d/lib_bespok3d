# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""String.prototype.trim, for the ported engine. Python's str.strip() drops a different set (it
keeps the byte order mark and drops the \\x1c-\\x1f separators), which would score a line the TS
engine scores differently."""

# ECMAScript WhiteSpace and LineTerminator code points: what String.prototype.trim removes.
JS_WHITESPACE = (
    "\t\n\v\f\r              "
    "    　﻿"
)


def trim_like_js(text: str) -> str:
    return text.strip(JS_WHITESPACE)
