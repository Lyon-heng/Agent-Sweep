'use strict';

const { execFile } = require('child_process');

function runPowerShellScript(script, timeout = 120000) {
  return new Promise((resolve) => {
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true, timeout, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => {
        resolve({
          code: error ? (typeof error.code === 'number' ? error.code : 1) : 0,
          stdout: String(stdout || ''),
          stderr: String(stderr || '')
        });
      }
    );
  });
}

async function isAdmin() {
  const script = [
    '$p = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())',
    'if ($p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { "ADMIN" } else { "USER" }'
  ].join('\n');
  const res = await runPowerShellScript(script, 20000);
  return res.stdout.trim() === 'ADMIN';
}

const RECYCLE_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
if (-not ("NativeRecycle" -as [type])) {
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class NativeRecycle {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  private struct SHFILEOPSTRUCT {
    public IntPtr hwnd;
    public uint wFunc;
    public string pFrom;
    public string pTo;
    public ushort fFlags;
    [MarshalAs(UnmanagedType.Bool)] public bool fAnyOperationsAborted;
    public IntPtr hNameMappings;
    public string lpszProgressTitle;
  }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  private static extern int SHFileOperation(ref SHFILEOPSTRUCT lpFileOp);
  public static int Recycle(string paths) {
    SHFILEOPSTRUCT op = new SHFILEOPSTRUCT();
    op.wFunc = 3;
    op.pFrom = paths;
    op.fFlags = (ushort)(0x40 | 0x10 | 0x400 | 0x4);
    return SHFileOperation(ref op);
  }
}
'@
}
$paths = @(__PATHS__)
$joined = ($paths -join ([char]0)) + [char]0 + [char]0
$rc = [NativeRecycle]::Recycle($joined)
Write-Output ("RC=" + $rc)
`;

function psQuote(value) {
  return "'" + String(value).replace(/'/g, "''") + "'";
}

async function recycleChunk(paths) {
  const script = RECYCLE_SCRIPT.replace('__PATHS__', paths.map(psQuote).join(', '));
  const res = await runPowerShellScript(script, 180000);
  const match = /RC=(-?\d+)/.exec(res.stdout);
  if (!match) {
    return {
      okCount: 0,
      failedCount: paths.length,
      failures: paths.map((p) => ({ path: p, code: -1 }))
    };
  }
  const rc = Number(match[1]);
  if (rc === 0) return { okCount: paths.length, failedCount: 0, failures: [] };
  return {
    okCount: 0,
    failedCount: paths.length,
    failures: paths.map((p) => ({ path: p, code: rc }))
  };
}

/** 批量移入回收站（可恢复），按 40 个路径一批，避免命令行过长。 */
async function recycleMany(paths) {
  const list = [...new Set(paths)];
  const result = { okCount: 0, failedCount: 0, failures: [] };
  const chunkSize = 40;
  for (let i = 0; i < list.length; i += chunkSize) {
    const chunk = list.slice(i, i + chunkSize);
    const part = await recycleChunk(chunk);
    result.okCount += part.okCount;
    result.failedCount += part.failedCount;
    result.failures.push(...part.failures);
  }
  return result;
}

module.exports = { runPowerShellScript, isAdmin, recycleMany, psQuote };
