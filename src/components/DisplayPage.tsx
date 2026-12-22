import { useEffect, useState } from 'react'
import { ExternalLink, RefreshCw, Search } from 'lucide-react'
import { Badge, Button, Card, FlatSelect, HelpTip, SettingRow } from './ui/primitives'
import { useConfigDraft } from '../hooks/useConfigDraft'
import { useDdcSetup } from '../hooks/useDdcSetup'
import { useDisplayTest, type InputTarget } from '../hooks/useDisplayTest'
import { outputUnavailableReason } from '../shared/output-selection'
import {
  canUseAutoSwitch,
  findSingleAvailableOutput,
  shouldSuggestDdcFallback,
} from '../shared/display-guidance'
import { inputPresets, inputValueLabel, protocolName } from '../shared/ddc'
import { diagnoseDdcIssue } from '../shared/ddc-diagnosis'
import { displayMappingValid, type ActionRunner } from '../shared/workspace'
import { followProjectLink, projectLinks } from '../transport/project-links'
import type { Action, Config, InputProtocol, ProtocolChoice, Snapshot } from '../shared/types'
import { t } from '../i18n'
import { cn } from '../lib/utils'

export interface DisplayPageProps {
  state: Snapshot
  busy: boolean
  execute: ActionRunner
  presetMethod?: 'signal' | 'peer-ddc' | null
  onClearPreset: () => void
  onAction: (action: Action) => void
}

