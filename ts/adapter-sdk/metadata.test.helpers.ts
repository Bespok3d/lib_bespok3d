// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A complete, valid manifest `adapter` key and manifest, for the tests to break one field at a time.

export function adapterDescriptionKey(): Record<string, unknown> {
  return {
    vendor: 'Acme',
    description: 'An Acme printer',
    restart_seconds: 42,
    defaults: { ssh_user: 'root', ssh_port: 22, ssh_password_hint: 'acme', runtime_user: 'lava' },
    env_vars: [{ name: 'BESPOK3D', value: '/opt/acme/b3d', description: 'Workspace root' }],
    jinni_package: 'bespok3d-jinni-acme',
    jinni_version: '0.4.0',
    workspace_root: '/opt/acme/b3d',
    daemon_log: '/opt/acme/b3d/logs/daemon.log',
    steps: ['preflight', 'verify', 'remove-boot-hook', 'start-daemon', 'remove-files', 'power-cycle'].map((stepId) => ({ id: stepId, label: `Label ${stepId}`, detail: `Detail ${stepId}` })),
    enroll_steps: ['preflight', 'verify'],
    lifecycle: { deactivate: ['remove-boot-hook'], reactivate: ['start-daemon'], remove: ['remove-files'], reboot: ['power-cycle'] },
  }
}

export function adapterManifestFixture(): Record<string, unknown> {
  return { name: 'acme-printer', kind: 'adapter', client: 'files/client.js', sdk_version: 1, adapter: adapterDescriptionKey() }
}
