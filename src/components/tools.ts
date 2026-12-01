import type { Tool } from '../plan/store'

export interface ToolDef {
  id: Tool
  label: string
  /** Keyboard shortcut. */
  key: string
  /** Icon on the tool rail (see src/nav/icons.tsx); the first letter shows when it has none. */
  icon?: string
  /** Lives under an area's More instead of on the tool rail (rarely used). */
  more?: boolean
  /** Its name under the icon on the rail, when `label` is too long to fit. */
  short?: string
  /** Only on a computer: a phone shows what it drew, but has no way to draw it. */
  desk?: boolean
  /** What it's for, in a few words, for the rail's tip: "Area: a driveway, deck, slab or lawn outside the house" (HO-32). */
  tip: string
  /** Its group on the rail; a line divides one group from the next. */
  group: ToolGroup
}

/**
 * The rail's groups, top to bottom (U10): pick; draw the house (walls, rooms and the holes in its
 * walls); build on it (roof, stair, furniture); the site round it; and notes on the drawing. Design's
 * rail shows one button a group, with the rest of the group in a flyout.
 */
export const TOOL_GROUPS = ['select', 'draw', 'build', 'site', 'notes'] as const
export type ToolGroup = (typeof TOOL_GROUPS)[number]

/** Every plan tool, in order. The tool rail renders from this list. */
export const TOOLS: ToolDef[] = [
  { id: 'select', label: 'Select', key: 'V', icon: 'select', group: 'select', tip: 'pick, move or change what is drawn' },
  { id: 'wall', label: 'Wall', key: 'W', icon: 'wall', group: 'draw', tip: 'the house’s outside and inside walls, corner by corner' },
  { id: 'retaining', label: 'Retaining wall', key: 'T', icon: 'retain', short: 'Retaining', group: 'site', tip: 'a wall in the yard that holds back earth' },
  { id: 'door', label: 'Door', key: 'D', icon: 'door', group: 'draw', tip: 'click a wall to put a door in it' },
  { id: 'window', label: 'Window', key: 'N', icon: 'window', group: 'draw', tip: 'click a wall to put a window in it' },
  { id: 'opening', label: 'Wall opening', key: 'O', icon: 'opening', short: 'Opening', group: 'draw', tip: 'a gap in a wall with no door, such as an archway' },
  { id: 'garage', label: 'Garage door', key: 'G', icon: 'garage', short: 'Garage', group: 'draw', tip: 'click a wall to put a garage door in it' },
  { id: 'room', label: 'Room', key: 'R', icon: 'room', group: 'draw', tip: 'click inside walls to name a room and get its area' },
  { id: 'area', label: 'Outdoor area', key: 'A', icon: 'area', short: 'Outdoor', group: 'site', tip: 'a driveway, deck, slab or lawn outside the house' },
  { id: 'roof', label: 'Roof', key: 'F', icon: 'roof', group: 'build', tip: 'click inside the walls to roof them, or draw its outline' },
  { id: 'stair', label: 'Stair', key: 'S', icon: 'stair', group: 'build', tip: 'steps from this level up to the next' },
  { id: 'furniture', label: 'Furniture', key: 'U', icon: 'furniture', group: 'build', tip: 'beds, sofas, benches and fittings, to check things fit' },
  // Landscaping on the ground (src/landscape). P, I, Y and J were the plan's free keys: P for Path,
  // I for the steps' rIse, Y for the Yard's beds, J for the fence's Joins of panels.
  { id: 'path', label: 'Path', key: 'P', icon: 'gardenPath', group: 'site', tip: 'a path on the ground, or to a set fall, with its own dig' },
  { id: 'steps', label: 'Outdoor steps', key: 'I', icon: 'outSteps', short: 'Steps', group: 'site', tip: 'steps between two levels of the yard, worked out to a comfortable size' },
  { id: 'bed', label: 'Garden bed', key: 'Y', icon: 'bed', short: 'Bed', group: 'site', tip: 'a raised bed with its edge and soil, or one sunk into the ground' },
  { id: 'fence', label: 'Fence', key: 'J', icon: 'fence', group: 'site', tip: 'a fence along or inside the boundary, stepped or raked with the ground' },
  { id: 'move', label: 'Move the house', key: 'M', icon: 'move', more: true, short: 'Move house', group: 'site', tip: 'drag the whole house to another spot on the block' },
  // Measure and Note use the keys L (length) and E (edit a label); every other plan key is taken.
  { id: 'measure', label: 'Measure', key: 'L', icon: 'ruler', group: 'notes', tip: 'a length between two points, which stays on the plan' },
  { id: 'note', label: 'Note', key: 'E', icon: 'note', group: 'notes', tip: 'words on the plan, with an arrow if you like' },
  // K for sKetch: construction lines that change nothing, to draw over and snap to.
  { id: 'sketch', label: 'Sketch', key: 'K', icon: 'sketch', desk: true, group: 'notes', tip: 'guide lines that change nothing, to draw over and snap to' },
]

