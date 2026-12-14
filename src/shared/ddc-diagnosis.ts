import type { TestStatus } from '../composables/useDisplayTest'
import { t } from '../i18n'

export interface DdcDiagnosis {
  title: string
  summary: string
  steps: string[]
}

export interface DdcDiagnosisInput {
  platform: string
  errorMessage?: string | null
  localStatus: TestStatus
  peerStatus: TestStatus
}

const DDC_ERROR_PATTERN =
  /SetVCPFeature|GetVCPFeature|m1ddc|ddc\/ci|vcp|输入源|切源|显示器.*失败|切换显示/i

export function diagnoseDdcIssue(input: DdcDiagnosisInput): DdcDiagnosis | null {
  const hasFailed = input.localStatus === 'failed' || input.peerStatus === 'failed'
  const hasMismatch = input.localStatus === 'mismatch' || input.peerStatus === 'mismatch'
  const error = input.errorMessage?.trim() || ''
  const hasDdcError = error.length > 0 && DDC_ERROR_PATTERN.test(error)

  if (!hasFailed && !hasMismatch && !hasDdcError) return null

  if (hasMismatch && !hasFailed && !hasDdcError) {
    return {
      title: t('指令已发送，但画面未切到预期电脑'),
      summary: t('说明链路可以发送指令，但输入源编号或显示器切源规则与当前映射不一致。'),
      steps: [
        t(
          '核对实际输入值：先手动把显示器切到另一台电脑，点击右上角「扫描显示器」读取其当前输入值，再将两端数值对应填写。',
        ),
        t(
          '尝试厂商协议：部分显示器（如 LG / 三星 / 戴尔 USB-C）使用扩展 VCP 编码，可在上方切换 DDC 协议后重新测试。',
        ),
        t(
          '确认两端分别生效：部分显示器只接受当前活动画面所在电脑发出的指令；若单端硬件确实不支持 DDC，可改用上方的「信号切屏」。',
        ),
      ],
    }
  }

  if (input.platform === 'win32') {
    return {
      title: t('Windows 端 DDC 指令发送失败'),
      summary: t(
        '系统或显示链路拒绝了 VCP 输入源写入（常见于转接坞/线缆不支持 DDC/CI、显示器深度休眠或被其他控制软件占用）。',
      ),
      steps: [
        t('检查视频链路：优先使用直连 DisplayPort 或 HDMI 线，避开无源转接头、扩展坞或 KVM 切换器。'),
        t(
          '关闭冲突软件：临时退出 Monitorian、Twinkle Tray、ClickMonitorDDC 及显示器官方管理软件（如 Dell Display Manager、LG OnScreen Control）后重试。',
        ),
        t(
          '核对显示器菜单与驱动：确认显示器 OSD 已开启 DDC/CI、关闭「深度睡眠 / 省电模式」，并确保显卡驱动为最新正式版；若仍不可用，可改用「信号切屏」。',
        ),
      ],
    }
  }

  if (input.platform === 'darwin') {
    return {
      title: t('macOS 端 DDC 指令发送失败'),
      summary: t(
        '当前视频接口或显示器未响应 DDC/CI 写入（部分 Apple Silicon Mac 的内置 HDMI 口或扩展坞会屏蔽 DDC 通道）。',
      ),
      steps: [
        t('优先改用 USB-C / Thunderbolt 转 DP 直连线，尽量避开不支持 DDC 透传的扩展坞或 HDMI 转接器。'),
        t('关闭冲突软件：临时退出 BetterDisplay、MonitorControl、Lunar 等调光/切源工具后重试。'),
        t(
          '确认显示器 OSD 已开启 DDC/CI 并关闭深度休眠；若接口本身受限，可在上方改用「信号切屏（无需 DDC）」。',
        ),
      ],
    }
  }

  return {
    title: t('DDC 输入源指令发送失败'),
    summary: t('当前显示链路未响应 DDC/CI 写入请求，请按以下步骤排查。'),
    steps: [
      t('确认显示器菜单中已开启 DDC/CI，并尝试直连 DP / HDMI 线缆（避开转接坞）。'),
      t('确认当前用户具备 /dev/i2c-* 权限且未与其他 DDC 工具冲突。'),
      t('若显示器或线缆不支持 DDC 切源，可在上方切换为「信号切屏」。'),
    ],
  }
}
