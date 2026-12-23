// Openwist Management Dashboard — Electron main process.
// Responsibilities: window lifecycle, file dialogs, autosave, PDF export. All finance logic lives in the renderer.
const { app, BrowserWindow, dialog, ipcMain, shell, Menu, safeStorage, net, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const { createVault } = require('./vault.cjs');
const { streamChat, listModels, diagnose, DEFAULT_BASE } = require('./exaClient.cjs');

const isDev = !!process.env.VITE_DEV_SERVER_URL;
let win = null;
// Test-only (ignored in packaged builds): lets CI/Linux use Chromium's basic password store for safeStorage.
if (!app.isPackaged && process.env.OWM_TEST_PASSWORD_STORE) app.commandLine.appendSwitch('password-store', process.env.OWM_TEST_PASSWORD_STORE);

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
app.on('second-instance', () => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});

function autosavePath() {
  return path.join(app.getPath('userData'), 'working-project.json');
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#1F2328',
    title: 'Openwist Management Dashboard',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => win.show());
  if (isDev) win.loadURL(process.env.VITE_DEV_SERVER_URL);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  // Never navigate away or open arbitrary windows inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://') && !(isDev && url.startsWith(process.env.VITE_DEV_SERVER_URL))) e.preventDefault();
  });
  win.on('closed', () => { win = null; });
}

app.whenReady().then(() => {
  if (!app.isPackaged && process.env.OWM_TEST_PASSWORD_STORE && typeof safeStorage.setUsePlainTextEncryption === 'function') safeStorage.setUsePlainTextEncryption(true);
  if (!isDev) Menu.setApplicationMenu(null);
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

// ---------- IPC ----------
ipcMain.handle('app:info', () => ({
  version: app.getVersion(),
  user: (() => { try { return os.userInfo().username; } catch { return 'user'; } })(),
  platform: process.platform,
  userData: app.getPath('userData'),
}));

ipcMain.handle('autosave:write', async (_e, text) => {
  const p = autosavePath();
  const tmp = p + '.tmp';
  await fs.promises.writeFile(tmp, text, 'utf8');
  await fs.promises.rename(tmp, p); // atomic replace: a crash mid-write never corrupts the last good copy
  return true;
});
ipcMain.handle('autosave:read', async () => {
  try { return await fs.promises.readFile(autosavePath(), 'utf8'); } catch { return null; }
});

ipcMain.handle('project:open', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Open Openwist project',
    filters: [{ name: 'Openwist project', extensions: ['owm', 'json'] }],
    properties: ['openFile'],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  return { path: r.filePaths[0], text: await fs.promises.readFile(r.filePaths[0], 'utf8') };
});

ipcMain.handle('project:save', async (_e, { filePath, text, suggestedName }) => {
  let target = filePath;
  if (!target) {
    const r = await dialog.showSaveDialog(win, {
      title: 'Save Openwist project',
      defaultPath: suggestedName || 'Openwist-project.owm',
      filters: [{ name: 'Openwist project', extensions: ['owm'] }],
    });
    if (r.canceled || !r.filePath) return null;
    target = r.filePath;
  }
  await fs.promises.writeFile(target, text, 'utf8');
  return target;
});

ipcMain.handle('file:saveBinary', async (_e, { defaultName, filters, data }) => {
  const r = await dialog.showSaveDialog(win, { title: 'Save file', defaultPath: defaultName, filters });
  if (r.canceled || !r.filePath) return null;
  await fs.promises.writeFile(r.filePath, Buffer.from(data));
  return r.filePath;
});

ipcMain.handle('file:openBinary', async (_e, { filters, title }) => {
  const r = await dialog.showOpenDialog(win, { title: title || 'Open file', filters, properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return null;
  const buf = await fs.promises.readFile(r.filePaths[0]);
  return { path: r.filePaths[0], name: path.basename(r.filePaths[0]), data: new Uint8Array(buf) };
});

ipcMain.handle('pdf:export', async (_e, { html, defaultName }) => {
  const r = await dialog.showSaveDialog(win, { title: 'Save board pack', defaultPath: defaultName, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (r.canceled || !r.filePath) return null;
  // Render the self-contained report HTML in a hidden, script-free window and print it.
  const tmp = path.join(app.getPath('temp'), `owm-pack-${Date.now()}.html`);
  await fs.promises.writeFile(tmp, html, 'utf8');
  const printWin = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false, contextIsolation: true } });
  try {
    await printWin.loadFile(tmp);
    const pdf = await printWin.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { marginType: 'default' } });
    await fs.promises.writeFile(r.filePath, pdf);
    return r.filePath;
  } finally {
    printWin.destroy();
    fs.promises.unlink(tmp).catch(() => {});
  }
});

ipcMain.handle('shell:reveal', (_e, p) => { if (typeof p === 'string') shell.showItemInFolder(p); });
ipcMain.handle('window:setTitle', (_e, t) => { if (win && typeof t === 'string') win.setTitle(t); });

