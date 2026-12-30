// Check for updates in the desktop app: only published desktop releases count, the newest wins,
// and the installer offered is the one for this computer.

import { beforeEach, describe, expect, it, vi } from 'vitest'

const opened: string[] = []
let kind: string | null = null
vi.mock('../bridge', () => ({
  isDesktop: () => true,
  installedAs: async () => kind,
  openUrl: async (url: string) => void opened.push(url),
}))

// The app's updater has nothing to say (a release without latest.json): the old way answers.
vi.mock('@tauri-apps/plugin-updater', () => ({ check: async () => Promise.reject(new Error('Could not fetch a valid release JSON from the remote')) }))

const { checkAndTell, compareVersions, installUpdate, installerFor, LATEST_PAGE, parseVersion, readReleases, RELEASES_API } = await import('../updates')
const { useDesktop } = await import('../settings')
const { useSafety } = await import('../../safety/store')

const assets = (v: string) =>
  [`Contour.and.Gable_${v}_universal.dmg`, `Contour.and.Gable_${v}_x64-setup.exe`, `Contour.and.Gable_${v}_x64_en-US.msi`, `Contour.and.Gable_${v}_amd64.AppImage`, `Contour.and.Gable_${v}_amd64.deb`, `Contour.and.Gable-${v}-1.x86_64.rpm`].map(name => ({
    name,
    browser_download_url: `https://github.com/example/releases/download/desktop-v${v}/${name}`,
  }))

const release = (v: string, extra: Partial<{ draft: boolean; prerelease: boolean; tag: string }> = {}) => ({
  tag_name: extra.tag ?? `desktop-v${v}`,
  html_url: `https://github.com/example/releases/tag/desktop-v${v}`,
  draft: extra.draft ?? false,
  prerelease: extra.prerelease ?? false,
  assets: assets(v),
})

const answer = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch

beforeEach(() => {
  opened.length = 0
  kind = null
  useSafety.setState({ toast: null })
  useDesktop.setState({ info: { version: '0.6.0', os: 'macos', projectsDir: '/P', exportsDir: '/E' } })
})

describe('versions', () => {
  it('reads release tags and app versions alike', () => {
    expect(parseVersion('desktop-v0.6.0')).toEqual([0, 6, 0])
    expect(parseVersion('0.10.2')).toEqual([0, 10, 2])
    expect(parseVersion('web-v1')).toBeNull()
  })
  it('compares by number, not as text', () => {
    expect(compareVersions([0, 10, 0], [0, 9, 9])).toBeGreaterThan(0)
    expect(compareVersions([0, 6, 0], [0, 6, 0])).toBe(0)
    expect(compareVersions([0, 5, 1], [0, 6, 0])).toBeLessThan(0)
  })
})

describe('the installer for this computer', () => {
  it('is the disk image on a Mac, the setup on Windows and the AppImage on Linux', () => {
    expect(installerFor(assets('0.7.0'), 'macos')?.name).toMatch(/universal\.dmg$/)
    expect(installerFor(assets('0.7.0'), 'windows')?.name).toMatch(/-setup\.exe$/)
    expect(installerFor(assets('0.7.0'), 'linux')?.name).toMatch(/\.AppImage$/)
  })
  it('falls back to the next best, or none', () => {
    expect(installerFor(assets('0.7.0').filter(a => !a.name.endsWith('.exe')), 'windows')?.name).toMatch(/\.msi$/)
    expect(installerFor([], 'macos')).toBeNull()
  })
})

describe('reading the releases', () => {
  it('says this is the latest when nothing published is newer', () => {
    expect(readReleases([release('0.6.0'), release('0.5.1')], '0.6.0', 'macos')).toEqual({ kind: 'latest', version: '0.6.0' })
  })
  it('ignores drafts, pre-releases and releases that are not the desktop app', () => {
    const rs = [release('0.9.0', { draft: true }), release('0.8.0', { prerelease: true }), release('0.7.5', { tag: 'web-v0.7.5' }), release('0.6.0')]
    expect(readReleases(rs, '0.6.0', 'windows').kind).toBe('latest')
  })
  it('offers the newest published one, whatever order GitHub lists them in', () => {
    const r = readReleases([release('0.6.1'), release('0.10.0'), release('0.7.0')], '0.6.0', 'windows')
    expect(r).toMatchObject({ kind: 'newer', version: '0.10.0', current: '0.6.0', page: 'https://github.com/example/releases/tag/desktop-v0.10.0' })
    expect(r.kind === 'newer' && r.download).toMatch(/desktop-v0\.10\.0\/.*-setup\.exe$/)
  })
})

