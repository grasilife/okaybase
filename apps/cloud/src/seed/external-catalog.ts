import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import type { CloudDb } from '../db/index.js'
import { appReviews, apps } from '../db/schema.js'

export interface ExternalAppSeed {
  appId: string
  name: string
  version: string
  tagline: string
  description: string
  category: 'agents' | 'develop' | 'create' | 'utilities'
  accentColor: string
  author: string
  homepageUrl: string
  releaseNotes: string
  featuredRank: number
  downloadsCount: number
  features: string[]
  platforms: {
    macos?: {
      kind: 'dmg' | 'zip' | 'pkg' | 'cli' | 'webpage'
      url: string
      installCommand?: string
      sizeLabel?: string
      bundleName?: string
      cliBin?: string
    }
    windows?: {
      kind: 'exe' | 'msi' | 'cli' | 'webpage'
      url: string
      installCommand?: string
      sizeLabel?: string
    }
  }
  reviews: Array<{ authorName: string; rating: number; title: string; body: string }>
}

export const EXTERNAL_CATALOG_SEEDS: ExternalAppSeed[] = [
  {
    appId: 'claude-desktop',
    name: 'Claude',
    version: '0.9.3',
    tagline: 'Anthropic 官方桌面 AI 助手，原生支持 MCP 本地工具协议',
    description:
      'Claude 桌面端将 Anthropic 前沿模型带入你的工作流，内置快捷键全局呼出、文件拖拽分析、Artifacts 实时预览以及标准 MCP 本机工具连接能力。',
    category: 'agents',
    accentColor: '#D97757',
    author: 'Anthropic',
    homepageUrl: 'https://claude.ai/download',
    releaseNotes: '• 优化 macOS 全局呼出响应速度\n• 增强桌面端 MCP 本地服务自动重连机制\n• 修复超长上下文滚动卡顿问题',
    featuredRank: 1,
    downloadsCount: 18420,
    features: [
      '支持全局快捷键随时呼出对话与截屏提问',
      '原生兼容 Model Context Protocol (MCP) 连接本地文件系统与数据库',
      'macOS 与 Windows 双端桌面体验，与网页版历史同步',
    ],
    platforms: {
      macos: {
        kind: 'webpage',
        url: 'https://claude.ai/download',
        sizeLabel: '98 MB',
        bundleName: 'Claude.app',
      },
      windows: {
        kind: 'webpage',
        url: 'https://claude.ai/download',
        sizeLabel: '92 MB',
      },
    },
    reviews: [
      { authorName: '林致远', rating: 5, title: '写方案与接入 MCP 必备', body: '配好 MCP 以后直接读本地工程，体验比开网页方便太多。' },
      { authorName: 'Chen Wei', rating: 5, title: '桌面端启动很快', body: '日常写作和代码审查主力工具，全局快捷键很好用。' },
    ],
  },
  {
    appId: 'claude-code',
    name: 'Claude Code',
    version: '1.0.24',
    tagline: 'Anthropic 终端智能编程 Agent，自动读库改代码与跑测试',
    description:
      '直接驻留在终端与 IDE 中的自主编码 Agent。能够理解整个代码仓库上下文、跨文件重构、执行命令与 Git 操作，加速日常研发与排障。',
    category: 'agents',
    accentColor: '#C25B3A',
    author: 'Anthropic',
    homepageUrl: 'https://docs.anthropic.com/en/docs/claude-code/overview',
    releaseNotes: '• 提升大型 Monorepo 上下文检索速度\n• 优化并行工具调用与权限确认体验',
    featuredRank: 2,
    downloadsCount: 15910,
    features: [
      '直接在项目根目录理解架构，无需手动复制粘贴文件',
      '自动修改多文件代码并调用本地测试验证通过',
      '支持斜杠命令与自定义 Hook 工作流',
    ],
    platforms: {
      macos: {
        kind: 'cli',
        url: 'https://docs.anthropic.com/en/docs/claude-code/overview',
        installCommand: 'npm install -g @anthropic-ai/claude-code',
        sizeLabel: 'CLI · 18 MB',
        cliBin: 'claude',
      },
      windows: {
        kind: 'cli',
        url: 'https://docs.anthropic.com/en/docs/claude-code/overview',
        installCommand: 'npm install -g @anthropic-ai/claude-code',
        sizeLabel: 'CLI · 18 MB',
      },
    },
    reviews: [
      { authorName: '王宇航', rating: 5, title: '重度仓库重构神器', body: '通过商店一键安装后终端直接可用，省心很多。' },
    ],
  },
  {
    appId: 'openai-codex',
    name: 'OpenAI Codex',
    version: '0.32.0',
    tagline: 'OpenAI 官方本地编程 Agent CLI，支持轻量沙箱执行',
    description:
      'OpenAI 开源终端编程 Agent，可在受控沙箱下阅读工程、运行脚本并自动完成功能开发与缺陷修复，兼顾本地敏捷与安全性。',
    category: 'agents',
    accentColor: '#10A37F',
    author: 'OpenAI',
    homepageUrl: 'https://github.com/openai/codex',
    releaseNotes: '• 增强多步执行审批策略\n• 支持更流畅的 diff 审阅与终端输出展示',
    featuredRank: 3,
    downloadsCount: 14260,
    features: [
      '命令行零侵入接入现有 Git 项目',
      '内置命令执行白名单与只读/自动审批模式切换',
      '支持 macOS 与 Windows / WSL 跨平台开发',
    ],
    platforms: {
      macos: {
        kind: 'cli',
        url: 'https://github.com/openai/codex',
        installCommand: 'npm install -g @openai/codex',
        sizeLabel: 'CLI · 22 MB',
        cliBin: 'codex',
      },
      windows: {
        kind: 'cli',
        url: 'https://github.com/openai/codex',
        installCommand: 'npm install -g @openai/codex',
        sizeLabel: 'CLI · 22 MB',
      },
    },
    reviews: [
      { authorName: 'Alex Liu', rating: 5, title: '沙箱策略很清晰', body: '修 bug 跑单测一把过，配合终端开发非常顺手。' },
    ],
  },
  {
    appId: 'cursor',
    name: 'Cursor',
    version: '0.48.9',
    tagline: '新一代 AI 原生代码编辑器，支持 Tab 智能补全与 Agent 编程',
    description:
      '专为与 AI 结对编程打造的代码编辑器。兼容海量 VS Code 插件体系，提供全库索引问答、多文件 Agent 协同编辑与智能补全。',
    category: 'develop',
    accentColor: '#111827',
    author: 'Anysphere',
    homepageUrl: 'https://www.cursor.com/downloads',
    releaseNotes: '• 提升大型工作区索引命中率\n• 优化 Composer 多文件变更审查面板',
    featuredRank: 4,
    downloadsCount: 24800,
    features: [
      '预测光标下一步跳转与整段补全',
      '自然语言驱动跨文件重构与终端执行',
      '无缝迁移现有 VS Code 主题、快捷键与扩展',
    ],
    platforms: {
      macos: {
        kind: 'webpage',
        url: 'https://www.cursor.com/downloads',
        sizeLabel: '165 MB',
        bundleName: 'Cursor.app',
      },
      windows: {
        kind: 'webpage',
        url: 'https://www.cursor.com/downloads',
        sizeLabel: '148 MB',
      },
    },
    reviews: [
      { authorName: '张子涵', rating: 5, title: '每天写代码主力 IDE', body: 'Tab 预测太准了，几乎不用敲重复样板代码。' },
    ],
  },
  {
    appId: 'ollama',
    name: 'Ollama',
    version: '0.6.5',
    tagline: '本机一键拉取并运行 Llama / Qwen / DeepSeek 开源大模型',
    description:
      '轻量级本地大模型引擎与菜单栏控制端。支持离线运行主流开源大语言模型与视觉模型，并自动暴露标准 OpenAI / REST 本地推理接口。',
    category: 'agents',
    accentColor: '#18181B',
    author: 'Ollama',
    homepageUrl: 'https://ollama.com/download',
    releaseNotes: '• 优化 Apple Silicon Metal 显存调度\n• 原生支持多款多模态视觉开源模型',
    featuredRank: 5,
    downloadsCount: 19340,
    features: [
      '支持直接下载安装 macOS 版到 ~/Applications 菜单栏常驻',
      '一条命令拉取 Qwen、DeepSeek、Llama、Gemma 等模型',
      '完美搭配 OkayBase 应用本地 BYOK 零费用离线推理',
    ],
    platforms: {
      macos: {
        kind: 'zip',
        url: 'https://ollama.com/download/Ollama-darwin.zip',
        sizeLabel: '74 MB · 直接安装',
        bundleName: 'Ollama.app',
        cliBin: 'ollama',
      },
      windows: {
        kind: 'exe',
        url: 'https://ollama.com/download/OllamaSetup.exe',
        sizeLabel: '190 MB',
      },
    },
    reviews: [
      { authorName: '顾明远', rating: 5, title: '可直接商店一键安装到应用程序', body: '点获取就能直接下完解压进 ~/Applications，跑本地模型最方便的工具。' },
    ],
  },
  {
    appId: 'chatgpt-desktop',
    name: 'ChatGPT',
    version: '1.2025.098',
    tagline: 'OpenAI 官方桌面应用，支持 Option+Space 全局语音与屏幕协同',
    description:
      'OpenAI 官方推出的原生桌面客户端，可联动 Xcode、VS Code 与终端上下文辅助排查问题，并支持高清语音对话。',
    category: 'agents',
    accentColor: '#0F172A',
    author: 'OpenAI',
    homepageUrl: 'https://openai.com/chatgpt/download/',
    releaseNotes: '• 扩展桌面应用协同读取窗口列表\n• 提升语音实时响应稳定性',
    featuredRank: 6,
    downloadsCount: 21500,
    features: [
      'Option + Space 全局轻量浮窗提问',
      '支持联动编辑器窗口内容辅助分析问题',
      '原生 macOS 与 Windows 客户端',
    ],
    platforms: {
      macos: {
        kind: 'webpage',
        url: 'https://openai.com/chatgpt/download/',
        sizeLabel: '86 MB',
        bundleName: 'ChatGPT.app',
      },
      windows: {
        kind: 'webpage',
        url: 'https://openai.com/chatgpt/download/',
        sizeLabel: '79 MB',
      },
    },
    reviews: [
      { authorName: 'Sarah K', rating: 5, title: '浮窗呼出极快', body: '原生 App 的体验还是比浏览器页签稳很多。' },
    ],
  },
  {
    appId: 'cherry-studio',
    name: 'Cherry Studio',
    version: '1.2.10',
    tagline: '全能跨平台多模型桌面客户端，支持知识库与 300+ 智能助手',
    description:
      '热门开源多模型桌面工作台，统一聚合 OpenAI、Claude、Gemini、DeepSeek 与本地 Ollama，支持本地知识库 RAG 与多助手同屏对比。',
    category: 'agents',
    accentColor: '#E11D48',
    author: 'CherryHQ',
    homepageUrl: 'https://cherry-ai.com/download',
    releaseNotes: '• 优化本地知识库向量检索性能\n• 新增多服务商快捷键切换',
    featuredRank: 7,
    downloadsCount: 13200,
    features: [
      '一站配置云端大模型 API 与本地 Ollama',
      '内置文档知识库解析与多助手预置模板',
      '同时覆盖 macOS 与 Windows 双桌面系统',
    ],
    platforms: {
      macos: {
        kind: 'webpage',
        url: 'https://cherry-ai.com/download',
        sizeLabel: '112 MB',
        bundleName: 'Cherry Studio.app',
      },
      windows: {
        kind: 'webpage',
        url: 'https://cherry-ai.com/download',
        sizeLabel: '98 MB',
      },
    },
    reviews: [
      { authorName: '周思成', rating: 5, title: '切换多模型很顺手', body: '同一个问题直接对比几个模型结果很实用。' },
    ],
  },
  {
    appId: 'vscode',
    name: 'Visual Studio Code',
    version: '1.99.0',
    tagline: '微软官方跨平台代码编辑器，海量大语言模型与语言扩展生态',
    description:
      '轻量高速且扩展生态极其完善的桌面编辑器，支持一键下载通用版安装包并直接装入应用程序目录。',
    category: 'develop',
    accentColor: '#007ACC',
    author: 'Microsoft',
    homepageUrl: 'https://code.visualstudio.com/Download',
    releaseNotes: '• 提升 Copilot Agent 编辑流稳定性\n• 优化终端与远程开发扩展加载速度',
    featuredRank: 8,
    downloadsCount: 28900,
    features: [
      '支持商店内直接流式下载 macOS Universal 版并解压安装',
      '内置 Git 版本管理、调试器与远程 SSH 开发',
      '兼容全部主流前端、Python、Rust 与 Go 工具链',
    ],
    platforms: {
      macos: {
        kind: 'zip',
        url: 'https://code.visualstudio.com/sha/download?build=stable&os=darwin-universal',
        sizeLabel: '132 MB · 直接安装',
        bundleName: 'Visual Studio Code.app',
      },
      windows: {
        kind: 'exe',
        url: 'https://code.visualstudio.com/sha/download?build=stable&os=win32-x64-user',
        sizeLabel: '96 MB',
      },
    },
    reviews: [
      { authorName: '赵一鸣', rating: 5, title: '常青树开发工具', body: '从商店直接拉 Universal 包免去手动去官网点下载。' },
    ],
  },
  {
    appId: 'raycast',
    name: 'Raycast',
    version: '1.95.2',
    tagline: 'Mac 极速启动器与 AI 命令中心，键盘流效率天花板',
    description:
      '替代系统聚焦搜索的高效启动器，集成了剪贴板历史、窗口分屏、脚本命令、插件商店与一键 AI 快捷指令。',
    category: 'utilities',
    accentColor: '#FF6363',
    author: 'Raycast',
    homepageUrl: 'https://www.raycast.com/',
    releaseNotes: '• 优化 AI Quicklinks 与自定义脚本搜索速度\n• 新增多款效率扩展快捷动作',
    featuredRank: 9,
    downloadsCount: 16750,
    features: [
      '毫秒级应用启动、文件搜索与窗口布局切换',
      '内置剪贴板历史记录与常用文本片段',
      '海量开发者插件，键盘不离手完成工作',
    ],
    platforms: {
      macos: {
        kind: 'webpage',
        url: 'https://www.raycast.com/',
        sizeLabel: '64 MB',
        bundleName: 'Raycast.app',
      },
    },
    reviews: [
      { authorName: '何嘉诚', rating: 5, title: 'Mac 装机第一件事就是装它', body: '剪贴板历史和窗口管理已经彻底离不开。' },
    ],
  },
  {
    appId: 'lm-studio',
    name: 'LM Studio',
    version: '0.3.14',
    tagline: '可视化搜索、下载与调试本地 GGUF / MLX 大模型',
    description:
      '专为 Apple Silicon 与桌面 GPU 优化的本地推理工作台，可视化调节上下文窗口、量化版本、KV Cache 与本地 OpenAI API Server。',
    category: 'agents',
    accentColor: '#4F46E5',
    author: 'LM Studio',
    homepageUrl: 'https://lmstudio.ai/',
    releaseNotes: '• 提升 Apple Silicon MLX 推理吞吐\n• 改进本地模型库管理界面',
    featuredRank: 10,
    downloadsCount: 11800,
    features: [
      '无需命令行即可搜索与量化选型开源模型',
      'Mac 原生支持 MLX 高速加速引擎',
      '一键启动兼容 /v1/chat/completions 的本机端口',
    ],
    platforms: {
      macos: {
        kind: 'webpage',
        url: 'https://lmstudio.ai/',
        sizeLabel: '185 MB',
        bundleName: 'LM Studio.app',
      },
      windows: {
        kind: 'webpage',
        url: 'https://lmstudio.ai/',
        sizeLabel: '210 MB',
      },
    },
    reviews: [],
  },
  {
    appId: 'jan-ai',
    name: 'Jan',
    version: '0.5.16',
    tagline: '开源离线个人 AI 工作站，本地隐私优先的 ChatGPT 替代',
    description:
      '100% 本地运行的开源桌面 AI 应用，所有对话历史与本地模型均存放在你自己的硬盘上，也支持扩展接入云端模型。',
    category: 'agents',
    accentColor: '#059669',
    author: 'Menlo Research',
    homepageUrl: 'https://jan.ai/',
    releaseNotes: '• 优化本地对话线程加载性能\n• 修复部分扩展插件图标显示',
    featuredRank: 11,
    downloadsCount: 8420,
    features: [
      '纯本地数据目录存储，断网也能正常对话',
      '内置模型市场，自动匹配显存容量',
      '跨 macOS、Windows 与 Linux 支持',
    ],
    platforms: {
      macos: {
        kind: 'webpage',
        url: 'https://jan.ai/',
        sizeLabel: '94 MB',
        bundleName: 'Jan.app',
      },
      windows: {
        kind: 'webpage',
        url: 'https://jan.ai/',
        sizeLabel: '91 MB',
      },
    },
    reviews: [],
  },
  {
    appId: 'windsurf',
    name: 'Windsurf',
    version: '1.7.2',
    tagline: 'Cascade Agent 深度融合的智能编程 IDE',
    description:
      '内置深度上下文理解引擎的现代代码编辑器，能在规划任务、编辑代码与终端命令执行之间丝滑协同。',
    category: 'develop',
    accentColor: '#0D9488',
    author: 'Codeium',
    homepageUrl: 'https://windsurf.com/editor',
    releaseNotes: '• Cascade 流程上下文记忆更稳定\n• 新增更多语言智能提示支持',
    featuredRank: 12,
    downloadsCount: 10940,
    features: [
      'Cascade Agent 多步骤规划与自动修错',
      '实时代码预览与一键应用 diff 改动',
      '完整支持 macOS 与 Windows',
    ],
    platforms: {
      macos: {
        kind: 'webpage',
        url: 'https://windsurf.com/editor',
        sizeLabel: '158 MB',
        bundleName: 'Windsurf.app',
      },
      windows: {
        kind: 'webpage',
        url: 'https://windsurf.com/editor',
        sizeLabel: '146 MB',
      },
    },
    reviews: [],
  },
  {
    appId: 'zed',
    name: 'Zed',
    version: '0.181.5',
    tagline: 'Rust 编写的 GPU 加速超快代码编辑器，原生集成 AI 助手',
    description:
      '告别输入延迟的多人协同代码编辑器，结合原生性能与 Inline Assistant 行内改写能力，适合追求极致流畅度的开发者。',
    category: 'develop',
    accentColor: '#0284C7',
    author: 'Zed Industries',
    homepageUrl: 'https://zed.dev/download',
    releaseNotes: '• 提升 Git 面板响应速度\n• 扩展行内 AI 辅助模型配置',
    featuredRank: 13,
    downloadsCount: 9380,
    features: [
      'Rust + Metal 原生渲染，打开超大文件毫秒响应',
      '内置行内 AI 助手与 Agent 面板',
      '支持实时多人音视频结对编写代码',
    ],
    platforms: {
      macos: {
        kind: 'webpage',
        url: 'https://zed.dev/download',
        sizeLabel: '52 MB',
        bundleName: 'Zed.app',
      },
      windows: {
        kind: 'webpage',
        url: 'https://zed.dev/download',
        sizeLabel: '48 MB',
      },
    },
    reviews: [],
  },
  {
    appId: 'warp',
    name: 'Warp',
    version: '0.2025.04',
    tagline: 'AI 加持的现代 GPU 终端，命令分块与错误自然语言解释',
    description:
      '将命令行重构为现代输入编辑器的智能终端。自动将每次命令与输出分块归档，并在报错时即时给出修复命令。',
    category: 'develop',
    accentColor: '#0F766E',
    author: 'Warp',
    homepageUrl: 'https://www.warp.dev/download',
    releaseNotes: '• AI Agent Mode 自动建议下一步命令\n• 改进分屏与会话共享体验',
    featuredRank: 14,
    downloadsCount: 11250,
    features: [
      '支持像普通文本框一样使用鼠标和快捷键编辑命令行',
      '遇到构建报错直接一键询问 AI 修复命令',
      '支持共享常用命令模板与环境变量',
    ],
    platforms: {
      macos: {
        kind: 'webpage',
        url: 'https://www.warp.dev/download',
        sizeLabel: '76 MB',
        bundleName: 'Warp.app',
      },
      windows: {
        kind: 'webpage',
        url: 'https://www.warp.dev/download',
        sizeLabel: '72 MB',
      },
    },
    reviews: [],
  },
  {
    appId: 'docker-desktop',
    name: 'Docker Desktop',
    version: '4.40.0',
    tagline: '本地容器与微服务编排标准工具，一键拉起数据库与云底座',
    description:
      '开发者最常用的容器可视化管理桌面端，快速运行 PostgreSQL、Redis 与跨架构构建环境。',
    category: 'develop',
    accentColor: '#1D63ED',
    author: 'Docker Inc.',
    homepageUrl: 'https://www.docker.com/products/docker-desktop/',
    releaseNotes: '• 缩短 macOS VirtioFS 文件挂载 I/O 延迟\n• 内置更直观的容器日志与内存占用监控',
    featuredRank: 15,
    downloadsCount: 17600,
    features: [
      'Apple Silicon 与 x86_64 多架构镜像一键构建与模拟',
      '图形化管理容器卷、网络与 Compose 服务栈',
      'macOS 与 Windows 一致体验',
    ],
    platforms: {
      macos: {
        kind: 'webpage',
        url: 'https://www.docker.com/products/docker-desktop/',
        sizeLabel: '540 MB',
        bundleName: 'Docker.app',
      },
      windows: {
        kind: 'webpage',
        url: 'https://www.docker.com/products/docker-desktop/',
        sizeLabel: '510 MB',
      },
    },
    reviews: [],
  },
  {
    appId: 'figma',
    name: 'Figma',
    version: '125.1.8',
    tagline: '团队实时 UI 设计、原型交互与设计系统交付桌面端',
    description:
      '业界标准云端协同设计工具的独立桌面端，提供多标签画布流畅渲染、本地字体读取与 Dev Mode 标注代码生成。',
    category: 'create',
    accentColor: '#F24E1E',
    author: 'Figma',
    homepageUrl: 'https://www.figma.com/downloads/',
    releaseNotes: '• Dev Mode 标注导出与组件规范预览升级\n• 降低大型设计稿画布缩放卡顿',
    featuredRank: 16,
    downloadsCount: 19200,
    features: [
      '独立多窗口与标签页管理复杂设计工程',
      '直接调用本机安装字体，告别网页缺失字体',
      'macOS 与 Windows 原生桌面安装包',
    ],
    platforms: {
      macos: {
        kind: 'webpage',
        url: 'https://www.figma.com/downloads/',
        sizeLabel: '95 MB',
        bundleName: 'Figma.app',
      },
      windows: {
        kind: 'webpage',
        url: 'https://www.figma.com/downloads/',
        sizeLabel: '92 MB',
      },
    },
    reviews: [],
  },
  {
    appId: 'obs-studio',
    name: 'OBS Studio',
    version: '31.0.2',
    tagline: '开源专业录屏与多机位推流软件，硬件编码零水印',
    description:
      '全球最受欢迎的免费开源录制与直播工作站，支持 macOS ScreenCaptureKit 与硬件编解码加速。',
    category: 'create',
    accentColor: '#302E31',
    author: 'OBS Project',
    homepageUrl: 'https://obsproject.com/download',
    releaseNotes: '• 提升 macOS Sequoia 窗口采集兼容性\n• 支持更低延迟的音视频多轨同步录制',
    featuredRank: 17,
    downloadsCount: 14100,
    features: [
      '支持高清 60fps 屏幕录制与多音轨分离保存',
      '无广告、无水印、可配合插件扩展虚拟背景',
      '搭配 Media AI Studio 一键剪辑导出',
    ],
    platforms: {
      macos: {
        kind: 'webpage',
        url: 'https://obsproject.com/download',
        sizeLabel: '148 MB',
        bundleName: 'OBS.app',
      },
      windows: {
        kind: 'webpage',
        url: 'https://obsproject.com/download',
        sizeLabel: '132 MB',
      },
    },
    reviews: [],
  },
  {
    appId: 'capcut',
    name: 'CapCut',
    version: '5.8.0',
    tagline: '全能跨端视频剪辑桌面端，智能字幕识别与特效模板库',
    description:
      '兼顾易用性与多轨剪辑效率的桌面视频工坊，内置语音自动转字幕、智能抠像与丰富转场音频库。',
    category: 'create',
    accentColor: '#18181B',
    author: 'CapCut',
    homepageUrl: 'https://www.capcut.com/tools/desktop-video-editor',
    releaseNotes: '• 新增多语言自动字幕对齐能力\n• 优化 4K 多轨时间轴流畅度',
    featuredRank: 18,
    downloadsCount: 15800,
    features: [
      '磁性多轨道剪辑与关键帧动画调节',
      '一键识别语音生成双语字幕',
      '支持 macOS 与 Windows',
    ],
    platforms: {
      macos: {
        kind: 'webpage',
        url: 'https://www.capcut.com/tools/desktop-video-editor',
        sizeLabel: '620 MB',
        bundleName: 'CapCut.app',
      },
      windows: {
        kind: 'webpage',
        url: 'https://www.capcut.com/tools/desktop-video-editor',
        sizeLabel: '580 MB',
      },
    },
    reviews: [],
  },
  {
    appId: 'obsidian',
    name: 'Obsidian',
    version: '1.8.9',
    tagline: '本地 Markdown 双向链接知识库，私有化长期主义笔记工具',
    description:
      '基于纯本地 Markdown 文件夹构建的个人知识网络，具备关系图谱、画布白板与千余款社区插件。',
    category: 'utilities',
    accentColor: '#7C3AED',
    author: 'Obsidian',
    homepageUrl: 'https://obsidian.md/download',
    releaseNotes: '• 提升百万字大型知识库全文检索响应\n• 改进表格编辑器与 Canvas 白板交互',
    featuredRank: 19,
    downloadsCount: 14900,
    features: [
      '全部笔记以纯文本 .md 保存在本地目录，永不锁定格式',
      '双向链接与知识关系图谱可视化灵感关联',
      '丰富社区插件生态轻松对接各类 AI 助手',
    ],
    platforms: {
      macos: {
        kind: 'webpage',
        url: 'https://obsidian.md/download',
        sizeLabel: '122 MB',
        bundleName: 'Obsidian.app',
      },
      windows: {
        kind: 'webpage',
        url: 'https://obsidian.md/download',
        sizeLabel: '116 MB',
      },
    },
    reviews: [],
  },
  {
    appId: 'notion',
    name: 'Notion',
    version: '4.7.2',
    tagline: '文档、数据库与 AI 知识工作区一体化的协作桌面端',
    description:
      '集笔记、团队维基、项目管理与 Notion AI 于一身的多端办公工作台，让复杂项目梳理变得清晰有序。',
    category: 'utilities',
    accentColor: '#1F2937',
    author: 'Notion Labs',
    homepageUrl: 'https://www.notion.com/desktop',
    releaseNotes: '• 优化离线文档缓存与页面秒开体验\n• 强化多维数据库看板过滤筛选',
    featuredRank: 20,
    downloadsCount: 16300,
    features: [
      '模块化 Block 编辑与可自由组合的表格/看板视图',
      '内置文档总结、翻译与代办提取能力',
      'Mac 与 Windows 全平台无缝同步',
    ],
    platforms: {
      macos: {
        kind: 'webpage',
        url: 'https://www.notion.com/desktop',
        sizeLabel: '138 MB',
        bundleName: 'Notion.app',
      },
      windows: {
        kind: 'webpage',
        url: 'https://www.notion.com/desktop',
        sizeLabel: '126 MB',
      },
    },
    reviews: [],
  },
]

