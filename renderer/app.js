'use strict';

/* ---------- helpers ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const RISK_LABEL = { safe: '可安全清理', caution: '需谨慎', data: '用户数据' };
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const state = {
  info: null,
  rules: null,
  scan: null,
  scanning: false,
  selected: new Set(),
  query: '',
  risk: 'all',
  history: loadHistory(),
  runningKeys: new Map(),
  drives: [],
  selectedDrives: new Set(),
  deepScan: false,
  scopeTimer: null,
  lastFocus: null,
  view: 'scan'
};

function loadHistory() {
  try {
    const raw = localStorage.getItem('agentsweep.history');
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.slice(0, 30) : [];
  } catch {
    return [];
  }
}

function saveHistory() {
  try {
    localStorage.setItem('agentsweep.history', JSON.stringify(state.history.slice(0, 30)));
  } catch {
    /* 存储不可用时静默忽略 */
  }
}

function sizeParts(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return { value: String(Math.round(n)), unit: 'B' };
  if (n < 1024 * 1024) return { value: (n / 1024).toFixed(n < 10 * 1024 ? 1 : 0), unit: 'KB' };
  if (n < 1024 * 1024 * 1024) return { value: (n / (1024 * 1024)).toFixed(1), unit: 'MB' };
  return { value: (n / (1024 * 1024 * 1024)).toFixed(2), unit: 'GB' };
}

function formatSize(bytes) {
  const { value, unit } = sizeParts(bytes);
  return `${value} ${unit}`;
}

function formatCount(n) {
  return new Intl.NumberFormat('zh-CN').format(Math.round(Number(n) || 0));
}

