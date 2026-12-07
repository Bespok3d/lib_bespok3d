# bespok3d-contract

The shared Python code of [Bespok3d](https://bespok3d.app/), the plugin manager for Klipper printers
that works on stock firmware. The Bespok3d daemon on the printer uses it, and so can anyone building
plugins or tools for it.

It holds two packages:

| Import              | What it holds                                                                                           |
| ------------------- | ------------------------------------------------------------------------------------------------------- |
| `bespok3d_patch`    | a pure-Python patch engine: reads unified diffs, finds where each hunk fits, and applies it like GNU patch |
| `bespok3d_contract` | the Python side of the messages between the Bespok3d app and the daemon (still empty, filling up)       |

The TypeScript side lives on npm as [`@bespok3d/contract`](https://www.npmjs.com/package/@bespok3d/contract).

## Install

```sh
pip install bespok3d-contract
```

Needs Python 3.11 or newer. No dependencies.

## Licence

AGPL-3.0-or-later.

Source: <https://github.com/Bespok3d/lib_bespok3d/tree/main/python>. Website: <https://bespok3d.app/>.
