// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
export interface PinnedSource {
  repository: string
  commit: string
  cloneDir: string
}

export function pinnedSource(pinsFile: string, name: string, remoteBase?: string): PinnedSource
export function readPinnedFile(source: PinnedSource, filePath: string): string
export function listPinnedFiles(source: PinnedSource): string[]
export function writePinnedTree(source: PinnedSource, treeDir: string): void
export function extractPinnedTree(source: PinnedSource): string
export function removePinnedTree(treeDir: string): void
