# Changelog

## 0.1.3 (not released yet)

- The shared Python checks now use fixed versions of ruff, mypy, pytest and their helpers. A new
  release of one of those tools can no longer fail a repo's checks on its own; the versions move only
  when we move them, and the checks on every computer switch to the new versions by themselves.
