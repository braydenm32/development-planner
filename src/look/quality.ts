// How good the 3D view looks against how fast it draws. High has soft shadows, the shade where
// the house meets the ground and a sharp picture on a sharp screen; Low drops those so an older
// phone keeps up. Auto picks Low on a phone or a small computer. It's how you're looking, not the
// design, so it's remembered in this browser only.

import { create } from 'zustand'

export type QualitySetting = 'auto' | 'high' | 'low'
export type Quality = 'high' | 'low'

export const QUALITY_CHOICES: { id: QualitySetting; label: string; tip: string }[] = [
  { id: 'auto', label: 'Auto', tip: 'High on a computer, Low on a phone or an older computer' },
  { id: 'high', label: 'High', tip: 'Soft shadows and shade where the house meets the ground' },
  { id: 'low', label: 'Low', tip: 'Faster: plain light, and shadows only with the sun study on' },
]

export interface DeviceHints {
  phone: boolean
  /** navigator.hardwareConcurrency; 0 when the browser doesn't say. */
  cores: number
  /** navigator.deviceMemory in GB; 0 when the browser doesn't say. */
  memoryGB: number
}

/** What Auto (or the person) picks for this device. */
export function pickQuality(setting: QualitySetting, d: DeviceHints): Quality {
  if (setting !== 'auto') return setting
  if (d.phone) return 'low'
  // A browser that says little is taken at its word only when it says it's small.
  if (d.cores > 0 && d.cores <= 4) return 'low'
  if (d.memoryGB > 0 && d.memoryGB <= 4) return 'low'
  return 'high'
}

export function deviceHints(phone: boolean): DeviceHints {
  const n = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { deviceMemory?: number })
  return { phone, cores: n?.hardwareConcurrency ?? 0, memoryGB: n?.deviceMemory ?? 0 }
}

const KEY = 'look-quality-v1'

function readSetting(): QualitySetting {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'high' || v === 'low' ? v : 'auto'
  } catch {
    return 'auto'
  }
}

interface QualityState {
  setting: QualitySetting
  set: (s: QualitySetting) => void
}

export const useQuality = create<QualityState>(set => ({
  setting: readSetting(),
  set: setting => {
    try {
      localStorage.setItem(KEY, setting)
    } catch {
      // Not remembered; it still applies now.
    }
    set({ setting })
  },
}))

/** Settings that follow from the quality. */
export function lookOf(q: Quality, phone: boolean) {
  return {
    /** Shadows from the fixed light; the sun study keeps its shadows either way, as they're what it shows. */
    fixedShadows: q === 'high',
    shadowMap: q === 'high' && !phone ? 2048 : 1024,
    /** How far each shadow's edge is softened, in shadow-map texels. */
    shadowSoftness: q === 'high' ? 3 : 1,
    groundShade: q === 'high',
    dpr: (q === 'high' ? [1, 2] : [1, 1.5]) as [number, number],
  }
}