/**
 * The rail in Design: every tool but Move, a group at a time (the list above is in the order the
 * tools were added, which the keyboard help and search keep).
 */
export const DESIGN_RAIL: ToolDef[] = TOOL_GROUPS.flatMap(g => TOOLS.filter(t => t.group === g && !t.more))

/**
 * The rail in Earthworks: the ground's own tools (LF-30). Doors, windows, stairs and furniture are
 * Design's; their keys, pressed here, go to Design with the tool in hand (src/shell/toolHome.ts,
 * TI-19). Each of these opens the Earthworks tab that goes with it. The driveway is the Area tool
 * set to Driveway, and the grading brush isn't a plan tool at all (src/grading), so the rail gives
 * each a button of its own.
 */
export const EARTHWORKS_RAIL = ['select', 'move', 'retaining', 'driveway', 'brush', 'measure'] as const

/** Each group's name on the rail and in its flyout. */
export const GROUP_LABELS: Record<ToolGroup, string> = { select: 'Select', draw: 'Draw', build: 'Build', site: 'Site', notes: 'Notes' }

export interface RailGroup {
  id: ToolGroup
  label: string
  tools: ToolDef[]
}

/** Design's rail as groups (U10): each group's tools in rail order; a phone leaves out what it can't draw. */
export function railGroups(phone = false): RailGroup[] {
  return TOOL_GROUPS.map(id => ({ id, label: GROUP_LABELS[id], tools: DESIGN_RAIL.filter(t => t.group === id && !(phone && t.desk)) })).filter(g => g.tools.length > 0)
}

/**
 * The tool a group's button shows: the one last picked from its menu, else its first (Wall, for
 * Draw: the tool a new house starts with). It never changes by itself: a tool picked by its key
 * shows on a button of its own while it's in hand (heldTool), so the button stays where it was.
 */
export function shownTool(g: RailGroup, last: Tool | undefined): ToolDef {
  return g.tools.find(t => t.id === last) ?? g.tools[0]
}

/** The tool in hand when it's one of this group's but not the one its button shows: it shows on a button of its own under it. */
export function heldTool(g: RailGroup, tool: Tool, last: Tool | undefined): ToolDef | null {
  const shown = shownTool(g, last)
  return shown.id === tool ? null : (g.tools.find(t => t.id === tool) ?? null)
}

/** Tools whose options show next to the rail. */
export const TOOLS_WITH_OPTIONS: Tool[] = ['wall', 'retaining', 'door', 'window', 'opening', 'garage', 'room', 'area', 'roof', 'stair', 'furniture', 'sketch', 'path', 'steps', 'bed', 'fence']

/**
 * A rail button's spoken name, which holds the word shown under its icon (WCAG 2.5.3, AP-12), so
 * "click Move house" works by voice: the tool's full name where it has the shown word in it
 * ("Retaining wall" for "Retaining"), else the shown word ("Move house", not "Move on site").
 */
export const railName = (b: { label: string; short?: string }): string => (!b.short || b.label.toLowerCase().includes(b.short.toLowerCase()) ? b.label : b.short)

/** A rail scrolled `top` px, `view` px tall, its tools `content` px: more tools below its edge, back up, or all in sight (AP-04). */
export function railMore(top: number, view: number, content: number): 'down' | 'up' | null {
  if (content - view <= 2) return null
  return top + view >= content - 2 ? 'up' : 'down'
}
