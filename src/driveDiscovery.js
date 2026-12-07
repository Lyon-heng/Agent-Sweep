'use strict';

const fs = require('fs');
const path = require('path');
const { DISCOVERY } = require('./rules');
const { matchApp, collectCacheDirs, normName, SKIP_TRAVERSAL } = require('./discover');

/** 整盘遍历时跳过的系统目录（用户级缓存已由固定规则覆盖） */
const SYSTEM_SKIP = new Set([
  'recyclebin',
  'systemvolumeinformation',
  'windows',
  'programfiles',
  'programfilesx86',
  'programdata',
  'recovery',
  'windowsbt',
  'windowsws',
  'perflogs',
  'msocache',
  'configmsi',
  'boot',
  'efi',
  'users',
  'documentsandsettings',
  'system32',
  'drivers',
  'temp',
  'tmp'
]);

const MODEL_ENV_SPECS = [
  {
    key: 'huggingface',
    name: 'HuggingFace 模型',
    envs: ['HF_HOME', 'HUGGINGFACE_HUB_CACHE', 'TRANSFORMERS_CACHE'],
    subdirs: ['hub']
  },
  { key: 'ollama', name: 'Ollama 模型', envs: ['OLLAMA_MODELS'], subdirs: [] },
  { key: 'torch', name: 'PyTorch 模型', envs: ['TORCH_HOME'], subdirs: ['hub'] },
  { key: 'modelscope', name: 'ModelScope 模型', envs: ['MODELSCOPE_CACHE'], subdirs: [] }
];

function isDirectory(target) {
  try {
    return fs.statSync(target).isDirectory();
  } catch {
    return false;
  }
}

function driveLetterOf(target) {
  const root = path.parse(target).root;
  return root ? root.slice(0, 2).toUpperCase() : '';
}

function collectModelCaches(letters, models) {
  for (const spec of MODEL_ENV_SPECS) {
    for (const envName of spec.envs) {
      const raw = process.env[envName];
      if (!raw || !isDirectory(raw)) continue;
      const resolved = path.resolve(raw);
      const letter = driveLetterOf(resolved);
      if (!letters.includes(letter)) continue;

      let targetDir = resolved;
      for (const sub of spec.subdirs) {
        const subFull = path.join(resolved, sub);
        if (isDirectory(subFull)) {
          targetDir = subFull;
          break;
        }
      }

      const key = `${spec.key}|${letter}`;
      const entry = models.get(key) || {
        key,
        letter,
        name: spec.name,
        paths: new Set()
      };
      entry.paths.add(targetDir);
      models.set(key, entry);
    }
  }
}

/**
 * 扫描所选磁盘上便携安装 / 自定义路径的 AI 客户端缓存。
 * 只做有界目录遍历（默认 3 层、每盘 1.2 万目录；深度模式 5 层、6 万目录），
 * 命中工具目录后只取白名单缓存子目录，不读取文件内容。
 */
function discoverDriveGroups(drives, options = {}) {
  const letters = [...new Set(
    (Array.isArray(drives) ? drives : [])
      .map((item) => String(item).toUpperCase().replace(/[^A-Z:]/g, ''))
      .filter((item) => /^[A-Z]:$/.test(item))
  )];
  if (!letters.length) return [];

  const deep = !!options.deep;
  const maxDepth = deep ? 5 : 3;
  const budget = deep ? 60000 : 12000;
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;

  const apps = new Map();
  const models = new Map();
  const truncated = new Set();

  for (const letter of letters) {
    const root = `${letter}\\`;
    if (!isDirectory(root)) continue;

    const queue = [{ dir: root, depth: 0 }];
    let visited = 0;
    if (onProgress) onProgress({ letter, visited, budget });

    while (queue.length && visited < budget) {
      const current = queue.shift();
      visited += 1;
      if (onProgress && visited % 400 === 0) onProgress({ letter, visited, budget });

      let entries;
      try {
        entries = fs.readdirSync(current.dir, { withFileTypes: true });
      } catch {
        continue;
      }

      for (const entry of entries) {
        if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
        const norm = normName(entry.name);
        if (SYSTEM_SKIP.has(norm)) continue;
        const full = path.join(current.dir, entry.name);

        const appKey = matchApp(entry.name, { allowExplicit: true });
        if (appKey) {
          const caches = collectCacheDirs(full);
          if (caches.length) {
            const key = `${appKey}|${letter}`;
            const app = apps.get(key) || {
              key,
              appKey,
              letter,
              display: DISCOVERY.displayNames[appKey] || entry.name,
              paths: new Set()
            };
            for (const item of caches) app.paths.add(item);
            apps.set(key, app);
          }
          continue; // 命中工具目录后不再向下遍历，避免重复统计
        }

        if (current.depth + 1 <= maxDepth && !SKIP_TRAVERSAL.has(norm)) {
          queue.push({ dir: full, depth: current.depth + 1 });
        }
      }
    }

    if (onProgress) onProgress({ letter, visited, budget, done: true });
    if (queue.length && visited >= budget) truncated.add(letter);
  }

  collectModelCaches(letters, models);

  if (!apps.size && !models.size) return [];

  const categories = [];

  for (const app of apps.values()) {
    const tag = app.letter.charAt(0).toLowerCase();
    categories.push({
      id: `app-${tag}-${app.key.split('|')[0]}`,
      appKey: app.key.split('|')[0],
      label: `${app.display}（${app.letter}）缓存`,
      risk: 'safe',
      note: '便携安装或自定义路径的 AI 客户端缓存，删除后自动重建',
      defaultSelected: true,
      paths: [...app.paths]
    });
  }

  for (const model of models.values()) {
    const letter = model.letter;
    const tag = letter.charAt(0).toLowerCase();
    categories.push({
      id: `model-${tag}-${model.key.split('|')[0]}`,
      label: `${model.name}（${letter}）`,
      risk: 'caution',
      note: '模型权重或下载缓存，删除后需要重新下载',
      defaultSelected: false,
      paths: [...model.paths]
    });
  }

  categories.sort((a, b) => a.label.localeCompare(b.label, 'zh-CN'));

  return [
    {
      id: 'drives',
      name: '其他磁盘缓存',
      publisher: truncated.size
        ? `按所选磁盘扫描 · ${[...truncated].join('、')} 未扫描完整，可开启深度扫描`
        : '按所选磁盘扫描',
      mark: 'Dr',
      color: '#F472B6',
      dynamic: true,
      categories
    }
  ];
}

module.exports = { discoverDriveGroups };
