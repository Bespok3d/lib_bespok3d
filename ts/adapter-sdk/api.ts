// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// What an adapter client sees from inside its sandbox: one printer, its package files, progress
// and log. Nothing else exists for it; every call crosses one message port to the app.

export interface AdapterStepInfo {
  id: string
  label: string
  detail: string
}

// Only what a step may read about its printer. Never the SSH password, the app's private keys or
// another printer.
export interface AdapterStepContext {
  readonly printerId: string
  readonly ip: string
  readonly runtimeUser: string
  readonly daemonToken?: string
  readonly daemonCert?: string
  readonly clientPublicKey?: string
  readonly clientFingerprint?: string
  readonly clientId?: string
  readonly clientLabel?: string
  readonly overlayWasActive?: boolean
  readonly sendChangedFilesOnly?: boolean
}

// The context fields a step may hand back to the app for the steps that follow.
export interface AdapterStepPatch {
  daemonCert?: string
  overlayWasActive?: boolean
}

export interface AdapterPrinter {
  // Resolves with stdout; rejects with the command's stderr.
  exec(command: string): Promise<string>
  execWithInput(command: string, input: Uint8Array): Promise<string>
  read(remotePath: string): Promise<string>
  write(remotePath: string, content: string | Uint8Array): Promise<void>
  // After a reboot: waits for the printer to come back, possibly on a new address.
  waitBack(): Promise<{ ip: string }>
}

export interface AdapterPackageFiles {
  read(packagePath: string): Promise<Uint8Array>
  list(packageDirectory: string): Promise<string[]>
}

export interface AdapterDaemonPackage {
  read(packagePath: string): Promise<Uint8Array>
}

export type AdapterLogLevel = 'info' | 'warn' | 'error'

export interface AdapterSdk {
  printer: AdapterPrinter
  package: AdapterPackageFiles
  daemonPackage: AdapterDaemonPackage
  progress(hint: string, stepFraction?: number): Promise<void>
  log(level: AdapterLogLevel, text: string): Promise<void>
}

export interface AdapterClientStep extends AdapterStepInfo {
  run(sdk: AdapterSdk, ctx: AdapterStepContext): Promise<AdapterStepPatch | void>
}

export interface AdapterClient {
  sdkVersion: number
  steps: readonly AdapterClientStep[]
}
