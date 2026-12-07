# Making game panels for the Edge Board (Linux)

A **game panel** is what the Edge shows while you play a game: buttons that press the game's keys, and (if you
want) your own design. Each game is a **pack**: a folder with a `game.json` in it, shared as a `.zip`.

**Same format as the Windows Edge Board.** A button panel or web page panel made on Windows works on Linux and the
other way round. Differences are listed under [Linux notes](#linux-notes).

## Quick start (pick one)

| You want | Do this | Time |
|---|---|---|
| Buttons for a game, no code | Games › **+ Install games** › **+ Make a new panel** (below) | 5-15 min |
| Your own design | Copy `templates/example-pack`, edit `index.html` (below), or let an AI write it | 30 min+ |
| An AI to build it for you | Give it this file + the prompt in **Ask an AI to make one** at the bottom | minutes |
| A friend's panel | Games › **+ Install games** › **Install a game panel (.zip)…** | 1 min |

Two kinds work on Linux:

| Kind | Who it's for | What it is |
|---|---|---|
| **Button panel** | anyone | Made in the **Game panels** window (`edge-board --games`, or Games › + Install games on the Edge). No code. |
| **Web page panel** | people who can edit a web page, or ask an AI to | Your own `index.html` (+ css/js/images) in the pack. Full control of the look. |

(The Windows board has a third kind, a panel that starts its own program, `"type": "url"`. The Linux board never runs
programs from a pack, so it refuses those.)

## Install a pack

On the Edge: **Games › + Install games**. That opens the **Game panels** window on your main screen (also in the
menu as *Edge Board game panels*). Click **Install a game panel (.zip)…** (or **Install from a folder…**), pick it,
read what it says, click **Install**. It shows up as a card in the Games menu within 2 seconds.

The install screen always tells you:
- which game it watches (`process`), and that keys only go to that game while it's in front;
- how many files, how big, and the file list;
- that it doesn't run any program (Linux never does);
- any problems. A pack with problems can't be installed.

Packs are kept in `~/.local/share/edge-board/games/<id>/`. Installing a pack with the same `id` replaces the old one.

## Make a button panel (no code)

1. Game panels window › **+ Make a new panel**.
2. Name it (the id fills itself in), then the **game program** (see [Finding the game's program name](#finding-the-games-program-name)).
3. Add buttons: a label, the keys (click **Record** and press them, with Ctrl/Shift/Alt if you want), an icon name,
   optionally a group (each group gets its own box) and a colour. **Hold ms** is for binds the game wants held.
4. **Save panel**. It's in the Games menu on the Edge straight away. **Edit** changes it later, or tap **Customize**
   on its card on the Edge.

A button panel on the Edge (two groups; the board adds Dock and Leave in the top-right corner):

![A button panel](docs/buttons-panel.png)

Tips:
- Use key binds that are free in the game, or add new binds in the game's own settings first.
- Keys are sent as physical keys (like scan codes on Windows: `KeyQ` is the key where Q is on a US keyboard, whatever
  your layout), at finger speed: modifiers first, then the key, held for `ms` (default 100), released in reverse order.
- To share it: **Share…** saves `<Name> <version>.edgepanel.zip` in your Downloads folder.

Icon names you can use: `cpu gpu ram vol volmute volup voldown mic micoff prev play next discord folder terminal steam
sword charge advance follow flag fallback stop shield bow horse face ai people bag person banner crown scroll gamepad
coin home tree map flask swap leave app sun moon cloud rain snow storm fog plus`.

## Make a web page panel

Start from `templates/example-pack` (copy it, rename the folder). You need two things:

**`game.json`**
```json
{
  "format": 1,
  "id": "my-game",
  "name": "My Game",
  "version": "1.0",
  "author": "you",
  "description": "One line about it.",
  "process": "MyGame.exe",
  "auto_open": true,
  "panel": { "type": "page", "page": "index.html" }
}
```

| Field | Meaning |
|---|---|
| `id` | lowercase letters, numbers, dashes (max 40). Also the folder name once installed. Not allowed: `board`, `games`, `api`, `settings` and a few other names the board uses. |
| `process` | the game's program name. The board watches for it (card turns green, panel opens by itself) and only sends keys into its window. A Windows `.exe` name (also how Proton games appear on Linux) or a Linux program name. |
| `auto_open` | open the panel when the game starts. |
| `panel.page` | the page to show, inside the pack. |
| `icon.png` (optional file) | the card picture in the Games menu. |

A button panel's `game.json` has `"panel": { "type": "buttons", "columns": 6, "buttons": [ … ] }`, each button
`{ "label": "Map", "keys": "KeyM", "icon": "map", "group": "Menus", "color": "#ff8a1f", "ms": 100 }`.

**`index.html`**: any web page. Load the helper and use it:
```html
<script src="/_/panel-kit.js"></script>
<script>
  EdgePanel.fit(2560, 720);                        // design at 2560x720, scaled to any touchscreen
  EdgePanel.press('ControlLeft+KeyL');             // tap keys in the game -> Promise { ok, why }
  EdgePanel.press('ShiftLeft+KeyR', 600);          // hold for 600 ms (30-1500)
  EdgePanel.onState(s => console.log(s.running));  // is the game running? (s.fps is null on Linux)
</script>
```
Also available: the board's line icons at `/_/icons.js` (`drawIcons()`, `<span class="ico" data-ico="map"></span>`).
When `press()` is refused, `why` is `"game not in front"` (another window is active), `"unknown key"`, or
`"game keys are switched off in settings"`.

**Key names** are the browser's `KeyboardEvent.code` names, joined with `+`, modifiers first:
`KeyA`…`KeyZ`, `Digit0`…`Digit9`, `F1`…`F12`, `Numpad0`…`Numpad9`, `NumpadAdd`, `NumpadSubtract`, `NumpadMultiply`,
`NumpadDivide`, `NumpadDecimal`, `NumpadEnter`, `Space`, `Enter`, `Escape`, `Tab`, `Backspace`, `CapsLock`,
`ScrollLock`, `ArrowUp/Down/Left/Right`, `Home`, `End`, `PageUp`, `PageDown`, `Insert`, `Delete`, `Minus`, `Equal`,
`BracketLeft`, `BracketRight`, `Semicolon`, `Quote`, `Backquote`, `Comma`, `Period`, `Slash`, `Backslash`,
`IntlBackslash`, `ControlLeft/Right`, `ShiftLeft/Right`, `AltLeft/Right`. At most 4 keys, only one of them not a
modifier. Windows/Super keys are never sent (they would throw you out of the game).

**Rules the board enforces on page panels** (so friends can install them safely):
- Allowed files: html, htm, js, mjs, css, json, png, jpg, gif, webp, svg, ico, woff/woff2/ttf, mp3/ogg/wav, txt, md.
  No programs, no scripts of other kinds, no links.
- The page runs in its own separate view and loads only its own files from `edgepack://pack/<id>/`: no internet, no
  other packs, no files on the PC, no new windows.
- It can't reach the board's settings or buttons, and can't start programs.
- `press()` works only while the game named in `process` is the window in front.

**Layout:** keep the **top-right 260×90 px** free; the board puts its **Dock** and **Leave** buttons there.

**Try it:** **Install from a folder…** while you work on it (re-install to update). Or zip the folder and install the zip.

## Linux notes

- **"Is the game running?"** The board compares `process` with each program's name (`/proc/<pid>/comm`) **and** the
  file names on its command line. A Steam game running through Proton shows up as `…\Game.exe` on its command line,
  so a Windows pack works unchanged.
- **"Is the game in front?"** Right before every press the board asks the window manager for the active window, then
  checks that window's program the same way (and Wine/Proton's window class, which is the `.exe` name).
- **Keys** go through XTest as physical key codes, so the panel works with any keyboard layout.
- **Wake the game** (Settings, on by default): some Proton/Wine games stop reading keys after you touch another
  screen; the board sends the game window the same "you're in front" message a click would, before pressing.
- **X11 only.** On Wayland the board can't press keys into games.
- `EdgePanel.state().fps` is always `null` on Linux (no frame counter).

### Finding the game's program name

Start the game, then in a terminal:
```bash
ps -eo comm,args | grep -i -e '\.exe' -e <part of the game's name>
```
For a Proton game use the Windows `.exe` name you see (for example `MyGame.exe`). For a native Linux game use the
program name from the first column. If you're making a panel friends on Windows will use too, use the `.exe` name.

## Checklist before you share a panel

- [ ] `process` is right (the panel's card goes green when the game runs).
- [ ] Every button's key is bound in the game, and works with the game in front.
- [ ] "Hold" binds have a hold time (`ms`, 30-1500).
- [ ] Nothing important sits in the top-right 260×90 px (Dock + Leave live there).
- [ ] Web page panels: no files from the internet (they won't load; put fonts/images in the pack).
- [ ] **Share…** (or zip the folder) and install it once yourself from the zip.

## Ask an AI to make one

Give it this file and something like:

> Make an Edge Board game panel pack for **<game>**. Read GAME-PANELS.md. Web page panel, design size 2560x720,
> keep the top-right 260x90 free. Buttons for: <list of actions with their key binds>. Group them into boxes by
> <movement / combat / menus>. Use `EdgePanel.press()` from `/_/panel-kit.js` and the key names in the file
> (modifiers first, no Super/Windows keys). The game's program is `<Game.exe or linux name>`. Output `game.json` and
> `index.html` only (no other files, nothing from the internet). Show `EdgePanel.state()`'s `running` in a corner, and
> show the `why` text when a press is refused. Make every button at least 120x90 px so it's easy to hit with a finger.

Then install the folder with **Install from a folder…** and try it. If it says "problems", paste them back to the AI.
