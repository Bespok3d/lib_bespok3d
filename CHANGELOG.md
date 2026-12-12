# Changelog

## 0.1.4 (not released yet)

- A repo's checks now stop and ask for `npm ci` when the shared gate tools in `node_modules` are not
  the version the repo asks for. Before, a pull that moved the version kept running the old checks on
  your computer while the online checks ran the new ones.
- The sample of daemon replies that the app and the daemon both test against now ships in
  `@bespok3d/contract`. The app and the daemon each read it from there, so neither needs the other's
  folder beside it to run its checks.

## 0.1.3

- The shared Python checks now use fixed versions of ruff, mypy, pytest and their helpers. A new
  release of one of those tools can no longer fail a repo's checks on its own; the versions move only
  when we move them, and the checks on every computer switch to the new versions by themselves.
