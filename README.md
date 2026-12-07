# AgentSweep

> 本地 AI Agent 缓存与垃圾文件清理器 —— 离线、可恢复、只看你允许它看的地方。

[![Build & Release](https://github.com/Lyon-heng/Agent-Sweep/actions/workflows/release.yml/badge.svg)](https://github.com/Lyon-heng/Agent-Sweep/actions/workflows/release.yml)
[![Release](https://img.shields.io/github/v/release/Lyon-heng/Agent-Sweep?label=release)](https://github.com/Lyon-heng/Agent-Sweep/releases/latest)
[![License](https://img.shields.io/github/license/Lyon-heng/Agent-Sweep)](LICENSE)

Claude Code、Cursor、Codex、Trae 这些客户端用得越久，`%USERPROFILE%` 下堆积的会话中间产物、索引缓存、日志和沙箱临时文件就越多，几十 GB 的 C 盘空间常常是被它们悄悄吃掉的。AgentSweep 把这些路径整理成一套**静态规则库**，扫描后逐项列出体积与风险等级，由你决定清哪些。

![AgentSweep 界面](docs/screenshot.png)

## 特性

- **规则匹配，不做 AI 推断**：内置本地规则库（v1.7），按已知客户端的缓存路径精确匹配，不认识的东西一律不碰。
- **删除即入回收站**：所有清理走 Windows `SHFileOperation` 移入回收站，可随时还原，不是硬删除。
- **路径白名单守卫**：只允许删除本次扫描命中的目标路径及其子项，越界路径在删除前被拦截。
- **运行中自动跳过**：检测到对应客户端正在运行（如 Cursor、Trae、Claude Code），该项默认跳过，避免清掉正在写入的文件。
- **按风险分级**：`safe`（缓存/日志/临时文件）、`caution`（可再生但重建成本高）、`data`（会话历史、工作区记录）三级，`data` 类默认不勾选。
- **全盘与深扫**：支持选择多个固定磁盘，可选深度扫描与按文件年龄过滤（`minAgeDays`）。
- **完全离线**：无网络请求、无遥测、无账号，界面直接标注「网络：离线」。

## 支持清理的客户端

| 客户端 | 发布方 |
| --- | --- |
| Codex CLI / Codex 桌面版 | OpenAI |
| Claude Code / Desktop | Anthropic |
| Gemini CLI / Desktop | Google |
| VS Code / Copilot | Microsoft |
| Cursor | Anysphere |
| Windsurf | Codeium |
| Trae | ByteDance |
| Qwen Code | 阿里 |
| 通义灵码 | 阿里 |
| Kimi CLI | Moonshot |
| DeepSeek（dsh） | DeepSeek |
| Continue | Continue Dev |
| WorkBuddy | WorkBuddy |

另外还覆盖三类本机开发环境：包管理器缓存（npm / pnpm / pip / uv / cargo / go 等）、构建工具缓存、运行时与模型缓存，以及 Windows 系统临时目录和 C 盘系统清理项。

## 下载

前往 [Releases](https://github.com/Lyon-heng/Agent-Sweep/releases) 下载：

- `AgentSweep-2.0.0-Setup.exe` —— NSIS 安装包（含桌面与开始菜单快捷方式，可自选安装目录）
- `AgentSweep-2.0.0-Portable.exe` —— 免安装单文件版

两者均为 Windows x64，运行时需要管理员权限（清理系统临时目录和部分客户端缓存需要提权，未提权时程序会提示并以受限模式运行）。

## 本地开发

```bash
npm install
npm start          # 开发模式启动
npm run build      # 打包 Windows 安装版与便携版，输出到 dist/
```

技术栈：Electron 45 + 原生 HTML/CSS/JS 渲染层，无前端框架。主进程通过 `preload.js` 暴露受限 IPC，渲染进程开启 `contextIsolation` 与 CSP，禁用 Node 注入。

发布走 GitHub Actions：推送 `v*` 形式的 tag（如 `v2.0.1`）后，工作流会在 `windows-latest` 上执行 `npm ci` 与 `npm run build`，并把生成的 Setup / Portable 安装包自动上传到同名 Release。

## 目录结构

```
main.js              Electron 主进程：窗口、IPC、扫描与清理编排
preload.js           IPC 白名单桥接
src/rules.js         静态规则库（客户端 + 开发缓存 + 系统项）
src/discover.js      动态发现规则（本机实际存在的缓存目录）
src/scanner.js       并发扫描、体积统计、进度上报
src/safety.js        删除路径白名单校验
src/system.js        管理员检测、回收站删除
src/running.js       运行中进程检测
src/drives.js        固定磁盘枚举
renderer/            界面（index.html / app.js / styles.css）
build/               图标等打包资源
```

## 已知限制

- 仅支持 Windows（依赖回收站 API 与 PowerShell 提权）。
- 规则库是静态维护的，客户端若改了缓存目录结构，需要同步更新 `src/rules.js`。
- 「已释放空间」以扫描时的统计为准，与回收站实际占用可能有细微差异。

## 许可证

[MIT](LICENSE)
