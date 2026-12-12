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

The skeleton exists now so the collection home has its Python half stood up; it is intentionally
empty of declarations until the codegen makes this the single generated source.
"""

__version__ = "0.0.0"
