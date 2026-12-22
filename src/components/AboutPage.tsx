import { useState } from 'react'
import { BookOpen, Code2, Download, ExternalLink, GitBranch, Heart, MessageSquare, RefreshCw } from 'lucide-react'
import { version } from '../../package.json'
import appIcon from '../assets/app-icon.png'
import { Badge, Button, Card } from './ui/primitives'
import { useUpdateCheck } from '../hooks/useUpdateCheck'
import { followProjectLink, projectLinks, type ProjectLink } from '../transport/project-links'
import { formatBytes } from '../shared/transfers'
import { t, useLocale } from '../i18n'
import { cn } from '../lib/utils'

export function AboutPage() {
  const currentLocale = useLocale()
  const [linkError, setLinkError] = useState('')
  const [failedLink, setFailedLink] = useState<ProjectLink>('repository')
  const { state, check, install } = useUpdateCheck(version)

  const result = state.status === 'checked' || state.status === 'installing' ? state.result : null
  const busy = state.status === 'checking' || state.status === 'installing'
  const installProgress = state.status === 'installing' ? state.progress : null
  const percent = installProgress
    ? installProgress.phase === 'installing'
      ? 100
      : installProgress.total
        ? Math.min(99, Math.floor((installProgress.downloaded / installProgress.total) * 100))
        : 0
    : 0

  const updateTitle =
    state.status === 'checking'
      ? t('正在检查最新正式版…')
      : state.status === 'installing'
        ? state.progress.phase === 'installing'
          ? t('正在安装更新并重启…')
          : t('正在下载 v{version}…', { version: state.result.version })
        : state.status === 'error'
          ? t('暂时无法检查更新')
          : result?.status === 'available'
            ? t('发现新版本 v{version}', { version: result.version })
            : result?.status === 'current'
              ? t('当前已是最新正式版')
              : result?.status === 'ahead'
                ? t('当前版本高于最新正式版')
                : t('检查版本更新')

  const updateDesc =
    state.status === 'error'
      ? state.message
      : state.status === 'installing'
        ? state.progress.phase === 'installing'
          ? t('安装完成后应用将自动重启，请稍候。')
          : t('下载并校验签名后将自动停止共享并安装更新。')
        : result?.status === 'available'
          ? result.canInstall
            ? t('支持应用内直接下载并安装，升级后两端请保持相同版本。')
            : t('升级后可体验最新改进，两端请使用相同版本。')
          : result
            ? t('GitHub 最新正式版：v{version}', { version: result.version })
            : t('点击检查，从 GitHub 获取最新正式版信息。')

  const publishedDate = result?.publishedAt
    ? new Date(result.publishedAt).toLocaleDateString(currentLocale)
    : ''

  async function openLink(event: React.MouseEvent, link: ProjectLink) {
    setLinkError('')
    try {
      await followProjectLink(event.nativeEvent, link)
    } catch {
      setFailedLink(link)
      setLinkError(t('暂时无法打开浏览器，请复制下方链接后访问。'))
    }
  }

  const links = [
    { id: 'repository' as const, icon: GitBranch, title: '开源仓库', detail: '查看源代码，参与项目建设' },
    { id: 'guide' as const, icon: BookOpen, title: '使用指南', detail: '从首次配对到显示器配置' },
    { id: 'releases' as const, icon: Download, title: '版本更新', detail: '查看更新内容与下载安装包' },
    { id: 'feedback' as const, icon: MessageSquare, title: '反馈与建议', detail: '报告问题，分享你的使用体验' },
  ]

  return (
    <div className="space-y-4">
      <Card className="p-6 space-y-5">
        <div className="flex items-center gap-4">
          <img
            src={appIcon}
            alt="Deskflow DDC"
            className="h-14 w-14 shrink-0 rounded-xl object-cover"
          />
          <div>
            <div className="text-[20px] font-bold tracking-tight text-foreground">Deskflow DDC</div>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <Badge className="copyable-text font-mono">v{version}</Badge>
              <Badge variant="outline">{t('MIT 开源')}</Badge>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 border-t border-border pt-4 text-[12px] text-muted-foreground">
          <Heart className="h-3.5 w-3.5 shrink-0" />
          <span>{t('由 Fantasy1316 发起，感谢每一位反馈、分享与贡献代码的朋友。')}</span>
        </div>
      </Card>

      {/* Update Checker */}
      <Card className="p-5 space-y-3" aria-busy={busy}>
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-[14px] font-semibold text-foreground">{updateTitle}</div>
            <p className="mt-0.5 text-[12px] text-muted-foreground">{updateDesc}</p>
          </div>
          {result?.status === 'available' && result.canInstall ? (
            <Button size="sm" disabled={busy} onClick={() => void install()}>
              {state.status === 'installing' ? t('正在更新…') : t('立即更新')}
            </Button>
          ) : (
            <Button variant="soft" size="sm" disabled={busy} onClick={() => void check()}>
              <RefreshCw className={cn('h-3.5 w-3.5', busy && 'animate-spin')} />
              {state.status === 'checking'
                ? t('正在检查…')
                : state.status === 'error'
                  ? t('重新检查')
                  : t('检查更新')}
            </Button>
          )}
        </div>

        {installProgress && (
          <div className="space-y-1.5">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-200"
                style={{ width: `${percent}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[12px] text-muted-foreground tabular-nums">
              <span>
                {installProgress.phase === 'installing'
                  ? t('校验完成，正在安装…')
                  : installProgress.total
                    ? t('已下载 {downloaded} / {total}', {
                        downloaded: formatBytes(installProgress.downloaded),
                        total: formatBytes(installProgress.total),
                      })
                    : t('已下载 {downloaded}', {
                        downloaded: formatBytes(installProgress.downloaded),
                      })}
              </span>
              {(installProgress.total || installProgress.phase === 'installing') && (
                <span>{percent}%</span>
              )}
            </div>
          </div>
        )}

        {(result || state.status === 'error') && (
          <div className="space-y-2 border-t border-border pt-3 text-[12px]">
            <div className="flex items-center justify-between text-muted-foreground">
              <span>
                {publishedDate
                  ? t('发布于 {date}', { date: publishedDate })
                  : t('当前版本 v{version}', { version })}
              </span>
              <a
                href={projectLinks.releases}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => void openLink(e, 'releases')}
                className="inline-flex items-center gap-1 font-medium text-foreground hover:underline"
              >
                {result?.status === 'available' && !result.canInstall
                  ? t('前往下载')
                  : t('查看版本页面')}
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            {result?.status === 'available' && result.notes && (
              <details>
                <summary className="cursor-pointer font-medium text-foreground">
                  {t('更新说明')}
                </summary>
                <p className="mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap text-muted-foreground leading-relaxed">
                  {result.notes}
                </p>
              </details>
            )}
          </div>
        )}
      </Card>

      {/* Project Links */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {links.map((item) => {
          const Icon = item.icon
          return (
            <a
              key={item.id}
              href={projectLinks[item.id]}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => void openLink(e, item.id)}
              className="flex items-center gap-3.5 rounded-lg border border-border bg-card p-4 transition-colors hover:border-input"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-secondary text-foreground">
                <Icon className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-semibold text-foreground">{t(item.title)}</div>
                <div className="mt-0.5 truncate text-[12px] text-muted-foreground">
                  {t(item.detail)}
                </div>
              </div>
              <ExternalLink className="h-4 w-4 shrink-0 text-muted-foreground" />
            </a>
          )
        })}
      </div>

      {linkError && (
        <Card className="p-4 text-[12px] space-y-1" role="alert">
          <p className="flex items-center gap-2 font-medium text-foreground">
            <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
            <span>{linkError}</span>
          </p>
          <span className="copyable-text font-mono text-muted-foreground">
            {projectLinks[failedLink]}
          </span>
        </Card>
      )}

      <Card className="p-5 space-y-2.5 text-[12px]">
        <div className="flex items-center gap-2 text-[14px] font-semibold text-foreground">
          <Code2 className="h-4 w-4" />
          <span>{t('开源与致谢')}</span>
        </div>
        <p className="leading-relaxed text-muted-foreground">
          {t(
            '项目原创代码以 MIT 许可证开放。键鼠共享基于 Deskflow，显示器控制得益于 m1ddc 与 MonitorControl，应用由 Tauri、Rust 与 React 构建。感谢这些开源项目和背后的贡献者。',
          )}
        </p>
        <div className="flex items-center gap-4 pt-1">
          <a
            href={projectLinks.license}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => void openLink(e, 'license')}
            className="inline-flex items-center gap-1 font-medium text-foreground hover:underline"
          >
            {t('MIT 许可证')}
            <ExternalLink className="h-3 w-3" />
          </a>
          <a
            href={projectLinks.notices}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => void openLink(e, 'notices')}
            className="inline-flex items-center gap-1 font-medium text-foreground hover:underline"
          >
            {t('第三方开源声明')}
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </Card>
    </div>
  )
}
