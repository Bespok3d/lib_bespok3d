# Changelog

## 0.2.0

- An adapter now says itself how the app recognizes its printer on the network, in the `discovery`
  list of its manifest. The app reads that list from every adapter it holds, so a new kind of printer
  is offered the right adapter without a new app release. A broken list refuses the adapter, here in
  its pull request and in the app, instead of quietly matching nothing.
- The same rules also tell the app whether a device on the network is a printer at all, so a new
  kind of printer shows in the scan without a new app release. A service rule matches any service
  the device announced, so a printer that shows its web page first is still recognized.
- A rule matches whole words only, so a rule for "ender" never claims a WiFi extender. A word ends at a
  space or a sign, or where Latin letters meet another script, a digit staying with the letters of
  its own word ("A1" is a word in "拓竹A1打印机"). Letters and digits in a row are one word, so
  "Ender3" does not match "ender", "Voron 2.4r2" does not match "voron 2.4" and a gadget's "3a1f2b"
  never matches "a1"; names run together, such as "vorontrident", do not match "voron": write the
  rule for the whole name, also in a script written without spaces ("创想" does not match
  "创想三维"). Invisible characters, such as a soft hyphen, are ignored, and any kind of space, the
  zero-width space of Thai included, counts as a space. A rule word with no letter or digit, or one
  that opens on a combining mark, refuses the adapter.
- A failing gate now shows each failed check's output exactly as the check wrote it. Before, a
  backslash in that output turned into a line break or a tab, and a `\c` cut off the rest of the
  report.
- The printer now says which settings the installed version of a plugin knows, next to the values
  it holds. The app uses that list to tell a setting a newer version added, even one with no
  default that the printer holds no value for.
- A repo's tests can now read another repo, such as the daemon or a plugin, at a pinned commit,
  even in a bare clone. Before, those checks needed the other repo checked out beside it, so a CI
  run that lacked it skipped them, and a local run read whatever that checkout held.
- A plugin's service can now say who it runs as on the printer, with `runas`. It names a kind of
  user, such as `klipper` or `nobody`, never a real user name, because each printer has its own
  users. A service that says nothing runs as root, as before. The list of kinds and the rule for
  "this plugin asks for root" now live here once, for the builder and the app, and for the daemon
  once it moves to this version.
- The kinds of user a plugin runs as, and whether a printer offers each of them, now live here too.
  The builder can write that list into the plugin list, so the app can refuse a plugin a printer
  cannot run before it downloads it.
- Whether root runs anything a plugin ships now lives here too: a service with no user, a kernel
  module, a start or stop command, a boot script, a file in a system folder such as a udev rule, or a
  program on root's own path. The store can show the root permission for each of them, not only for
  root services. A link to a folder that holds a system folder, one that steps up with `..`, and one
  that is not a full path count too: a printer link on the way can carry a `..` step anywhere. A
  link at the Bespok3d `etc` folder, or the Bespok3d folder itself, counts, since it holds the boot
  scripts. A link into any Bespok3d folder root runs or reads counts too: its programs, libraries,
  Python environments, web server settings, access list, process numbers and the daemon's own code.
  A link into a folder named by a plugin setting is root's in the store, since only the printer
  knows where it lands. A web server location block counts, since the web server reads it as root,
  and so does a placed kernel module, since root loads it. A web interface module is not root's: the
  browser runs it.
- The printer's refusals now live here, for the daemon and the app: the kinds of refusal, and a code
  with the plugin or service names for each sentence the printer says. The app writes the sentence
  in the user's language from the code, and shows the printer's English sentence only for a code it
  does not know.

## 0.1.7

- The reason the printer gives when a plugin needs a setting with no value now lives here, once, for
  the daemon and the app. The daemon writes it with the Python package and the app reads it with the
  npm package, and shared test cases fail either side that writes it differently. Before, each side
  kept its own copy, so a change on one side could quietly stop the app from naming the setting.

## 0.1.6

- A gate now writes each check's output to a file with a random name, and removes it however the
  gate ends. Before, the name came from the process number, so another program could guess it and
  put a link there first, and a gate stopped halfway left the file behind.

## 0.1.5

- An adapter's description can now be checked before it ships. The adapter SDK carries the
  manifest rules the app checks when it loads an adapter, so the adapters repo refuses a broken
  adapter description in its pull request instead of the app refusing it on a user's computer.
- The tooling package now ships the functional-core lint rules, so the app and every adapter lint
  by one copy instead of each keeping its own.

## 0.1.4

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
