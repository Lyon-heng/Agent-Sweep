'use strict';

const { app, BrowserWindow, ipcMain, Menu, nativeTheme } = require('electron');
const path = require('path');
const fsp = require('fs').promises;
const { scanAll } = require('./src/scanner');
const { isAdmin, recycleMany, runPowerShellScript, psQuote } = require('./src/system');
const { AGENTS, DEV_CACHES } = require('./src/rules');
const { discoverDynamicGroups } = require('./src/discover');
const { detectRunningApps, runningProcessForCategory } = require('./src/running');
const { filterAllowedPaths } = require('./src/safety');
const { listFixedDrives } = require('./src/drives');

// 应用以管理员身份运行，Chromium 沙箱在提权令牌下无法初始化（窗口无法渲染），
// 故关闭 Chromium 沙箱；渲染进程只加载本地打包文件，contextIsolation、CSP、禁用 Node 注入均已开启。
app.commandLine.appendSwitch('no-sandbox');


let mainWindow = null;
let adminFlag = false;
let lastScan = null;
let scanToken = null;
let scanning = false;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 840,
    minWidth: 1000,
    minHeight: 700,
    show: false,
    frame: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1c1c1e' : '#f2f2f7',
    title: 'AgentSweep',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('maximize', () => mainWindow.webContents.send('win:state', { maximized: true }));
  mainWindow.on('unmaximize', () => mainWindow.webContents.send('win:state', { maximized: false }));
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault());
}

function allRuleGroups() {
  let dynamic = [];
  try {
    dynamic = discoverDynamicGroups();
  } catch {
    dynamic = [];
  }
  return [...AGENTS, ...DEV_CACHES, ...dynamic];
}

function rulesSummary(groups = allRuleGroups()) {
  return groups.map((group) => ({
    id: group.id,
    name: group.name,
    publisher: group.publisher,
    mark: group.mark,
    color: group.color,
    categories: group.categories.map((cat) => ({
      label: cat.label,
      risk: cat.risk,
      note: cat.note || '',
      paths: cat.dir ? [cat.dir] : cat.paths || [],
      childrenOnly: !!cat.childrenOnly,
      minAgeDays: cat.minAgeDays || 0
    }))
  }));
}

function publicResult(result, runningKeys = []) {
  return {
    groups: result.groups,
    totals: result.totals,
    durationMs: result.durationMs,
    finishedAt: result.finishedAt,
    scannedTargets: result.scannedTargets,
    runningKeys,
    isAdmin: adminFlag
  };
}

function dedupeNested(paths) {
  const sorted = [...new Set(paths)].sort((a, b) => a.length - b.length);
  const kept = [];
  const lower = [];
  for (const p of sorted) {
    const l = p.toLowerCase();
    if (lower.some((k) => l === k || l.startsWith(k + '\\'))) continue;
    kept.push(p);
    lower.push(l);
  }
  return kept;
}

