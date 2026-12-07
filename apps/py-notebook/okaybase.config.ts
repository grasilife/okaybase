import { defineOkayApp } from '@okaybase/sdk'

export default defineOkayApp({
  appId: 'py-agent-studio',
  name: 'PyAgent Studio',
  version: '1.0.0',
  tagline: '开箱即用的桌面 Python 脚本与数据可视化工作台',
  description:
    '打开即写的桌面 Python 工具箱，内置独立运行环境，无需折腾 Conda 或系统版本冲突。支持一键运行脚本、自动内联预览 SVG/PNG 数据图表，并把常用代码片段跨设备保存。',
  category: 'develop',
  accentColor: '#7c3aed',
  homepageUrl: 'http://127.0.0.1:4120',
  screenshots: ['/api/assets/screenshots/py-agent-studio-1.png'],
  releaseNotes: '• 内置独立 Python 3.12 运行环境，无需本机预先安装\n• 支持脚本生成的 SVG / PNG 数据图表自动内联渲染\n• 新增 ⌘ + Return 快捷键执行与跨端片段保存',
  features: [
    '内置独立 Python 运行环境，开箱即用不污染本机配置',
    '脚本生成的 SVG / PNG 图表自动内联可视化渲染，支持定位到访达',
    '支持快捷键 ⌘+Return 即时执行，代码片段可保存复用',
  ],
  author: 'OkayBase Labs',
  permissions: ['fs:workspace', 'tool:python', 'db:sync'],
  runtimes: {
    python: '3.12',
  },
})
