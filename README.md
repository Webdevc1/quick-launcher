# Quick Launcher

A small desktop widget. Pick a script from the dropdown and press **Start**.

## First time

1. Double-click `run.bat`. The first run installs the widget engine (Electron, about 100 MB, one time only).
2. The widget appears in the top-right corner. Drag it anywhere and it remembers the spot.
3. It is set to **start when you sign in**. That adds a shortcut called *Quick Launcher* to your Startup folder. You can turn it off from the tray icon, or in Task Manager → Startup apps.

## Using it

- **Dropdown:** choose a script. Arrow keys and Enter work too.
- **START:** runs the script's steps one by one. Below the button each step shows its result: ✓ open, ● already open (skipped), ! not found.
- **Pin button:** keeps the widget on top of other windows. When it's off, the widget sits behind your windows like a normal desktop widget.
- **– button:** hides the widget. Click the tray icon (bottom-right, near the clock) to show it again.
- **Tray icon right-click:** start-at-sign-in on/off, Edit scripts…, Reset position, Quit.

## Adding your own scripts

Right-click the tray icon → **Edit scripts…** (this opens `scripts.json` in Notepad). Save the file and the widget updates by itself. If you make a typo, the widget shows the error instead of the list.

Each script has an `id` (unique, no spaces), a `name`, an optional `description`, and a list of `steps`. There are four step types:

```json
{ "type": "app", "label": "OBS", "startMenu": ["OBS Studio"], "process": "obs64.exe",
  "paths": ["%ProgramFiles%\\obs-studio\\bin\\64bit\\obs64.exe"], "uri": "steam://rungameid/1905180" }

{ "type": "open", "label": "YouTube Studio", "target": "https://studio.youtube.com" }
{ "type": "open", "label": "Videos folder", "target": "C:\\Users\\maind\\Videos" }

{ "type": "command", "label": "Melvi", "run": "run.bat", "cwd": "C:\\The_5_Seas\\streaming-mate" }

{ "type": "wait", "seconds": 5 }
```

How an **app** step finds the program, in this order:
1. If `process` is already running, it skips the step (so OBS never shows its "already running" warning).
2. It looks for the Start menu entry whose name matches `startMenu`.
3. It tries the `paths` (`%LOCALAPPDATA%`-style variables work).
4. It uses `uri`, for example a Steam link.

Inside JSON, backslashes in Windows paths must be doubled (`C:\\The_5_Seas`).

## Files

- `scripts.json`: your scripts
- `main.js`: the launching logic, tray, and start-at-sign-in
- `widget.html`: what the widget looks like
- `run.bat`: start it by hand
