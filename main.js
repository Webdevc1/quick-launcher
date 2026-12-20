// Quick Launcher: a small desktop widget. Pick a script from the dropdown, press Start.
// Scripts live in scripts.json next to this file (edit it, the widget reloads by itself).
const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, shell, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile, spawn } = require('child_process');

const MOCK = process.env.LAUNCHER_MOCK === '1' || process.platform !== 'win32';
const SCRIPTS_FILE = path.join(__dirname, 'scripts.json');
const W = 308, H = 246;
const SHORTCUT_NAME = 'Quick Launcher.lnk';

let win = null, tray = null, cfg = {}, cfgPath = '', running = false;

// Only one launcher at a time. A second copy exits right away (before doing anything else)
// and asks the first one to show itself.
if (!app.requestSingleInstanceLock()) { app.exit(0); return; }
app.on('second-instance', () => showWin());
// Taskbar: own icon, and stacks under the pinned 'Quick Launcher' icon (same ID as the shortcut).
const TASKBAR_ID = 'The5Seas.QuickLauncher';
if (process.platform === 'win32') app.setAppUserModelId(TASKBAR_ID);
let quitting = false;
app.on('before-quit', () => { quitting = true; });

function showWin() {
  if (!win || win.isDestroyed()) createWindow();
  else { win.show(); win.focus(); }
}

