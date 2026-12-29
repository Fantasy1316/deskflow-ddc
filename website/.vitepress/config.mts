import { defineConfig, type HeadConfig } from 'vitepress'

const SITE_ORIGIN = 'https://fantasy1316.github.io'
const BASE_PATH = '/deskflow-ddc/'
const SITE_URL = `${SITE_ORIGIN}${BASE_PATH}`
const OG_IMAGE_ZH = `${SITE_URL}dashboard.jpg`
const OG_IMAGE_EN = `${SITE_URL}dashboard-en.jpg`

const ZH_KEYWORDS =
  'Deskflow DDC, 一屏双机, 软件 KVM, DDC/CI 切换输入源, 显示器切源软件, Mac Windows 共用显示器, 对端代理 DDC, Signal Switch 信号切屏, 跨设备音频转发, 键鼠共享, 局域网文件传输'
const EN_KEYWORDS =
  'Deskflow DDC, software KVM, DDC/CI monitor input switch, share one monitor two computers, Mac Windows KVM, Peer DDC Proxy, Signal Switch fallback, LAN audio forwarding, keyboard mouse sharing, LAN file transfer'

function pagePathFromRelative(relativePath: string): string {
  const clean = relativePath
    .replace(/(^|\/)index\.md$/, '$1')
    .replace(/\.md$/, '')
  return clean
}

function buildSoftwareJsonLd(isEn: boolean) {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Deskflow DDC',
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'macOS 14+, Windows 10, Windows 11, Ubuntu 24.04',
    url: isEn ? `${SITE_URL}en/` : SITE_URL,
    downloadUrl: 'https://github.com/Fantasy1316/deskflow-ddc/releases/latest',
    image: isEn ? OG_IMAGE_EN : OG_IMAGE_ZH,
    license: 'https://opensource.org/licenses/MIT',
    description: isEn
      ? 'Open-source software KVM combining DDC/CI, Peer DDC Proxy & Signal Switch monitor input switching with encrypted LAN keyboard, mouse, clipboard, file, and audio sharing.'
      : '免费开源的一屏双机软件 KVM：结合 DDC/CI、对端代理 DDC 与 Signal Switch 显示器切源，以及局域网加密键鼠、剪贴板、文件与低延迟音频共享。',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
  }
}

function buildFaqJsonLd(isEn: boolean) {
  const entries = isEn
    ? [
        [
          'Does Deskflow DDC work with Apple Studio Display or Pro Display XDR?',
          'No for input switching, because both displays only have a single Thunderbolt input. You can still use Deskflow DDC for keyboard/mouse sharing, clipboard sync, and file transfer.',
        ],
        [
          'How is Deskflow DDC different from upstream Deskflow or Barrier?',
          'Deskflow DDC bundles Deskflow 1.27.0 offline and adds coordinated monitor input switching (DDC/CI and Auto Switch signal fallback), encrypted LAN file transfer, and clipboard file copy/paste.',
        ],
        [
          'Do my keystrokes, clipboard, or files go through any cloud server?',
          'Never. Everything runs strictly peer-to-peer over your local network with 256-bit pre-shared keys, AES-256-GCM encryption, and pinned TLS fingerprints.',
        ],
        [
          'Does Intel Mac support DDC Capabilities probing and Auto Switch signal fallback?',
          'Yes. Both Apple Silicon and Intel Macs on macOS 14+ include native DDC/CI, MCCS Capabilities probing, and Auto Switch signal fallback.',
        ],
      ]
    : [
        [
          '苹果 Studio Display / Pro Display XDR 支持切屏吗？',
          '不支持视频源切换，因为机身只有一个雷电输入口；但仍可用于键鼠共享、剪贴板与文件传输。',
        ],
        [
          '和原版 Deskflow / Barrier / Synergy 有什么区别？',
          'Deskflow DDC 内置 Deskflow 1.27.0 核心，并整合了显示器 DDC/CI 切源、Auto Switch 信号切屏、混合切屏、局域网加密文件传输与剪贴板文件复制粘贴。',
        ],
        [
          '我的按键、剪贴板和文件会上传到云端吗？',
          '不会。所有通信全部在本地局域网内点对点直连，采用 256 位配对密钥 + AES-256-GCM 加密与 TLS 证书指纹锁定。',
        ],
        [
          'Intel Mac 支持 DDC 探测和 Auto Switch 信号切屏吗？',
          '支持。Apple Silicon 与 Intel Mac（macOS 14+）均已内置原生 DDC/CI、MCCS Capabilities 探测与 Auto Switch 信号切屏。',
        ],
      ]

  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: entries.map(([q, a]) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: a,
      },
    })),
  }
}