describe('Check for updates', () => {
  it('asks GitHub for the releases and says it is up to date', async () => {
    const get = answer([release('0.6.0')])
    await checkAndTell(get)
    expect(get).toHaveBeenCalledWith(RELEASES_API, expect.anything())
    expect(useSafety.getState().toast?.text).toBe('You have the latest version, 0.6.0.')
  })
  it('offers the new version, and its link downloads this computer’s installer', async () => {
    await checkAndTell(answer([release('0.7.0'), release('0.6.0')]))
    const t = useSafety.getState().toast
    expect(t?.text).toMatch(/^Version 0\.7\.0 is ready \(you have 0\.6\.0\)/)
    expect(t?.text).toMatch(/ It needs macOS 13\.3 or later\.$/)
    expect(t?.link?.label).toBe('Download for Mac')
    t?.link?.go()
    expect(opened).toEqual(['https://github.com/example/releases/download/desktop-v0.7.0/Contour.and.Gable_0.7.0_universal.dmg'])
  })
  it('sends you to the release page when it has no installer for this computer', async () => {
    await checkAndTell(answer([{ ...release('0.7.0'), assets: [] }]))
    const t = useSafety.getState().toast
    expect(t?.link?.label).toBe('See the download page')
    t?.link?.go()
    expect(opened).toEqual(['https://github.com/example/releases/tag/desktop-v0.7.0'])
  })
  it('says so plainly when there is no connection or GitHub refuses', async () => {
    await checkAndTell(vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))) as unknown as typeof fetch)
    expect(useSafety.getState().toast).toMatchObject({ error: true, text: 'Couldn’t check for updates: there’s no connection.' })
    await checkAndTell(answer({ message: 'rate limit' }, 403))
    expect(useSafety.getState().toast?.text).toMatch(/GitHub is busy just now/)
  })
})

describe('Check for updates in a copy the updater can’t replace', () => {
  it.each([
    ['deb', 'linux', /\.deb$/],
    ['rpm', 'linux', /\.rpm$/],
    ['msi', 'windows', /\.msi$/],
  ])('links the .%s it was installed from, without asking the updater', async (k, os, file) => {
    kind = k
    useDesktop.setState({ info: { version: '0.6.0', os, projectsDir: '/P', exportsDir: '/E' } })
    const ask = vi.fn(async () => null)
    expect(await checkAndTell(answer([release('0.7.0')]), ask)).toMatchObject({ kind: 'newer', version: '0.7.0' })
    expect(ask).not.toHaveBeenCalled()
    useSafety.getState().toast?.link?.go()
    expect(opened).toHaveLength(1)
    expect(opened[0]).toMatch(file)
  })
  it.each(['nsis', 'appimage', 'app'])('asks the updater in the others (%s)', async k => {
    kind = k
    const ask = vi.fn(async () => null)
    await checkAndTell(answer([]), ask)
    expect(ask).toHaveBeenCalledOnce()
  })
})

describe('Check for updates with the app’s updater', () => {
  const found = (log: string[], fail?: string) => ({
    version: '0.9.0',
    currentVersion: '0.6.0',
    download: async (on?: (e: { event: 'Started'; data: { contentLength?: number } } | { event: 'Progress'; data: { chunkLength: number } } | { event: 'Finished' }) => void) => {
      log.push('download')
      on?.({ event: 'Started', data: { contentLength: 4_000_000 } })
      for (let i = 0; i < 4; i++) on?.({ event: 'Progress', data: { chunkLength: 1_000_000 } })
      on?.({ event: 'Finished' })
      if (fail) throw new Error(fail)
    },
    install: async () => void log.push('install'),
  })

  it('says it is up to date without asking GitHub', async () => {
    const get = answer([release('0.7.0')])
    expect(await checkAndTell(get, async () => null)).toEqual({ kind: 'latest', version: '0.6.0' })
    expect(get).not.toHaveBeenCalled()
    expect(useSafety.getState().toast?.text).toBe('You have the latest version, 0.6.0.')
  })

  it('offers Install and restart for a newer version, with no download link', async () => {
    const get = answer([])
    expect(await checkAndTell(get, async () => found([]))).toEqual({ kind: 'install', version: '0.9.0', current: '0.6.0' })
    expect(get).not.toHaveBeenCalled()
    const t = useSafety.getState().toast
    expect(t?.text).toMatch(/^Version 0\.9\.0 is ready \(you have 0\.6\.0\)\. Install it now/)
    expect(t?.link?.label).toBe('Install and restart')
  })

  it('saves, downloads, saves again, installs and restarts, in that order', async () => {
    const log: string[] = []
    const ok = await installUpdate(found(log), { save: async () => void log.push('save'), relaunch: async () => void log.push('restart') })
    expect(ok).toBe(true)
    expect(log).toEqual(['save', 'download', 'save', 'install', 'restart'])
    expect(useSafety.getState().toast?.text).toMatch(/^Installing version 0\.9\.0/)
    expect(opened).toEqual([])
  })

  it('says what went wrong and offers the release page when it can’t install', async () => {
    const log: string[] = []
    const ok = await installUpdate(found(log, 'signature mismatch'), { save: async () => void log.push('save'), relaunch: async () => void log.push('restart') })
    expect(ok).toBe(false)
    expect(log).toEqual(['save', 'download'])
    const t = useSafety.getState().toast
    expect(t).toMatchObject({ error: true })
    expect(t?.text).toMatch(/couldn’t be installed \(signature mismatch\)/)
    t?.link?.go()
    expect(opened).toEqual([LATEST_PAGE])
  })
})
