'use strict';

const fs = require('fs');
const path = require('path');
const { AGENTS, DEV_CACHES, expandPath } = require('./rules');
const { discoverDynamicGroups } = require('./discover');
const { discoverDriveGroups } = require('./driveDiscovery');

const fsp = fs.promises;

class ScanCancelled extends Error {}

function buildTargets(groups = [...AGENTS, ...DEV_CACHES]) {
  const raw = [];
  for (const group of groups) {
    for (const cat of group.categories) {
      const sources = cat.dir ? [cat.dir] : cat.paths || [];
      for (const src of sources) {
        raw.push({
          key: `${group.id}:${cat.id}`,
          groupId: group.id,
          categoryId: cat.id,
          dirPath: path.resolve(expandPath(src)),
          displayPath: src,
          childrenOnly: !!cat.childrenOnly,
          minAgeDays: cat.minAgeDays || 0
        });
      }
    }
  }

  // 去掉重复路径，以及已被父级目标覆盖的嵌套路径，避免重复计算
  const sorted = raw.slice().sort((a, b) => a.dirPath.length - b.dirPath.length);
  const kept = [];
  for (const t of sorted) {
    const lower = t.dirPath.toLowerCase();
    const covered = kept.some(
      (k) => lower === k.dirPath.toLowerCase() || lower.startsWith(k.dirPath.toLowerCase() + '\\')
    );
    if (!covered) kept.push(t);
  }
  return kept;
}

async function entrySize(fullPath, ctx, agg) {
  let stat;
  try {
    stat = await fsp.lstat(fullPath);
  } catch {
    agg.errors++;
    return;
  }
  if (stat.isSymbolicLink()) return;

  if (stat.isFile()) {
    agg.size += stat.size;
    agg.files += 1;
    if (stat.mtimeMs > agg.mtime) agg.mtime = stat.mtimeMs;
    return;
  }

  if (!stat.isDirectory()) return;

  const stack = [fullPath];
  while (stack.length) {
    if (ctx.cancelled) throw new ScanCancelled('cancelled');
    const dir = stack.pop();
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      agg.errors++;
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile()) {
        try {
          const st = await fsp.stat(full);
          agg.size += st.size;
          agg.files += 1;
          if (st.mtimeMs > agg.mtime) agg.mtime = st.mtimeMs;
        } catch {
          agg.errors++;
        }
      }
    }
  }
}

async function scanTarget(target, ctx) {
  const agg = { size: 0, files: 0, mtime: 0, errors: 0, items: [] };
  let stat;
  try {
    stat = await fsp.lstat(target.dirPath);
  } catch {
    return agg; // 路径不存在
  }

  if (target.childrenOnly && stat.isDirectory()) {
    const cutoff = Date.now() - target.minAgeDays * 24 * 60 * 60 * 1000;
    let entries;
    try {
      entries = await fsp.readdir(target.dirPath, { withFileTypes: true });
    } catch {
      agg.errors++;
      return agg;
    }
    for (const entry of entries) {
      if (ctx.cancelled) throw new ScanCancelled('cancelled');
      if (entry.isSymbolicLink()) continue;
      const full = path.join(target.dirPath, entry.name);
      let st;
      try {
        st = await fsp.lstat(full);
      } catch {
        agg.errors++;
        continue;
      }
      if (st.mtimeMs > cutoff) continue;
      const before = { size: agg.size, files: agg.files };
      await entrySize(full, ctx, agg);
      if (agg.size > before.size || agg.files > before.files) {
        agg.items.push(full);
      }
    }
    return agg;
  }

  if (stat.isDirectory() || stat.isFile()) {
    await entrySize(target.dirPath, ctx, agg);
    if (agg.size > 0 || agg.files > 0) agg.items.push(target.dirPath);
  }
  return agg;
}

/**
 * 扫描全部规则目标。
 * @param {{onProgress?: (p:object)=>void, cancelToken?: {cancelled:boolean}}} options
 */
