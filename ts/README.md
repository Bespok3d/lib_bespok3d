# @bespok3d/contract

The shared types and helpers that Bespok3d parts use to talk to each other: the Bespok3d app, the
daemon on the printer, and adapter clients. One copy here, so both sides of a connection agree on the
same shapes.

It has two entry points:

| Import                           | What it holds                                                                 |
| -------------------------------- | ----------------------------------------------------------------------------- |
| `@bespok3d/contract`             | the app and daemon message shapes, the shared key types, the version comparer |
| `@bespok3d/contract/adapter-sdk` | what an adapter client sees from its sandbox, the runner that serves it, and the manifest check an adapter must pass |

It also ships `@bespok3d/contract/fixtures/daemon-contract.json`: a sample of every daemon reply the
app reads. The daemon's tests check that its replies still look like it, and this package's tests
check that its types still accept it, so both sides test against one file.

## Install

```sh
npm install @bespok3d/contract
```

## Licence

AGPL-3.0-or-later. See [LICENSE](LICENSE).

Source: <https://github.com/Bespok3d/lib_bespok3d/tree/main/ts>. Website: <https://bespok3d.app/>.