export async function seedExternalCatalog(db: CloudDb): Promise<void> {
  for (const item of EXTERNAL_CATALOG_SEEDS) {
    const metadata = {
      tagline: item.tagline,
      category: item.category,
      accentColor: item.accentColor,
      features: item.features,
      author: item.author,
      homepageUrl: item.homepageUrl,
      releaseNotes: item.releaseNotes,
      screenshots: [`/api/assets/preview/${item.appId}.svg`],
      platforms: item.platforms,
      featuredRank: item.featuredRank,
      downloadsCount: item.downloadsCount,
    }

    await db
      .insert(apps)
      .values({
        appId: item.appId,
        ownerUserId: 'system-external-curator',
        name: item.name,
        description: item.description,
        listingType: 'external',
        trust: 'verified',
        latestVersion: item.version,
        permissions: [],
        runtimes: {},
        metadata,
      })
      .onConflictDoUpdate({
        target: apps.appId,
        set: {
          name: item.name,
          description: item.description,
          listingType: 'external',
          trust: 'verified',
          latestVersion: item.version,
          metadata,
          updatedAt: new Date(),
        },
      })

    const existingReviews = await db
      .select()
      .from(appReviews)
      .where(eq(appReviews.appId, item.appId))
      .limit(1)

    if (existingReviews.length === 0) {
      for (const rev of item.reviews) {
        await db.insert(appReviews).values({
          id: `rev_${randomUUID()}`,
          appId: item.appId,
          userId: 'seed-reviewer',
          authorName: rev.authorName,
          rating: rev.rating,
          title: rev.title,
          body: rev.body,
        })
      }
    }
  }
}
