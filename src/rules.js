'use strict';

/**
 * 本地规则库：纯静态路径匹配，不做任何 AI 推断。
 * risk:
 *   safe    —— 缓存/日志/临时文件，删除后由应用自动重建
 *   caution —— 可再生但重新生成成本较高（模型、浏览器运行时、系统临时文件）
 *   data    —— 用户数据（会话历史、工作区记录），默认不勾选
 * dir        扫描整个目录
 * childrenOnly 只扫描该目录下符合条件的子项（配合 minAgeDays 使用）
 * minAgeDays 仅保留最近修改时间早于 N 天的项
 */

const AGENTS = [
  {
    id: 'codex',
    name: 'Codex CLI',
    publisher: 'OpenAI',
    mark: 'Cx',
    color: '#10B981',
    categories: [
      {
        id: 'cache',
        label: '缓存与临时文件',
        risk: 'safe',
        note: '会话中间产物、临时沙箱与索引缓存',
        defaultSelected: true,
        paths: ['~/.codex/.tmp', '~/.codex/tmp', '~/.codex/cache']
      },
      {
        id: 'logs',
        label: '日志文件',
        risk: 'safe',
        note: '运行日志与调试输出',
        defaultSelected: true,
        paths: ['~/.codex/log', '~/.codex/logs']
      },
      {
        id: 'sessions',
        label: '会话历史',
        risk: 'data',
        note: '历史对话记录，删除后无法从应用内恢复',
        defaultSelected: false,
        paths: ['~/.codex/sessions']
      }
    ]
  },
  {
    id: 'codexdesktop',
    name: 'Codex 桌面版',
    publisher: 'OpenAI',
    mark: 'Cw',
    color: '#059669',
    categories: [
      {
        id: 'cache',
        label: '浏览器内核缓存',
        risk: 'safe',
        note: 'WebView 缓存、组件缓存与着色器缓存',
        defaultSelected: true,
        paths: [
          '%APPDATA%/Codex/web/Codex/Default/Cache',
          '%APPDATA%/Codex/web/Codex/Default/Code Cache',
          '%APPDATA%/Codex/web/Codex/Default/GPUCache',
          '%APPDATA%/Codex/web/Codex/Default/DawnGraphiteCache',
          '%APPDATA%/Codex/web/Codex/Default/DawnWebGPUCache',
          '%APPDATA%/Codex/web/Codex/Default/Service Worker/CacheStorage',
          '%APPDATA%/Codex/web/Codex/Default/Service Worker/ScriptCache',
          '%APPDATA%/Codex/web/Codex/component_crx_cache',
          '%APPDATA%/Codex/web/Codex/extensions_crx_cache',
          '%APPDATA%/Codex/web/Codex/GrShaderCache',
          '%APPDATA%/Codex/web/Codex/ShaderCache',
          '%APPDATA%/Codex/web/Codex/GPUPersistentCache',
          '%APPDATA%/Codex/web/Codex/BrowserMetrics',
          '%APPDATA%/Codex/web/Codex/hyphen-data',
          '%APPDATA%/Codex/web/Codex/Subresource Filter',
          '%APPDATA%/Codex/web/Codex/CertificateRevocation',
          '%APPDATA%/Codex/web/Codex/OptimizationHints',
          '%APPDATA%/Codex/web/Codex/SafetyTips',
          '%APPDATA%/Codex/web/Codex/Crowd Deny',
          '%APPDATA%/Codex/web/Codex/ZxcvbnData',
          '%APPDATA%/Codex/web/Codex/ActorSafetyLists'
        ]
      },
      {
        id: 'logs',
        label: '日志与崩溃转储',
        risk: 'safe',
        note: '桌面端日志与崩溃报告',
        defaultSelected: true,
        paths: ['%APPDATA%/Codex/web/Codex/Crashpad', '%LOCALAPPDATA%/Codex/Logs']
      }
    ]
  },
  {
    id: 'claude',
    name: 'Claude Code / Desktop',
    publisher: 'Anthropic',
    mark: 'Cl',
    color: '#D97757',
    categories: [
      {
        id: 'cache',
        label: '缓存与快照',
        risk: 'safe',
        note: 'Shell 快照、统计缓存与插件缓存',
        defaultSelected: true,
        paths: [
          '~/.claude/shell-snapshots',
          '~/.claude/statsig',
          '~/.claude/todos',
          '~/.claude/plugins/cache',
          '%APPDATA%/Claude/Cache',
          '%APPDATA%/Claude/Code Cache',
          '%APPDATA%/Claude/GPUCache',
          '%APPDATA%/Claude/CachedData',
          '%APPDATA%/Claude/CachedExtensionVSIXs',
          '%APPDATA%/Claude/CachedProfilesData',
          '%APPDATA%/Claude/DawnGraphiteCache',
          '%APPDATA%/Claude/DawnWebGPUCache',
          '%APPDATA%/Claude/GPUPersistentCache',
          '%APPDATA%/Claude/Service Worker/CacheStorage'
        ]
      },
      {
        id: 'logs',
        label: '日志与崩溃转储',
        risk: 'safe',
        note: '运行日志和崩溃报告',
        defaultSelected: true,
        paths: ['%APPDATA%/Claude/logs', '%APPDATA%/Claude/Crashpad']
      },
      {
        id: 'projects',
        label: '项目对话记录',
        risk: 'data',
        note: '历史会话正文，删除后不可恢复',
        defaultSelected: false,
        paths: ['~/.claude/projects']
      }
    ]
  },
  {
    id: 'workbuddy',
    name: 'WorkBuddy',
    publisher: 'WorkBuddy',
    mark: 'Wb',
    color: '#14B8A6',
    categories: [
      {
        id: 'cache',
        label: '缓存与执行追踪',
        risk: 'safe',
        note: '本地缓存与 CLI 执行追踪（诊断性日志，删除不影响功能）',
        defaultSelected: true,
        paths: ['~/.workbuddy/cache', '~/.workbuddy/traces']
      },
      {
        id: 'logs',
        label: '日志',
        risk: 'safe',
        note: '运行日志',
        defaultSelected: true,
        paths: ['~/.workbuddy/logs']
      },
      {
        id: 'desktop',
        label: '桌面端浏览器缓存',
        risk: 'safe',
        note: 'Electron 缓存、日志与崩溃报告',
        defaultSelected: true,
        paths: [
          '%LOCALAPPDATA%/WorkBuddy/Cache',
          '%LOCALAPPDATA%/WorkBuddy/Code Cache',
          '%LOCALAPPDATA%/WorkBuddy/GPUCache',
          '%LOCALAPPDATA%/WorkBuddy/CachedData',
          '%LOCALAPPDATA%/WorkBuddy/CachedProfilesData',
          '%LOCALAPPDATA%/WorkBuddy/DawnGraphiteCache',
          '%LOCALAPPDATA%/WorkBuddy/DawnWebGPUCache',
          '%LOCALAPPDATA%/WorkBuddy/logs',
          '%APPDATA%/WorkBuddy/Cache',
          '%APPDATA%/WorkBuddy/GPUCache',
          '%APPDATA%/WorkBuddy/logs',
          '%APPDATA%/WorkBuddy/Crashpad'
        ]
      }
    ]
  },
  {
    id: 'trae',
    name: 'Trae',
    publisher: 'ByteDance',
    mark: 'Tr',
    color: '#4D6BFE',
    categories: [
      {
        id: 'cache',
        label: '浏览器内核缓存',
        risk: 'safe',
        note: 'Code Cache / GPUCache / 扩展缓存等可再生数据',
        defaultSelected: true,
        paths: [
          '%APPDATA%/Trae CN/CachedData',
          '%APPDATA%/Trae CN/Cache',
          '%APPDATA%/Trae CN/Code Cache',
          '%APPDATA%/Trae CN/GPUCache',
          '%APPDATA%/Trae CN/CachedExtensionVSIXs',
          '%APPDATA%/Trae CN/CachedProfilesData',
          '%APPDATA%/Trae CN/DawnGraphiteCache',
          '%APPDATA%/Trae CN/DawnWebGPUCache',
          '%APPDATA%/Trae CN/Service Worker/CacheStorage',
          '%APPDATA%/Trae/CachedData',
          '%APPDATA%/Trae/Cache',
          '%APPDATA%/Trae/Code Cache',
          '%APPDATA%/Trae/GPUCache',
          '%APPDATA%/Trae/CachedExtensionVSIXs',
          '%APPDATA%/Trae/CachedProfilesData',
          '%APPDATA%/Trae/DawnGraphiteCache',
          '%APPDATA%/Trae/DawnWebGPUCache',
          '%APPDATA%/Trae/Service Worker/CacheStorage'
        ]
      },
      {
        id: 'logs',
        label: '日志与崩溃转储',
        risk: 'safe',
        note: '每日日志、主进程日志与崩溃报告',
        defaultSelected: true,
        paths: [
          '%APPDATA%/Trae CN/logs',
          '%APPDATA%/Trae CN/Crashpad',
          '%APPDATA%/Trae/logs',
          '%APPDATA%/Trae/Crashpad'
        ]
      },
      {
        id: 'plugin-cache',
        label: '插件事件缓存',
        risk: 'safe',
        note: '插件市场与事件总线缓存',
        defaultSelected: true,
        paths: ['~/.trae-cn/hub_event_cache']
      },
      {
        id: 'workspace',
        label: '工作区历史',
        risk: 'data',
        note: '工作区状态与对话索引，删除会丢失历史记录',
        defaultSelected: false,
        paths: ['%APPDATA%/Trae CN/User/workspaceStorage']
      }
    ]
  },
  {
    id: 'cursor',
    name: 'Cursor',
    publisher: 'Anysphere',
    mark: 'Cu',
    color: '#A78BFA',
    categories: [
      {
        id: 'cache',
        label: '浏览器内核缓存',
        risk: 'safe',
        note: 'Code Cache / GPUCache / 扩展安装缓存',
        defaultSelected: true,
        paths: [
          '%APPDATA%/Cursor/CachedData',
          '%APPDATA%/Cursor/Cache',
          '%APPDATA%/Cursor/Code Cache',
          '%APPDATA%/Cursor/GPUCache',
          '%APPDATA%/Cursor/CachedExtensionVSIXs',
          '%APPDATA%/Cursor/CachedProfilesData',
          '%APPDATA%/Cursor/DawnGraphiteCache',
          '%APPDATA%/Cursor/DawnWebGPUCache'
        ]
      },
      {
        id: 'logs',
        label: '日志与崩溃转储',
        risk: 'safe',
        note: '运行日志与崩溃报告',
        defaultSelected: true,
        paths: ['%APPDATA%/Cursor/logs', '%APPDATA%/Cursor/Crashpad']
      },
      {
        id: 'workspace',
        label: '工作区历史',
        risk: 'data',
        note: '编辑器状态与聊天索引',
        defaultSelected: false,
        paths: ['%APPDATA%/Cursor/User/workspaceStorage']
      }
    ]
  },
  {
    id: 'windsurf',
    name: 'Windsurf',
    publisher: 'Codeium',
    mark: 'Ws',
    color: '#22D3EE',
    categories: [
      {
        id: 'cache',
        label: '浏览器内核缓存',
        risk: 'safe',
        note: 'Code Cache / GPUCache 等可再生数据',
        defaultSelected: true,
        paths: [
          '%APPDATA%/Windsurf/CachedData',
          '%APPDATA%/Windsurf/Cache',
          '%APPDATA%/Windsurf/Code Cache',
          '%APPDATA%/Windsurf/GPUCache',
          '%APPDATA%/Windsurf/CachedExtensionVSIXs',
          '%APPDATA%/Windsurf/CachedProfilesData',
          '%APPDATA%/Windsurf/DawnGraphiteCache',
          '%APPDATA%/Windsurf/DawnWebGPUCache'
        ]
      },
      {
        id: 'logs',
        label: '日志与崩溃转储',
        risk: 'safe',
        note: '运行日志与崩溃报告',
        defaultSelected: true,
        paths: ['%APPDATA%/Windsurf/logs', '%APPDATA%/Windsurf/Crashpad']
      },
      {
        id: 'workspace',
        label: '工作区历史',
        risk: 'data',
        note: '工作区状态与对话索引',
        defaultSelected: false,
        paths: ['%APPDATA%/Windsurf/User/workspaceStorage']
      }
    ]
  },
  {
    id: 'vscode',
    name: 'VS Code / Copilot',
    publisher: 'Microsoft',
    mark: 'VS',
    color: '#3B82F6',
    categories: [
      {
        id: 'cache',
        label: '浏览器内核缓存',
        risk: 'safe',
        note: 'Code Cache / GPUCache / 扩展安装缓存',
        defaultSelected: true,
        paths: [
          '%APPDATA%/Code/CachedData',
          '%APPDATA%/Code/Cache',
          '%APPDATA%/Code/Code Cache',
          '%APPDATA%/Code/GPUCache',
          '%APPDATA%/Code/CachedExtensionVSIXs',
          '%APPDATA%/Code/CachedProfilesData',
          '%APPDATA%/Code/DawnGraphiteCache',
          '%APPDATA%/Code/DawnWebGPUCache'
        ]
      },
      {
        id: 'logs',
        label: '日志与崩溃转储',
        risk: 'safe',
        note: '运行日志与崩溃报告',
        defaultSelected: true,
        paths: ['%APPDATA%/Code/logs', '%APPDATA%/Code/Crashpad']
      },
      {
        id: 'workspace',
        label: '工作区历史',
        risk: 'data',
        note: '工作区状态与 Copilot 会话索引',
        defaultSelected: false,
        paths: ['%APPDATA%/Code/User/workspaceStorage']
      }
    ]
  },
  {
    id: 'gemini',
    name: 'Gemini CLI / Desktop',
    publisher: 'Google',
    mark: 'Ge',
    color: '#4285F4',
    categories: [
      {
        id: 'cache',
        label: '缓存与崩溃报告',
        risk: 'safe',
        note: 'CLI 缓存、崩溃报告与桌面端浏览器缓存',
        defaultSelected: true,
        paths: [
          '~/.gemini/cache',
          '~/.gemini/crash-reports',
          '%APPDATA%/Gemini/Cache',
          '%APPDATA%/Gemini/Code Cache',
          '%APPDATA%/Gemini/GPUCache',
          '%APPDATA%/Gemini/CachedData',
          '%APPDATA%/Gemini/DawnGraphiteCache',
          '%APPDATA%/Gemini/DawnWebGPUCache',
          '%APPDATA%/Gemini/GPUPersistentCache'
        ]
      },
      {
        id: 'logs',
        label: '日志',
        risk: 'safe',
        note: 'CLI 与桌面端运行日志',
        defaultSelected: true,
        paths: ['~/.gemini/logs', '%APPDATA%/Gemini/logs', '%APPDATA%/Gemini/Crashpad']
      },
      {
        id: 'sessions',
        label: '会话检查点',
        risk: 'data',
        note: 'CLI 会话检查点与历史对话，删除后无法恢复',
        defaultSelected: false,
        paths: ['~/.gemini/tmp', '~/.gemini/history']
      }
    ]
  },
  {
    id: 'qwen',
    name: 'Qwen Code',
    publisher: 'Alibaba',
    mark: 'Qw',
    color: '#8B5CF6',
    categories: [
      {
        id: 'cache',
        label: '缓存与临时文件',
        risk: 'safe',
        note: '运行缓存',
        defaultSelected: true,
        paths: ['~/.qwen/tmp', '~/.qwen/cache']
      },
      {
        id: 'projects',
        label: '项目会话',
        risk: 'data',
        note: '历史对话记录',
        defaultSelected: false,
        paths: ['~/.qwen/projects']
      }
    ]
  },
  {
    id: 'kimi',
    name: 'Kimi CLI',
    publisher: 'Moonshot',
    mark: 'Ki',
    color: '#6366F1',
    categories: [
      {
        id: 'cache',
        label: '缓存与日志',
        risk: 'safe',
        note: '运行缓存与日志',
        defaultSelected: true,
        paths: ['~/.kimi/cache', '~/.kimi/logs']
      }
    ]
  },
  {
    id: 'dsh',
    name: 'DeepSeek（dsh）',
    publisher: 'DeepSeek',
    mark: 'Ds',
    color: '#7C3AED',
    categories: [
      {
        id: 'cache',
        label: '缓存',
        risk: 'safe',
        note: 'CLI 缓存与壁纸缩略图缓存',
        defaultSelected: true,
        paths: ['~/.dsh/cache', '~/.dsh/skin-center/wallpapers/.cache']
      },
      {
        id: 'logs',
        label: '日志',
        risk: 'safe',
        note: 'CLI 运行日志',
        defaultSelected: true,
        paths: ['~/.dsh/logs']
      },
      {
        id: 'desktop',
        label: '桌面端浏览器缓存',
        risk: 'safe',
        note: 'Electron 缓存、着色器缓存与日志',
        defaultSelected: true,
        paths: [
          '%APPDATA%/@deepseek-ai/dsh-desktop/Cache',
          '%APPDATA%/@deepseek-ai/dsh-desktop/Code Cache',
          '%APPDATA%/@deepseek-ai/dsh-desktop/GPUCache',
          '%APPDATA%/@deepseek-ai/dsh-desktop/GrShaderCache',
          '%APPDATA%/@deepseek-ai/dsh-desktop/ShaderCache',
          '%APPDATA%/@deepseek-ai/dsh-desktop/DawnGraphiteCache',
          '%APPDATA%/@deepseek-ai/dsh-desktop/DawnWebGPUCache',
          '%APPDATA%/@deepseek-ai/dsh-desktop/GPUPersistentCache',
          '%APPDATA%/@deepseek-ai/dsh-desktop/logs'
        ]
      },
      {
        id: 'wallpaper',
        label: '壁纸引擎缓存',
        risk: 'caution',
        note: '壁纸素材缓存，删除后需要重新下载',
        defaultSelected: false,
        paths: ['~/.dsh-wallpaper-engine']
      },
      {
        id: 'sessions',
        label: '会话历史',
        risk: 'data',
        note: '历史对话记录，删除后无法恢复',
        defaultSelected: false,
        paths: ['~/.dsh/sessions']
      }
    ]
  },
  {
    id: 'continue',
    name: 'Continue',
    publisher: 'Continue Dev',
    mark: 'Co',
    color: '#EC4899',
    categories: [
      {
        id: 'cache',
        label: '索引与日志',
        risk: 'safe',
        note: '代码索引缓存与日志（会自动重建）',
        defaultSelected: true,
        paths: ['~/.continue/index', '~/.continue/logs']
      },
      {
        id: 'sessions',
        label: '会话历史',
        risk: 'data',
        note: '历史对话记录',
        defaultSelected: false,
        paths: ['~/.continue/sessions']
      }
    ]
  },
  {
    id: 'lingma',
    name: '通义灵码',
    publisher: 'Alibaba',
    mark: 'Lm',
    color: '#06B6D4',
    categories: [
      {
        id: 'cache',
        label: '索引缓存',
        risk: 'safe',
        note: '代码索引与本地缓存（会自动重建）',
        defaultSelected: true,
        paths: ['~/.lingma/index/cache', '~/.lingma/cache', '~/.lingma/logs']
      },
      {
        id: 'chat',
        label: '对话索引',
        risk: 'data',
        note: '历史对话索引',
        defaultSelected: false,
        paths: ['~/.lingma/index/chat']
      }
    ]
  }
];

