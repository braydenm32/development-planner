// Imported first by a test of the plan's own SVG: the switch (../switch.ts) reads "off", as on a device
// where the plan has been put back to SVG.

const page = globalThis as { localStorage?: unknown }
const was = Object.getOwnPropertyDescriptor(page, 'localStorage')
Object.defineProperty(page, 'localStorage', { configurable: true, value: { getItem: () => 'off' } })
await import('../switch')
if (was) Object.defineProperty(page, 'localStorage', was)
else delete page.localStorage

export {}
