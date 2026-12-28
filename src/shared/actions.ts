import { z } from 'zod'
import { configSchema } from './config.js'

export const actionSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('saveStartup'),
      settings: z.object({ launchAtLogin: z.boolean(), autoShare: z.boolean() }).strict(),
    })
    .strict(),
  z.object({ type: z.literal('save'), config: configSchema }).strict(),
  z.object({ type: z.literal('start'), pairingCode: z.string().max(128).optional() }).strict(),
  z.object({ type: z.literal('switch'), target: z.enum(['local', 'peer']) }).strict(),
  z.object({ type: z.literal('confirmDisplaySource'), target: z.enum(['local', 'peer']) }).strict(),
  z.object({ type: z.literal('restoreOutput'), token: z.string().uuid() }).strict(),
  z.object({ type: z.literal('scanDisplays'), method: z.enum(['ddc', 'signal', 'peer-ddc']) }).strict(),
  z.object({ type: z.literal('testInput'), value: z.number().int().min(0).max(65535) }).strict(),
  z.object({ type: z.literal('audioSetVolume'), volume: z.number().int().min(0).max(100) }).strict(),
  z.object({ type: z.literal('audioSetMuted'), muted: z.boolean() }).strict(),
  z
    .object({
      type: z.literal('detectDdc'),
      displayId: z
        .string()
        .min(1)
        .max(512)
        .refine((v) => !/[\r\n\0]/.test(v)),
    })
    .strict(),
  ...(
    [
      'checkOutput',
      'rememberDdcProfile',
      'detectDisplaySource',
      'emergencyStop',
      'lockPeer',
      'audioStartReceive',
      'audioStartSend',
      'audioStop',
      'installWindowsService',
      'removeWindowsService',
      'checkWindowsService',
      'checkStartup',
      'scan',
      'discover',
      'importLegacyConfig',
      'useBundledEngine',
      'stop',
      'chooseDeskflow',
      'rotatePairing',
      'refreshShortPairing',
      'copyPairing',
      'copyShortPairing',
      'openAccessibility',
      'checkAccessibility',
      'openDataFolder',
      'exportDiagnostics',
      'openLogFolder',
    ] as const
  ).map((type) => z.object({ type: z.literal(type) }).strict()),
])
export type Action = z.infer<typeof actionSchema>