export default defineConfig({
  title: 'Deskflow DDC',
  base: BASE_PATH,
  cleanUrls: true,
  lastUpdated: true,
  sitemap: {
    hostname: SITE_URL,
  },
  head: [
    ['link', { rel: 'icon', type: 'image/png', href: `${BASE_PATH}logo.png` }],
    ['meta', { name: 'theme-color', content: '#1a1b1f' }],
    ['meta', { name: 'robots', content: 'index, follow' }],
  ],
  transformHead({ pageData }) {
    const head: HeadConfig[] = []
    const relPath = pagePathFromRelative(pageData.relativePath)
    const isEn = relPath === 'en/' || relPath.startsWith('en/')
    const zhRel = isEn ? relPath.replace(/^en\//, '') : relPath
    const enRel = isEn ? relPath : `en/${relPath}`

    const canonicalUrl = `${SITE_URL}${relPath}`
    const zhUrl = `${SITE_URL}${zhRel}`
    const enUrl = `${SITE_URL}${enRel}`

    const pageTitle = pageData.title
      ? `${pageData.title} | Deskflow DDC`
      : isEn
        ? 'Deskflow DDC — One Monitor, Two Computers (Software KVM & DDC/CI)'
        : 'Deskflow DDC — 一屏双机，软件 KVM 与显示器 DDC/CI 切源工具'
    const pageDescription =
      pageData.description ||
      (isEn
        ? 'Switch monitor inputs via DDC/CI or Auto Switch while sharing keyboard, mouse, clipboard, and files over LAN.'
        : '一屏双机、自由切换 —— 结合显示器 DDC/CI 切源、Auto Switch 信号切屏与局域网键鼠剪贴板文件共享。')

    head.push(
      ['link', { rel: 'canonical', href: canonicalUrl }],
      ['link', { rel: 'alternate', hreflang: 'zh-CN', href: zhUrl }],
      ['link', { rel: 'alternate', hreflang: 'en', href: enUrl }],
      ['link', { rel: 'alternate', hreflang: 'x-default', href: zhUrl }],
      ['meta', { name: 'keywords', content: isEn ? EN_KEYWORDS : ZH_KEYWORDS }],
      ['meta', { property: 'og:type', content: 'website' }],
      ['meta', { property: 'og:site_name', content: 'Deskflow DDC' }],
      ['meta', { property: 'og:locale', content: isEn ? 'en_US' : 'zh_CN' }],
      ['meta', { property: 'og:title', content: pageTitle }],
      ['meta', { property: 'og:description', content: pageDescription }],
      ['meta', { property: 'og:url', content: canonicalUrl }],
      ['meta', { property: 'og:image', content: isEn ? OG_IMAGE_EN : OG_IMAGE_ZH }],
      ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
      ['meta', { name: 'twitter:title', content: pageTitle }],
      ['meta', { name: 'twitter:description', content: pageDescription }],
      ['meta', { name: 'twitter:image', content: isEn ? OG_IMAGE_EN : OG_IMAGE_ZH }],
    )

    if (relPath === '' || relPath === 'en/') {
      head.push([
        'script',
        { type: 'application/ld+json' },
        JSON.stringify(buildSoftwareJsonLd(isEn)),
      ])
    } else if (relPath === 'faq' || relPath === 'en/faq') {
      head.push([
        'script',
        { type: 'application/ld+json' },
        JSON.stringify(buildFaqJsonLd(isEn)),
      ])
    }

    return head
  },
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
      titleTemplate: ':title | Deskflow DDC',
      description:
        '一屏双机 · 自由切换 —— 结合显示器 DDC/CI 切源、Auto Switch 信号切屏与局域网键鼠剪贴板文件共享的免费开源软件 KVM。',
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
      titleTemplate: ':title | Deskflow DDC',
      description:
        'One Monitor, Two Computers — Free open-source software KVM combining DDC/CI & Auto Switch monitor switching with LAN keyboard, mouse, clipboard, and file sharing.',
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
