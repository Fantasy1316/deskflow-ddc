import { useCallback, useEffect, useRef, useState } from 'react'
import { invoke, isTauri } from '@tauri-apps/api/core'
import type { FileAction, FileTransfer, FileTransferNetwork } from '../shared/transfers'

export function useTransfers() {
  const [transfers, setTransfers] = useState<FileTransfer[]>([])
  const [network, setNetwork] = useState<FileTransferNetwork | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [warnings, setWarnings] = useState<string[]>([])
  const [speeds, setSpeeds] = useState<Record<string, number>>({})

  const busyRef = useRef(false)
  const transfersRef = useRef<FileTransfer[]>([])
  transfersRef.current = transfers
  const generationRef = useRef(0)
  const disposedRef = useRef(false)
  const samplesRef = useRef(new Map<string, { bytes: number; time: number }>())
  const lastSignatureRef = useRef('')

  const refresh = useCallback(async () => {
    if (!isTauri() || disposedRef.current) return
    const request = ++generationRef.current
    const snapshot = await invoke<{
      transfers: FileTransfer[]
      warnings: string[]
      network?: FileTransferNetwork
    }>('file_snapshot')
    if (disposedRef.current || request !== generationRef.current) return
    const next = snapshot.transfers
    const now = performance.now()
    const rates: Record<string, number> = {}
    const updated = new Map<string, { bytes: number; time: number }>()
    for (const job of next) {
      const sample = samplesRef.current.get(job.id)
      rates[job.id] =
        job.status === 'transferring' && sample
          ? Math.max(0, ((job.completedBytes - sample.bytes) * 1000) / (now - sample.time))
          : 0
      updated.set(job.id, { bytes: job.completedBytes, time: now })
    }
    samplesRef.current = updated
    const signature = JSON.stringify({
      transfers: next,
      warnings: snapshot.warnings,
      network: snapshot.network ?? null,
      rates,
    })
    if (signature === lastSignatureRef.current) return
    lastSignatureRef.current = signature
    setWarnings(snapshot.warnings)
    setNetwork(snapshot.network ?? null)
    setSpeeds(rates)
    setTransfers(next)
  }, [])

  const act = useCallback(
    async (action: FileAction) => {
      if (busyRef.current || !isTauri()) return
      busyRef.current = true
      setBusy(true)
      setError('')
      try {
        await invoke('file_action', { action })
        await refresh()
      } catch (e) {
        if (!disposedRef.current) setError(String(e))
      } finally {
        busyRef.current = false
        if (!disposedRef.current) setBusy(false)
      }
    },
    [refresh],
  )

  const clearFinished = useCallback(async () => {
    if (busyRef.current || !isTauri()) return
    const ids = transfersRef.current
      .filter((job) => ['complete', 'cancelled'].includes(job.status))
      .map((job) => job.id)
    if (!ids.length) return
    busyRef.current = true
    setBusy(true)
    setError('')
    try {
      for (const id of ids) {
        await invoke('file_action', { action: { type: 'remove', id } })
      }
      await refresh()
    } catch (e) {
      if (!disposedRef.current) setError(String(e))
    } finally {
      busyRef.current = false
      if (!disposedRef.current) setBusy(false)
    }
  }, [refresh])

  useEffect(() => {
    disposedRef.current = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const poll = async () => {
      try {
        await refresh()
      } catch (e) {
        if (!disposedRef.current) setError(String(e))
      } finally {
        if (!disposedRef.current) timer = setTimeout(poll, 1000)
      }
    }
    void poll()
    return () => {
      disposedRef.current = true
      clearTimeout(timer)
      samplesRef.current.clear()
    }
  }, [refresh])

  return { transfers, busy, error, warnings, speeds, network, act, clearFinished }
}