// ---------- Exa Advisor ----------
// The API key lives only here. The renderer can ask for status and send chat text; it can never read the key.
let vault = null;
const getVault = () => (vault ||= createVault({ dir: app.getPath('userData'), safeStorage }));
// Test hook only: a packaged app always talks to the real Exa API.
const exaBase = () => {
  const o = process.env.OWM_EXA_BASE_URL;
  return !app.isPackaged && o && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(o + '/') ? o : DEFAULT_BASE;
};
const fromWindow = (e) => !!win && e.sender === win.webContents;
const guard = (fn) => async (e, arg) => {
  if (!fromWindow(e)) return { ok: false, code: 'denied', message: 'Not allowed.' };
  try { return { ok: true, ...(await fn(arg, e)) }; } catch (err) { return { ok: false, code: err.code || 'error', message: err.userMessage || err.message || 'Something went wrong.' }; }
};
// Chromium's network stack honours the Windows proxy, PAC scripts and certificate store; Node's fetch does not.
const exaFetch = (url, init) => net.fetch(url, init);
const inflight = new Map();

ipcMain.handle('exa:status', guard(() => ({ status: getVault().status() })));
ipcMain.handle('exa:setup', guard((a) => { getVault().setup(a || {}); return { status: getVault().status() }; }));
ipcMain.handle('exa:unlock', guard((a) => { getVault().unlock(a && a.passcode); return { status: getVault().status() }; }));
ipcMain.handle('exa:lock', guard(() => { getVault().lock(); return { status: getVault().status() }; }));
ipcMain.handle('exa:save', guard((a) => { getVault().save(a || {}); return { status: getVault().status() }; }));
ipcMain.handle('exa:removeKey', guard(() => { getVault().removeKey(); return { status: getVault().status() }; }));
ipcMain.handle('exa:test', guard(async () => {
  const v = getVault();
  if (!v.status().unlocked) { const e = new Error('Admin sign-in required.'); e.code = 'not_admin'; throw e; }
  const key = v.getKey();
  if (!key) { const e = new Error('No API key saved.'); e.code = 'not_configured'; throw e; }
  const models = await listModels({ fetchImpl: exaFetch, baseUrl: exaBase(), apiKey: key });
  return { models };
}));
ipcMain.handle('exa:diagnose', guard(async () => ({
  steps: await diagnose({ fetchImpl: exaFetch, baseUrl: exaBase(), apiKey: getVault().getKey(), resolveProxy: (u) => session.defaultSession.resolveProxy(u) }),
})));

// ---------- Workspace (Supabase) settings, encrypted session store and local chats ----------
ipcMain.handle('sync:getConfig', guard(() => ({ config: getVault().getSync() })));
ipcMain.handle('sync:saveConfig', guard((a) => {
  const v = getVault();
  if (!v.status().adminSet) v.initAdmin(a && a.newPasscode);
  v.saveSync(a || {});
  return { status: v.status() };
}));
ipcMain.handle('sync:clearConfig', guard(() => { getVault().clearSync(); return { status: getVault().status() }; }));
ipcMain.handle('secure:get', guard((a) => ({ value: getVault().secureGet(a && a.name) })));
ipcMain.handle('secure:set', guard((a) => ({ stored: getVault().secureSet(a && a.name, a && a.value) })));
ipcMain.handle('secure:remove', guard((a) => { getVault().secureRemove(a && a.name); return {}; }));

const chatsPath = () => path.join(app.getPath('userData'), 'exa-chats.enc');
ipcMain.handle('chats:load', guard(async () => {
  try { const buf = await fs.promises.readFile(chatsPath()); return { text: safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : null, encryption: safeStorage.isEncryptionAvailable() }; }
  catch { return { text: null, encryption: safeStorage.isEncryptionAvailable() }; }
}));
ipcMain.handle('chats:save', guard(async (a) => {
  if (!safeStorage.isEncryptionAvailable()) { const e = new Error('Secure storage is not available, so chats are not saved on this PC.'); e.code = 'no_encryption'; throw e; }
  const text = String((a && a.text) || ''); if (text.length > 8_000_000) { const e = new Error('Chat history is too large.'); e.code = 'too_large'; throw e; }
  const tmp = chatsPath() + '.tmp'; await fs.promises.writeFile(tmp, safeStorage.encryptString(text)); await fs.promises.rename(tmp, chatsPath()); return {};
}));

ipcMain.handle('exa:cancel', (e, id) => { if (fromWindow(e)) { const c = inflight.get(id); if (c) c.abort(); } });
ipcMain.handle('exa:chat', async (e, { requestId, messages, maxTokens }) => {
  if (!fromWindow(e)) return { ok: false, code: 'denied', message: 'Not allowed.' };
  const key = getVault().getKey();
  if (!key) return { ok: false, code: 'not_configured', message: 'Exa Advisor is not set up. Ask an administrator.' };
  const ctrl = new AbortController();
  inflight.set(requestId, ctrl);
  try {
    const r = await streamChat({
      fetchImpl: exaFetch, baseUrl: exaBase(), apiKey: key, model: getVault().getModel(), messages, signal: ctrl.signal, maxTokens: Number.isInteger(maxTokens) ? Math.max(200, Math.min(4000, maxTokens)) : undefined,
      onDelta: (delta) => { if (!e.sender.isDestroyed()) e.sender.send('exa:chunk', { requestId, delta }); },
    });
    return { ok: true, usage: r.usage || null, finishReason: r.finishReason || null };
  } catch (err) {
    return { ok: false, code: err.code || 'error', message: err.userMessage || 'Exa could not answer just now.', retryAfter: err.retryAfter };
  } finally { inflight.delete(requestId); }
});