function formatTime(ts) {
  const d = new Date(ts || Date.now());
  const p = (v) => String(v).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function formatDateTime(ts) {
  const d = new Date(ts);
  const p = (v) => String(v).padStart(2, '0');
  return `${d.getMonth() + 1}月${d.getDate()}日 ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function animateNumber(el, to, formatter) {
  const from = Number(el.dataset.value || 0);
  el.dataset.value = String(to);
  if (reducedMotion || !Number.isFinite(from) || from === to) {
    el.textContent = formatter(to);
    return;
  }
  const start = performance.now();
  const duration = 560;
  const step = (now) => {
    const p = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = formatter(from + (to - from) * eased);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function iconCheck() {
  return '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.4 6.2l2.3 2.3 4.9-5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>';
}

/* ---------- view switching ---------- */
const VIEW_TITLES = { scan: '清理', rules: '规则', history: '记录' };

function switchView(name) {
  state.view = name;
  $('#windowTitle').textContent = VIEW_TITLES[name] || 'AgentSweep';
  $$('.nav-item').forEach((btn) => btn.classList.toggle('is-active', btn.dataset.view === name));
  $$('.view').forEach((view) => {
    view.hidden = view.id !== `view-${name}`;
  });
  $('#main').scrollTop = 0;
  updateSelectionBar();
  if (name === 'history') renderHistory();
}

/* ---------- scanning ---------- */
function setStatus(text, kind) {
  $('#statusText').textContent = text;
  const dot = $('#statusDot');
  dot.className = 'status-dot' + (kind ? ` is-${kind}` : '');
}

function showSkeletons() {
  const host = $('#groups');
  host.innerHTML = '';
  for (let i = 0; i < 3; i += 1) {
    const el = document.createElement('div');
    el.className = 'skeleton';
    el.style.opacity = String(0.9 - i * 0.18);
    el.innerHTML = `
      <div class="skeleton__row skeleton__row--title"></div>
      <div class="skeleton__row skeleton__row--sub"></div>
      <div class="skeleton__row skeleton__row--line" style="margin-top:18px"></div>`;
    host.appendChild(el);
  }
}

async function startScan() {
  if (state.scanning) return;
  state.scanning = true;
  state.selected.clear();
  updateSelectionBar();
  $('#emptyState').hidden = true;
  $('#progressCard').hidden = false;
  $('#progressFill').style.width = '0%';
  $('#progressCount').textContent = '0 / 0';
  $('#progressCurrent').textContent = '正在准备规则目标';
  showSkeletons();
  setStatus('正在扫描，统计目录体积…', 'busy');
  $('#statusTargets').textContent = '扫描中';
  $('#btnScan').disabled = true;
  $('#btnScanEmpty').disabled = true;

  try {
    const res = await window.api.scan({
      drives: [...state.selectedDrives],
      deep: state.deepScan
    });
    if (res && res.ok === false && !res.cancelled) {
      throw new Error(res.message || '扫描失败');
    }
  } catch (err) {
    setStatus('扫描失败', 'warn');
    $('#progressCard').hidden = true;
    toast('error', '扫描失败', err && err.message ? err.message : '请重试');
  } finally {
    state.scanning = false;
    $('#btnScan').disabled = false;
    $('#btnScanEmpty').disabled = false;
  }
}

function onScanProgress(p) {
  if (!p) return;
  if (p.phase === 'discover') {
    $('#progressCard').hidden = false;
    $('#progressFill').style.width = '0%';
    $('#progressCount').textContent = '准备中';
    $('#progressCurrent').textContent = p.current || '正在扫描磁盘目录…';
    $('#statusTargets').textContent = p.current || '正在扫描磁盘目录…';
    return;
  }
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
  $('#progressFill').style.width = `${pct}%`;
  $('#progressCount').textContent = `${p.done} / ${p.total}`;
  $('#progressCurrent').textContent = p.current || '';
  $('#statusTargets').textContent = `已扫描 ${p.done}/${p.total} 个目标`;
}

function onScanDone(payload) {
  state.scanning = false;
  state.scan = payload;
  $('#progressCard').hidden = true;
  $('#btnScan').disabled = false;
  $('#btnScanEmpty').disabled = false;

  const totals = payload.totals || { size: 0, files: 0, safe: 0, caution: 0, data: 0, errors: 0 };
  state.runningKeys = new Map((payload.runningKeys || []).map((item) => [item.key, item.process]));
  state.selected.clear();
  for (const group of payload.groups || []) {
    for (const cat of group.categories) {
      if (cat.defaultSelected && !state.runningKeys.has(cat.key)) state.selected.add(cat.key);
    }
  }

  renderScan();
  updateSelectionBar();
  refreshDisk();

  const groups = (payload.groups || []).length;
  if (groups === 0) {
    setStatus('未发现可清理的缓存', 'ok');
    toast('ok', '本机很干净', '未检测到 AI Agent 缓存目录。');
  } else {
    setStatus(`扫描完成 · 用时 ${(payload.durationMs / 1000).toFixed(1)} 秒`, 'ok');
    $('#statusTargets').textContent = `发现 ${groups} 个工具 · ${formatSize(totals.size)}`;
  }
}

function onScanError(err) {
  state.scanning = false;
  $('#progressCard').hidden = true;
  $('#btnScan').disabled = false;
  setStatus('扫描失败', 'warn');
  toast('error', '扫描失败', err && err.message ? err.message : '未知错误');
}

/* ---------- rendering ---------- */
function renderHero(totals, payload) {
  const total = totals.size || 0;
  const parts = sizeParts(total);
  $('#totalValue').innerHTML = `${parts.value}<small>${parts.unit}</small>`;
  animateNumber($('#statFiles'), totals.files || 0, (v) => formatCount(v));
  animateNumber($('#statTools'), (payload.groups || []).length, (v) => String(Math.round(v)));
  $('#statErrors').textContent = formatCount(totals.errors || 0);

  if ((payload.groups || []).length === 0) {
    $('#heroTitle').textContent = '本机没有可清理的缓存';
    $('#heroSub').textContent = '已检查全部规则目录，未发现 AI Agent 缓存或临时文件。';
  } else {
    $('#heroTitle').textContent = `发现 ${payload.groups.length} 处可清理缓存`;
    $('#heroSub').textContent = `扫描 ${payload.scannedTargets} 个规则目录，用时 ${(payload.durationMs / 1000).toFixed(1)} 秒；默认已勾选可安全清理项。`;
  }
  $('#scanLabel').textContent = '最近一次扫描';
  $('#scanTime').textContent = formatTime(payload.finishedAt);

  renderCapacity(totals);
}

function renderCapacity(totals) {
  const total = totals.size || 0;
  const segments = [
    { el: $('#segSafe'), value: totals.safe || 0 },
    { el: $('#segCaution'), value: totals.caution || 0 },
    { el: $('#segData'), value: totals.data || 0 }
  ];
  for (const seg of segments) {
    const pct = total > 0 ? (seg.value / total) * 100 : 0;
    seg.el.style.width = `${pct.toFixed(3)}%`;
  }
  $('#legendSafe').textContent = formatSize(totals.safe || 0);
  $('#legendCaution').textContent = formatSize(totals.caution || 0);
  $('#legendData').textContent = formatSize(totals.data || 0);
}

async function refreshDisk() {
  try {
    renderDisk(await window.api.diskInfo());
  } catch {
    $('#diskText').textContent = '无法读取 C 盘空间';
  }
}

function renderDisk(info) {
  if (!info || !info.ok || !info.total) {
    $('#diskText').textContent = '无法读取 C 盘空间';
    return;
  }
  const usedPct = (info.used / info.total) * 100;
  const fill = $('#diskFill');
  fill.style.width = `${Math.min(100, usedPct).toFixed(1)}%`;
  fill.classList.toggle('is-warn', usedPct >= 85 && usedPct < 93);
  fill.classList.toggle('is-danger', usedPct >= 93);
  $('#diskText').textContent = `已用 ${formatSize(info.used)} / ${formatSize(info.total)} · 剩余 ${formatSize(info.free)}`;
}

function loadDrivePrefs() {
  try {
    const raw = localStorage.getItem('agentsweep.drives');
    const parsed = raw ? JSON.parse(raw) : null;
    if (Array.isArray(parsed)) return parsed.map((item) => String(item).toUpperCase());
  } catch {
    /* 忽略损坏的本地配置 */
  }
  return null;
}

function saveDriveSelection() {
  try {
    localStorage.setItem('agentsweep.drives', JSON.stringify([...state.selectedDrives]));
  } catch {
    /* 忽略存储失败 */
  }
}

function scheduleScopeRescan() {
  if (state.scopeTimer) clearTimeout(state.scopeTimer);
  state.scopeTimer = setTimeout(() => {
    state.scopeTimer = null;
    startScan();
  }, 500);
}

function renderDriveChips() {
  const host = $('#driveChips');
  host.innerHTML = '';
  for (const drive of state.drives) {
    const system = drive.letter === 'C:';
    const active = system || state.selectedDrives.has(drive.letter);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `drive-chip${active ? ' is-active' : ''}${system ? ' is-system' : ''}`;
    btn.dataset.letter = drive.letter;
    const freeText = drive.total ? `${formatSize(drive.free)} 可用` : '';
    btn.title = drive.total
      ? `${drive.letter} 共 ${formatSize(drive.total)}，剩余 ${formatSize(drive.free)}`
      : drive.letter;
    btn.innerHTML = `<b>${drive.letter}</b><small>${system ? '系统盘' : freeText}</small>`;
    if (system) {
      btn.disabled = true;
    } else {
      btn.addEventListener('click', () => {
        if (state.selectedDrives.has(drive.letter)) state.selectedDrives.delete(drive.letter);
        else state.selectedDrives.add(drive.letter);
        saveDriveSelection();
        renderDriveChips();
        scheduleScopeRescan();
      });
    }
    host.appendChild(btn);
  }
}

async function initDrives() {
  try {
    state.drives = await window.api.drives();
  } catch {
    state.drives = [];
  }
  if (!state.drives.length) state.drives = [{ letter: 'C:', total: 0, free: 0 }];
  const saved = loadDrivePrefs();
  state.selectedDrives = new Set(saved || state.drives.map((drive) => drive.letter));
  state.selectedDrives.add('C:');
  state.deepScan = localStorage.getItem('agentsweep.deep') === '1';
  $('#deepScan').checked = state.deepScan;
  $('#deepScanLabel').hidden = state.drives.length <= 1;
  renderDriveChips();
}

function renderScan() {
  const payload = state.scan;
  const host = $('#groups');
  host.innerHTML = '';
  if (!payload) return;

  renderHero(payload.totals || {}, payload);

  const groups = payload.groups || [];
  $('#emptyState').hidden = groups.length !== 0;
  if (!groups.length) {
    updateCleanButtons();
    return;
  }

  groups.forEach((group, index) => {
    host.appendChild(buildGroup(group, index));
  });

  applyFilters();
  updateCleanButtons();
}

function buildGroup(group, index) {
  const card = document.createElement('article');
  card.className = 'agent';
  card.dataset.agentId = group.id;
  card.style.setProperty('--delay', `${Math.min(index * 45, 300)}ms`);

  const hasRunning = group.categories.some((cat) => state.runningKeys.has(cat.key));

  const head = document.createElement('header');
  head.className = 'agent__head';
  head.innerHTML = `
    <label class="check" title="全选 / 取消该工具">
      <input type="checkbox" data-group-check aria-label="全选 ${group.name} 的清理项" />
      <span class="check__box">${iconCheck()}</span>
    </label>
    <span class="agent__mark" style="--mark:${group.color}">${group.mark}</span>
    <div class="agent__meta">
      <div class="agent__name">${group.name}</div>
      <div class="agent__pub">${group.publisher} · ${group.categories.length} 个清理项${
        hasRunning ? ' · <span class="agent__run">部分缓存正在使用</span>' : ''
      }</div>
    </div>
    <div class="agent__size">${formatSize(group.size)}</div>`;
  card.appendChild(head);

  const list = document.createElement('ul');
  list.className = 'cats';

  for (const cat of group.categories) {
    const runningProc = state.runningKeys.get(cat.key);
    const li = document.createElement('li');
    li.className = 'cat' + (runningProc ? ' is-running' : '');
    li.dataset.key = cat.key;
    li.dataset.risk = cat.risk;
    li.dataset.search = `${group.name} ${group.publisher} ${cat.label} ${cat.note}`.toLowerCase();
    li.innerHTML = `
      <label class="check" ${runningProc ? 'title="应用正在运行，此项已自动跳过"' : ''}>
        <input type="checkbox" data-cat-check aria-label="选择 ${cat.label}" ${
          runningProc ? 'disabled' : ''
        } />
        <span class="check__box">${iconCheck()}</span>
      </label>
      <div class="cat__body">
        <div class="cat__title">
          <span>${cat.label}</span>
          <span class="risk risk--${cat.risk}">${RISK_LABEL[cat.risk] || cat.risk}</span>
          ${runningProc ? '<span class="risk risk--running">运行中 · 已跳过</span>' : ''}
        </div>
        <div class="cat__note">${cat.note}${runningProc ? ` · ${runningProc} 正在运行` : ''}</div>
      </div>
      <div class="cat__size">${formatSize(cat.size)}<span>${formatCount(cat.files)} 个文件</span></div>`;
    if (state.selected.has(cat.key)) {
      li.classList.add('is-selected');
      $('input[data-cat-check]', li).checked = true;
    }
    list.appendChild(li);
  }

  card.appendChild(list);
  syncGroupCheck(card, group);
  return card;
}

function syncGroupCheck(card, group) {
  const boxes = $$('input[data-cat-check]', card).filter((b) => !b.disabled);
  const checked = boxes.filter((b) => b.checked).length;
  const groupBox = $('input[data-group-check]', card);
  if (!groupBox) return;
  if (!boxes.length) {
    groupBox.checked = false;
    groupBox.indeterminate = false;
    groupBox.disabled = true;
    card.classList.toggle('has-selection', false);
    return;
  }
  groupBox.disabled = false;
  groupBox.checked = checked > 0 && checked === boxes.length;
  groupBox.indeterminate = checked > 0 && checked < boxes.length;
  card.classList.toggle('has-selection', checked > 0);
}

function findGroupByCard(card) {
  const id = card.dataset.agentId;
  return (state.scan.groups || []).find((g) => g.id === id);
}

function categorySize(key) {
  for (const group of (state.scan && state.scan.groups) || []) {
    for (const cat of group.categories) {
      if (cat.key === key) return cat;
    }
  }
  return null;
}

function updateSelectionBar() {
  let size = 0;
  let count = 0;
  const agents = new Set();
  for (const key of state.selected) {
    const cat = categorySize(key);
    if (!cat) continue;
    size += cat.size;
    count += 1;
    agents.add(key.split(':')[0]);
  }
  $('#selSize').textContent = formatSize(size);
  $('#selCount').textContent = count
    ? `已选 ${count} 项 · 来自 ${agents.size} 个来源`
    : '未选择项目';
  const bar = $('#selbar');
  const show = count > 0 && state.view === 'scan';
  bar.classList.toggle('is-visible', show);
  bar.setAttribute('aria-hidden', show ? 'false' : 'true');
  updateCleanButtons();
}

function updateCleanButtons() {
  const enabled = state.selected.size > 0 && !state.scanning;
  $('#btnClean').disabled = !enabled;
}

/* ---------- filters ---------- */
function applyFilters() {
  const q = state.query.trim().toLowerCase();
  const risk = state.risk;
  let visibleCards = 0;

  $$('.agent').forEach((card) => {
    let visible = 0;
    $$('.cat', card).forEach((row) => {
      const matchQuery = !q || row.dataset.search.includes(q);
      const matchRisk = risk === 'all' || row.dataset.risk === risk;
      const show = matchQuery && matchRisk;
      row.classList.toggle('is-hidden', !show);
      if (show) visible += 1;
    });
    card.hidden = visible === 0;
    if (visible > 0) visibleCards += 1;
  });

  const hasScan = !!(state.scan && (state.scan.groups || []).length);
  $('#filterEmpty').hidden = !(hasScan && !state.scanning && visibleCards === 0);
}

/* ---------- selection events ---------- */
function bindGroupEvents() {
  $('#groups').addEventListener('change', (event) => {
    const catBox = event.target.closest('input[data-cat-check]');
    if (catBox) {
      const row = catBox.closest('.cat');
      const key = row.dataset.key;
      if (catBox.checked) state.selected.add(key);
      else state.selected.delete(key);
      row.classList.toggle('is-selected', catBox.checked);
      const card = row.closest('.agent');
      syncGroupCheck(card, findGroupByCard(card));
      updateSelectionBar();
      return;
    }

    const groupBox = event.target.closest('input[data-group-check]');
    if (groupBox) {
      const card = groupBox.closest('.agent');
      const group = findGroupByCard(card);
      if (!group) return;
      $$('.cat', card).forEach((row) => {
        const box = $('input[data-cat-check]', row);
        if (box.disabled) return;
        box.checked = groupBox.checked;
        row.classList.toggle('is-selected', box.checked);
        const key = row.dataset.key;
        if (box.checked) state.selected.add(key);
        else state.selected.delete(key);
      });
      syncGroupCheck(card, group);
      updateSelectionBar();
    }
  });
}

/* ---------- modal ---------- */
function openConfirmModal() {
  if (!state.selected.size) return;
  const items = [];
  let totalSize = 0;
  let hasData = false;
  let agentCount = new Set();
  for (const key of state.selected) {
    const cat = categorySize(key);
    if (!cat) continue;
    items.push(cat);
    totalSize += cat.size;
    if (cat.risk === 'data') hasData = true;
    agentCount.add(key.split(':')[0]);
  }
  if (!items.length) return;

  items.sort((a, b) => b.size - a.size);

  $('#modalTitle').textContent = `清理 ${items.length} 个清理项？`;
  $('#modalDesc').innerHTML = `预计释放 <strong>${formatSize(totalSize)}</strong>，共 ${formatCount(
    items.reduce((sum, i) => sum + i.files, 0)
  )} 个文件。项目将移入回收站，可随时恢复。建议先关闭正在运行的 Agent。`;
  $('#modalWarn').hidden = !hasData;
  const runningCount = state.runningKeys.size;
  $('#modalSafeText').textContent = runningCount
    ? `配置、凭据、会话与模型文件默认不在勾选范围；检测到 ${runningCount} 项缓存正被运行中的应用占用，已自动跳过。`
    : '配置、凭据、会话与模型文件默认不在勾选范围；仅删除所选的缓存与日志目录。';

  const list = $('#modalList');
  list.innerHTML = '';
  items.slice(0, 6).forEach((cat) => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = cat.label;
    const size = document.createElement('b');
    size.textContent = formatSize(cat.size);
    li.append(name, size);
    list.appendChild(li);
  });
  if (items.length > 6) {
    const li = document.createElement('li');
    li.className = 'is-more';
    li.textContent = `以及另外 ${items.length - 6} 个清理项`;
    list.appendChild(li);
  }

  state.lastFocus = document.activeElement;
  $('#modalLayer').hidden = false;
  $('#modalConfirm').disabled = false;
  $('#modalConfirm').textContent = '移入回收站';
  $('#modalCancel').disabled = false;
  $('#modalConfirm').focus();
}

function closeConfirmModal() {
  $('#modalLayer').hidden = true;
  if (state.lastFocus && typeof state.lastFocus.focus === 'function') {
    state.lastFocus.focus();
  }
}

async function confirmClean() {
  const keys = [...state.selected];
  if (!keys.length) return;
  $('#modalConfirm').disabled = true;
  $('#modalCancel').disabled = true;
  $('#modalConfirm').textContent = '正在清理…';

  try {
    const res = await window.api.clean({ keys, includeRunning: false });
    closeConfirmModal();
    if (!res || res.ok === false) {
      toast('error', '清理失败', (res && res.message) || '未能完成清理');
      return;
    }

    if (res.freed > 0) {
      toast(
        'ok',
        `已释放 ${formatSize(res.freed)}`,
        `清理 ${formatCount(res.deletedFiles)} 个文件，已移入回收站。`
      );
    }
    if (res.failures && res.failures.length) {
      toast(
        'warn',
        `${res.failureCount || res.failures.length} 个目录未能清理`,
        '目录可能正被运行中的程序占用，关闭对应 Agent 后重新扫描即可。'
      );
    }
    if (res.skippedRunning && res.skippedRunning.length) {
      toast(
        'warn',
        '已跳过运行中的应用缓存',
        `${res.skippedRunning.length} 项缓存所属应用正在运行，未做任何改动。`
      );
    }
    if (res.freed > 0) {
      state.history.unshift({
        at: Date.now(),
        freed: res.freed,
        files: res.deletedFiles,
        keys: res.cleanedKeys
      });
      state.history = state.history.slice(0, 30);
      saveHistory();
    }
    state.selected.clear();
    updateSelectionBar();
    startScan();
  } catch (err) {
    closeConfirmModal();
    toast('error', '清理失败', err && err.message ? err.message : '未知错误');
  } finally {
    $('#modalConfirm').disabled = false;
    $('#modalCancel').disabled = false;
    $('#modalConfirm').textContent = '移入回收站';
  }
}

/* ---------- rules & history views ---------- */
function renderRules() {
  const host = $('#rulesList');
  if (!state.rules) return;
  host.innerHTML = '';
  for (const group of state.rules.groups || []) {
    const card = document.createElement('article');
    card.className = 'rule-group';
    const head = document.createElement('div');
    head.className = 'rule-group__head';
    head.innerHTML = `
      <span class="agent__mark" style="--mark:${group.color}">${group.mark}</span>
      <div>
        <div class="rule-group__name">${group.name}</div>
        <div class="rule-group__pub">${group.publisher}</div>
      </div>`;
    card.appendChild(head);

    for (const cat of group.categories) {
      const row = document.createElement('div');
      row.className = 'rule-cat';
      const title = document.createElement('div');
      title.className = 'rule-cat__title';
      title.innerHTML = `<span>${cat.label}</span><span class="risk risk--${cat.risk}">${RISK_LABEL[cat.risk] || cat.risk}</span>`;
      const note = document.createElement('div');
      note.className = 'rule-cat__note';
      note.textContent = cat.note;
      const paths = document.createElement('ul');
      paths.className = 'rule-cat__paths';
      const shown = cat.paths.slice(0, 6);
      for (const p of shown) {
        const li = document.createElement('li');
        li.textContent = p;
        paths.appendChild(li);
      }
      if (cat.paths.length > shown.length) {
        const li = document.createElement('li');
        li.textContent = `… 另有 ${cat.paths.length - shown.length} 个目录`;
        paths.appendChild(li);
      }
      row.append(title, note, paths);
      card.appendChild(row);
    }
    host.appendChild(card);
  }
}

function renderHistory() {
  const host = $('#historyList');
  host.innerHTML = '';
  if (!state.history.length) {
    host.innerHTML = '<div class="history-empty">还没有清理记录。完成一次清理后会显示在这里。</div>';
    return;
  }
  for (const item of state.history) {
    const row = document.createElement('div');
    row.className = 'history-item';
    const time = document.createElement('div');
    time.className = 'history-item__time';
    time.textContent = formatDateTime(item.at);
    const main = document.createElement('div');
    main.className = 'history-item__main';
    main.innerHTML = `清理 ${item.keys || 0} 个清理项 <span>· ${formatCount(item.files || 0)} 个文件</span>`;
    const freed = document.createElement('div');
    freed.className = 'history-item__freed';
    freed.textContent = formatSize(item.freed || 0);
    row.append(time, main, freed);
    host.appendChild(row);
  }
}

/* ---------- toasts ---------- */
const TOAST_ICONS = {
  ok: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.2" stroke="currentColor" stroke-width="1.4" fill="none"/><path d="M6.8 10.2l2.1 2.1 4.2-4.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>',
  warn: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3l7.2 12.6H2.8z" stroke="currentColor" stroke-width="1.3" fill="none" stroke-linejoin="round"/><path d="M10 8v3.2M10 13.6v.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  error: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.2" stroke="currentColor" stroke-width="1.4" fill="none"/><path d="M7.4 7.4l5.2 5.2M12.6 7.4l-5.2 5.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>'
};

function toast(kind, title, detail) {
  const stack = $('#toastStack');
  if (stack.children.length >= 3) stack.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = `toast toast--${kind}`;
  el.innerHTML = `<span class="toast__icon">${TOAST_ICONS[kind] || TOAST_ICONS.ok}</span><div><strong></strong><div class="toast__detail"></div></div>`;
  $('strong', el).textContent = title;
  $('.toast__detail', el).textContent = detail || '';
  stack.appendChild(el);
  const remove = () => {
    el.classList.add('is-out');
    setTimeout(() => el.remove(), 220);
  };
  const timer = setTimeout(remove, 4600);
  el.addEventListener('click', () => {
    clearTimeout(timer);
    remove();
  });
}

/* ---------- window & admin ---------- */
function bindWindowControls() {
  $('#btnMin').addEventListener('click', () => window.api.minimize());
  $('#btnMax').addEventListener('click', () => window.api.toggleMaximize());
  $('#btnClose').addEventListener('click', () => window.api.close());
  $('#titlebar').addEventListener('dblclick', (event) => {
    if (event.target.closest('button') || event.target.closest('.admin-badge')) return;
    window.api.toggleMaximize();
  });
  window.api.onWindowState(({ maximized }) => {
    const btn = $('#btnMax');
    btn.innerHTML = maximized
      ? '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2.6" y="4" width="5.4" height="5.4" rx="1" stroke="currentColor" stroke-width="1.1" fill="none"/><path d="M4.4 4V2.9a.9.9 0 01.9-.9h3.8a.9.9 0 01.9.9v3.8a.9.9 0 01-.9.9H8" stroke="currentColor" stroke-width="1.1" fill="none"/></svg>'
      : '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2.7" y="2.7" width="6.6" height="6.6" rx="1.1" stroke="currentColor" stroke-width="1.1" fill="none"/></svg>';
    btn.title = maximized ? '还原' : '最大化';
  });
}

async function bindAdmin() {
  const info = await window.api.info();
  state.info = info;
  $('#appVersion').textContent = `v${info.version}`;
  const badge = $('#adminBadge');
  const text = $('#adminBadgeText');
  if (info.isAdmin) {
    badge.classList.add('is-admin');
    text.textContent = '管理员';
    badge.title = '已以管理员身份运行，可访问受保护目录';
    $('#statusPerm').textContent = '管理员权限';
  } else {
    badge.classList.add('is-user');
    text.textContent = '标准权限';
    badge.title = '未以管理员身份运行';
    $('#statusPerm').textContent = '标准权限';
    $('#adminBanner').hidden = false;
  }
}

/* ---------- init ---------- */
function bindMisc() {
  $('#btnScan').addEventListener('click', startScan);
  $('#btnScanEmpty').addEventListener('click', startScan);
  $('#btnClean').addEventListener('click', openConfirmModal);
  $('#modalCancel').addEventListener('click', closeConfirmModal);
  $('#modalScrim').addEventListener('click', closeConfirmModal);
  $('#modalConfirm').addEventListener('click', confirmClean);

  $('#btnSelectSafe').addEventListener('click', () => {
    if (!state.scan) return;
    const safeKeys = [];
    for (const group of state.scan.groups || []) {
      for (const cat of group.categories) {
        if (cat.risk === 'safe') safeKeys.push(cat.key);
      }
    }
    const allSelected = safeKeys.every((k) => state.selected.has(k));
    $$('.cat').forEach((row) => {
      if (row.dataset.risk !== 'safe') return;
      const box = $('input[data-cat-check]', row);
      if (box.disabled) return;
      box.checked = !allSelected;
      row.classList.toggle('is-selected', box.checked);
      if (box.checked) state.selected.add(row.dataset.key);
      else state.selected.delete(row.dataset.key);
    });
    $$('.agent').forEach((card) => syncGroupCheck(card, findGroupByCard(card)));
    updateSelectionBar();
  });

  $('#searchInput').addEventListener('input', (event) => {
    state.query = event.target.value;
    applyFilters();
  });

  $('#riskFilter').addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-risk]');
    if (!btn) return;
    state.risk = btn.dataset.risk;
    $$('#riskFilter button').forEach((b) => b.classList.toggle('is-active', b === btn));
    applyFilters();
  });

  $$('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  $('#deepScan').addEventListener('change', (event) => {
    state.deepScan = event.target.checked;
    try {
      localStorage.setItem('agentsweep.deep', state.deepScan ? '1' : '0');
    } catch {
      /* 忽略存储失败 */
    }
    scheduleScopeRescan();
  });

  $('#btnClearHistory').addEventListener('click', () => {
    state.history = [];
    saveHistory();
    renderHistory();
  });

  $('#btnElevate').addEventListener('click', async () => {
    const res = await window.api.relaunchAdmin();
    if (!res.ok) toast('error', '提权失败', res.message || '已取消');
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !$('#modalLayer').hidden) closeConfirmModal();
  });
}

async function init() {
  bindWindowControls();
  bindMisc();
  bindGroupEvents();

  window.api.onProgress(onScanProgress);
  window.api.onDone(onScanDone);
  window.api.onError(onScanError);
  window.api.onCancelled(() => {
    state.scanning = false;
    $('#progressCard').hidden = true;
    $('#btnScan').disabled = false;
    setStatus('扫描已取消', 'warn');
  });

  try {
    await bindAdmin();
    state.rules = await window.api.rules();
    $('#ruleCount').textContent = state.rules.agentCount;
    renderRules();
  } catch (err) {
    console.error(err);
  }

  renderHistory();
  await initDrives();
  refreshDisk();
  await startScan();
}

init();
