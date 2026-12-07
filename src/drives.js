'use strict';

const { execFile } = require('child_process');
const fs = require('fs');

function statfsDrives() {
  const drives = [];
  for (let code = 67; code <= 90; code += 1) {
    const letter = `${String.fromCharCode(code)}:`;
    try {
      const st = fs.statfsSync(`${letter}\\`);
      const total = st.bsize * st.blocks;
      if (total > 0) drives.push({ letter, total, free: st.bsize * st.bavail });
    } catch {
      /* 无法访问的盘符直接跳过 */
    }
  }
  return drives;
}

/** 枚举本机固定磁盘（DriveType=3），失败时回退到 statfs */
function listFixedDrives() {
  return new Promise((resolve) => {
    const command =
      "Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | Select-Object DeviceID,Size,FreeSpace | ConvertTo-Json -Compress";
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', command],
      { windowsHide: true, timeout: 12000, maxBuffer: 2 * 1024 * 1024 },
      (error, stdout) => {
        if (error) return resolve(statfsDrives());
        try {
          const parsed = JSON.parse(String(stdout).trim());
          const rows = Array.isArray(parsed) ? parsed : [parsed];
          const drives = rows
            .filter((row) => row && row.DeviceID)
            .map((row) => ({
              letter: String(row.DeviceID).toUpperCase(),
              total: Number(row.Size) || 0,
              free: Number(row.FreeSpace) || 0
            }))
            .filter((row) => row.total > 0)
            .sort((a, b) => a.letter.localeCompare(b.letter));
          return resolve(drives.length ? drives : statfsDrives());
        } catch {
          return resolve(statfsDrives());
        }
      }
    );
  });
}

module.exports = { listFixedDrives };