/** 开发工具链缓存：与具体 Agent 无关，但会随项目构建/依赖安装持续膨胀 */
const DEV_CACHES = [
  {
    id: 'pkgman',
    name: '包管理器缓存',
    publisher: '本机开发环境',
    mark: 'Pk',
    color: '#F59E0B',
    categories: [
      {
        id: 'npm',
        label: 'npm 缓存',
        risk: 'safe',
        note: '包下载缓存、日志与 npx 临时包，可重新下载',
        defaultSelected: true,
        paths: ['%LOCALAPPDATA%/npm-cache']
      },
      {
        id: 'pnpm-meta',
        label: 'pnpm 元数据缓存',
        risk: 'safe',
        note: '包元数据与 dlx 临时缓存，可重新生成',
        defaultSelected: true,
        paths: ['%LOCALAPPDATA%/pnpm-cache']
      },
      {
        id: 'pnpm-store',
        label: 'pnpm 包存储',
        risk: 'caution',
        note: '现有 node_modules 依靠硬链接保留，下次安装会重新下载',
        defaultSelected: false,
        paths: ['%LOCALAPPDATA%/pnpm/store']
      },
      {
        id: 'yarn',
        label: 'Yarn 缓存',
        risk: 'safe',
        note: 'Yarn 包下载缓存',
        defaultSelected: true,
        paths: ['%LOCALAPPDATA%/Yarn/Cache']
      },
      {
        id: 'bun',
        label: 'Bun 下载缓存',
        risk: 'safe',
        note: 'Bun 包下载缓存，下次安装重新下载',
        defaultSelected: true,
        paths: ['~/.bun/install/cache']
      },
      {
        id: 'pip',
        label: 'pip 缓存',
        risk: 'safe',
        note: 'Python 包下载缓存',
        defaultSelected: true,
        paths: ['%LOCALAPPDATA%/pip/Cache']
      },
      {
        id: 'uv',
        label: 'uv 缓存',
        risk: 'safe',
        note: 'uv 包与构建缓存，可重新下载',
        defaultSelected: true,
        paths: ['%LOCALAPPDATA%/uv/cache']
      },
      {
        id: 'conda',
        label: 'conda 包缓存',
        risk: 'caution',
        note: '删除后重建环境需要重新下载安装包',
        defaultSelected: false,
        paths: ['~/miniconda3/pkgs', '~/miniforge3/pkgs', '~/anaconda3/pkgs']
      },
      {
        id: 'nuget-http',
        label: 'NuGet HTTP 缓存',
        risk: 'safe',
        note: 'NuGet 下载与插件缓存，可重新获取',
        defaultSelected: true,
        paths: ['%LOCALAPPDATA%/NuGet/v3-cache', '%LOCALAPPDATA%/NuGet/plugins-cache']
      },
      {
        id: 'composer',
        label: 'Composer 缓存',
        risk: 'safe',
        note: 'PHP 包下载缓存',
        defaultSelected: true,
        paths: ['%LOCALAPPDATA%/Composer/cache']
      },
      {
        id: 'choco',
        label: 'Chocolatey 下载缓存',
        risk: 'safe',
        note: 'Chocolatey 安装包下载缓存',
        defaultSelected: true,
        paths: ['%PROGRAMDATA%/ChocolateyHttpCache']
      }
    ]
  },
  {
    id: 'buildcache',
    name: '构建工具缓存',
    publisher: '本机开发环境',
    mark: 'Bd',
    color: '#22D3EE',
    categories: [
      {
        id: 'electron',
        label: 'Electron 下载缓存',
        risk: 'safe',
        note: 'Electron 二进制压缩包缓存，重装时自动重新下载',
        defaultSelected: true,
        paths: ['%LOCALAPPDATA%/electron/Cache']
      },
      {
        id: 'electron-builder',
        label: 'electron-builder 缓存',
        risk: 'safe',
        note: '打包工具二进制与 NSIS 资源缓存',
        defaultSelected: true,
        paths: ['%LOCALAPPDATA%/electron-builder/Cache']
      },
      {
        id: 'node-gyp',
        label: 'node-gyp 缓存',
        risk: 'safe',
        note: '原生模块编译所需的头文件缓存',
        defaultSelected: true,
        paths: ['%LOCALAPPDATA%/node-gyp/Cache']
      },
      {
        id: 'typescript',
        label: 'TypeScript 缓存',
        risk: 'safe',
        note: 'TypeScript 语言服务缓存',
        defaultSelected: true,
        paths: ['%LOCALAPPDATA%/Microsoft/TypeScript']
      },
      {
        id: 'go-build',
        label: 'Go 构建缓存',
        risk: 'safe',
        note: '编译产物缓存，下次构建自动重建',
        defaultSelected: true,
        paths: ['%LOCALAPPDATA%/go-build']
      },
      {
        id: 'go-mod',
        label: 'Go 模块缓存',
        risk: 'caution',
        note: '依赖模块缓存，删除后构建需要重新下载',
        defaultSelected: false,
        paths: ['~/go/pkg/mod']
      },
      {
        id: 'cargo',
        label: 'Cargo 依赖缓存',
        risk: 'caution',
        note: 'crate 下载与解压缓存，下次构建重新下载',
        defaultSelected: false,
        paths: [
          '~/.cargo/registry/cache',
          '~/.cargo/registry/src',
          '~/.cargo/registry/git/checkouts'
        ]
      },
      {
        id: 'gradle',
        label: 'Gradle 缓存',
        risk: 'caution',
        note: '依赖与构建缓存，删除后下次构建需联网下载',
        defaultSelected: false,
        paths: ['~/.gradle/caches']
      },
      {
        id: 'maven',
        label: 'Maven 本地仓库',
        risk: 'caution',
        note: '依赖仓库，删除后下次构建需联网下载',
        defaultSelected: false,
        paths: ['~/.m2/repository']
      },
      {
        id: 'nuget-packages',
        label: 'NuGet 包存储',
        risk: 'caution',
        note: '已解压的依赖包，删除后项目还原需重新下载',
        defaultSelected: false,
        paths: ['~/.nuget/packages']
      },
      {
        id: 'pub',
        label: 'Dart / Flutter Pub 缓存',
        risk: 'caution',
        note: '已解压的依赖包，删除后需重新 pub get',
        defaultSelected: false,
        paths: ['%LOCALAPPDATA%/Pub/Cache']
      }
    ]
  },
  {
    id: 'runtime',
    name: '运行时与模型缓存',
    publisher: '本机开发环境',
    mark: 'Rt',
    color: '#EC4899',
    categories: [
      {
        id: 'playwright',
        label: 'Playwright 浏览器',
        risk: 'caution',
        note: '删除后需要重新执行 playwright install 下载',
        defaultSelected: false,
        paths: ['~/.cache/ms-playwright']
      },
      {
        id: 'puppeteer',
        label: 'Puppeteer 浏览器',
        risk: 'caution',
        note: '删除后需要重新下载 Chromium',
        defaultSelected: false,
        paths: ['~/.cache/puppeteer']
      },
      {
        id: 'huggingface',
        label: 'HuggingFace 模型缓存',
        risk: 'caution',
        note: '模型权重体积通常很大，删除后需重新下载',
        defaultSelected: false,
        paths: ['~/.cache/huggingface']
      },
      {
        id: 'ollama',
        label: 'Ollama 模型',
        risk: 'caution',
        note: '本地大模型权重，删除后需重新 pull',
        defaultSelected: false,
        paths: ['~/.ollama/models']
      },
      {
        id: 'torch',
        label: 'PyTorch 模型缓存',
        risk: 'caution',
        note: 'torch.hub 下载的预训练权重',
        defaultSelected: false,
        paths: ['~/.cache/torch']
      }
    ]
  },
  {
    id: 'systemdisk',
    name: 'C 盘系统清理',
    publisher: 'Windows',
    mark: 'Cd',
    color: '#60A5FA',
    categories: [
      {
        id: 'windows-update',
        label: 'Windows 更新下载缓存',
        risk: 'safe',
        note: '已下载的系统更新安装包，安装完成后可安全删除',
        defaultSelected: true,
        paths: ['%SystemRoot%/SoftwareDistribution/Download']
      },
      {
        id: 'delivery-optimization',
        label: '传递优化缓存',
        risk: 'safe',
        note: '更新分发缓存，删除后系统按需重新下载',
        defaultSelected: true,
        paths: [
          '%SystemRoot%/ServiceProfiles/NetworkService/AppData/Local/Microsoft/Windows/DeliveryOptimization',
          '%SystemRoot%/SoftwareDistribution/DeliveryOptimization'
        ]
      },
      {
        id: 'windows-temp',
        label: 'Windows 临时文件',
        risk: 'safe',
        note: '系统级临时目录，正在占用的文件会自动跳过',
        defaultSelected: true,
        paths: ['%SystemRoot%/Temp']
      },
      {
        id: 'wer',
        label: '错误报告与反馈',
        risk: 'safe',
        note: 'Windows 错误报告队列与存档',
        defaultSelected: true,
        paths: [
          '%PROGRAMDATA%/Microsoft/Windows/WER/ReportQueue',
          '%PROGRAMDATA%/Microsoft/Windows/WER/ReportArchive',
          '%LOCALAPPDATA%/Microsoft/Windows/WER'
        ]
      },
      {
        id: 'windows-logs',
        label: '系统日志',
        risk: 'safe',
        note: 'CBS、更新与组件服务日志，可由系统重新生成',
        defaultSelected: true,
        paths: ['%SystemRoot%/Logs', '%SystemRoot%/System32/LogFiles']
      },
      {
        id: 'prefetch',
        label: 'Prefetch 预读取',
        risk: 'caution',
        note: '删除后首次启动与常用程序会稍慢，系统会自动重建',
        defaultSelected: false,
        paths: ['%SystemRoot%/Prefetch']
      },
      {
        id: 'crash-dumps',
        label: '崩溃转储文件',
        risk: 'caution',
        note: '系统与应用的崩溃转储，排查蓝屏问题时需要保留',
        defaultSelected: false,
        paths: [
          '%LOCALAPPDATA%/CrashDumps',
          '%SystemRoot%/Minidump',
          '%SystemRoot%/MEMORY.DMP'
        ]
      },
      {
        id: 'windows-old',
        label: '旧版 Windows 安装（Windows.old）',
        risk: 'caution',
        note: '回滚系统所需的旧版本文件，删除后无法回滚，且可能因权限受限清理失败',
        defaultSelected: false,
        paths: ['%SystemDrive%/Windows.old']
      }
    ]
  },
  {
    id: 'system',
    name: '系统临时目录',
    publisher: '本机公共目录',
    mark: 'Sy',
    color: '#94A3B8',
    categories: [
      {
        id: 'temp',
        label: '系统临时文件（7 天以上）',
        risk: 'caution',
        note: '仅清理 7 天未修改的文件，正在运行的程序不受影响',
        defaultSelected: false,
        childrenOnly: true,
        minAgeDays: 7,
        dir: '%TEMP%'
      }
    ]
  }
];

