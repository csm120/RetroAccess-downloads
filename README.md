# RetroAccess

RetroAccess makes classic games on [retrogames.cc](https://www.retrogames.cc) talk through NVDA or JAWS. It is a Windows program that opens a game's page, reads the game's text while it runs, and speaks it.

This is an early version. It speaks one game, Final Fantasy for the NES: the map, towns, people, shops, menus and battles. The whole story has been played in the real game, in order, from the king to the ending, with a test party that was made very strong.

- [Download the RetroAccess setup](https://github.com/csm120/RetroAccess/releases/latest/download/RetroAccessSetup.exe)
- [Getting started](https://csm120.github.io/RetroAccess/)
- [Tips for playing with a screen reader](https://csm120.github.io/RetroAccess/tips.html)
- [Games that work so far](https://csm120.github.io/RetroAccess/games.html)
- [New in RetroAccess](https://csm120.github.io/RetroAccess/changelog.html)
- [Accessibility](https://csm120.github.io/RetroAccess/accessibility.html)
- [Report a problem](https://github.com/csm120/RetroAccess/issues/new/choose)

## Why this exists

The games on retrogames.cc play in a web browser, but everything they show is a picture, so a screen reader has nothing to read. Casey Mathews of Web Friendly Help, who is blind, asked what it would take to make them playable. A friend suggested building on NW.js and reading the emulator directly. That turned out to work.

## What has been tested

Tested with real key presses on Windows 11, in a virtual machine:

- NVDA: from the story at the start, through choosing and naming all four characters, to the map of the world, the help, the list of places, walking into the castle, a room behind a door, and choosing in a battle.
- JAWS: the same start, through the whole team, the map of the world, the list of places and walking to one, the help, and choosing in a battle.
- Setup and updates, with NVDA only: a clean install, an update, and an update that can't be installed.

Shops, menus, whole battles and the rest of the story were tried in the running game without a screen reader, by reading the words RetroAccess sends out. Continuing a saved game was tried on Windows 11 with NVDA.

Not tested: Windows 10, braille displays, and Windows' own voice with no screen reader running.

## How it works

- `app/main.js` opens the page and passes text to the speech helper. It is the only part with access to the computer. Web pages do not get that access, because the site shows third-party ads.
- `app/page/core.js` is shared by every game. It starts the game, puts the keyboard in it, handles F1, F7 and F8, and controls how loud the game is.
- `app/page/nes.js` finds a running NES game in the emulator's memory. Any NES game can use it.
- `app/page/final-fantasy.js` knows one game: what is on each screen and what to say about it.
- `app/page/final-fantasy-map.js` knows its maps: the places you can reach, and the way to each.
- `app/page/final-fantasy-player.js` decides when to speak, and has the list of places and the walking.
- `app/page/scripts.json` lists the page scripts in the order they are joined.
- `app/speak/speak.cs` speaks through Tolk.
- `app/updater.js` downloads new versions and installs them at the next start. It only accepts a setup that is signed by Web Friendly Help LLC and is the version it was promised.

RetroAccess reads the game's memory and never changes it. When it does something for you, such as walking somewhere, it presses the game's own keys, and in a battle it gives the game one short press for each of yours. It does not include any games. Games are loaded by the site, and RetroAccess is not made by retrogames.cc.

## Building it

You need Windows and the following:

- [Node.js](https://nodejs.org) and [Python](https://www.python.org)
- [NW.js](https://nwjs.io) 0.123.0 for 64-bit Windows, unpacked in `runtime\nwjs`
- the 64-bit Tolk files, `Tolk.dll` and `nvdaControllerClient64.dll`, in `app\speak`
- [Inno Setup 6](https://jrsoftware.org/isinfo.php)

Then run:

```powershell
.\build.ps1 -WithoutRecordings
```

The setup is `dist\RetroAccessSetup.exe`. Most of the tests use screens recorded from the game. Those contain the game's text, so they are not in this repository, and without them those tests are skipped. Only Web Friendly Help can sign a setup, and the updater refuses one that isn't signed.

## Helping out

[Report a problem](https://github.com/csm120/RetroAccess/issues/new/choose), or send a pull request. Three rules keep RetroAccess useful and fair:

- Everything it says has to make sense by ear, with no need to see the screen.
- It tells players what a sighted player can find out, and doesn't give away more.
- It only reads the game's memory. Please don't add games, or text and pictures copied from them.

The `main` branch is the version people can download. Newer work is on the `work` branch.

## License

RetroAccess is free to use, change and share under the [MIT License](LICENSE). NW.js, Tolk and the NVDA Controller Client are separate projects under their own licenses; see [the third-party notices](THIRD-PARTY-NOTICES.txt).

AI tools were used to write and review this code.
