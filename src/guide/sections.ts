// The getting-started guide's words: one short section for each step of a design, in the order
// people usually go. Kept apart from the sheet so the hints on the plan can link to a section by
// its id, and a test can check every link lands somewhere.

export type Picture = 'block' | 'walls' | 'rooms' | 'openings' | 'levels' | 'roof' | 'earthworks' | 'checks'

export interface Section {
  id: string
  title: string
  picture?: Picture
  /** Short steps, one sentence or two each. */
  steps: string[]
}

export const SECTIONS: Section[] = [
  {
    id: 'block',
    title: 'Your block',
    picture: 'block',
    steps: [
      'Import the survey your surveyor gave you: a DXF file with the boundary, contours and spot levels (LandXML, or a CSV of points, works too). Drop it on the start screen, or choose it.',
      'No survey yet? Sketch the block instead: its width, depth and rough fall. Swap in the real survey later under Site › More › Replace survey.',
      'After an import, check the layers under Site › More › Survey layers: which one is the boundary, the contours and the levels.',
      'Say which side faces the street. The checks measure the setbacks from it, and the 3D Street view looks from it.',
    ],
  },
  {
    id: 'walls',
    title: 'Walls',
    picture: 'walls',
    steps: [
      'Press W (or pick Wall on the tool rail), then click each corner of the outside walls.',
      'Click the first corner again to close the outline. Double-click, or press Esc, to stop without closing it.',
      'For an exact wall, type its length in mm and press Enter (3000<45 sets its angle too). Hold Shift to keep a wall square; hold Alt (Option on a Mac) to draw without snapping.',
      'For a whole room in one go, press Shift+W and drag from one corner to the opposite one. Or click a corner, type 4000x3000 (width x depth in mm) and press Enter.',
      'With Select (V), drag a wall to move it, or its ends to reshape it. Delete removes what’s selected.',
    ],
  },
  {
    id: 'rooms',
    title: 'Rooms',
    picture: 'rooms',
    steps: [
      'Each space the walls close round becomes a room by itself. Double-click it to type its name, and pick its type on its card.',
      'Or press R, pick a type, and click each room to make it that type.',
      'Rooms give you the floor areas. Each one can sit on a slab or on piers.',
    ],
  },
  {
    id: 'openings',
    title: 'Doors and windows',
    picture: 'openings',
    steps: [
      'Press D for a door or N for a window, then click on a wall. G adds a garage door, O an opening with no door.',
      'Select one to set its width, height and which way it opens, or drag it along its wall.',
    ],
  },
  {
    id: 'levels',
    title: 'Levels',
    picture: 'levels',
    steps: [
      'Each storey of the house, and each step of a split level, is a level. Add them in Design › Levels, which sets the step from one level to the next. How high the whole house sits is set in Design › Ground › Place, or as the lowest level’s floor level in Design › Levels: the same number in both. Each level’s floor type, and what is dug under it, are set in Design › Levels too.',
      'A split level is two levels side by side, one a step up the slope from the other.',
      'Each level is built as a slab on the ground or a framed floor on piers. That changes what’s dug out under it.',
    ],
  },
  {
    id: 'roof',
    title: 'Roof',
    picture: 'roof',
    steps: [
      'Press F and click inside the walls to put a roof on that part of the house.',
      'Select the roof to set its type (hip, gable, skillion or flat), its pitch and the overhang. The Roof number at the top says how high it rises above the ground.',
    ],
  },
  {
    id: 'earthworks',
    title: 'Cut and fill and retaining walls',
    picture: 'earthworks',
    steps: [
      'Design › Ground › Place moves the house on the block and sets how high it sits: the floor level (FFL) of its lowest level. When the digging and filling are out of balance, Balance cut and fill moves the floor to even them up.',
      'Design › Ground › Cut and fill shows the digging (cut) and filling the house and slabs need, and the slopes (batters) at their edges. Press B for the grading brush to level more of the yard.',
      'Design › Ground › Retaining walls lists every retaining wall, drawn and suggested. To draw one, press T, click each corner, double-click to finish, then click the side the earth is on. It holds the ground back so the batters don’t run to the boundary.',
      'Design › Driveway: press A to draw the driveway, from the garage to the street, and see how steep it is and whether a car gets in.',
    ],
  },
  {
    id: 'checks',
    title: 'Checks',
    picture: 'checks',
    steps: [
      'Review › Checks tests the design against the planning rules as you draw: the NSW Housing Code for a CDC, or your council’s rules for a DA.',
      'A rule that needs a fact the survey doesn’t hold, like the street side, says so and asks for it.',
      'It’s a guide, not legal advice. Confirm with your council or a certifier before relying on it.',
    ],
  },
  {
    id: 'costs',
    title: 'Costs',
    steps: [
      'Review › Costs prices the design from its own quantities: floors, walls, roof, earthworks and retaining walls.',
      'Its Materials fold changes what it’s built from. Quotes, beside Estimate, puts in a price someone has given you, in place of a line’s estimate.',
    ],
  },
  {
    id: 'share',
    title: 'Share and print',
    steps: [
      'Share › Plans (PDF) downloads a plan set for a builder or the council.',
      'Share › Send and comments makes a view-only link, or one project file with the survey and the plan for someone to open in their own copy.',
      'Share › 3D print makes a model of the house on the block.',
      'Keep a copy any time: Download a backup (project file) in the project menu.',
    ],
  },
]

/** The Words section (the glossary) comes last. */
export const WORDS_ID = 'words'
