'use strict';

const fs = require('fs');
const path = require('path');
const { DISCOVERY, expandPath } = require('./rules');

function normName(name) {
  return String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

const KEYWORDS = DISCOVERY.keywords
  .map((kw) => ({ raw: kw, norm: normName(kw) }))
  .sort((a, b) => b.norm.length - a.norm.length);
const CACHE_DIRS = new Set([...DISCOVERY.cacheDirs].map(normName));
const SKIP_TRAVERSAL = new Set([...DISCOVERY.skipTraversal].map(normName));

function matchApp(name, options = {}) {
  const raw = String(name);
  if (DISCOVERY.skipPatterns.some((re) => re.test(raw))) return null;
  const norm = normName(raw);
  if (!norm) return null;
  // AppData 启发式跳过已由固定规则覆盖的客户端；整盘扫描需要识别便携安装，因此不跳过
  if (!options.allowExplicit && DISCOVERY.skipApps.has(norm)) return null;
  for (const kw of KEYWORDS) {
    if (DISCOVERY.exactKeywords.has(kw.raw)) {
      if (norm === kw.norm) return kw.raw;
    } else if (norm.includes(kw.norm)) {
      return kw.raw;
    }
  }
  return null;
}

function isDirectory(target) {
  try {
    return fs.statSync(target).isDirectory();
  } catch {
    return false;
  }
}

/**
 * 在工具根目录下查找缓存目录。
 * 全局白名单只收“名字本身就是缓存”的目录；extraNames / extraPrefixes 仅对该工具生效。
 * 命中即停，最多下钻 DISCOVERY.maxDepth 层。
 */
function collectCacheDirs(appDir, extraNames = [], extraPrefixes = []) {
  const found = [];
  const allowedNames = new Set([...CACHE_DIRS, ...extraNames.map(normName)]);
  const prefixes = extraPrefixes.map((item) => String(item).toLowerCase());
  const queue = [{ dir: appDir, depth: 0 }];
  let visited = 0;

  while (queue.length) {
    if (visited >= DISCOVERY.maxDirsPerApp) break;
    const current = queue.shift();
    visited += 1;
    let entries;
    try {
      entries = fs.readdirSync(current.dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
      const full = path.join(current.dir, entry.name);
      const norm = normName(entry.name);
      const lower = entry.name.toLowerCase();
      const matched = allowedNames.has(norm) || prefixes.some((prefix) => lower.startsWith(prefix));
      if (matched) {
        if (norm === 'serviceworker') {
          for (const sub of DISCOVERY.serviceWorkerSubdirs) {
            const subFull = path.join(full, sub);
            if (isDirectory(subFull)) found.push(subFull);
          }
        } else {
          found.push(full);
        }
        continue;
      }
      if (current.depth + 1 <= DISCOVERY.maxDepth && !SKIP_TRAVERSAL.has(norm)) {
        queue.push({ dir: full, depth: current.depth + 1 });
      }
    }
  }
  return found;
}

function mergeApp(apps, key, display, caches) {
  const existing = apps.get(key) || { key, display, paths: new Set() };
  for (const item of caches) existing.paths.add(item);
  apps.set(key, existing);
}

/**
 * 按目录名识别 AI 客户端，只收集 Electron / WebView / CLI 缓存目录。
 * 纯静态名称与固定缓存目录名单匹配，不读取文件内容。
 */
function discoverDynamicGroups() {
  const apps = new Map();

  // 1) 固定工具清单（参考 LightC 的多候选根目录 + 每工具附加项模型）
  for (const spec of DISCOVERY.toolSpecs || []) {
    if (!spec || !spec.key) continue;
    for (const rootToken of spec.roots || []) {
      const root = expandPath(rootToken);
      if (!isDirectory(root)) continue;
      const caches = collectCacheDirs(root, spec.extraNames || [], spec.extraPrefixes || []);
      if (caches.length) {
        mergeApp(apps, spec.key, spec.name || DISCOVERY.displayNames[spec.key] || spec.key, caches);
      }
    }
  }

  // 2) AppData 目录名启发式：兜底识别未列入清单的新客户端
  for (const rootToken of DISCOVERY.roots) {
    const root = expandPath(rootToken);
    let entries;
    try {
      entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
      const key = matchApp(entry.name);
      if (!key) continue;
      const caches = collectCacheDirs(path.join(root, entry.name));
      if (!caches.length) continue;
      mergeApp(apps, key, DISCOVERY.displayNames[key] || entry.name, caches);
    }
  }

  if (!apps.size) return [];

  const categories = [...apps.values()]
    .map((app) => ({
      id: `app-${app.key}`,
      appKey: app.key,
      label: `${app.display} 缓存`,
      risk: 'safe',
      note: '缓存与日志目录，删除后自动重建',
      defaultSelected: true,
      paths: [...app.paths]
    }))
    .sort((a, b) => a.label.localeCompare(b.label, 'zh-CN'));

  return [
    {
      id: 'discovered',
      name: 'AI 客户端缓存（自动发现）',
      publisher: '按目录名识别',
      mark: 'Ai',
      color: '#34D399',
      dynamic: true,
      categories
    }
  ];
}

module.exports = {
  discoverDynamicGroups,
  matchApp,
  collectCacheDirs,
  normName,
  SKIP_TRAVERSAL
};