function registerIpc() {
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    platform: process.platform,
    isAdmin: adminFlag,
    isPackaged: app.isPackaged
  }));

  ipcMain.handle('disk:info', async () => {
    try {
      const st = await fsp.statfs('C:\\');
      const total = st.bsize * st.blocks;
      const free = st.bsize * st.bavail;
      return { ok: true, total, free, used: total - free };
    } catch (err) {
      return { ok: false, message: err && err.message ? err.message : '无法读取磁盘信息' };
    }
  });

  ipcMain.handle('rules:list', () => {
    const groups = allRuleGroups();
    return {
      groups: rulesSummary(groups),
      agentCount: groups.length
    };
  });

  ipcMain.handle('drives:list', () => listFixedDrives());

  ipcMain.handle('scan:start', async (_event, options) => {
    if (scanning) return { ok: false, message: '扫描正在进行中' };
    const opts = options && typeof options === 'object' ? options : {};
    const drives = Array.isArray(opts.drives)
      ? [...new Set(opts.drives.map((item) => String(item).toUpperCase()).filter((item) => /^[A-Z]:$/.test(item)))]
      : [];
    const deep = !!opts.deep;
    scanning = true;
    scanToken = { cancelled: false };
    const win = mainWindow;
    try {
      const result = await scanAll({
        cancelToken: scanToken,
        drives,
        deep,
        onProgress: (p) => {
          if (win && !win.isDestroyed()) win.webContents.send('scan:progress', p);
        }
      });
      if (result.cancelled) {
        if (win && !win.isDestroyed()) win.webContents.send('scan:cancelled');
        return { ok: false, cancelled: true };
      }
      const running = await detectRunningApps(result.groups);
      const runningKeys = [];
      for (const group of result.groups) {
        for (const cat of group.categories) {
          const proc = runningProcessForCategory(group, cat, running);
          if (proc) runningKeys.push({ key: cat.key, process: proc });
        }
      }

      lastScan = result;
      const payload = publicResult(result, runningKeys);
      if (win && !win.isDestroyed()) win.webContents.send('scan:done', payload);
      return { ok: true, result: payload };
    } catch (err) {
      if (win && !win.isDestroyed()) {
        win.webContents.send('scan:error', { message: err && err.message ? err.message : '扫描失败' });
      }
      return { ok: false, message: err && err.message ? err.message : '扫描失败' };
    } finally {
      scanning = false;
      scanToken = null;
    }
  });

  ipcMain.handle('scan:cancel', () => {
    if (scanToken) scanToken.cancelled = true;
    return { ok: true };
  });

  ipcMain.handle('clean:run', async (_event, payload) => {
    if (!lastScan) return { ok: false, message: '扫描结果已失效，请重新扫描' };
    const keys = Array.isArray(payload) ? payload : payload && payload.keys;
    const includeRunning = !!(payload && !Array.isArray(payload) && payload.includeRunning);
    if (!Array.isArray(keys) || keys.length === 0) return { ok: false, message: '请先选择要清理的项目' };

    const sizes = new Map();
    const files = new Map();
    const categoryMap = new Map();
    for (const group of lastScan.groups) {
      for (const cat of group.categories) {
        sizes.set(cat.key, cat.size);
        files.set(cat.key, cat.files);
        categoryMap.set(cat.key, { group, cat });
      }
    }

    const validKeys = [...new Set(keys.filter((k) => typeof k === 'string' && lastScan.itemsByKey[k]))];
    if (!validKeys.length) return { ok: false, message: '没有可清理的项目' };

    const running = await detectRunningApps(lastScan.groups);

    let freed = 0;
    let deletedFiles = 0;
    let cleanedKeys = 0;
    let blockedItems = 0;
    const failures = [];
    const skippedRunning = [];
    const targetPaths = lastScan.targetPaths || [];

    for (const key of validKeys) {
      const entry = categoryMap.get(key);
      if (!entry) continue;
      const runningProcess = runningProcessForCategory(entry.group, entry.cat, running);
      if (runningProcess && !includeRunning) {
        skippedRunning.push({ key, process: runningProcess });
        continue;
      }

      const items = dedupeNested(lastScan.itemsByKey[key]);
      const checked = filterAllowedPaths(items, targetPaths);
      blockedItems += checked.blocked.length;
      if (!checked.allowed.length) continue;

      const outcome = await recycleMany(checked.allowed);
      if (outcome.failedCount === 0) {
        cleanedKeys += 1;
        freed += sizes.get(key) || 0;
        deletedFiles += files.get(key) || 0;
      } else {
        failures.push(...outcome.failures);
      }
    }

    lastScan = null;
    return {
      ok: true,
      freed,
      deletedFiles,
      cleanedKeys,
      blockedItems,
      failureCount: failures.length,
      failures: failures.slice(0, 20),
      skippedRunning
    };
  });

  ipcMain.handle('app:relaunchAdmin', async () => {
    const exe = process.execPath;
    const args = app.isPackaged ? [] : [path.resolve(__dirname)];
    const argList = args.length ? `-ArgumentList ${psQuote(args[0])}` : '';
    const script = `Start-Process -FilePath ${psQuote(exe)} ${argList} -Verb RunAs`;
    const res = await runPowerShellScript(script, 30000);
    if (res.code === 0 && !/error/i.test(res.stderr)) {
      setTimeout(() => app.quit(), 200);
      return { ok: true };
    }
    return { ok: false, message: res.stderr.trim() || '提权被取消或失败' };
  });

  ipcMain.handle('win:minimize', () => {
    if (mainWindow) mainWindow.minimize();
  });
  ipcMain.handle('win:toggle-maximize', () => {
    if (!mainWindow) return { maximized: false };
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
    return { maximized: mainWindow.isMaximized() };
  });
  ipcMain.handle('win:close', () => {
    if (mainWindow) mainWindow.close();
  });
  ipcMain.handle('win:is-maximized', () => ({
    maximized: mainWindow ? mainWindow.isMaximized() : false
  }));
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  adminFlag = await isAdmin();
  registerIpc();
  createWindow();

  nativeTheme.on('updated', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#1c1c1e' : '#f2f2f7');
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
