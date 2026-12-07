'use strict';

const { execFile } = require('child_process');

/** 明确的应用进程匹配规则，避免“code”误匹配到其他程序 */
const GROUP_MATCHERS = {
  trae: (n) => n.startsWith('trae'),
  codex: (n) => n === 'codex' || n.startsWith('codex '),
  codexdesktop: (n) => n === 'codex' || n.startsWith('codex '),
  workbuddy: (n) => n.startsWith('workbuddy'),
  dsh: (n) => n.startsWith('dsh') || n.startsWith('deepseek'),
  cursor: (n) => n.startsWith('cursor'),
  windsurf: (n) => n.startsWith('windsurf'),
  claude: (n) => n.startsWith('claude'),
  vscode: (n) => n === 'code' || n.startsWith('code '),
  lmstudio: (n) => n === 'lmstudio' || n === 'lm studio',
  gemini: (n) => n.startsWith('gemini'),
  qwen: (n) => n.startsWith('qwen'),
  kimi: (n) => n.startsWith('kimi'),
  continue: (n) => n.startsWith('continue'),
  lingma: (n) => n.includes('lingma') || n.includes('通义')
};

function normalizeProcessName(name) {
  return String(name)
    .replace(/\.exe$/i, '')
    .trim()
    .toLowerCase();
}

function looseName(name) {
  return normalizeProcessName(name).replace(/[^a-z0-9]/g, '');
}

function listProcessNames() {
  return new Promise((resolve) => {
    execFile(
      'tasklist.exe',
      ['/FO', 'CSV', '/NH'],
      { windowsHide: true, timeout: 15000, maxBuffer: 8 * 1024 * 1024 },
      (error, stdout) => {
        if (error) return resolve([]);
        const names = new Set();
        for (const line of String(stdout).split(/\r?\n/)) {
          const match = /^"([^"]+)"/.exec(line.trim());
          if (match) names.add(normalizeProcessName(match[1]));
        }
        resolve([...names]);
      }
    );
  });
}

/**
 * 检测哪些分组 / 自动发现客户端正在运行。
 * 返回 { groupId: processName }，自动发现客户端使用键 `discovered:<categoryId>`。
 */
async function detectRunningApps(groups = []) {
  const processes = await listProcessNames();
  const running = {};

  for (const [groupId, matcher] of Object.entries(GROUP_MATCHERS)) {
    const hit = processes.find((name) => matcher(name));
    if (hit) running[groupId] = hit;
  }

  const seenApps = new Set();
  for (const group of groups) {
    for (const cat of group.categories || []) {
      if (!cat.appKey) continue;
      const appKey = looseName(cat.appKey);
      if (appKey.length < 4 || seenApps.has(appKey)) continue;
      seenApps.add(appKey);
      const hit = processes.find((name) => {
        const raw = normalizeProcessName(name);
        const p = looseName(name);
        if (!p) return false;
        // 后台服务、沙箱、更新器等不算“应用正在使用缓存”
        if (/service|sandbox|helper|crashpad|updater|installer/.test(p)) return false;
        if (p === appKey) return true;
        if (appKey === 'codexplusplus' && /codex\+\+/.test(raw)) return true;
        return appKey.length >= 5 && p.startsWith(appKey);
      });
      if (hit) running[`app:${appKey}`] = hit;
    }
  }

  return running;
}

function runningProcessForCategory(group, category, running) {
  if (!running) return null;
  if (category && category.appKey) {
    return running[`app:${looseName(category.appKey)}`] || null;
  }
  if (group.id === 'discovered') return running[`discovered:${category.id}`] || null;
  return running[group.id] || null;
}

module.exports = { detectRunningApps, runningProcessForCategory, normalizeProcessName };
