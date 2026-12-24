# Making game panels for the Edge Board

A **game panel** is what the Edge shows while you play a game: buttons that press the game's keys, and (if you
want) live info. Each game is a **pack**: a folder with a `game.json` in it, shared as a `.zip`.

## Quick start (pick one)

| You want | Do this | Time |
|---|---|---|
| Buttons for a game, no code | Games › **+ Install games** › **+ Make a new panel** (below) | 5-15 min |
| Your own design with live info | Copy `templates\example-pack`, edit `index.html` (below), or let an AI write it | 30 min+ |
| An AI to build it for you | Give it this file + the prompt in **Ask an AI to make one** at the bottom | minutes |
| The panel inside iCUE instead | Make a button panel, then **Export as iCUE widget** (see **iCUE**) | 1 min |
| A friend's panel | Games › **+ Install games** › **Install a game panel (.zip)…** | 1 min |

There are three kinds:

| Kind | Who it's for | What it is |
|---|---|---|
| **Button panel** | anyone | Made on the **Game panels** page (Games › Install games, or `http://127.0.0.1:29450/games`). No code. |
| **Web page panel** | people who can edit a web page, or ask an AI to | Your own `index.html` (+ css/js/images) in the pack. Full control of the look. |
| **Panel with its own program** | advanced | The pack starts its own local program (e.g. one that reads game data) and shows its page. The Star Citizen panel works this way. |

## Install a pack

On the Edge: **Games › + Install games**. That opens the Game panels page on your main screen.
Click **Install a game panel (.zip)…**, pick the file, read what it says it does, click **Install**.
It shows up as a card in the Games menu straight away.

The install screen always tells you:
- which game it watches (its `.exe`), and that keys only go to that window;
- how many files and how big;
- whether it **runs a program** on your PC. Button and web page panels never do. Only install one that does if you
  trust whoever made it.

## Make a button panel (no code)

1. Games › **+ Install games** › **+ Make a new panel**.
2. Name it, then **Find the game's .exe…** (the program that runs while you play; Task Manager › Details shows it).
3. Add buttons: a label, the keys (click **Record** and press them on your keyboard), an icon, optionally a group
   (each group gets its own box) and a colour. **Hold ms** is for binds the game wants held (e.g. "hold to reload").
4. **Save panel**. **Preview** shows it in your browser; the real thing is on the Edge in the Games menu.

Tips:
- Use key binds that are free in the game, or add new binds in the game's own settings first.
- Keys are sent as real key presses (scan codes, which games read), at finger speed: modifiers first, then the key.
- To share it: **Share…** saves `<Name> <version>.edgepanel.zip` in your Downloads. Your PC's path to the game is
  left out of the shared copy.

## Make a web page panel

Start from `templates\example-pack` (copy it, rename the folder). You need two things:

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
| `id` | lowercase letters, numbers, dashes (max 40). Also the folder name once installed. |
| `process` | the game's `.exe` name. The board watches for it (card turns green, panel opens by itself) and only sends keys into its window. |
| `auto_open` | open the panel when the game starts (each person can still switch this off). |
| `panel.page` | the page to show, inside the pack. |
| `icon.png` (optional file) | the card picture. Without it the board takes the game's own icon from its `.exe` on each PC. |

**`index.html`**: any web page. Load the helper and use it:
```html
<script src="/_/panel-kit.js"></script>
<script>
  EdgePanel.fit(2560, 720);                        // design at 2560x720, scaled to any touchscreen
  EdgePanel.press('ControlLeft+KeyL');             // tap keys in the game
  EdgePanel.press('ShiftLeft+KeyR', 600);          // hold for 600 ms (30-1500)
  EdgePanel.onState(s => console.log(s.running, s.fps));  // is the game running? its FPS (if a frame counter is set up; else null)
</script>
```
Also available: the board's line icons at `/_/icons.js` (`drawIcons()`, `<span data-ico="map">`).

