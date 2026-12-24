# Timeline: Quick Launcher

Times are IST.

| When | What changed |
|---|---|
| 20 Dec, 12:37–12:43 | Built **Quick Launcher**: a small deep-sea widget with a dropdown of scripts and a big curved START button, a tray icon, an editable `scripts.json`, and opening at sign-in. First script: **Stream setup** (OBS, then Warudo, then Claude, skipping what's already open). `(commit)` |
| 20 Dec, ~12:50–13:01 | Buttons didn't respond. The cause was an old broken copy still running. `run.bat` now closes it first, a second copy exits straight away, closing hides to the tray, and dragging is done in code. `(commit)` |
| 20 Dec, 13:17 | Its own taskbar icon (green play button), stacking under the pinned shortcut. |
| 20 Dec, 13:42–13:44 | **Coding setup** script: VS Code, Chrome on GitHub, Claude, terminal, Task Manager, Claude Usage, Alcom. The launcher can now open shortcuts, `.bat` files and websites. `(commit, together with the taskbar icon: no copy from between the two survived)` |
| 21 Dec, 06:24 | Put on GitHub with this timeline. `(commit)` |
| 24 Dec, ~18:50 | **Video Transcriber** button. |
