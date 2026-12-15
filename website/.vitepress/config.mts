import { defineConfig } from 'vitepress'

export default defineConfig({
  title: 'Deskflow DDC',
  base: '/deskflow-ddc/',
  cleanUrls: true,
  lastUpdated: true,
  head: [
    ['link', { rel: 'icon', type: 'image/png', href: '/deskflow-ddc/logo.png' }],
    ['meta', { name: 'theme-color', content: '#255d47' }],
  ],
  themeConfig: {
    logo: '/logo.png',
    search: {
      provider: 'local',
    },
    socialLinks: [
      { icon: 'github', link: 'https://github.com/Fantasy1316/deskflow-ddc' },
    ],
  },
  locales: {
    root: {
      label: '简体中文',
      lang: 'zh-CN',
      description: '一屏双机 · 自由切换 —— 结合显示器 DDC/CI 切源、Auto Switch 信号切屏与局域网键鼠剪贴板共享。',
      themeConfig: {
        nav: [
          { text: '使用指南', link: '/guide/getting-started' },
          { text: '显示器切屏', link: '/guide/display-switching' },
          { text: '兼容性清单', link: '/compatibility' },
          { text: '常见问题 Q&A', link: '/faq' },
          {
            text: '下载最新版',
            link: 'https://github.com/Fantasy1316/deskflow-ddc/releases/latest',
          },
        ],
        sidebar: {
          '/guide/': [
            {
              text: '使用指南',
              items: [
                { text: '快速开始', link: '/guide/getting-started' },
                { text: '显示器切屏与混合模式', link: '/guide/display-switching' },
                { text: '常见问题排查', link: '/guide/troubleshooting' },
              ],
            },
            {
              text: '参考资料',
              items: [
                { text: '常见问题（Q&A）', link: '/faq' },
                { text: '显示器切源兼容性清单', link: '/compatibility' },
              ],
            },
          ],
        },
        outline: { label: '本页目录' },
        docFooter: { prev: '上一页', next: '下一页' },
        lastUpdated: { text: '最后更新' },
        footer: {
          message: '基于 MIT 协议开源 · 局域网直连，数据留在你的设备之间',
          copyright: 'Copyright © 2026 Deskflow DDC Contributors',
        },
      },
    },
    en: {
      label: 'English',
      lang: 'en-US',
      description: 'One Monitor, Two Computers — Switch monitor inputs via DDC/CI or Auto Switch while sharing keyboard, mouse, clipboard, and files over LAN.',
      themeConfig: {
        nav: [
          { text: 'Guide', link: '/en/guide/getting-started' },
          { text: 'Display Switching', link: '/en/guide/display-switching' },
          { text: 'Compatibility', link: '/en/compatibility' },
          { text: 'FAQ', link: '/en/faq' },
          {
            text: 'Download',
            link: 'https://github.com/Fantasy1316/deskflow-ddc/releases/latest',
          },
        ],
        sidebar: {
          '/en/guide/': [
            {
              text: 'User Guide',
              items: [
                { text: 'Getting Started', link: '/en/guide/getting-started' },
                { text: 'Display Switching & Hybrid Mode', link: '/en/guide/display-switching' },
                { text: 'Troubleshooting', link: '/en/guide/troubleshooting' },
              ],
            },
            {
              text: 'Reference',
              items: [
                { text: 'FAQ', link: '/en/faq' },
                { text: 'Monitor Compatibility List', link: '/en/compatibility' },
              ],
            },
          ],
        },
        footer: {
          message: 'Released under the MIT License · Direct LAN sync, your data stays local.',
          copyright: 'Copyright © 2026 Deskflow DDC Contributors',
        },
      },
    },
  },
})
