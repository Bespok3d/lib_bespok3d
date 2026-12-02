// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The version of the adapter SDK this build speaks. A client declares the version it was built
// against; the host runs it only when that version is one it knows.
export const ADAPTER_SDK_VERSION = 1

export function isAdapterSdkSupported(declaredVersion: unknown): boolean {
  if (typeof declaredVersion !== 'number' || !Number.isInteger(declaredVersion)) return false

  return declaredVersion >= 1 && declaredVersion <= ADAPTER_SDK_VERSION
}
