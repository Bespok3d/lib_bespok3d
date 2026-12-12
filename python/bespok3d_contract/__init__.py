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

The one declaration here today is the missing-setting refusal (``missing_setting``): its code and
the batch row reason the daemon writes, which the app reads through the TypeScript half. Shared
vectors in ``vectors/missing-setting/`` hold both halves to the same bytes. The rest waits for the
codegen that makes this the single generated source.
"""

from .missing_setting import MISSING_SETTING_CODE, missing_setting_batch_reason

__all__ = ["MISSING_SETTING_CODE", "missing_setting_batch_reason"]

__version__ = "0.0.0"
