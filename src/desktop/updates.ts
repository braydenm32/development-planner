// Check for updates, in the desktop app. The newest published release (made by
// .github/workflows/desktop.yml, tagged desktop-v0.6.0 and so on) carries latest.json, which the
// app's updater reads: a newer version is then downloaded, checked against the app's own key
// (tauri.conf.json › plugins.updater.pubkey), installed and the app restarted, all inside the
// app. A release without it (one made before updates were signed) or an install the updater
// can't replace (a Linux .deb or .rpm, or the Windows .msi) falls back to the old way: the GitHub
// releases are read and the note links this computer's installer, of the kind it was installed
// from. Drafts and pre-releases never count.

import { showToast } from '../safety/store'
import { installedAs, openUrl } from './bridge'
import { useDesktop } from './settings'

/** The newest published desktop release's page, for when installing in the app goes wrong. */
export const LATEST_PAGE = 'https://github.com/braydenm32/development-planner/releases/latest'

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

/** What the GitHub releases say. */
export type ReleasesResult = { kind: 'latest'; version: string } | { kind: 'newer'; version: string; current: string; page: string; download: string | null }

export type UpdateResult =
  | ReleasesResult
  /** The updater has it: offered with Install, which downloads and installs it in the app. */
  | { kind: 'install'; version: string; current: string }

type DownloadEvent = { event: 'Started'; data: { contentLength?: number } } | { event: 'Progress'; data: { chunkLength: number } } | { event: 'Finished' }

/** What the app's updater found (the part of @tauri-apps/plugin-updater's Update used here). */
export interface FoundUpdate {
  version: string
  currentVersion: string
  download(onEvent?: (e: DownloadEvent) => void): Promise<void>
  install(): Promise<void>
}

/** Ask the app's updater (loaded only when asked). Null when this is the newest; throws when it can't tell. */
async function askUpdater(): Promise<FoundUpdate | null> {
  const { check } = await import('@tauri-apps/plugin-updater')
  return check({ timeout: 30_000 })
}

/** Restart the app, on the version just installed. */
async function restart(): Promise<void> {
  const { relaunch } = await import('@tauri-apps/plugin-process')
  await relaunch()
}

const mb = (bytes: number) => (bytes / 1_048_576).toFixed(bytes < 10_485_760 ? 1 : 0)

/**
 * Download the new version, install it and restart. The open project is saved first, and again
 * just before installing for anything done while it downloaded: on Windows the installer closes
 * the app itself.
 */
export async function installUpdate(u: FoundUpdate, deps: { save?: () => Promise<void>; relaunch?: () => Promise<void> } = {}): Promise<boolean> {
  const save = deps.save ?? (async () => (await import('./files')).saveEverythingNow())
  const again = deps.relaunch ?? restart
  const downloading = `Downloading version ${u.version}`
  try {
    showToast({ text: `${downloading}…`, ms: 600_000 })
    await save()
    let total = 0
    let got = 0
    let shown = -1
    await u.download(e => {
      if (e.event === 'Started') total = e.data.contentLength ?? 0
      else if (e.event === 'Progress') {
        got += e.data.chunkLength
        // A new note each 5% (or each 5 MB when the size isn't known), not each chunk.
        const step = total ? Math.floor((got / total) * 20) : Math.floor(got / 5_242_880)
        if (step === shown) return
        shown = step
        showToast({ text: total ? `${downloading}: ${Math.min(100, step * 5)}% of ${mb(total)} MB…` : `${downloading}: ${mb(got)} MB…`, ms: 600_000 })
      }
    })
    showToast({ text: `Installing version ${u.version}. The app will restart; your projects and settings stay as they are.`, ms: 600_000 })
    await save()
    await u.install()
    await again()
    return true
  } catch (err) {
    showToast({
      text: `Version ${u.version} couldn’t be installed (${(err as Error)?.message ?? String(err)}). You can download it from the release page instead.`,
      link: { label: 'See the download page', go: () => void openUrl(LATEST_PAGE) },
      error: true,
      ms: 30_000,
    })
    return false
  }
}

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

/** The installs the app can't replace itself, and the installer each came from. */
const BY_HAND: Record<string, RegExp> = { msi: /\.msi$/i, deb: /\.deb$/i, rpm: /\.rpm$/i }

