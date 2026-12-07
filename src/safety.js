'use strict';

/**
 * 删除路径白名单：只允许删除本次扫描生成的规则目标本身，或位于其内部的文件。
 * 任何越界路径都会被拒绝，防止规则或调用异常导致误删。
 */
function filterAllowedPaths(itemPaths, targetPaths) {
  const targets = (targetPaths || []).map((p) => String(p).toLowerCase());
  const allowed = [];
  const blocked = [];

  for (const item of itemPaths || []) {
    const value = String(item);
    const lower = value.toLowerCase();
    const ok = targets.some((target) => {
      if (!target) return false;
      return lower === target || lower.startsWith(target.endsWith('\\') ? target : target + '\\');
    });
    if (ok) allowed.push(value);
    else blocked.push(value);
  }

  return { allowed, blocked };
}

module.exports = { filterAllowedPaths };
