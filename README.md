# TankTrouble Queue

In an online game, a box in the right-hand column shows how many are playing, the queue in the game's own order (1st,
2nd, 3rd...) and who's spectating. It is the queue box from TankTrouble Color Lab, on its own.

**[⬇ Download TankTrouble Queue](https://github.com/wazzey/tanktrouble-queue/archive/refs/heads/main.zip)** (a zip of the latest version; install steps below)

- **Where it sits:** with the game's own boxes on the right, straight under Message The Laboratory, so it never covers
  the game, the ads or another box. It shows only while you're in an online game, playing or spectating.
- **Click the header** to show or hide the lists (the counts stay).
- **⚙** turns the tank pictures and the chat tags on or off. Your choices are remembered.
- **Click a name** (or its tank) to open that player's profile card, the game's own. Your own tanks say **YOU**.
- **Chat tags:** when someone in the game chats, `[1st]`, `[2nd]`... or `[Spec]` goes after their name.
- Long lists scroll, so a full game never runs off the screen.

## Install

1. [Download the zip](https://github.com/wazzey/tanktrouble-queue/archive/refs/heads/main.zip) and unzip it.
2. Open `chrome://extensions` (or `brave://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and pick the unzipped folder (the one with `manifest.json` in it).
4. Reload any open TankTrouble tab.

To update, download it again from the same link and replace the folder, then click the reload arrow on the extension.

With Color Lab installed as well, only Color Lab's own queue box shows.

## How it works

It changes nothing in the game and sends nothing over the game's connection. `src/queue.js` adds its own listener to the game's connection and
reads the game state the server sends whenever who's playing, queued or spectating changes (message type 26). It knows
you're in a game from the game's own screen ('Game'). Names come from TankTrouble's player details, one lookup at a
time (its only request, to TankTrouble itself). Your settings are saved in the page's local storage (`ttQueue`).

## Tests

```
npm test    # 3 tests, no browser
```

## Licence

GPL-3.0, see `LICENSE`.
