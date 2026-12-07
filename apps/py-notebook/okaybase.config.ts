import { defineOkayApp } from '@okaybase/sdk'

export default defineOkayApp({
  appId: 'py-agent-studio',
  name: 'PyAgent Studio',
  version: '1.0.0',
  tagline: '零配置隔离 Python 工作台 · AI 代码解释 · 跨端代码段同步',
  description:
    '无需用户在电脑预装 Python 或配置 Conda/Pipenv：点击「获取」即可在基座内置的 uv 隔离沙箱中直接运行 Python 脚本，并结合 AI 网关自动解释与生成代码。',
  category: 'develop',
  accentColor: '#7c3aed',
  features: [
    '基座自动管理独立 uv Python 虚拟环境，应用之间互不污染',
    '内置系统环境体检、数据报表生成与目录分析等开箱示例',
    '支持用 AI 网关即时解释运行结果与重构脚本，笔记跨端同步',
  ],
  author: 'OkayBase Labs',
  permissions: ['fs:workspace', 'tool:python', 'ai:chat', 'db:sync'],
  runtimes: {
    python: '3.12',
  },
})
