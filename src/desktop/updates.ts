// Check for updates, in the desktop app: is there a newer published desktop release than this
// one, and which of its installers suits this computer. The releases are on the app's public
// GitHub page (made by .github/workflows/desktop.yml, tagged desktop-v0.6.0 and so on); drafts
// and pre-releases don't count until they're published.

import { showToast } from '../safety/store'
import { openUrl } from './bridge'
import { useDesktop } from './settings'

export const RELEASES_API = 'https://api.github.com/repos/braydenm32/development-planner/releases?per_page=30'

interface Asset {
  name: string
  browser_download_url: string
}

export interface Release {
  tag_name: string
  html_url: string
  draft: boolean
  prerelease: boolean
  assets: Asset[]
}

export type UpdateResult =
  | { kind: 'latest'; version: string }
  | { kind: 'newer'; version: string; current: string; page: string; download: string | null }

/** "desktop-v0.6.0" or "0.6.0" as [0, 6, 0]; null for anything else. */
export function parseVersion(v: string): number[] | null {
  const m = /^(?:desktop-)?v?(\d+)\.(\d+)\.(\d+)$/.exec(v.trim())
  return m ? m.slice(1).map(Number) : null
}

/** Below zero when a is older than b, zero when they're the same, above zero when a is newer. */
export function compareVersions(a: number[], b: number[]): number {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i]
  return 0
}

/** The installer to download on this system: the Mac disk image, the Windows setup, the Linux AppImage (or the next best). */
export function installerFor(assets: Asset[], os: string): Asset | null {
  const wanted: RegExp[] =
    os === 'macos' ? [/universal\.dmg$/i, /\.dmg$/i] : os === 'windows' ? [/-setup\.exe$/i, /\.msi$/i] : [/\.AppImage$/i, /\.deb$/i, /\.rpm$/i]
  for (const re of wanted) {
    const a = assets.find(x => re.test(x.name))
    if (a) return a
  }
  return null
}

/** What the published releases say about this version: the newest desktop release, and whether it's newer. */
export function readReleases(releases: Release[], current: string, os: string): UpdateResult {
  const mine = parseVersion(current) ?? [0, 0, 0]
  let best: { r: Release; v: number[] } | null = null
  for (const r of releases) {
    if (r.draft || r.prerelease || !r.tag_name.startsWith('desktop-v')) continue
    const v = parseVersion(r.tag_name)
    if (v && (!best || compareVersions(v, best.v) > 0)) best = { r, v }
  }
  if (!best || compareVersions(best.v, mine) <= 0) return { kind: 'latest', version: current }
  const asset = installerFor(best.r.assets, os)
  return { kind: 'newer', version: best.v.join('.'), current, page: best.r.html_url, download: asset?.browser_download_url ?? null }
}

/** Ask GitHub for the published releases and read them. Throws when there's no connection or GitHub says no. */
export async function checkForUpdates(current: string, os: string, get: typeof fetch = fetch): Promise<UpdateResult> {
  const res = await get(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } })
  if (!res.ok) throw new Error(res.status === 403 || res.status === 429 ? 'GitHub is busy just now; try again in a few minutes' : `GitHub answered ${res.status}`)
  return readReleases((await res.json()) as Release[], current, os)
}

const OS_NAME: Record<string, string> = { macos: 'Mac', windows: 'Windows', linux: 'Linux' }

/** Check, and say what was found in a note at the bottom: up to date, or the new version with its download. */
export async function checkAndTell(get: typeof fetch = fetch): Promise<UpdateResult | null> {
  const info = useDesktop.getState().info
  if (!info) {
    showToast({ text: 'The app hasn’t said its version yet. Try again in a moment.', error: true })
    return null
  }
  try {
    const r = await checkForUpdates(info.version, info.os, get)
    if (r.kind === 'latest') showToast({ text: `You have the latest version, ${r.version}.` })
    else {
      const go = r.download ?? r.page
      showToast({
        text: `Version ${r.version} is ready (you have ${r.current}). Download it and open the installer: your projects and settings stay as they are.`,
        link: { label: r.download ? `Download for ${OS_NAME[info.os] ?? 'this computer'}` : 'See the download page', go: () => void openUrl(go) },
        ms: 30_000,
      })
    }
    return r
  } catch (err) {
    const why = err instanceof TypeError ? 'there’s no connection' : ((err as Error)?.message ?? String(err))
    showToast({ text: `Couldn’t check for updates: ${why}.`, error: true })
    return null
  }
}
