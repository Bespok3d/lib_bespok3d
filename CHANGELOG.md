# Changelog

## 0.2.0

- The workflow check now refuses any outside action that is not pinned to an exact commit, not only
  the org's own, in the workflows and in the repo's own actions. A moved tag such as
  `actions/checkout@v7` can no longer change what a release runs. A repo that takes this version
  must pin its actions first, or its gate fails. The PyPI publish step is pinned to an exact commit
  too.
- An adapter now says itself how the app recognizes its printer on the network, in the `discovery`
  list of its manifest. The app reads that list from every adapter it holds, so a new kind of printer
  is offered the right adapter without a new app release. A broken list refuses the adapter, here in
  its pull request and in the app, instead of quietly matching nothing.
- The same rules also tell the app whether a device on the network is a printer at all, so a new
  kind of printer shows in the scan without a new app release. A service rule matches any service
  the device announced, so a printer that shows its web page first is still recognized.
- A rule matches whole words only, so a rule for "ender" never claims a WiFi extender. A word ends at
  a space, a sign, a symbol spelled as a word ("Ender™ 3" matches "ender") or a spacing accent ("´"),
  or where one of the common scripts meets another; rarer scripts count as one. An accent typed on its
  own, with no letter under it, stays in the word after it. A digit stays with the letters of its own
  word ("A1" is a word in "拓竹A1打印机"). Chinese characters, Hiragana, Katakana and Hangul count as one
  script, since Japanese and Korean mix them in one word. Letters and digits in a row are one word, so
  "Ender3" does not match "ender" and a gadget's "3a1f2b" never matches "a1"; a revision stays with
  the name before it, in a model or a host name, so "Voron 2.4r2" matches "voron 2.4". Between rules
  naming the same fields the one whose words hold the other's wins, so a "voron 2.4r2" rule wins over
  "voron 2.4", which wins over "voron". A broad rule beside the adapter's own rule refining it never
  makes the adapter lose; a rival rule refining any of its rules does. Names run together, such as "vorontrident",
  do not match "voron": write the rule for the whole name, also in a script written without spaces
  ("创想" does not match "创想三维"). Case is folded fully ("straße" matches "STRASSE", "izmir" matches
  "İZMİR", a final "ς" matches "σ"), full-width letters and ligatures read as plain letters, and an
  accent matches whether it was typed as one letter or as a letter and a mark; the micro sign reads as
  the Greek "μ", so "µEnder" matches "ender". The ".local" ending of a host or a service is not part
  of it, so a rule "local" does not claim every device, and a host rule "u1.local" asks for the word
  "u1". Invisible characters, such as a soft hyphen, are ignored, and any kind of space, the
  zero-width space of Thai included, counts as a space. A rule word with no letter or digit, one that
  opens on a combining mark, a host word that is only ".local", or a service word naming only
  "_tcp", "_udp" or "local", such as "_tcp._udp", refuses the adapter, and so do more than 64 rules or a word longer than 64
  characters, which would slow down every scan. A rule decides on the fields it names first: a rule
  naming a model and a service wins over one naming only the model, before the words are compared.
  A vendor, model, host or service longer than 255 characters matches no rule. The adapter SDK needs
  Node 22 or later.
- An adapter can now ask the app to check that the SSH server it reaches is really the printer, with
  `ssh_host_key_check` in the `adapter` part of its manifest. The one check so far is
  `pin-at-enrollment`: the app keeps the SSH key the printer shows at the first connection of its
  setup, wants that same key every time the setup reconnects, and later refuses a connection that
  shows another one, before it sends a password. An adapter that names no check is not checked, as
  before. A check the app does not know refuses the adapter.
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
  So does a link into any plugin's folder, its own included: it takes the place of a plugin's file,
  or of its manifest, which names what root starts.
  A link into a folder named by a plugin setting is root's in the store, since only the printer
  knows where it lands. A web server location block counts, since the web server reads it as root,
  and so does a placed kernel module, since root loads it. A web interface module is not root's: the
  browser runs it. A service that runs as the Klipper user counts too, since that user is root on
  some printers and the store cannot tell which printer a plugin lands on.
- The printer's refusals now live here, for the daemon and the app: the kinds of refusal, and a code
  with the plugin or service names for each sentence the printer says. The app writes the sentence
  in the user's language from the code, and shows the printer's English sentence only for a code it
  does not know.
  A refusal followed by more text, such as the rest of a log, still reads as the refusal.
  An app that reads coded refusals says so with a header; an older app, which does not, gets the
  printer's English sentence alone, never the code.
- Each reason the adapter manifest check refuses an adapter now comes with a code and the step or
  SDK version it names, next to the English sentence, so the app can say it in the user's language.
  A missing SDK version, or one that is not a whole number, now reads as unreadable instead of as
  "needs adapter SDK undefined".
- The value a plugin setting starts at before anyone chose one now lives here, for the app and the
  daemon: a switch starts off, a dropdown at its first option, anything else empty, unless the
  plugin gives a default. A decimal is written the same way on both, so 2.0 is "2" on the printer
  as in the app. Which settings must be given a value lives here too, so a "true" written as text
  asks for the setting on both, and the install form asks for it before the printer can refuse.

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