// ---------- log (launcher.log next to this file, kept small) ----------
const LOG_FILE = path.join(__dirname, 'launcher.log');
function log(msg) {
  try {
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > 200000) fs.writeFileSync(LOG_FILE, '');
    fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} ${msg}\n`);
  } catch {}
}
process.on('uncaughtException', (e) => log('main error: ' + (e && e.stack || e)));

// ---------- settings ----------
function loadCfg() {
  cfgPath = path.join(app.getPath('userData'), 'config.json');
  try { cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')); } catch { cfg = {}; }
}
function saveCfg() { try { fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2)); } catch {} }

// ---------- scripts.json ----------
function readScripts() {
  try {
    const j = JSON.parse(fs.readFileSync(SCRIPTS_FILE, 'utf8'));
    const scripts = (j.scripts || []).filter(s => s && s.id && s.name && Array.isArray(s.steps));
    return { ok: true, scripts };
  } catch (e) {
    return { ok: false, error: 'scripts.json has a typo: ' + e.message.split('\n')[0], scripts: [] };
  }
}

// ---------- start with Windows (a shortcut in the Startup folder) ----------
function startupShortcut() {
  return path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', SHORTCUT_NAME);
}
function getAutoStart() { return !MOCK && fs.existsSync(startupShortcut()); }
function setAutoStart(on) {
  cfg.autoStart = on; saveCfg();
  if (MOCK) return;
  const lnk = startupShortcut();
  try {
    if (on) {
      const target = process.execPath;                        // electron.exe (or the packaged exe)
      const args = app.isPackaged ? '' : `"${path.resolve(__dirname)}"`;
      shell.writeShortcutLink(lnk, 'create', {
        target, args, cwd: __dirname,
        description: 'Quick Launcher widget',
        icon: path.join(__dirname, 'icon.ico'), iconIndex: 0,
      });
    } else if (fs.existsSync(lnk)) {
      fs.unlinkSync(lnk);
    }
  } catch (e) { console.error('autostart', e); }
}

// ---------- Windows helpers ----------
const expandEnv = (s) => s.replace(/%([^%]+)%/g, (_, n) => process.env[n] ?? process.env[n.toUpperCase()] ?? '');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function run(cmd, args, timeout = 15000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => {
      resolve(err && !stdout ? '' : String(stdout || ''));
    });
  });
}

let mockRunning = new Set(['claude.exe']);
async function isRunning(proc) {
  if (!proc) return false;
  if (MOCK) return mockRunning.has(proc.toLowerCase());
  const out = await run('tasklist', ['/FI', `IMAGENAME eq ${proc}`, '/NH', '/FO', 'CSV']);
  return out.toLowerCase().includes(`"${proc.toLowerCase()}"`);
}

let startApps = null, startAppsAt = 0;
async function getStartApps() {
  if (startApps && Date.now() - startAppsAt < 60000) return startApps;
  if (MOCK) {
    startApps = [{ Name: 'OBS Studio (64bit)', AppID: 'mock.obs' }, { Name: 'Warudo', AppID: 'steam://rungameid/2079120' }, { Name: 'Claude', AppID: 'mock.claude' }];
  } else {
    const out = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | Select-Object Name,AppID | ConvertTo-Json -Compress'], 20000);
    try { const j = JSON.parse(out.trim()); startApps = Array.isArray(j) ? j : [j]; } catch { startApps = []; }
  }
  startAppsAt = Date.now();
  return startApps;
}
function findStartApp(list, names) {
  const L = (s) => String(s || '').toLowerCase();
  for (const n of names) { const hit = list.find(a => L(a.Name) === L(n)); if (hit) return hit; }
  for (const n of names) { const hit = list.find(a => L(a.Name).startsWith(L(n))); if (hit) return hit; }
  return null;
}

function detach(cmd, args, opts = {}) {
  if (MOCK) { console.log('[mock] would run', cmd, args.join(' ')); return; }
  const p = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: false, ...opts });
  p.on('error', () => {});
  p.unref();
}

// Tries, in order: already open? -> Start menu entry -> known install paths -> uri (e.g. Steam).
async function launchApp(step) {
  if (await isRunning(step.process)) return { state: 'already', note: 'already open' };

  const list = await getStartApps();
  // Start menu entries can't take arguments, so steps with args (e.g. Chrome + a URL) go straight to paths.
  const hit = step.startMenu && !step.args ? findStartApp(list, step.startMenu) : null;
  if (hit) {
    if (/^[a-z]+:\/\//i.test(hit.AppID)) { if (!MOCK) await shell.openExternal(hit.AppID); }
    else detach('explorer.exe', ['shell:AppsFolder\\' + hit.AppID]);
    if (MOCK && step.process) setTimeout(() => mockRunning.add(step.process.toLowerCase()), 1200);
    return { state: 'sent', note: 'opening…' };
  }
  for (const raw of step.paths || []) {
    const p = expandEnv(raw);
    if (p && fs.existsSync(p)) {
      if (/\.(lnk|bat|cmd|url)$/i.test(p)) {        // shortcuts and .bat files: let Windows open them
        const err = await shell.openPath(p);
        if (err) continue;
      } else {
        detach(p, (step.args || []).map(expandEnv), { cwd: path.dirname(p) });   // OBS needs its own folder as working dir
      }
      return { state: 'sent', note: 'opening…' };
    }
  }
  if (step.uri) {
    if (!MOCK) await shell.openExternal(step.uri);
    return { state: 'sent', note: 'opening via ' + step.uri.split(':')[0] + '…' };
  }
  return { state: 'missing', note: "couldn't find it" };
}

async function runStep(step) {
  switch (step.type) {
    case 'app': return launchApp(step);
    case 'open': {
      const t = expandEnv(step.target || '');
      if (!t) return { state: 'error', note: 'no target' };
      if (!MOCK) {
        if (/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^[a-z]:\\/i.test(t)) await shell.openExternal(t);
        else { const err = await shell.openPath(t); if (err) return { state: 'error', note: err }; }
      }
      return { state: 'done', note: 'opened' };
    }
    case 'command': {
      if (!step.run) return { state: 'error', note: 'nothing to run' };
      detach('cmd.exe', ['/c', expandEnv(step.run)], { cwd: expandEnv(step.cwd || __dirname), windowsHide: !step.showWindow });
      return { state: 'done', note: 'started' };
    }
    case 'wait': {
      await sleep(Math.max(0, Number(step.seconds) || 1) * 1000);
      return { state: 'done', note: `waited ${step.seconds || 1}s` };
    }
    default: return { state: 'error', note: 'unknown step type "' + step.type + '"' };
  }
}

function stepLabel(step) {
  return step.label || (step.type === 'wait' ? `Wait ${step.seconds || 1}s` : step.target || step.run || step.type);
}

async function runScript(id) {
  if (running) return { ok: false, error: 'Already running' };
  const { scripts } = readScripts();
  const s = scripts.find(x => x.id === id);
  if (!s) return { ok: false, error: 'Script not found' };
  running = true;
  const send = (m) => { if (win && !win.isDestroyed()) win.webContents.send('progress', m); };
  const rows = s.steps.map((st, i) => ({ i, label: stepLabel(st), state: 'pending', note: '' }));
  send({ type: 'begin', rows });
  const toConfirm = [];
  for (let i = 0; i < s.steps.length; i++) {
    const st = s.steps[i];
    send({ type: 'row', i, state: 'working', note: '' });
    let r;
    try { r = await runStep(st); } catch (e) { r = { state: 'error', note: String(e.message || e) }; }
    send({ type: 'row', i, ...r });
    if (r.state === 'sent' && st.process) toConfirm.push(i);
    else if (r.state === 'sent') send({ type: 'row', i, state: 'done', note: 'opened' });
    if (i < s.steps.length - 1 && st.type === 'app' && r.state === 'sent') await sleep(1200);
  }
  // Watch for the launched programs to actually appear (Steam apps can take a while).
  const deadline = Date.now() + 45000;
  while (toConfirm.length && Date.now() < deadline) {
    await sleep(1500);
    for (let k = toConfirm.length - 1; k >= 0; k--) {
      const i = toConfirm[k];
      if (await isRunning(s.steps[i].process)) { send({ type: 'row', i, state: 'done', note: 'open' }); toConfirm.splice(k, 1); }
    }
  }
  for (const i of toConfirm) send({ type: 'row', i, state: 'warn', note: "didn't see it start" });
  running = false;
  send({ type: 'end' });
  return { ok: true };
}

// ---------- window ----------
function onScreen(pos) {
  return screen.getAllDisplays().some(d => {
    const a = d.workArea;
    return pos.x >= a.x - 50 && pos.y >= a.y - 20 && pos.x + 80 <= a.x + a.width && pos.y + 40 <= a.y + a.height;
  });
}

function createWindow() {
  const wa = screen.getPrimaryDisplay().workArea;
  let pos = cfg.pos && onScreen(cfg.pos) ? cfg.pos : { x: wa.x + wa.width - W - 24, y: wa.y + 24 };
  win = new BrowserWindow({
    width: W, height: H, x: pos.x, y: pos.y,
    frame: false, transparent: true, resizable: false, maximizable: false, fullscreenable: false,
    skipTaskbar: false, alwaysOnTop: !!cfg.pinned, show: false, hasShadow: false,
    title: 'Quick Launcher', icon: path.join(__dirname, 'app.ico'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  win.loadFile('widget.html');
  if (process.platform === 'win32') win.setAppDetails({ appId: TASKBAR_ID, appIconPath: path.join(__dirname, 'app.ico'),
    relaunchCommand: `"${process.execPath}" "${__dirname}"`, relaunchDisplayName: 'Quick Launcher' });
  win.once('ready-to-show', () => { win.showInactive(); });
  win.on('moved', () => { const [x, y] = win.getPosition(); cfg.pos = { x, y }; saveCfg(); });
  // Alt+F4 or similar hides it to the tray instead of leaving an app with no window.
  win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide(); log('close -> hidden to tray'); } });
  win.on('closed', () => { win = null; });
}

function setPinned(v) {
  cfg.pinned = v; saveCfg();
  if (win) { win.setAlwaysOnTop(v); win.webContents.send('pin-changed', v); }
  buildTray();
}

function buildTray() {
  if (!tray) {
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 16, height: 16 }));
    tray.setToolTip('Quick Launcher');
    tray.on('click', () => { if (win && !win.isDestroyed() && win.isVisible()) win.hide(); else showWin(); });
  }
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show widget', click: () => showWin() },
    { label: 'Keep on top of windows', type: 'checkbox', checked: !!cfg.pinned, click: (m) => setPinned(m.checked) },
    { label: 'Start when I sign in', type: 'checkbox', checked: getAutoStart() || (MOCK && !!cfg.autoStart), click: (m) => { setAutoStart(m.checked); buildTray(); } },
    { type: 'separator' },
    { label: 'Edit scripts…', click: () => MOCK ? null : detach('notepad.exe', [SCRIPTS_FILE]) },
    { label: 'Open launcher folder', click: () => shell.openPath(__dirname) },
    { label: 'Reset position', click: () => { const wa = screen.getPrimaryDisplay().workArea; win && win.setPosition(wa.x + wa.width - W - 24, wa.y + 24); } },
    { type: 'separator' },
    { label: 'Restart widget', click: () => { app.relaunch(); app.exit(0); } },
    { label: 'Quit', click: () => app.quit() },
  ]));
}

// ---------- IPC ----------
ipcMain.handle('state', () => {
  const r = readScripts();
  return { ...r, selected: cfg.selected, pinned: !!cfg.pinned, running };
});
ipcMain.handle('run', (_e, id) => runScript(id));
ipcMain.on('select', (_e, id) => { cfg.selected = id; saveCfg(); });
ipcMain.handle('pin', () => { setPinned(!cfg.pinned); log('pinned=' + cfg.pinned + ' alwaysOnTop=' + (win && win.isAlwaysOnTop())); return !!cfg.pinned; });
ipcMain.on('hide', () => {
  if (!win) return;
  win.hide();
  log('hidden, visible=' + win.isVisible());
  if (!cfg.hideTipShown && tray && process.platform === 'win32') {
    cfg.hideTipShown = true; saveCfg();
    try { tray.displayBalloon({ title: 'Launcher is hiding here', content: 'Click this tray icon to bring it back.', iconType: 'info' }); } catch {}
  }
});
ipcMain.on('log', (_e, m) => log('ui: ' + m));

// Manual window dragging: follow the cursor until the mouse button comes up.
let drag = null;
ipcMain.on('drag-start', () => {
  if (!win || drag) return;
  const c = screen.getCursorScreenPoint();
  const [wx, wy] = win.getPosition();
  drag = { dx: c.x - wx, dy: c.y - wy, timer: null, started: Date.now() };
  drag.timer = setInterval(() => {
    if (!win || win.isDestroyed()) return endDrag();
    const p = screen.getCursorScreenPoint();
    const [x, y] = win.getPosition();
    const nx = p.x - drag.dx, ny = p.y - drag.dy;
    if (nx !== x || ny !== y) win.setPosition(nx, ny);
    if (Date.now() - drag.started > 60000) endDrag();   // safety net
  }, 12);
});
function endDrag() {
  if (!drag) return;
  clearInterval(drag.timer); drag = null;
  if (win && !win.isDestroyed()) { const [x, y] = win.getPosition(); cfg.pos = { x, y }; saveCfg(); }
}
ipcMain.on('drag-end', endDrag);
ipcMain.on('resize', (_e, h) => {
  if (!win) return;
  const height = Math.max(H, Math.min(520, Math.round(h)));
  win.setBounds({ height });   // setBounds, because setSize can't shrink a non-resizable window
});

app.whenReady().then(() => {
  loadCfg();
  log(`started: electron ${process.versions.electron}, ${process.platform}, exe ${process.execPath}`);
  if (cfg.autoStart === undefined) setAutoStart(true);   // first run: turn on "start when I sign in"
  else if (cfg.autoStart) setAutoStart(true);   // rewrite each time, so it still works if the folder moves
  createWindow();
  buildTray();
  let t = null;
  try {
    fs.watch(SCRIPTS_FILE, () => { clearTimeout(t); t = setTimeout(() => win && win.webContents.send('scripts-changed'), 300); });
  } catch {}
});
app.on('window-all-closed', (e) => { /* keep running in the tray */ });
