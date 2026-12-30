// TEMPORARY: ways of coming to rest being compared on a Mac (scripts/plan-rest.mjs). To be taken out again.
interface Tried { planTry?: string; planTrace?: [string, number, number][] }
const page = () => globalThis as unknown as Tried
export const tried = (way: string): boolean => page().planTry?.split('+').includes(way) ?? false
export const trace = (what: string, from = performance.now()): void => void page().planTrace?.push([what, from, performance.now()])