async function scanAll(options = {}) {
  if (options.cancelToken) options.cancelToken.cancelled = false;

  let dynamicGroups = [];
  try {
    dynamicGroups = discoverDynamicGroups();
  } catch {
    dynamicGroups = [];
  }

  let driveGroups = [];
  try {
    driveGroups = discoverDriveGroups(options.drives || [], {
      deep: !!options.deep,
      onProgress: (info) => {
        if (!options.onProgress) return;
        options.onProgress({
          done: 0,
          total: 0,
          phase: 'discover',
          current: info.done
            ? `已完成 ${info.letter} 盘检查（共 ${info.visited} 个目录）`
            : `正在扫描 ${info.letter} 盘（已检查 ${info.visited} 个目录）`
        });
      }
    });
  } catch {
    driveGroups = [];
  }

  const allGroups = [...AGENTS, ...DEV_CACHES, ...dynamicGroups, ...driveGroups];

  const targets = buildTargets(allGroups);
  const total = targets.length;
  const startedAt = Date.now();

  // groupId -> { categories: Map<catId, agg> }
  const groups = new Map();
  for (const group of allGroups) {
    groups.set(group.id, { meta: group, categories: new Map() });
  }

  let done = 0;
  let cursor = 0;
  const concurrency = 4;

  const token = options.cancelToken;
  const checkCancel = () => {
    if (token && token.cancelled) throw new ScanCancelled('cancelled');
  };

  const worker = async () => {
    while (cursor < targets.length) {
      checkCancel();
      const target = targets[cursor++];
      let agg;
      try {
        agg = await scanTarget(target, {
          get cancelled() {
            return !!(token && token.cancelled);
          }
        });
      } catch (err) {
        if (err instanceof ScanCancelled) throw err;
        agg = { size: 0, files: 0, mtime: 0, errors: 1, items: [] };
      }
      const group = groups.get(target.groupId);
      if (!group.categories.has(target.categoryId)) {
        group.categories.set(target.categoryId, {
          size: 0,
          files: 0,
          mtime: 0,
          errors: 0,
          items: []
        });
      }
      const bucket = group.categories.get(target.categoryId);
      bucket.size += agg.size;
      bucket.files += agg.files;
      bucket.errors += agg.errors;
      bucket.mtime = Math.max(bucket.mtime, agg.mtime);
      bucket.items.push(...agg.items);

      done += 1;
      if (options.onProgress) {
        options.onProgress({
          done,
          total,
          current: target.displayPath,
          groupId: target.groupId
        });
      }
    }
  };

  try {
    await Promise.all(Array.from({ length: concurrency }, worker));
  } catch (err) {
    if (err instanceof ScanCancelled) return { cancelled: true };
    throw err;
  }

  const resultGroups = [];
  const itemsByKey = {};
  const totals = { size: 0, files: 0, safe: 0, caution: 0, data: 0, errors: 0 };

  for (const group of allGroups) {
    const entry = groups.get(group.id);
    const categories = [];
    let groupSize = 0;
    let groupFiles = 0;

    for (const cat of group.categories) {
      const agg = entry.categories.get(cat.id) || { size: 0, files: 0, mtime: 0, errors: 0, items: [] };
      if (agg.size === 0 && agg.files === 0) continue;
      const key = `${group.id}:${cat.id}`;
      const category = {
        id: cat.id,
        key,
        label: cat.label,
        risk: cat.risk,
        note: cat.note || '',
        defaultSelected: cat.defaultSelected !== false,
        size: agg.size,
        files: agg.files,
        mtime: agg.mtime,
        errors: agg.errors
      };
      categories.push(category);
      itemsByKey[key] = agg.items;
      groupSize += agg.size;
      groupFiles += agg.files;
      totals.size += agg.size;
      totals.files += agg.files;
      totals[cat.risk] = (totals[cat.risk] || 0) + agg.size;
      totals.errors += agg.errors;
    }

    if (categories.length) {
      resultGroups.push({
        id: group.id,
        name: group.name,
        publisher: group.publisher,
        mark: group.mark,
        color: group.color,
        size: groupSize,
        files: groupFiles,
        categories: categories.sort((a, b) => b.size - a.size)
      });
    }
  }

  resultGroups.sort((a, b) => b.size - a.size);

  return {
    cancelled: false,
    startedAt,
    finishedAt: Date.now(),
    durationMs: Date.now() - startedAt,
    groups: resultGroups,
    totals,
    itemsByKey,
    targetPaths: targets.map((t) => t.dirPath),
    scannedTargets: total,
    accessible: totals.errors === 0
  };
}

module.exports = { scanAll, buildTargets, ScanCancelled };
