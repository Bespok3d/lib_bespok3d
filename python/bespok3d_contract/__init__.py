# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Bespok3d shared contract, Python side (SDK skeleton, ADR-0038).

This package is the eventual home of the app<->daemon wire contract on the Python side. Today the
daemon's FastAPI Pydantic models (daemon ``api/schemas/*.py``) remain the wire source of truth, and
the loop that keeps them from drifting against the TypeScript ``@bespok3d/contract`` is a
golden-fixture round-trip test, NOT a shared import:

    the golden fixture lives in this repo at ``ts/fixtures/daemon-contract.json`` and ships only in
    the npm package, as ``@bespok3d/contract/fixtures/daemon-contract.json`` (not in this wheel), so
    the daemon installs that npm package for its test
      -> the daemon rebuilds it from its Pydantic models and asserts it equals the shipped one
         (daemon ``tests/api/test_contract_fixture.py``)
      -> this repo ``satisfies`` it against the TypeScript wire types
         (``ts/contract/daemon-fixture.test.ts``)

So a field changed on either side fails a test. The TS and Python wire shapes also use different
naming conventions today (camelCase app projection vs snake_case Pydantic); reconciling them onto
one convention is deferred until the contract is fully collected here and the SDK codegen is built.

Five declarations live here today. The missing-setting refusal (``missing_setting``): its code and
the batch row reason the daemon writes, which the app reads through the TypeScript half. The
``runas`` classes a plugin service may run as, with the rule that a service naming none runs as
root. Whether root runs anything a plugin ships. The printer's refusals: their kinds, and the
codes with parameters the daemon writes so the app can say the sentence in the user's language.
And the setting fill rule: the text a plugin setting starts at before anyone chose a value, and
whether it must be given one. Shared vectors in ``vectors/missing-setting/``, ``vectors/runas/``,
``vectors/refusal/`` and ``vectors/setting-fill/`` hold both halves to the same answers. The rest
waits for the codegen that makes this the single generated source.
"""

from .missing_setting import MISSING_SETTING_CODE, missing_setting_batch_reason
from .refusal import (
    CODED_REFUSALS_HEADER,
    REFUSAL_CODE_PARAMS,
    REFUSAL_KIND_BLOCKED,
    REFUSAL_KIND_CONFLICT,
    REFUSAL_KIND_DEPENDENTS,
    REFUSAL_KIND_INCOMPATIBLE_PAIR,
    REFUSAL_KIND_INTEGRITY,
    REFUSAL_KIND_MISSING_SETTING,
    REFUSAL_KIND_NEEDS_RECOVER,
    REFUSAL_KIND_PLACEMENT,
    REFUSAL_KIND_REQUIREMENT,
    REFUSAL_KINDS,
    REFUSAL_PARAM_SHAPES,
    REFUSAL_PREFIX,
    coded_refusal,
)
from .root_runs import root_runs_plugin_files
from .runas import (
    ROOT_RUNAS_CLASS,
    RUNAS_CLASSES,
    RUNAS_FLAG_PREFIX,
    RUNAS_WHEN_UNDECLARED,
    declared_runas,
    declared_runas_classes,
    declares_root,
    is_runas_class,
    runas_flag,
    unknown_runas_declarations,
    unmapped_runas_classes,
)
from .setting_fill import (
    is_plain_setting_value,
    is_required_setting,
    starting_setting_text,
    untouched_setting_text,
)
from .setting_text import setting_as_text

__all__ = [
    "CODED_REFUSALS_HEADER",
    "MISSING_SETTING_CODE",
    "REFUSAL_CODE_PARAMS",
    "REFUSAL_KINDS",
    "REFUSAL_PARAM_SHAPES",
    "REFUSAL_KIND_BLOCKED",
    "REFUSAL_KIND_CONFLICT",
    "REFUSAL_KIND_DEPENDENTS",
    "REFUSAL_KIND_INCOMPATIBLE_PAIR",
    "REFUSAL_KIND_INTEGRITY",
    "REFUSAL_KIND_MISSING_SETTING",
    "REFUSAL_KIND_NEEDS_RECOVER",
    "REFUSAL_KIND_PLACEMENT",
    "REFUSAL_KIND_REQUIREMENT",
    "REFUSAL_PREFIX",
    "ROOT_RUNAS_CLASS",
    "RUNAS_CLASSES",
    "RUNAS_FLAG_PREFIX",
    "RUNAS_WHEN_UNDECLARED",
    "coded_refusal",
    "declared_runas",
    "declared_runas_classes",
    "declares_root",
    "is_plain_setting_value",
    "is_required_setting",
    "is_runas_class",
    "missing_setting_batch_reason",
    "root_runs_plugin_files",
    "runas_flag",
    "setting_as_text",
    "starting_setting_text",
    "unknown_runas_declarations",
    "unmapped_runas_classes",
    "untouched_setting_text",
]

__version__ = "0.0.0"
