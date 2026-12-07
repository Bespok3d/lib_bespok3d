#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Prints the directory this package is installed in, so a consumer's check.sh can point its one
// B3D_TOOLING line at an npm-installed copy:  B3D_TOOLING="$(npx --no-install b3d-tooling-path)"
process.stdout.write(`${import.meta.dirname}\n`)