/** 自动发现规则：按目录名识别 AI 客户端，只清理其 Electron/WebView 缓存子目录 */
const DISCOVERY = {
  roots: ['%APPDATA%', '%LOCALAPPDATA%'],
  keywords: [
    'codexplusplus',
    'anythingllm',
    'cherrystudio',
    'stable-diffusion',
    'openwebui',
    'lmstudio',
    'lm-studio',
    'opencode',
    'marscode',
    'continue',
    'windsurf',
    'huggingface',
    'langchain',
    'invokeai',
    'comfyui',
    'chatbox',
    'copilot',
    'codeium',
    'tabnine',
    'lingma',
    'ollama',
    'antigravity',
    'codebuddy',
    'workbuddy',
    'doubao',
    'devin',
    'claude',
    'codex',
    'cursor',
    'trae',
    'cline',
    'gemini',
    'qwen',
    'kimi',
    'aider',
    'goose',
    'msty',
    'dify',
    'cody',
    'zed',
    'kilo',
    'grok',
    'zcode',
    'dsh',
    'jan',
    'roo',
    'v0'
  ],
  exactKeywords: new Set(['jan', 'roo', 'v0', 'zed', 'msty', 'dify', 'bolt']),
  skipPatterns: [/wechat/i, /weixin/i, /wecom/i, /dingtalk/i, /feishu/i, /lark/i, /agentsweep/i, /agent-sweep/i],
  skipApps: new Set([
    'trae',
    'traecn',
    'cursor',
    'windsurf',
    'claude',
    'code',
    'vscode',
    'visualstudiocode',
    'gemini',
    'workbuddy',
    'dsh',
    'codex'
  ]),
  cacheDirs: new Set([
    'cache',
    'code cache',
    'gpucache',
    'cacheddata',
    'cachedextensionvsixs',
    'cachedprofilesdata',
    'cachedextensions',
    'gpupersistentcache',
    'grshadercache',
    'shadercache',
    'scriptcache',
    'graphitedawncache',
    'dawngraphitecache',
    'dawnwebgpucache',
    'crashpad',
    'crash-reports',
    'logs',
    'log',
    'component_crx_cache',
    'extensions_crx_cache',
    'browsermetrics',
    'hyphen-data',
    'subresource filter',
    'certificaterevocation',
    'optimizationhints',
    'safetytips',
    'crowd deny',
    'zxcvbndata',
    'actorsafetylists'
  ]),
  serviceWorkerSubdirs: ['CacheStorage', 'ScriptCache'],
  skipTraversal: new Set([
    'models',
    'hub',
    'node_modules',
    '.git',
    'venv',
    '.venv',
    'site-packages',
    'extensions',
    'user-files',
    'conversations',
    'conversation-spill',
    'projects',
    'scratchpads',
    'workspace',
    'working-directories',
    'skills',
    'packs',
    'plugins',
    'bin',
    'binaries',
    'sessions',
    'user',
    'modulardata',
    'backups',
    'network',
    'webstorage',
    'indexeddb',
    'localstorage',
    'sessionstorage',
    'sandbox_envs_dir',
    'bases',
    'preinstalled-tools',
    'connector_runtime',
    'sdk_storage',
    'update',
    'update_data',
    'hot_fix',
    'aha',
    'gecko_cache',
    'doubao',
    'repair',
    'monitor',
    'file-tree-manifests',
    'connectors-marketplace-sources',
    'changes-detail',
    'blobs',
    'file-history',
    'audit-log',
    'security',
    'storage',
    'tencent-docx',
    'app',
    'mcp-servers',
    'profiles',
    'attachments',
    'dsh-runtimes',
    'our-free-model',
    'cli',
    'db',
    'rollout',
    'artifacts',
    'application'
  ]),
  /** 固定工具清单：每个工具允许多个候选根目录，只清理白名单缓存名 + 该工具附加项 */
  toolSpecs: [
    {
      key: 'doubao',
      name: '豆包（Doubao）',
      roots: ['%LOCALAPPDATA%/Doubao/User Data'],
      extraNames: ['downloads'],
      extraPrefixes: []
    },
    {
      key: 'codebuddy',
      name: 'CodeBuddy',
      roots: ['~/.codebuddy'],
      extraNames: ['traces', 'shell-snapshots'],
      extraPrefixes: []
    },
    {
      key: 'antigravity',
      name: 'Antigravity',
      roots: ['%APPDATA%/Antigravity'],
      extraNames: [],
      extraPrefixes: []
    },
    {
      key: 'codexruntimes',
      name: 'Codex 旧运行时',
      roots: ['~/.cache/codex-runtimes'],
      extraNames: [],
      extraPrefixes: ['codex-primary-runtime.previous-']
    },
    {
      key: 'devin',
      name: 'Devin',
      roots: ['%APPDATA%/devin', '~/.devin'],
      extraNames: [],
      extraPrefixes: []
    },
    {
      key: 'grok',
      name: 'Grok Build',
      roots: ['~/.grok'],
      extraNames: [],
      extraPrefixes: []
    },
    {
      key: 'opencode',
      name: 'OpenCode',
      roots: ['~/.cache/opencode', '~/.local/share/opencode'],
      extraNames: [],
      extraPrefixes: []
    },
    {
      key: 'kilo',
      name: 'Kilo Code',
      roots: ['~/.cache/kilo', '~/.local/share/kilo', '%APPDATA%/Kilo Desktop'],
      extraNames: [],
      extraPrefixes: []
    },
    {
      key: 'codeium',
      name: 'Codeium',
      roots: ['~/.codeium'],
      extraNames: [],
      extraPrefixes: []
    },
    {
      key: 'kimidesktop',
      name: 'Kimi 桌面版',
      roots: ['%APPDATA%/kimi-desktop'],
      extraNames: [],
      extraPrefixes: []
    }
  ],
  maxDepth: 6,
  maxDirsPerApp: 800,
  displayNames: {
    codex: 'Codex 桌面版',
    codexplusplus: 'Codex++',
    lmstudio: 'LM Studio',
    lmstudio2: 'LM Studio',
    ollama: 'Ollama',
    cherrystudio: 'Cherry Studio',
    chatbox: 'Chatbox',
    jan: 'Jan',
    msty: 'Msty',
    anythingllm: 'AnythingLLM',
    zed: 'Zed',
    goose: 'Goose',
    aider: 'Aider',
    opencode: 'OpenCode',
    copilot: 'GitHub Copilot',
    cline: 'Cline',
    gemini: 'Gemini',
    qwen: 'Qwen',
    kimi: 'Kimi',
    continue: 'Continue',
    lingma: '通义灵码',
    marscode: 'MarsCode',
    windsurf: 'Windsurf',
    cursor: 'Cursor',
    trae: 'Trae',
    claude: 'Claude',
    comfyui: 'ComfyUI',
    invokeai: 'InvokeAI',
    openwebui: 'Open WebUI',
    huggingface: 'HuggingFace',
    langchain: 'LangChain',
    dify: 'Dify',
    cody: 'Cody',
    codeium: 'Codeium',
    tabnine: 'Tabnine',
    'stable-diffusion': 'Stable Diffusion',
    antigravity: 'Antigravity',
    codebuddy: 'CodeBuddy',
    workbuddy: 'WorkBuddy',
    doubao: '豆包（Doubao）',
    devin: 'Devin',
    grok: 'Grok Build',
    zcode: 'ZCode',
    kilo: 'Kilo Code',
    dsh: 'DeepSeek（dsh）',
    codexruntimes: 'Codex 旧运行时',
    kimidesktop: 'Kimi 桌面版',
    'lm-studio': 'LM Studio'
  }
};

function expandPath(p) {
  const map = {
    '~': process.env.USERPROFILE || '',
    '%USERPROFILE%': process.env.USERPROFILE || '',
    '%APPDATA%': process.env.APPDATA || '',
    '%LOCALAPPDATA%': process.env.LOCALAPPDATA || '',
    '%TEMP%': process.env.TEMP || '',
    '%PROGRAMDATA%': process.env.PROGRAMDATA || '',
    '%SystemRoot%': process.env.SystemRoot || process.env.windir || 'C:\\Windows',
    '%SystemDrive%': process.env.SystemDrive || 'C:'
  };
  let out = String(p);
  for (const [token, value] of Object.entries(map)) {
    if (!value) continue;
    if (out === token) return value;
    if (out.startsWith(token + '/') || out.startsWith(token + '\\')) {
      out = value + out.slice(token.length);
      break;
    }
  }
  return out.replace(/\//g, '\\');
}

module.exports = { AGENTS, DEV_CACHES, DISCOVERY, expandPath };