/** The installer to download on this system: the kind this copy was installed from (`kind`) where it matters, else the Mac disk image, the Windows setup, the Linux AppImage (or the next best). */
export function installerFor(assets: Asset[], os: string, kind: string | null = null): Asset | null {
  const wanted: RegExp[] =
    os === 'macos' ? [/universal\.dmg$/i, /\.dmg$/i] : os === 'windows' ? [/-setup\.exe$/i, /\.msi$/i] : [/\.AppImage$/i, /\.deb$/i, /\.rpm$/i]
  if (kind && BY_HAND[kind]) wanted.unshift(BY_HAND[kind])
  for (const re of wanted) {
    const a = assets.find(x => re.test(x.name))
    if (a) return a
  }
  return null
}

/** What the published releases say about this version: the newest desktop release, and whether it's newer. */
export function readReleases(releases: Release[], current: string, os: string, kind: string | null = null): ReleasesResult {
  const mine = parseVersion(current) ?? [0, 0, 0]
  let best: { r: Release; v: number[] } | null = null
  for (const r of releases) {
    if (r.draft || r.prerelease || !r.tag_name.startsWith('desktop-v')) continue
    const v = parseVersion(r.tag_name)
    if (v && (!best || compareVersions(v, best.v) > 0)) best = { r, v }
  }
  if (!best || compareVersions(best.v, mine) <= 0) return { kind: 'latest', version: current }
  const asset = installerFor(best.r.assets, os, kind)
  return { kind: 'newer', version: best.v.join('.'), current, page: best.r.html_url, download: asset?.browser_download_url ?? null }
}

/** Ask GitHub for the published releases and read them. Throws when there's no connection or GitHub says no. */
async function checkForUpdates(current: string, os: string, kind: string | null, get: typeof fetch = fetch): Promise<ReleasesResult> {
  const res = await get(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } })
  if (!res.ok) throw new Error(res.status === 403 || res.status === 429 ? 'GitHub is busy just now; try again in a few minutes' : `GitHub answered ${res.status}`)
  return readReleases((await res.json()) as Release[], current, os, kind)
}

/** What a Mac needs to run the app (src-tauri/tauri.conf.json › minimumSystemVersion): its window is drawn by the engine that comes with macOS. */
const MAC_NEEDS = ' It needs macOS 13.3 or later.'

const OS_NAME: Record<string, string> = { macos: 'Mac', windows: 'Windows', linux: 'Linux' }

/**
 * Check, and say what was found in a note at the bottom: up to date, or the new version with
 * Install (downloaded and installed in the app), or, when the updater can't tell, with a link to
 * this computer's installer.
 */
export async function checkAndTell(get: typeof fetch = fetch, ask: () => Promise<FoundUpdate | null> = askUpdater): Promise<UpdateResult | null> {
  const info = useDesktop.getState().info
  if (!info) {
    showToast({ text: 'The app hasn’t said its version yet. Try again in a moment.', error: true })
    return null
  }
  const kind = await installedAs().catch(() => null)
  let found: FoundUpdate | null | undefined
  try {
    // An update meant for another kind of install wouldn't go in, or would put a second copy beside this one.
    if (!kind || !BY_HAND[kind]) found = await ask()
  } catch {
    // No latest.json on the newest release, an install it can't replace, or no connection: the old way says which.
  }
  if (found === null) {
    showToast({ text: `You have the latest version, ${info.version}.` })
    return { kind: 'latest', version: info.version }
  }
  if (found) {
    const u = found
    showToast({
      text: `Version ${u.version} is ready (you have ${u.currentVersion}). Install it now: the app downloads it, saves your work and restarts. Your projects and settings stay as they are.`,
      link: { label: 'Install and restart', go: () => void installUpdate(u) },
      ms: 60_000,
    })
    return { kind: 'install', version: u.version, current: u.currentVersion }
  }
  try {
    const r = await checkForUpdates(info.version, info.os, kind, get)
    if (r.kind === 'latest') showToast({ text: `You have the latest version, ${r.version}.` })
    else {
      const go = r.download ?? r.page
      showToast({
        text: `Version ${r.version} is ready (you have ${r.current}). Download it and open the installer: your projects and settings stay as they are.${info.os === 'macos' ? MAC_NEEDS : ''}`,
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
