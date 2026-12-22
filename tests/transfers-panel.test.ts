import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { FileTransferPage } from '../src/components/FileTransferPage'
import type { FileTransfer, FileTransferNetwork } from '../src/shared/transfers'

const job: FileTransfer = {
  id: 'job',
  label: '资料.zip',
  direction: 'receive',
  status: 'pending',
  peerName: 'MacBook',
  entries: 1,
  totalBytes: 6 * 1024 ** 3,
  completedBytes: 0,
  currentFile: '',
  destination: null,
  error: null,
  createdAt: '',
}

function panel(jobs: FileTransfer[], connected: boolean, network?: FileTransferNetwork) {
  return renderToStaticMarkup(
    createElement(FileTransferPage, {
      transfers: jobs,
      connected,
      supported: true,
      busy: false,
      preview: false,
      error: '',
      warnings: [],
      speeds: {},
      network,
      onAction: () => {},
      onClearFinished: () => {},
    }),
  )
}

it('shows an incoming offer without starting reception before confirmation', () => {
  const html = panel([job], true)
  expect(html).toContain('接收并保存')
  expect(html).toContain('拒绝接收')
  expect(html).toContain('6.0 GiB')
  expect(html).not.toContain('打开接收目录')
  expect(html).not.toContain('全部清除')
})

it('offers opening the result only after completion and disables the single drop area offline', () => {
  const html = panel([{ ...job, status: 'complete', destination: '/received' }], false)
  expect(html).toContain('打开接收目录')
  expect(html).toContain('已完成')
  expect(html).toContain('全部清除')
  expect(html).not.toContain('接收并保存')
  const disabledButtons = html.match(/<button[^>]*disabled=""[^>]*>/g) ?? []
  expect(disabledButtons).toHaveLength(1)
})

it('explains input protection only while this device is sending at a reduced rate', () => {
  const network = {
    controlRttMs: 120,
    baselineRttMs: 3,
    sendLimitBytesPerSecond: 1024 * 1024,
  }
  const sending = { ...job, direction: 'send', status: 'transferring' } as FileTransfer
  expect(panel([sending], true, network)).toContain('键鼠优先')
  expect(panel([sending], true, { ...network, sendLimitBytesPerSecond: null })).not.toContain(
    '键鼠优先',
  )
  expect(panel([{ ...job, status: 'transferring' }], true, network)).not.toContain('键鼠优先')
  expect(panel([{ ...sending, status: 'paused' }], true, network)).not.toContain('键鼠优先')
})

it('requires a conflict choice and explains whole-directory replacement before completion', () => {
  const html = panel(
    [
      {
        ...job,
        status: 'conflict',
        completedBytes: job.totalBytes,
        conflict: { token: 'choice', name: '资料', directory: true, existingDirectory: true },
      },
    ],
    true,
  )
  expect(html).toContain('role="alertdialog"')
  expect(html).toContain('目标位置已有同名目录')
  expect(html).toContain('不会合并目录')
  expect(html).toContain('保留两者')
  expect(html).toContain('停止操作')
  expect(html).toContain('99%')
  expect(html).not.toContain('打开接收目录')
})

it('shows one clickable drag area with file and directory instructions', () => {
  const html = panel([], true)
  expect(html).toContain('点击或将文件、目录拖到此处')
  expect(html).toContain('文件夹可直接拖入')
  expect(html.match(/<button\b/g)).toHaveLength(1)
})
