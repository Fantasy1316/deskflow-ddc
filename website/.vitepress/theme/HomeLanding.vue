<script setup lang="ts">
import { computed, ref } from 'vue'
import { withBase } from 'vitepress'

const props = defineProps<{ lang: 'zh' | 'en' }>()

// Interactive live switch demo state (mac vs win)
const activeHost = ref<'mac' | 'win'>('mac')
function toggleDemo() {
  activeHost.value = activeHost.value === 'mac' ? 'win' : 'mac'
}

const copy = computed(() =>
  props.lang === 'en'
    ? {
        eyebrow: 'Open-source MIT · macOS 14+ · Windows 10/11 · Ubuntu X11',
        title: 'One monitor, two computers, one keyboard and mouse.',
        lead: 'Deskflow DDC pairs monitor input switching with local-network input sharing. Press one hotkey to switch both the video source and your cursor focus together — with no cloud relay and no hardware KVM box.',
        primaryBtn: 'Download Latest',
        secondaryBtn: 'Get Started',
        shortcutLabel: 'Default switch shortcut',
        shortcutMeta: 'Switches monitor input & cursor focus together',
        windowCaption: 'Deskflow DDC Control Center · live LAN latency, quick controls, audio forwarding, and active source',
        windowPills: ['DDC/CI 0x60 / 0xF4', 'Peer DDC Proxy', 'Audio Forwarding', '6-Digit Pairing'],
        flowHeading: 'What happens in one keypress',
        flowSub: 'Three coordinated steps keep video and input aligned instead of leaving your cursor on a blank screen.',
        steps: [
          {
            num: '01',
            title: 'Switch the monitor input',
            body: 'Sends standard VCP 0x60 or compatible 0xF4 commands over the display cable. When one side lacks DDC, delegate switching to the DDC-capable peer (Peer DDC Proxy) or fall back to Signal Switch.',
          },
          {
            num: '02',
            title: 'Move keyboard and mouse',
            body: 'Bundles Deskflow 1.27.0 offline with no separate install. Supports hotkey switching, multi-display edge crossing, and cross-OS modifier remapping.',
          },
          {
            num: '03',
            title: 'Carry clipboard, files, and audio across',
            body: 'Copies text, images, and files directly over LAN with ring AES-256-GCM acceleration, and streams 48 kHz stereo system audio over an isolated encrypted UDP channel — with zero virtual audio drivers.',
          },
        ],
        hardwareHeading: 'Built for real cables, docks, and monitor firmware',
        hybridTag: 'Hybrid & Proxy Switching · Interactive Demo',
        hybridTitle: 'Mix DDC/CI, Peer DDC Proxy, and Signal Switch across two computers',
        hybridBody:
          'When Windows switches cleanly over DisplayPort but a Mac’s built-in HDMI port or dock blocks DDC, keep DDC/CI on Windows and either delegate switching via Peer DDC Proxy (skipping local monitor setup) or enable Signal Switch fallback — with one-click upgrade & revert right in Control Center.',
        hybridLeft: 'Windows · DP',
        hybridLeftMode: 'DDC/CI 0x60 · Input 15',
        hybridCenter: 'Shared Monitor',
        hybridRight: 'macOS · HDMI',
        hybridRightMode: 'Signal Switch',
        activeScreenMac: 'Showing macOS · Input on macOS',
        activeScreenWin: 'Showing Windows · Input on Windows',
        demoAction: 'Simulate hotkey switch',
        capsTag: 'Capabilities Probe',
        capsTitle: 'Read firmware-declared inputs before guessing numbers',
        capsBody:
          'Apple Silicon Mac, Intel Mac, Windows, and Linux all probe the monitor’s MCCS Capabilities string. Supported input codes appear as one-click chips; if VCP 0x60 is missing, the app tells you immediately.',
        capsSampleLabel: 'Firmware probe · T2224r',
        capsChipA: '0x01 · Input 1',
        capsChipB: '0x03 · Input 3',
        specsHeading: 'Platform support and architecture',
        specs: [
          {
            name: 'macOS 14+',
            meta: 'Apple Silicon & Intel',
            detail: 'Control Center with Light/Dark themes and native Overlay titlebar, native DDC/CI (IOAVService & IOKit/I²C), MCCS 0xF3 Capabilities probe, Peer DDC Proxy, Signal Switch, macOS 14.2+ Core Audio Process Tap forwarding, and signed in-app updates — no BetterDisplay or virtual driver required.',
          },
          {
            name: 'Windows 10 / 11',
            meta: 'x64 Installer & Portable',
            detail: 'Frameless Control Center with Light/Dark themes, DXVA2 DDC/CI with hardware-fingerprint display binding (immune to DISPLAY1/DISPLAY2 slot swaps), WASAPI Loopback audio forwarding, Peer DDC Proxy, Signal Switch, and optional Windows Service supporting lock screen, UAC, and RDP.',
          },
          {
            name: 'Ubuntu 24.04',
            meta: 'x86_64 & ARM64 · X11 Beta',
            detail: 'Uses ddcutil for input switching and capabilities probing (plus Peer DDC Proxy), packaged as .deb with XDG autostart.',
          },
          {
            name: 'Security & Privacy',
            meta: 'Local Network Only',
            detail: '6-digit ephemeral pairing codes (3-min TTL, 5-attempt lockout) that automatically provision a 256-bit long-term key, AES-256-GCM control channel, pinned TLS fingerprints, and redacted logs.',
          },
          {
            name: 'Display-Only Mode',
            meta: 'Single Computer',
            detail: 'Need only a hotkey to switch monitor inputs (such as PC + game console)? Run locally without pairing or networking.',
          },
        ],
        ctaTitle: 'Ready to simplify your dual-computer desk?',
        ctaLead: 'Free and open-source under MIT. Download for macOS, Windows, or Ubuntu and pair over your local network in minutes.',
        ctaDownload: 'Download Latest Release',
        compatLink: 'Monitor Compatibility List',
        faqLink: 'Read FAQ',
        guideHref: withBase('/en/guide/getting-started'),
        compatHref: withBase('/en/compatibility'),
        faqHref: withBase('/en/faq'),
      }
    : {
        eyebrow: 'MIT 开源免费 · macOS 14+ · Windows 10/11 · Ubuntu X11',
        title: '一台显示器，两台电脑，一套键鼠',
        lead: 'Deskflow DDC 将显示器输入源切换与局域网键鼠共享合二为一。按一次快捷键，画面与键鼠焦点同步切到另一台电脑——无需硬件 KVM，不经过任何云端服务器。',
        primaryBtn: '下载最新版',
        secondaryBtn: '快速上手',
        shortcutLabel: '默认协同切屏快捷键',
        shortcutMeta: '同步切换显示器输入源与键鼠焦点',
        windowCaption: 'Deskflow DDC 控制中心 · 实时显示局域网延迟、快捷控制、跨设备音频转发与当前画面来源',
        windowPills: ['DDC/CI 0x60 / 0xF4', '对端代理 DDC', '跨设备音频转发', '6 位短码配对'],
        flowHeading: '按一次快捷键，背后完成三件事',
        flowSub: '画面切换与键鼠归属由同一套状态机协同，避免切完画面键盘却还留在另一台电脑。',
        steps: [
          {
            num: '01',
            title: '切换显示器输入源',
            body: '优先通过视频线发送标准 VCP 0x60 或兼容 0xF4 指令；单端不支持 DDC 时，支持委托对端代理 DDC 切屏，或降级为 Signal Switch 信号切屏。',
          },
          {
            num: '02',
            title: '转移键盘与鼠标焦点',
            body: '内置 Deskflow 1.27.0 核心，离线可用、无需另行安装。支持快捷键切屏、独立副屏鼠标边缘跨屏，以及 macOS 与 Windows 修饰键映射。',
          },
          {
            num: '03',
            title: '同步剪贴板、文件与跨设备音频',
            body: '跨设备复制粘贴文字、图片与文件，支持 ring AES-256-GCM 硬件加速大文件直传；同时内置免虚拟声卡的 48 kHz 立体声低延迟加密音频转发，两台电脑的声音可汇聚到同一副耳机播放。',
          },
        ],
        hardwareHeading: '为真实线缆、扩展坞与显示器固件而设计',
        hybridTag: '混合与代理切屏 · 点击体验',
        hybridTitle: '支持 DDC/CI、对端代理 DDC 与 Signal Switch 自由组合',
        hybridBody:
          '遇到“单向 DDC 失败”（如 Windows DP 口支持 DDC，但 Mac HDMI 口或扩展坞不支持）时，无 DDC 一端可选择「由对端代理 DDC 切屏」（免配本机显示器，统一由支持 DDC 的一端代理双向切屏）或「Signal Switch 信号切屏」，联网后还支持控制中心一键升级与失败一键退回。',
        hybridLeft: 'Windows · DP',
        hybridLeftMode: 'DDC/CI 0x60 · 输入源 15',
        hybridCenter: '共用显示器',
        hybridRight: 'macOS · HDMI',
        hybridRightMode: 'Signal Switch 信号切屏',
        activeScreenMac: '当前画面：macOS · 键鼠归属：macOS',
        activeScreenWin: '当前画面：Windows · 键鼠归属：Windows',
        demoAction: '试按切屏快捷键',
        capsTag: 'Capabilities 探测',
        capsTitle: '直接读取固件声明的输入源，告别盲猜数字',
        capsBody:
          'Apple Silicon Mac、Intel Mac、Windows 与 Linux 均支持在「开始检测」时读取显示器固件上报的 MCCS Capabilities，列出可点选的输入源编号；若固件未声明 VCP 0x60，立刻提示改用信号切屏。',
        capsSampleLabel: '实机探测示例 · T2224r',
        capsChipA: '0x01 · 输入源 1',
        capsChipB: '0x03 · 输入源 3',
        specsHeading: '平台支持与系统规格',
        specs: [
          {
            name: 'macOS 14+',
            meta: 'Apple Silicon & Intel',
            detail: '控制中心支持浅色/深色主题与原生 Overlay 标题栏，内置原生 DDC/CI 桥（IOAVService 与 IOKit/I²C）、MCCS 0xF3 能力探测、对端代理 DDC、Signal Switch、macOS 14.2+ 原生 Core Audio 系统音频转发与应用内签名更新，无需 BetterDisplay 或第三方虚拟声卡。',
          },
          {
            name: 'Windows 10 / 11',
            meta: 'x64 安装版 / 便携版',
            detail: '无边框控制中心支持浅色/深色主题、DXVA2 DDC/CI 与显示器硬件指纹自动绑定（重装驱动或重启换号不误切旁屏）、WASAPI Loopback 音频转发、对端代理 DDC、Signal Switch，以及支持锁屏/UAC/RDP 的可选后台服务。',
          },
          {
            name: 'Ubuntu 24.04',
            meta: 'x86_64 & ARM64 · X11 Beta',
            detail: '通过 ddcutil 驱动切源与能力探测（亦支持由对端代理 DDC 切屏），提供 .deb 安装包与 XDG 开机自启。',
          },
          {
            name: '加密与隐私',
            meta: '纯局域网直连',
            detail: '6 位数字临时短配对码（3 分钟有效、连续输错 5 次自动刷新）自动下发 256 位长期密钥，AES-256-GCM 加密控制信道与 TLS 指纹双向校验，日志自动脱敏。',
          },
          {
            name: '仅切换显示器模式',
            meta: '单机独立运行',
            detail: '不需要共享键鼠（例如电脑 + 游戏主机）时，单台电脑安装即可用快捷键在多个输入源之间切换。',
          },
        ],
        ctaTitle: '准备整理你的双机桌面了吗？',
        ctaLead: '基于 MIT 协议免费开源。支持 macOS、Windows 与 Ubuntu，几分钟内即可在局域网完成配对。',
        ctaDownload: '前往 GitHub 下载最新版',
        compatLink: '显示器兼容性清单',
        faqLink: '常见问题 Q&A',
        guideHref: withBase('/guide/getting-started'),
        compatHref: withBase('/compatibility'),
        faqHref: withBase('/faq'),
      },
)