function InputSourceControl({
  value,
  protocol,
  disabled,
  name,
  onChange,
}: {
  value: number | null
  protocol: InputProtocol
  disabled: boolean
  name: string
  onChange: (val: number | null) => void
}) {
  const presets = inputPresets(protocol)
  const [custom, setCustom] = useState(false)

  useEffect(() => {
    if (value === null) setCustom(false)
  }, [value])

  const isCustom = custom || (value !== null && !presets.some((p) => p.value === value))
  const choice = isCustom ? 'custom' : value === null ? '' : String(value)

  const options = [
    ...presets.map((p) => ({
      value: String(p.value),
      label: t('{name}（参考值 {value}）', { name: p.name, value: p.value }),
    })),
    { value: 'custom', label: t('自定义数值') },
  ]

  function handleSelect(next: string) {
    setCustom(next === 'custom')
    if (next !== 'custom') {
      onChange(next === '' ? null : Number(next))
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <FlatSelect
        value={choice}
        onValueChange={handleSelect}
        disabled={disabled}
        placeholder={t('选择接口参考值或自定义')}
        options={options}
        className="w-[224px]"
      />
      {isCustom && (
        <input
          type="number"
          min={0}
          max={65535}
          step={1}
          disabled={disabled}
          value={value ?? ''}
          placeholder={t('以显示器实测为准')}
          aria-label={t('{name}的输入源数值', { name })}
          onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
          className="h-8.5 w-[132px] rounded-lg border border-border bg-muted/70 px-3 font-mono text-[13px] text-foreground focus:border-foreground focus:outline-none disabled:opacity-50"
        />
      )}
    </div>
  )
}

export function DisplayPage({
  state,
  busy,
  execute,
  presetMethod,
  onClearPreset,
  onAction,
}: DisplayPageProps) {
  const { draft, patch, value, dirty } = useConfigDraft(state.config)
  const { protocol, saved, restoreSaved, applyRecommendation, protocolChanged, selectDisplay } =
    useDdcSetup(state, draft, patch)

  const displayOnly = state.config.mode === 'display-only'
  const locked = busy || state.running

  const selectedOutput = state.outputDisplays?.find((s) => s.id === draft.outputId)
  const outputInvalid =
    draft.displayMethod === 'signal' && selectedOutput
      ? outputUnavailableReason(state, selectedOutput)
      : null
  const valid = displayMappingValid(value()) && !outputInvalid

  async function scan(method = draft.displayMethod) {
    return execute({ type: 'scanDisplays', method })
  }

  async function methodChanged(method: Config['displayMethod']) {
    if (method === 'signal') {
      patch({ displayMethod: 'signal', crossScreenVideo: 'manual' })
      const ok = await scan('signal')
      if (ok && !draft.outputId) {
        const single = findSingleAvailableOutput(state)
        if (single) patch({ outputId: single.id })
      }
      return
    }
    patch({ displayMethod: method })
    if (method !== 'peer-ddc') void scan(method)
  }

  useEffect(() => {
    if (!presetMethod) return
    onClearPreset()
    if (!locked) void methodChanged(presetMethod)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetMethod])

  const selectedMonitor = state.monitors.find((m) => m.id === draft.displayId)
  const monitorOptions = [
    ...(draft.displayId && !selectedMonitor
      ? [{ value: draft.displayId, label: t('已保存的显示器（当前未扫描到）') }]
      : []),
    ...state.monitors.map((monitor, index) => ({
      value: monitor.id,
      label:
        monitor.name +
        (state.monitors.filter((m) => m.name === monitor.name).length > 1
          ? t(' · 设备 {index}', { index: index + 1 })
          : ''),
    })),
  ]

  const peerName = displayOnly ? t('另一输入设备') : state.peer?.name || t('另一台电脑')

  // DDC Protocol Detection
  const detection = state.ddcDetection?.displayId === draft.displayId ? state.ddcDetection : null
  const showFallbackGuide = shouldSuggestDdcFallback({
    mode: state.config.mode,
    displayMethod: draft.displayMethod,
    displayId: draft.displayId,
    detection: state.ddcDetection,
  })
  const allowAutoSwitch = canUseAutoSwitch(state.platform, state.config.mode)
  const protocolOptions = [
    { value: 'auto', label: t('自动配置（推荐）') },
    { value: 'standard', label: t('标准输入控制') },
    ...(state.platform === 'darwin' || protocol === 'input-alt'
      ? [
          {
            value: 'input-alt',
            label: t('兼容输入控制（部分 LG / input-alt）'),
            disabled: state.platform !== 'darwin',
          },
        ]
      : []),
  ]

  function handleProtocolSelect(nextValue: string) {
    const previous = protocol
    const next = nextValue as ProtocolChoice
    patch({ ddcProtocol: next })
    protocolChanged(previous, next === 'auto' ? draft.ddcAutoProtocol : next)
  }

  function handleApplyRecommended() {
    if (!detection?.recommended) return
    const previous = protocol
    patch({ ddcProtocol: 'auto', ddcAutoProtocol: detection.recommended })
    protocolChanged(previous, detection.recommended)
    applyRecommendation(detection.recommended)
  }

  // Signal Switch outputs
  const outputs = state.outputDisplays ?? []
  const outputCheck =
    state.outputCheck?.id === draft.outputId && !dirty ? state.outputCheck : null
  const unavailableOutputs = outputs
    .map((screen) => ({ screen, reason: outputUnavailableReason(state, screen) }))
    .filter((item): item is { screen: (typeof outputs)[number]; reason: string } => !!item.reason)
  const outputOptions = [
    ...(draft.outputId && !selectedOutput
      ? [{ value: draft.outputId, label: t('已保存的输出（当前未扫描到）') }]
      : []),
    ...outputs.map((screen) => {
      const reason = outputUnavailableReason(state, screen)
      const suffix = reason
        ? ` · ${t('不可选')}`
        : screen.id === state.config.outputId
          ? ` · ${t('已配置')}`
          : ''
      return {
        value: screen.id,
        label: `${screen.name} · ${screen.bounds.width} × ${screen.bounds.height}${suffix}`,
        disabled: !!reason,
        title: reason ?? undefined,
      }
    }),
  ]

  // Bidirectional Display Test
  const testDisabled = locked || dirty || !valid
  const testReason = state.running
    ? displayOnly
      ? t('请先停用显示器切换再测试。')
      : t('共享运行中，请先停止共享再测试。')
    : dirty
      ? t('请先保存输入源映射，再测试。')
      : !valid
        ? t('请先选择显示器，为两台电脑填写不同的有效数值。')
        : t('正在处理操作，请稍候。')

  const [pendingTest, setPendingTest] = useState<InputTarget | null>(null)
  const { results, test, confirm, canRemember, remembered, remember } = useDisplayTest(
    value(),
    execute,
  )
  const diagnosis = diagnoseDdcIssue({
    platform: state.platform || '',
    errorMessage: state.lastError,
    localStatus: results.local,
    peerStatus: results.peer,
  })
  const statusLabels: Record<string, string> = {
    idle: '尚未测试',
    sending: '正在发送指令…',
    sent: '指令已发送，等待你确认画面',
    confirmed: '本页已由你确认画面正确',
    mismatch: '画面未切到预期电脑，请检查数值或连接',
    failed: '指令发送失败，请查看上方错误详情',
  }

  async function confirmSendTest() {
    if (!pendingTest || testDisabled) return
    const target = pendingTest
    setPendingTest(null)
    await test(target)
  }

  const modeCards: {
    id: Config['displayMethod']
    title: string
    speed: string
    desc: string
    disabled?: boolean
  }[] = [
    {
      id: 'ddc',
      title: t('DDC/CI 输入源切换（默认）'),
      speed: '~2s',
      desc: t('直发硬件指令切换输入源，最快且不打乱窗口布局。'),
    },
    {
      id: 'peer-ddc',
      title: t('由对端代理 DDC 切屏'),
      speed: '~2s',
      desc: t('本机免配显示器，联网后委托支持 DDC 的对端执行切屏。'),
      disabled: state.config.mode !== 'sharing',
    },
    {
      id: 'signal',
      title: t('Signal Switch 信号切屏'),
      speed: '4-8s',
      desc: t('断开输出触发显示器自动选源，适合不支持 DDC 的接口。'),
      disabled: state.platform === 'linux' || state.config.mode !== 'sharing',
    },
  ]

  return (
    <div className="space-y-4">
      {state.running && (
        <Card className="flex items-center justify-between gap-4 px-5 py-3 text-[13px]">
          <span className="text-muted-foreground">
            {displayOnly
              ? t('显示器切换运行中，停用后可修改配置。')
              : t('共享运行中，停止共享后可修改配置。')}
          </span>
          <Button
            variant="soft"
            size="xs"
            disabled={busy}
            onClick={() => onAction({ type: 'stop' })}
          >
            {displayOnly ? t('停用切换') : t('停止共享')}
          </Button>
        </Card>
      )}

      {/* 3 Mode Cards */}
      <div
        className="grid grid-cols-1 gap-3 md:grid-cols-3"
        role="radiogroup"
        aria-label={t('如何切换共用显示器')}
      >
        {modeCards.map((card) => {
          const active = draft.displayMethod === card.id
          const isDisabled = locked || card.disabled
          return (
            <button
              key={card.id}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={isDisabled}
              onClick={() => void methodChanged(card.id)}
              className={cn(
                'flex flex-col gap-1.5 rounded-lg border p-4 text-left transition-colors disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed',
                active
                  ? 'border-foreground bg-card'
                  : 'border-border bg-card hover:border-input',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[14px] font-semibold text-foreground">{card.title}</span>
                <span
                  className={cn(
                    'shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px]',
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-secondary text-muted-foreground',
                  )}
                >
                  {card.speed}
                </span>
              </div>
              <span className="text-[12px] leading-relaxed text-muted-foreground">{card.desc}</span>
            </button>
          )
        })}
      </div>

      {/* Main Config Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!locked && dirty && valid) onAction({ type: 'save', config: value() })
        }}
        className="space-y-4"
      >
        {draft.displayMethod === 'ddc' && (
          <Card>
            <SettingRow
              title={t('本机连接的共享显示器')}
              meta={
                selectedMonitor
                  ? selectedMonitor.readable && selectedMonitor.currentInput !== undefined
                    ? t('上次扫描读到输入值 {value}', { value: selectedMonitor.currentInput })
                    : t('当前输入值未读到')
                  : !state.monitors.length
                    ? t('未发现可控制的显示器，请确认外接屏已开启 DDC/CI')
                    : undefined
              }
            >
              <div className="flex items-center gap-2">
                <FlatSelect
                  value={draft.displayId}
                  onValueChange={selectDisplay}
                  disabled={locked}
                  placeholder={t('请选择显示器')}
                  options={monitorOptions}
                  className="w-[224px]"
                />
                <Button
                  type="button"
                  variant="soft"
                  size="sm"
                  disabled={locked}
                  onClick={() => void scan('ddc')}
                  className="w-[116px]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {t('扫描显示器')}
                </Button>
              </div>
            </SettingRow>

            <SettingRow
              title={t('输入控制方式')}
              help={t(
                '标准方式使用 VCP 0x60；兼容方式使用 input-alt（VCP 0xF4、扩展寻址）。均需实际测试。',
              )}
              meta={
                draft.ddcProtocol === 'auto'
                  ? t('当前采用：{protocol}', { protocol: protocolName(protocol) })
                  : undefined
              }
            >
              <div className="flex items-center gap-2">
                <FlatSelect
                  value={draft.ddcProtocol}
                  onValueChange={handleProtocolSelect}
                  disabled={locked}
                  options={protocolOptions}
                  className="w-[224px]"
                />
                <Button
                  type="button"
                  variant="soft"
                  size="sm"
                  disabled={locked || !draft.displayId}
                  onClick={() => void execute({ type: 'detectDdc', displayId: draft.displayId })}
                  className="w-[116px]"
                >
                  <Search className="h-3.5 w-3.5" />
                  {t('开始检测')}
                </Button>
              </div>
            </SettingRow>

            {/* DDC Detection & Capabilities Result */}
            {detection && (
              <div className="space-y-3 border-b border-border bg-muted/40 px-5 py-4 text-[12px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-medium text-foreground">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    {detection.savedProfile
                      ? t('找到本机此前双向确认的配置')
                      : detection.recommended
                        ? t('检测到可读取的候选方式，写入仍需实测')
                        : t('暂时无法自动判断；读不到不代表不支持写入')}
                  </span>
                  {detection.recommended && (
                    <div className="flex items-center gap-2">
                      <Badge>{t('推荐：{protocol}', { protocol: protocolName(detection.recommended) })}</Badge>
                      <Button
                        type="button"
                        variant="soft"
                        size="xs"
                        disabled={locked}
                        onClick={handleApplyRecommended}
                      >
                        {t('使用推荐配置')}
                      </Button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                  {detection.readings.map((reading) => (
                    <span key={reading.protocol}>
                      {reading.currentInput === null
                        ? t('{protocol}：未读到输入值', { protocol: protocolName(reading.protocol) })
                        : t('{protocol}：当前输入值 {value}', {
                            protocol: protocolName(reading.protocol),
                            value: reading.currentInput,
                          })}
                    </span>
                  ))}
                </div>

                {detection.capabilities && (
                  <div className="border-t border-border pt-3">
                    {!detection.capabilities.declaresInputSelect ? (
                      <div className="rounded-lg border border-border bg-card p-3">
                        <div className="flex items-center gap-2 font-semibold text-foreground">
                          <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
                          <span>{t('该显示器固件未声明标准输入切换（VCP 0x60）')}</span>
                        </div>
                        <p className="mt-1 text-muted-foreground">
                          {detection.capabilities.declaresInputAlt
                            ? t(
                                '检测到厂商扩展控制（VCP 0xF4），但未声明标准 0x60。若测试无法切换，建议改用上方的「Signal Switch 信号切屏」。',
                              )
                            : t(
                                '该显示器固件可能不支持标准 DDC 切源；若测试无法切换，建议改用上方的「Signal Switch 信号切屏」。',
                              )}
                        </p>
                      </div>
                    ) : detection.capabilities.supportedInputs.length > 0 ? (
                      <div className="space-y-2">
                        <div className="text-[12px] text-muted-foreground">
                          {t('显示器固件声明支持的输入源（点击快速填入）：')}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {detection.capabilities.supportedInputs.map((val) => (
                            <div
                              key={val}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-[12px]"
                            >
                              <span className="font-mono font-medium text-foreground">
                                {inputValueLabel(val, 'standard')}
                              </span>
                              <button
                                type="button"
                                disabled={locked}
                                onClick={() => patch({ localInput: val })}
                                className={cn(
                                  'rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-45',
                                  draft.localInput === val
                                    ? 'bg-primary text-primary-foreground'
                                    : 'bg-secondary text-muted-foreground hover:text-foreground',
                                )}
                              >
                                {t('设为本机')}
                              </button>
                              <button
                                type="button"
                                disabled={locked}
                                onClick={() => patch({ peerInput: val })}
                                className={cn(
                                  'rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-45',
                                  draft.peerInput === val
                                    ? 'bg-primary text-primary-foreground'
                                    : 'bg-secondary text-muted-foreground hover:text-foreground',
                                )}
                              >
                                {t('设为对端')}
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="text-muted-foreground">
                        {t('显示器固件已声明支持标准输入切换（VCP 0x60），但未列出具体输入编号。')}
                      </p>
                    )}
                  </div>
                )}

                {showFallbackGuide && (
                  <div className="rounded-lg border border-border bg-card p-3.5 space-y-2">
                    <div className="font-semibold text-foreground">
                      {t('未读取到本机显示器输入源')}
                    </div>
                    <p className="text-muted-foreground leading-relaxed">
                      {allowAutoSwitch
                        ? t(
                            '可能受线缆、扩展坞或显示器固件限制。建议先改用「Signal Switch 信号切屏」确保两端能连上；连上后若对端支持 DDC，工作台会自动提示一键升级为对端代理 DDC。也可继续手动填写测试。',
                          )
                        : t(
                            '可能受线缆、扩展坞或显示器固件限制。若另一台电脑支持 DDC/CI，可改用「由对端代理 DDC 切屏」，或继续手动填写测试。',
                          )}
                    </p>
                    <Button
                      type="button"
                      size="xs"
                      disabled={locked}
                      onClick={() => void methodChanged(allowAutoSwitch ? 'signal' : 'peer-ddc')}
                    >
                      {allowAutoSwitch
                        ? t('一键改用 Signal Switch 信号切屏')
                        : t('改用对端代理 DDC 切屏')}
                    </Button>
                  </div>
                )}
              </div>
            )}

            {saved && (
              <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-2.5 text-[12px] text-muted-foreground">
                <span>{t('本机已记住此显示器的双向确认配置。')}</span>
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => restoreSaved()}
                  className="font-medium text-foreground hover:underline disabled:opacity-45 cursor-pointer"
                >
                  {t('恢复已验证配置')}
                </button>
              </div>
            )}

            <SettingRow title={`${state.config.deviceName} · ${t('本机')}`}>
              <InputSourceControl
                value={draft.localInput}
                protocol={protocol}
                disabled={locked}
                name={t('本机')}
                onChange={(val) => patch({ localInput: val })}
              />
            </SettingRow>

            <SettingRow title={`${peerName} · ${t('对端')}`}>
              <InputSourceControl
                value={draft.peerInput}
                protocol={protocol}
                disabled={locked}
                name={t('另一台电脑')}
                onChange={(val) => patch({ peerInput: val })}
              />
            </SettingRow>

            {draft.localInput !== null && draft.localInput === draft.peerInput && (
              <div className="border-b border-border px-5 py-2.5 text-[12px] text-red-500">
                {t('两台电脑需要不同的输入源数值，请检查接口映射。')}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-[12px] text-muted-foreground">
              <span>
                {state.running
                  ? displayOnly
                    ? t('停用切换后可修改')
                    : t('停止共享后可修改')
                  : dirty
                    ? t('有未保存的修改')
                    : valid
                      ? t('映射已保存，实际切换效果仍需测试')
                      : t('请选择显示器并填写两个不同的输入值')}
              </span>
              <Button type="submit" size="sm" disabled={locked || !dirty || !valid}>
                {t('保存输入源映射')}
              </Button>
            </div>
          </Card>
        )}

        {draft.displayMethod === 'peer-ddc' && (
          <Card>
            <SettingRow
              title={t('由对端代理 DDC 切屏')}
              meta={t('已就绪，连接后由支持 DDC 的对端执行切屏')}
              help={t(
                '适用于本机不支持 DDC（如 HDMI、扩展坞或驱动受限）的场景。本机免配显示器，两端联网后统一委托另一台支持 DDC 的电脑执行双向切屏。',
              )}
            >
              <Badge>
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {t('已就绪')}
              </Badge>
            </SettingRow>
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 text-[12px] text-muted-foreground">
              <span>
                {dirty
                  ? t('保存后即可开始共享，连接后由对端执行切屏')
                  : t('已启用对端代理 DDC 切屏，请确保另一台电脑已配置 DDC/CI')}
              </span>
              <Button type="submit" size="sm" disabled={locked || !dirty || !valid}>
                {t('保存切屏设置')}
              </Button>
            </div>
          </Card>
        )}

        {draft.displayMethod === 'signal' && (
          <Card>
            <SettingRow
              title={t('允许断开的本机共用显示输出')}
              meta={t('需先在显示器菜单开启自动选择输入源，扫描并选择本机外接输出后保存即可。')}
              help={
                <div className="space-y-1.5">
                  <p>{t('内置屏、本机独立屏幕、镜像输出或未激活的显示器不能作为允许断开的共用输出。')}</p>
                  {unavailableOutputs.map(({ screen, reason }) => (
                    <p key={screen.id} className="text-foreground">
                      <span className="font-medium">{screen.name}</span>：{reason}
                    </p>
                  ))}
                </div>
              }
            >
              <div className="flex items-center gap-2">
                <FlatSelect
                  value={draft.outputId}
                  onValueChange={(val) => patch({ outputId: val })}
                  disabled={locked}
                  placeholder={t('扫描并选择本机共用外接输出')}
                  options={outputOptions}
                  className="w-[224px]"
                />
                <Button
                  type="button"
                  variant="soft"
                  size="sm"
                  disabled={locked}
                  onClick={() => void scan('signal')}
                  className="w-[116px]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {t('扫描本机输出')}
                </Button>
              </div>
            </SettingRow>
            {outputInvalid && (
              <div className="border-b border-border px-5 py-2.5 text-[12px] text-red-500">
                {outputInvalid}
              </div>
            )}
            <SettingRow
              title={t('检测输出控制条件')}
              meta={outputCheck ? outputCheck.detail : undefined}
            >
              <Button
                type="button"
                variant="soft"
                size="sm"
                disabled={locked || dirty || !draft.outputId}
                onClick={() => onAction({ type: 'checkOutput' })}
              >
                {t('检测输出控制条件')}
              </Button>
            </SettingRow>
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 text-[12px] text-muted-foreground">
              <span>
                {outputInvalid ||
                  (dirty
                    ? t('扫描并选择共用输出后，一次保存即可')
                    : t('两端需分别选择各自的共用显示输出'))}
              </span>
              <Button type="submit" size="sm" disabled={locked || !dirty || !valid}>
                {t('保存切屏设置')}
              </Button>
            </div>
          </Card>
        )}
      </form>

      {/* Bidirectional Display Test (DDC mode) */}
      {draft.displayMethod === 'ddc' && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-[15px] font-semibold text-foreground">
                <span>{t('测试并确认实际画面')}</span>
                <HelpTip>
                  <p>
                    {t(
                      '先测试另一台输入，再测试切回本机，并分别确认画面。若黑屏或无法切回，请用显示器实体按键恢复。',
                    )}
                  </p>
                </HelpTip>
              </div>
              {testDisabled && <p className="mt-1 text-[12px] text-muted-foreground">{testReason}</p>}
            </div>
            <a
              href={projectLinks.compatibility}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => void followProjectLink(e.nativeEvent, 'compatibility').catch(() => {})}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-muted-foreground hover:text-foreground"
            >
              {t('查看显示器切源兼容性清单与品牌避坑指南')}
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {(['local', 'peer'] as const).map((target) => {
              const inputVal = target === 'local' ? draft.localInput : draft.peerInput
              const status = results[target]
              return (
                <div
                  key={target}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-muted/40 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[14px] font-semibold text-foreground">
                        {target === 'local' ? state.config.deviceName : peerName}
                      </div>
                      <div className="mt-0.5 font-mono text-[12px] text-muted-foreground">
                        {t('输入源 {value}', { value: inputVal ?? t('未设置') })}
                      </div>
                    </div>
                    <Button
                      variant="soft"
                      size="xs"
                      disabled={testDisabled || status === 'sending'}
                      onClick={() => setPendingTest(target)}
                    >
                      {t('测试此输入')}
                    </Button>
                  </div>

                  <div className="text-[12px] text-muted-foreground" role="status">
                    {status === 'confirmed' && (
                      <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500 align-middle" />
                    )}
                    {t(statusLabels[status])}
                  </div>

                  {status === 'sent' && !testDisabled && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-[12px]">
                      <span className="text-foreground">{t('显示器现在是否显示这台电脑？')}</span>
                      <div className="flex items-center gap-1.5">
                        <Button size="xs" onClick={() => confirm(target, true)}>
                          {t('是，画面正确')}
                        </Button>
                        <Button variant="ghost" size="xs" onClick={() => confirm(target, false)}>
                          {t('没有切换')}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {pendingTest && !testDisabled && (
            <div
              role="alertdialog"
              aria-label={t('确认测试显示器输入')}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-foreground bg-card px-4 py-3 text-[13px]"
            >
              <span>
                {t('即将请求显示 {name}（输入源 {input}）。画面将立即变化。', {
                  name: pendingTest === 'local' ? state.config.deviceName : peerName,
                  input: (pendingTest === 'local' ? draft.localInput : draft.peerInput) ?? '',
                })}
              </span>
              <div className="flex items-center gap-2">
                <Button size="xs" onClick={() => void confirmSendTest()}>
                  {t('确认发送指令')}
                </Button>
                <Button variant="ghost" size="xs" onClick={() => setPendingTest(null)}>
                  {t('取消')}
                </Button>
              </div>
            </div>
          )}

          {diagnosis && (
            <div
              role="status"
              className="rounded-lg border border-border bg-muted/45 p-4 text-[12px] space-y-1.5"
            >
              <div className="flex items-center gap-2 font-semibold text-foreground">
                <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
                <span>{diagnosis.title}</span>
              </div>
              <p className="text-muted-foreground">{diagnosis.summary}</p>
              <ol className="list-decimal space-y-1 pl-4 text-muted-foreground">
                {diagnosis.steps.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ol>
            </div>
          )}

          {canRemember && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-[12px] text-muted-foreground">
              <span>
                {remembered
                  ? t('已记住本机显示器配置；更换线缆或接口后请重新测试')
                  : t('两个方向均已由你确认，可保存为这台显示器的优先推荐')}
              </span>
              <Button size="xs" disabled={testDisabled || remembered} onClick={() => void remember()}>
                {remembered ? t('已记住配置') : t('记住已验证配置')}
              </Button>
            </div>
          )}
        </Card>
      )}
    </div>
  )
}