**Key names** are the browser's `KeyboardEvent.code` names, joined with `+`, modifiers first:
`KeyA`…`KeyZ`, `Digit0`…`Digit9`, `F1`…`F12`, `Numpad0`…`Numpad9`, `NumpadAdd`, `NumpadEnter`, `Space`, `Enter`,
`Escape`, `Tab`, `Backspace`, `ArrowUp/Down/Left/Right`, `Home`, `End`, `PageUp`, `PageDown`, `Insert`, `Delete`,
`Minus`, `Equal`, `BracketLeft`, `Semicolon`, `Quote`, `Backquote`, `Comma`, `Period`, `Slash`, `Backslash`,
`ControlLeft/Right`, `ShiftLeft/Right`, `AltLeft/Right`. The full list: `http://127.0.0.1:29450/api/keys`.
Windows keys are never sent (they would throw you out of the game).

**Rules the board enforces on page panels** (so friends can install them safely):
- Allowed files: html, js, css, json, images, fonts, sounds, txt/md. No programs.
- The page loads only its own files and talks only to the board: no internet, no other programs on the PC.
- It runs on a separate local address from the board, so it can't change board settings or launch apps.
- `press()` works only while the game named in `process` is the window in front.

**Layout:** keep the **top-right 260×90 px** free, the board puts its **Dock** and **Leave** buttons there.

**Try it:** zip the folder (right-click › Send to › Compressed folder) and install the zip, or use
**Install from a folder…** while you work on it. Re-install to update (same `id` replaces the old copy).

## Panel with its own program

```json
"panel": { "type": "url", "url": "http://127.0.0.1:29460/",
           "service": { "node": "server.js", "check": "/" } }
```
When the panel opens and nothing answers at `url` + `check`, the board starts `node server.js` (its own Node) from the
pack folder, hidden. `"exe": "reader.exe"` instead of `"node"` runs a program in the pack. The page must be on
`127.0.0.1`. Your program is responsible for its own safety (bind to 127.0.0.1 only, never take input from other
websites). The install screen warns people that this kind runs a program.

## iCUE

Friends who keep iCUE can still use your panels:
- **Export as iCUE widget** (button panels, on the Game panels page) saves `<Name> game panel.icuewidget` in Downloads.
  Import it in iCUE (XENEON EDGE › widgets › + › Import). Its buttons press only that panel's keys, only into the game
  while it's in front, through the Edge Board running on the PC (iCUE widgets aren't allowed to press keys themselves).
- **Use an iCUE profile for this game instead** (per game, same page): the Edge Board stays out of the way for that game
  and shows how to link an iCUE profile to the game's `.exe`. iCUE then switches to that profile by itself when the game
  is in front. (Other programs can't switch iCUE profiles; iCUE's own linking does it.)
- Web page panels and panels with their own program can't become iCUE widgets automatically (they can do things iCUE
  widgets aren't allowed to). Use a button panel for iCUE, or iCUE's own widgets.

## Checklist before you share a panel

- [ ] `process` is the right `.exe` (the panel's card goes green when the game runs).
- [ ] Every button's key is bound in the game, and works with the game in front.
- [ ] "Hold" binds have a hold time (`ms`, 30-1500).
- [ ] Nothing important sits in the top-right 260×90 px (Dock + Leave live there).
- [ ] Web page panels: no files from the internet (they won't load; put fonts/images in the pack).
- [ ] **Share…** (or zip the folder) and install it once yourself from the zip.

## Ask an AI to make one

Give it this file and something like:

> Make an Edge Board game panel pack for **<game>**. Read GAME-PANELS.md. Web page panel, design size 2560x720,
> keep the top-right 260x90 free. Buttons for: <list of actions with their key binds>. Group them into boxes by
> <flight / combat / menus>. Use `EdgePanel.press()` from `/_/panel-kit.js` and the key names in the file. Output
> `game.json` and `index.html` (no other files, no internet). Show `EdgePanel.state()`'s `running` and `fps`
> in a corner. Make every button at least 120x90 px so it's easy to hit with a finger.

Then install the folder with **Install from a folder…** and try it.

## What the board refuses

- Key combos Windows acts on itself: Alt+Tab, Alt+Escape, Alt+Space, Ctrl+Escape, Ctrl+Shift+Escape, and the Windows key.
- Keys from a panel that isn't the one open on the board, or while its game isn't the window in front.
- Panels for programs that aren't games (terminals, browsers, chat, mail, office, password managers, Windows itself).
- Leaving the panel's own files: no websites, and page and button panels can't start companion apps.
- The `exe` path from the maker's PC: it's left out when a panel is installed.
