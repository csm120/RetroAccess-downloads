# Accessibility

RetroAccess exists to make games on retrogames.cc playable without sight. Accessibility is the whole point of the project, so a screen that stays silent or a key that does nothing is a bug, and we want to hear about it.

## Who it is for

RetroAccess is for blind and low-vision players who use a screen reader. It was started by Casey Mathews of Web Friendly Help, who is blind.

## What it supports

- Speech through NVDA or JAWS. If neither is running, it is meant to use Windows' own speech, but that has not been tested.
- The keyboard for everything. Press F1 in a game to hear the keys.
- Windows 11.

## Known limits

- One game talks so far, Final Fantasy for the NES, and nobody has played its whole story in order yet. [Games that work so far](https://csm120.github.io/RetroAccess-downloads/games.html) says what has been tried.
- There are no sound cues yet.
- RetroAccess has not been tested on Windows 10 or with braille displays.
- The site can change its copy of a game. If RetroAccess can't find the game's text, it says so, and RetroAccess needs an update.
- RetroAccess is not made by retrogames.cc. It can't change how the site or its games are made.

## Reporting a problem

Say which screen reader you use, which screen you were on, what you pressed, and what happened instead. RetroAccess keeps a log of its last run in `%LOCALAPPDATA%\retro-access\User Data\Default\retro-access.log`, so include that too if you can.

[Fill in the problem report form on GitHub](https://github.com/csm120/RetroAccess-downloads/issues/new/choose), or, if you would rather not post publicly, [email Web Friendly Help](mailto:help@webfriendlyhelp.com).

## Contributing

Changes have to keep everything working from the keyboard and spoken correctly with NVDA and JAWS. Nothing is ever described only by its color or where it is on the screen.