const dashboardSrc = computed(() =>
  withBase(props.lang === 'en' ? '/dashboard-en.jpg' : '/dashboard.jpg'),
)
</script>

<template>
  <div class="df-home">
    <!-- Hero: Swiss editorial intro + immediate product window -->
    <section class="df-hero">
      <div class="df-container">
        <div class="df-hero-head">
          <p class="df-eyebrow">
            <span class="df-status-dot" aria-hidden="true"></span>
            {{ copy.eyebrow }}
          </p>
          <h1 class="df-hero-title">{{ copy.title }}</h1>
          <p class="df-hero-lead">{{ copy.lead }}</p>

          <div class="df-hero-actions">
            <a
              class="df-btn df-btn-primary"
              href="https://github.com/Fantasy1316/deskflow-ddc/releases/latest"
              target="_blank"
              rel="noopener noreferrer"
            >
              <svg class="df-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 3v12m0 0l-4.5-4.5M12 15l4.5-4.5M4 19h16" />
              </svg>
              {{ copy.primaryBtn }}
            </a>
            <a class="df-btn df-btn-secondary" :href="copy.guideHref">
              {{ copy.secondaryBtn }}
              <svg class="df-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12h14m-6-6l6 6-6 6" />
              </svg>
            </a>
            <div class="df-keycap-strip" :aria-label="copy.shortcutLabel">
              <kbd>Ctrl</kbd><span class="df-plus">+</span><kbd>Alt</kbd><span class="df-plus">+</span><kbd>F10</kbd>
              <span class="df-keycap-meta">{{ copy.shortcutMeta }}</span>
            </div>
          </div>
        </div>

        <figure class="df-window-frame">
          <div class="df-window-bar">
            <span class="df-window-caption">{{ copy.windowCaption }}</span>
            <div class="df-window-meta">
              <span v-for="pill in copy.windowPills" :key="pill" class="df-meta-item">{{ pill }}</span>
            </div>
          </div>
          <img
            :src="dashboardSrc"
            :alt="copy.windowCaption"
            width="2000"
            height="1269"
            loading="eager"
          />
        </figure>
      </div>
    </section>

    <!-- Section 1: 3-step editorial ledger -->
    <section class="df-section">
      <div class="df-container">
        <div class="df-section-head">
          <h2>{{ copy.flowHeading }}</h2>
          <p>{{ copy.flowSub }}</p>
        </div>
        <div class="df-ledger">
          <article v-for="item in copy.steps" :key="item.num" class="df-ledger-col">
            <span class="df-step-num">{{ item.num }}</span>
            <h3>{{ item.title }}</h3>
            <p>{{ item.body }}</p>
          </article>
        </div>
      </div>
    </section>

    <!-- Section 2: Interactive hybrid switching + real firmware probe -->
    <section class="df-section df-section-tinted">
      <div class="df-container">
        <div class="df-section-head">
          <h2>{{ copy.hardwareHeading }}</h2>
        </div>
        <div class="df-split-grid">
          <div class="df-split-panel df-split-wide">
            <span class="df-mono-label">{{ copy.hybridTag }}</span>
            <h3>{{ copy.hybridTitle }}</h3>
            <p>{{ copy.hybridBody }}</p>

            <div class="df-route-diagram" role="group" :aria-label="copy.hybridTitle">
              <button
                type="button"
                :class="['df-route-node', { active: activeHost === 'win' }]"
                :aria-pressed="activeHost === 'win'"
                @click="activeHost = 'win'"
              >
                <strong>{{ copy.hybridLeft }}</strong>
                <span>{{ copy.hybridLeftMode }}</span>
              </button>
              <span :class="['df-route-line', { active: activeHost === 'win' }]" aria-hidden="true"></span>
              <div class="df-route-node df-route-center" aria-live="polite">
                <span class="df-status-dot" aria-hidden="true"></span>
                <div>
                  <strong>{{ copy.hybridCenter }}</strong>
                  <span>{{ activeHost === 'mac' ? copy.activeScreenMac : copy.activeScreenWin }}</span>
                </div>
              </div>
              <span :class="['df-route-line', { active: activeHost === 'mac' }]" aria-hidden="true"></span>
              <button
                type="button"
                :class="['df-route-node', { active: activeHost === 'mac' }]"
                :aria-pressed="activeHost === 'mac'"
                @click="activeHost = 'mac'"
              >
                <strong>{{ copy.hybridRight }}</strong>
                <span>{{ copy.hybridRightMode }}</span>
              </button>
            </div>

            <div class="df-demo-footer">
              <button type="button" class="df-demo-trigger" @click="toggleDemo">
                <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>F10</kbd>
                <span>{{ copy.demoAction }}</span>
              </button>
            </div>
          </div>

          <div class="df-split-panel">
            <span class="df-mono-label">{{ copy.capsTag }}</span>
            <h3>{{ copy.capsTitle }}</h3>
            <p>{{ copy.capsBody }}</p>
            <div class="df-probe-box">
              <div class="df-probe-head">{{ copy.capsSampleLabel }}</div>
              <code>vcp(10 12 60(01 03) D6)</code>
              <div class="df-probe-chips">
                <span class="df-chip">{{ copy.capsChipA }}</span>
                <span class="df-chip df-chip-active">{{ copy.capsChipB }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Section 3: Platform specification ledger + Deep bottom CTA -->
    <section class="df-section">
      <div class="df-container">
        <div class="df-section-head">
          <h2>{{ copy.specsHeading }}</h2>
        </div>
        <div class="df-spec-list">
          <div v-for="row in copy.specs" :key="row.name" class="df-spec-row">
            <div class="df-spec-key">
              <strong>{{ row.name }}</strong>
              <span>{{ row.meta }}</span>
            </div>
            <p class="df-spec-val">{{ row.detail }}</p>
          </div>
        </div>

        <div class="df-cta-band">
          <div class="df-cta-copy">
            <h2>{{ copy.ctaTitle }}</h2>
            <p>{{ copy.ctaLead }}</p>
          </div>
          <div class="df-cta-actions">
            <a
              class="df-btn df-btn-primary"
              href="https://github.com/Fantasy1316/deskflow-ddc/releases/latest"
              target="_blank"
              rel="noopener noreferrer"
            >
              <svg class="df-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 3v12m0 0l-4.5-4.5M12 15l4.5-4.5M4 19h16" />
              </svg>
              {{ copy.ctaDownload }}
            </a>
            <div class="df-cta-sublinks">
              <a :href="copy.compatHref">{{ copy.compatLink }} →</a>
              <a :href="copy.faqHref">{{ copy.faqLink }} →</a>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
