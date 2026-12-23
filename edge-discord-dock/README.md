# Edge Discord Dock

**Put your real Discord on your Corsair XENEON EDGE with one tap, and send it back with another.**

Add one of three iCUE widgets (a clock, a date, or a plain button) to your Edge. Tap its Discord
button and your normal Discord window drops onto the Edge, sized to the part of the screen you chose,
on top of your other iCUE widgets. Tap again and Discord goes back exactly where it was on your
main monitor. Works with any game, or with no game at all.

> Free fan-made tool. Not affiliated with, endorsed by, or supported by Discord, Corsair or Elgato.
> "Discord", "iCUE" and "XENEON" are trademarks of their owners.

---

## Contents

1. [What you get](#what-you-get)
2. [What you need](#what-you-need)
3. [Install (5 minutes)](#install-5-minutes)
4. [Using it](#using-it)
5. [Widget settings](#widget-settings)
6. [Why there is a helper program (and exactly what it does)](#why-there-is-a-helper-program-and-exactly-what-it-does)
7. [Privacy and safety](#privacy-and-safety)
8. [Troubleshooting](#troubleshooting)
9. [Uninstall](#uninstall)
10. [How it works (for the curious)](#how-it-works-for-the-curious)
11. [Changing it yourself (or with an AI)](#changing-it-yourself-or-with-an-ai)
12. [Files in this folder](#files-in-this-folder)
13. [Licence and credits](#licence-and-credits)

---

## What you get

| Widget | Looks like | Use it when |
|---|---|---|
| **Clock + Discord** | Big bold clock (seconds stacked over AM/PM, like iCUE's) with a Discord button beside it | You want a clock anyway: replace iCUE's clock with this one |
| **Date + Discord** | Day name, big date, month and year, with the button | You want a date tile anyway |
| **Discord Button** | Just the button | You want to keep iCUE's own clock and date |

You only need **one** of them on your Edge. Every widget can send Discord to:

| Choice | Discord covers |
|---|---|
| Left third / Middle third / Right third | One third of the Edge (about 853 × 720 px), the same grid iCUE uses |
| Left two-thirds / Right two-thirds | Two thirds |
| Whole Edge | Everything |

While Discord is on the Edge (only then), you also get:

- **Discord stays on top** of the iCUE widgets.
- **Member list hidden** (optional, off at first, English Discord only) so chat gets the full width (it comes back when Discord goes up).
- **Mouse pointer returns.** Touching Discord makes Windows drag the mouse pointer to your finger. A
  quarter second after you lift your finger the pointer jumps back to where it was on your main screen,
  so it never gets stuck on the Edge. Discord keeps the keyboard, so you can still type.
- **Ctrl+Alt+E** moves the mouse pointer between the main screen and the Edge.

## What you need

- Windows 10 or 11.
- A Corsair XENEON EDGE, set up so Windows sees it as a display. In Windows Settings > System > Display
  it shows up as a 2560 × 720 screen. iCUE widgets still show on it as usual.
- iCUE 5 with the Edge's widget screen.
- The Discord desktop app (not Discord in a browser).

Nothing to install: no admin rights, no drivers, no .NET download. Everything it uses is already part of
Windows. A copy of Node.js is included only for rebuilding the widgets if you change them.

## Install (5 minutes)

1. **Unzip** the download anywhere (Downloads is fine).
2. **Double-click `INSTALL.cmd`.** It shows what it will do and asks first. It:
   - copies the program to `%LOCALAPPDATA%\Programs\Edge Discord Dock` (your user profile; no admin rights);
   - adds a Start Menu folder **Edge Discord Dock** with *Edge Discord Dock* (starts the helper),
     *Widget files for iCUE*, *Read me* and *Uninstall*;
   - asks whether the helper should **start with Windows**. Say **Y** if you want the button to always work,
     or **N** to start it from the Start Menu when you want it;
   - lists it in **Windows Settings › Apps** so it can be removed like any other app;
   - starts the helper (a purple chat-bubble icon appears in the tray, maybe under the `^` arrow) and opens
     the folder with the widget files.
   After that you can delete the download.
3. **Add a widget to iCUE.** In iCUE, open your XENEON EDGE, go to its widgets, use **+ / Import widget**,
   and pick one of (Start Menu › Edge Discord Dock › *Widget files for iCUE*):
   - `Edge-Discord-Clock-Discord.icuewidget`
   - `Edge-Discord-Date-Discord.icuewidget`
   - `Edge-Discord-Discord-Button.icuewidget`
4. **Place it** on your Edge page, then open its settings and pick **Discord goes to**. The best choice is the
   third that holds the widgets you can live without while chatting.
5. **Tap the Discord button.** Discord drops down. Tap again (or the tray icon) to send it back.

> Windows may warn the first time you run a script downloaded from the internet. That's normal for
> unsigned scripts. Read `install.ps1` and `dock.ps1` first if you like: they're plain text.

Installing again (for example a newer version) just updates it in place, keeping your Discord position.
Want a different folder? `INSTALL.cmd -InstallDir "D:\Apps\Edge Discord Dock"`.

## Using it

| You do | What happens |
|---|---|
| Tap the widget's Discord button (shows ▼) | Discord drops onto the Edge; the button lights up and shows ▲ |
| Tap it again | Discord goes back to its spot on the main screen |
| Touch Discord on the Edge (type, scroll, click) | Works normally; the mouse pointer returns to the main screen when you lift your finger |
| Drag Discord off the Edge yourself | The dock lets go and leaves it where you put it |
| Tray icon: double-click | Same as the button |
| Tray icon: right-click > Exit | Puts Discord back, then the helper closes |

**Button states:** ▼ = Discord is up, tap to bring it down. Lit with ▲ = Discord is down.
**"No Discord"** = Discord isn't running. **"Dock off"** = the helper isn't running (see Troubleshooting).

**Typing in Discord on the Edge** takes the keyboard away from your game until you click back into the
game (or Alt+Tab). That's how Windows works, so it can't be avoided.

## Widget settings

In iCUE, select the widget and open its settings.

**Discord group**

| Setting | Default | What it does |
|---|---|---|
| Discord goes to | Right third | Which part of the Edge Discord covers |
| Hide Discord member list while it is down | Off | English Discord only. Presses Discord's own "Hide Member List" button when docking, "Show" when undocking (only if it hid it) |
| Put the mouse back after touching Discord | On | Pointer returns to the main screen after a touch on the Edge |
| Ctrl+Alt+E moves the mouse between screens | On | Hotkey active while Discord is docked. If another program already uses Ctrl+Alt+E, that one keeps it |

**Look group**

| Setting | Widgets | Default |
|---|---|---|
| Button side | Clock, Date | Right |
| 24-hour clock | Clock | Off |
| Show seconds | Clock | On |
| Text colour | All | White |
| Button colour | All | Orange `#ff8a1f` |
| Background | All | Black |

The settings travel with each button tap, so changes apply from the next tap.

## Why there is a helper program (and exactly what it does)

iCUE widgets are small web pages that iCUE runs in a locked sandbox. Corsair lets them draw, read
sensors and talk to services on your own PC, but **not** move windows, read the touchscreen or press
keys. That's a good safety rule, and it means no widget on its own can move Discord.

So the widget asks a tiny helper (`dock.ps1`) to do it. The helper:

- **does nothing until you tap the button.** While Discord is up it only waits for the next tap: no
  touch watching, no hotkey, no timers;
- **only while Discord is docked:** keeps it on top, watches the touchscreen to know when your finger
  lifts, and holds Ctrl+Alt+E. All of that switches off again when Discord goes back up;
- **has no internet access.** It listens only on `127.0.0.1:29432`, which only programs on your own PC can reach;
- **needs no admin rights** and installs no services or drivers. The installer only adds Start Menu
  shortcuts, an optional Startup shortcut and the Windows Settings › Apps entry, and the uninstaller removes all three;
- **writes two tiny files**, both in its own `data` folder:
  - `discord-home.txt`: Discord's position on your main screen, so it can go back there;
  - `members-hidden.txt`: present only while it has hidden the member list;
- **is one readable file.** `dock.ps1` contains the whole program: C# source code that Windows'
  built-in PowerShell compiles in memory when it starts. Nothing is pre-compiled or hidden.

## Privacy and safety

- **No data leaves your PC.** There's no telemetry, no update check and no network access beyond 127.0.0.1.
- **Websites can't use it.** Pages in your browser could try to call `127.0.0.1:29432`. The helper
  refuses any request that comes from a website (it checks the `Origin` and `Host` headers).
- **It never reads your Discord messages.** It only moves the window, and it finds the one button named
  "Hide/Show Member List" through Windows' accessibility interface, the same one screen readers use.
- **Touch is only observed, never blocked or changed,** and only while Discord is docked. The helper
  counts touchscreen reports to tell when your finger has lifted. It doesn't log or store them.
- **It doesn't touch your keyboard** beyond the optional Ctrl+Alt+E hotkey while docked.

## Troubleshooting

| Problem | Fix |
|---|---|
| Button says **Dock off** | The helper isn't running. Start Menu › Edge Discord Dock › *Edge Discord Dock* (or install again and say Y to start with Windows). |
| Button says **No Discord** | Start the Discord desktop app. |
| Nothing happens when tapping, or Discord lands on the wrong screen | The Edge must be a Windows display at 2560 × 720. Check Settings > System > Display. |
| Discord slips behind the iCUE widgets | Tap the button twice (up, down). The helper re-raises it every 1.5 s while docked. |
| Member list doesn't hide | A Discord update may have renamed the button, or the list was already hidden. Everything else still works. |
| Pointer doesn't come back after touching Discord | Make sure "Put the mouse back…" is on, and that Discord was docked with the button (not dragged there by hand). |
| Ctrl+Alt+E does nothing | Another program already uses Ctrl+Alt+E, or Discord isn't docked (the hotkey is docked-only). |
| "Edge Discord Dock is already running" | It's already in the tray. Only one copy can run. |
| A different program uses port 29432 | Start the helper with `-Port 29433` and change `29432` in `build-widgets.js` to match, then rebuild the widgets (see below). |

## Uninstall

Any one of: **Start Menu › Edge Discord Dock › Uninstall**, **Windows Settings › Apps › Edge Discord Dock ›
Uninstall**, or double-click `UNINSTALL.cmd`. It:

1. puts Discord back on your main screen and stops the helper;
2. removes the Startup shortcut, the Start Menu folder and the Apps entry;
3. deletes the program folder, but only a folder the installer made (it contains `installed-by-installer.txt`),
   so it never deletes a download you unzipped yourself.

Then remove the widget from your Edge page in iCUE (iCUE doesn't let other programs do that).
Nothing is left in the registry or anywhere else.

## How it works (for the curious)

```
 iCUE widget (HTML/JS, sandboxed)                 dock.ps1 (tray helper, this PC only)
 ┌──────────────────────────────┐   POST /toggle  ┌──────────────────────────────────────────┐
 │ clock / date / button        │ ──────────────► │ finds the Discord window                  │
 │ settings from iCUE's panel   │ ◄────────────── │ moves it to the chosen third (always on   │
 │ polls GET /status every 2 s  │   {"down":true} │ top), hides member list (UI Automation),  │
 └──────────────────────────────┘                 │ while docked: touch -> pointer home,      │
                                                  │ Ctrl+Alt+E, keep on top                   │
                                                  └──────────────────────────────────────────┘
```

- **Finding the Edge:** the display that is exactly 2560 × 720.
- **Moving Discord:** `SetWindowPos` with "always on top", corrected for Windows' invisible window borders
  (`DwmGetWindowAttribute`) so the visible frame fills the third exactly. Its previous position (and
  whether it was maximized) is saved first and restored when it goes up.
- **Pointer return:** Discord takes finger input directly as touch, so Windows moves the pointer but sends
  no mouse click. While docked, the helper registers for the touchscreen's raw reports (Windows Raw Input,
  HID usage page 0x0D / usage 0x04, "Touch Screen"). Each report restarts a 250 ms timer, so when the reports
  stop, the finger is off the glass. If the pointer is then on the Edge, the helper moves it back to its
  last spot on the main screen.
- **Member list:** Windows UI Automation finds Discord's button whose name contains "Member List" and presses it.
  The name says whether the list is showing ("Hide…") or not ("Show…").
- **Widget ↔ helper:** a minimal HTTP server on `127.0.0.1:29432`:

| Request | Does |
|---|---|
| `GET /status` | Returns `{"ok","result","down","discord","edge","slot","touchWatch","hotkey"}` |
| `POST /toggle` | Down if up, up if down |
| `POST /down`, `POST /up` | Explicit |
| Query on any of them | `slot=left\|middle\|right\|left2\|right2\|full`, `members=0\|1`, `mouseback=0\|1`, `hotkey=0\|1` |

Try it yourself: `curl -X POST "http://127.0.0.1:29432/toggle?slot=middle"`

## Changing it yourself (or with an AI)

Everything is plain text. Hand any of these files to an AI coding assistant with a description of what you want.

| To change | Edit | Then |
|---|---|---|
| What the helper does | `dock.ps1` (C# inside; each part has a heading comment) | Tray > Exit, then start `start-dock.vbs` again. Check it first with `powershell -ExecutionPolicy Bypass -File dock.ps1 -CompileOnly` |
| How the widgets look or which settings they have | `build-widgets.js` (it writes the HTML, CSS and settings for all three) | `runtime\node.exe build-widgets.js`, then re-import the widget in iCUE |
| One widget by hand | `widgets\edge-discord-<name>\index.html` / `styles\main.css` | Rebuilding with `build-widgets.js` overwrites these, so edit the builder for lasting changes |

`build-widgets.js` packs the widgets with Corsair's own packer (`vendor\icuewidget-cli`), which also checks them
against iCUE's rules and prints warnings. iCUE's widget documentation: https://docs.elgato.com/icue/widgets/

## Files in this folder

| File / folder | What it is |
|---|---|
| `INSTALL.cmd` / `install.ps1` | The installer (per user, no admin): see [Install](#install-5-minutes) |
| `UNINSTALL.cmd` / `uninstall.ps1` | The uninstaller: removes everything the installer added |
| `installed-by-installer.txt` | Only in the installed copy: tells the uninstaller this folder may be deleted |
| `start-dock.vbs` | Starts the helper without a console window (does nothing if it's already running) |
| `dock.ps1` | **The helper**: the whole program, readable |
| `dist\*.icuewidget` | The three widgets, ready to import into iCUE |
| `widgets\` | The widgets' source (HTML / CSS / JS / manifest), generated by `build-widgets.js` |
| `build-widgets.js` | Writes and packs the widgets |
| `vendor\icuewidget-cli\` | Corsair's widget packer (Apache-2.0), only used by `build-widgets.js` |
| `runtime\node.exe` | Node.js, only used to run `build-widgets.js` |
| `data\` | Created by the helper: `discord-home.txt`, `members-hidden.txt` |
| `LICENSE` | Unlicense (public domain) |

## Licence and credits

- Edge Discord Dock: **public domain** (Unlicense, see `LICENSE`). Do whatever you want with it.
- Corsair iCUE Widget CLI (`vendor\icuewidget-cli`): Apache-2.0, © Corsair. Licence in that folder.
- Node.js (`runtime\`): MIT, © OpenJS Foundation and contributors. Licence in that folder.
- Not affiliated with Discord Inc., Corsair or Elgato.
