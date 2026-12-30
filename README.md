# Contour & Gable

A free, browser-based planner for designing a house on a sloping block in New South Wales: bring in a contour survey (or start from an address or a sketch), draw the house, model its roofs and earthworks, check it against the planning rules, estimate what it would cost, and share it as PDF plans, a concept DA pack, a view-only link or a 3D-printable site model with removable floors and roof.

Everything runs in the browser. Survey files are read locally and saved in the browser's own storage. Nothing is uploaded unless you sign in to save to the cloud or make a view-only link.

**It is a planning aid, not advice.** The checks, volumes, grades and costs are estimates for working out what is worth asking about. Confirm anything that matters with your council, a certifier, an engineer, a surveyor and a builder; **Project menu › How accurate is this?** says how far each result can be trusted. The planning rules, map, BASIX checklist, fees and owner-builder rules are for NSW only, and the council rules cover only a few councils so far (any other council gets the state-wide Housing Code).

## How this differs from a floor planner

A floor planner draws a house on a flat page. Contour & Gable draws it on the block's real ground, so every number follows the slope: each floor's level against the ground under it, the cut and fill and the batters out to the boundary, retaining walls and how much they hold back, the driveway's grade to the street, the roof's height above natural ground, and the winter shadows over the neighbours. The same numbers then feed the planning checks, the cost estimate and the drawings, and agree across all of them.

## Getting around

The app has four areas down the left (along the bottom on a phone):

- **Site**: the **Block** (its size, levels and fall), **Existing features** (trees, easements, fences, services, and PDF or picture drawings to line up and trace over), the NSW **Map** with what the planning maps say, and the **Sun** study.
- **Design**: the house. **Plan** is the drawing on its own; **Levels**, **Ground** (where the house sits, the cut and fill with a grading brush, and every retaining wall, drawn and suggested), the **Driveway**, **Roofs**, **Interior** (furniture and finishes), **Sections** (section lines and the four elevations) and **Versions** (named versions of the design, compared side by side).
- **Review**: the planning **Checks** for a CDC or a DA as you draw, the **Costs** (an estimate from the design's own quantities, and quotes that replace a line's estimate), the **BASIX** checklist and the **Stormwater** concept.
- **Share**: **Plans (PDF)**, the **DA pack**, **Export** (DXF, pictures, a door and window schedule, the 3D model), **Send and comments** (a view-only link or the project file) and **3D print**.

Each area has its tabs across the top, and Site and Design a **More** tab for their rarer settings; the tab's panel floats over the plan or the 3D view, and the arrow at its top tucks it away. On a computer, the panel's dock button (or search for "dock") sets the panels beside the canvas instead, with the drawing in the space left; drag the docked panel's edge to make it wider. The **2D | 3D** switch in the top bar swaps the plan for the 3D view in any area. Every area, Site too, opens on the plan: the 3D view is built the first time you ask for it (the plan stays, with a note, while it builds) and kept while the project is open, so switching back and forth is quick. The key numbers sit on one line under the tabs, with **Overview** for the rest, and **Check everything** in the top bar walks the project as six steps (Block, Levels & rooms, Roof, Ground & walls, Checks, Costs & share). Search (Ctrl+K or ⌘K) finds any area, tab, setting or command, and **Help › Getting started guide** walks through the lot. The address keeps where you are, so Back, Forward and reload land in the same place. On a phone a project opens in **View**, for showing people; **Edit** brings back the tools. There, a tap on the plan shows what it is on one line (tap it for the full card), the ruler button measures with two taps, and Android's Back closes whatever sheet is open before it leaves the place.

**Walk through** in the 3D view's bar (or on a room's card and right-click menu) puts you inside the house at eye height: drag to look round, walk with the arrow keys or W A S D (Q and E turn; on a touch screen, the arrow pad), or click the floor to walk there. Walls stop you and doorways let you through; **Go up** and **Go down** change level, and Esc puts the camera back where it was.

**From a photo** in the 3D view's bar (or search for "photomontage" or "outlook") draws the new house over a photo you took on or near the block. Add the photo (or take one on a phone), press where you stood on the small plan and drag the way you faced; the camera stands there at eye height, or above a level's floor to see what a future window or deck looks out on. Line it up by dragging, with typed values and fine steps, or by clicking a point in the photo and the same point on the model. **Picture** then saves the photo with the house on it. The lens angle and the time come from the photo's details; its location is used only as a rough first guess when the block is placed on the map, and the photo is saved again without it. Photos stay with the project like drawings: in the project file only when ticked, never in a share link.

## Starting a project

The start screen offers two ways in, plus a third for a block with no survey yet:

- **Import a survey**: an ASCII DXF, a LandXML file (`.xml`), or spot levels in a CSV or text file (easting, northing, level; the app asks which column is which when it can't tell). A DWG needs saving as an ASCII DXF first, and the app says what to ask your surveyor for when a file has no ground in it.
- **Sketch without a survey**: a flat or gently sloping block of the size you give, to plan on now and swap for the survey later (**Site › More › Replace survey** keeps the plan). Say which way the ground falls (to the street, to the back, to the left or right, or two ways at once) and by how much.
- **Start from the address**: find the lot on the NSW map and use the state's ground levels (the 5 m elevation model, roughly ±0.9 m) with the lot as the boundary. Good for a first look, not for earthworks; the app keeps saying so until a survey replaces it.

Or **start from a house**: seven made-up starter plans (a studio, a compact two-bedroom, a narrow-block home, three- and four-bedroom single storeys, a split level and a two-storey) go in the middle of the block facing the street, as ordinary plan data to move and change. They're on the start screen, in Getting started and under **Design › More › Start from a house**; a plan with a house drawn asks whether to replace it or add the starter beside it.

From a DXF the importer reads:

- **Contours** as 3D polylines, or 2D polylines/LWPOLYLINEs with an elevation. A survey with only spot levels gets contours worked out from the ground they make, 100 mm to 2 m apart to suit the block's fall and only where the points reach. The plan's key, the 3D key, **Site › More › Survey layers** and the PDF say they're worked out, not surveyed. The ground, the volumes and the checks come out the same with or without them.
- **Spot levels** as points (or 3DFACE vertices).
- **The lot boundary** as a closed polyline. Without one, the extent of the data is used.
- **Site features** (trees, easements, fences, buildings) from layers whose names say so.

Layers are assigned a role automatically from their names and contents, and you can change any of them under **Site › More › Survey layers**. "Reference points" are shown on the model (with how far they sit above or below the surface) but don't shape the terrain, which is handy for checking your own measurements against a professional survey. Units come from the DXF header (`$INSUNITS`), defaulting to metres.

A PDF survey or site plan can't be read for levels, but **Site › Existing features** lays it (or a picture) under the plan: line it up by two points, then trace trees, easements, fences and services over it, and the app picks out what it can find in a PDF's line work.

## Drawing a floor plan

**Design › Plan** draws in the house's own frame over the site's boundary and contours.

| Tool | Key | What it does |
| --- | --- | --- |
| Select | V | Select and edit. Drag a wall to move it (walls joined to it stretch, and walls that butt into it follow), drag its end handles to reshape, drag doors and windows along their wall, Delete to remove. |
| Wall | W | Click each corner. Snaps to wall ends, along walls, square and 45° angles, and lines up with other corners. Type a length in mm and press Enter (`3000<45` sets the angle too). The length and bearing of the wall you're drawing, and the total of the run, show by the pointer. Shift keeps it square to the house; Alt (Option on a Mac) turns snapping off. Walls that close round a space make a room of it ("Room 1"), in the same undo step. **Rectangle room** (Shift+W, or the switch on the tool's card) draws four walls and their room in one go: drag from one corner to the opposite one, click each, or click a corner and type `4000x3000` (width x depth in mm) and press Enter. **Draw by** on the card picks the wall's centre (the default), its outside face or its inside face: with a face, the corners clicked and lengths typed are that face (a rectangle room's size is then overall, or the clear room size), the wall goes to one side of it (an arrow shows which for a first straight wall; H flips it), and walls are still kept by their centrelines. |
| Retaining wall | T | A wall in the yard that holds back earth: click its start and each corner, then click the side the earth is on. It asks how high the earth behind it is, and shows what it changes in cut and fill. An amber flag marks a wall holding back more than 600 mm, which needs an engineer. |
| Door / Window / Wall opening / Garage door | D / N / O / G | Click on a wall. The distance to each end of the wall shows before you click. A wall opening is a plain gap such as an archway; a garage door has no swing and starts 4.8 m wide. Pick the kind (hinged, sliding, bifold, awning and so on) on the tool's card. The 3D view and the elevations draw each kind too: frames, leaves, glass and sills in 3D, hinge triangles and slide arrows on the elevations. |
| Room | R | Click a room to name it and pick its type (rooms make themselves when walls close round a space; with Select, click a room's floor to pick it, and double-click to type its name). A closed space with no room yet gets one. The room's area is measured on the inside faces of its walls and updates as the walls change. |
| Outdoor area | A | Outline a concrete slab, driveway, deck or garden without walls. Each side's length shows as you draw, with the running total, and you can type a length in mm and press Enter for an exact side, as with walls. Pick the kind first, or change it afterwards. |
| Roof | F | Click inside the walls to roof that outline, or click corners to draw your own (with lengths and typed sides, as for areas). A selected roof shows the length of each eave. |
| Stair | S | Click where the bottom step starts, then the direction it climbs. Its overall length, width and number of risers show as you aim it. Keeps square to the house unless you hold Alt (Option on a Mac). |
| Furniture | U | Pick a piece from the catalog in **Design › Interior** and click to place it. Beds, sofas, benches and the like snap their back flush to a nearby wall, and into a corner. The distance from each side to the nearest wall shows as you place or drag it. Q turns it 90° (Shift+Q the other way). |
| Move on site | M | On Design › Ground’s tool rail as **Move house**. Drag to slide the house around the block. The distance to each side of the block shows on the plan, and you can type an exact distance for any side in **Design › Place**; the house slides square to that side. Rotation and floor level are there too. |
| Measure | L | Click from point to point to read each distance, the distance along the ground and the height, with a running total. Double-click, Enter or Esc finishes. With **Keep measurements** (on by default) each one stays on the plan as a dimension line until you delete it; drag its ends to measure again. |
| Note | E | Click the plan to drop a short label beside a dot; click a note to change or delete it. |
| Sketch | K | Construction lines that change nothing: straight lines (chained, with typed lengths, or `3000<45` for a length and angle), arcs (start, end, then the bulge), circles and smooth curves. Every tool snaps to their ends, middles, crossings and centres, and onto the lines. Select one to **Make walls**, **Make a retaining wall** or **Make an area outline** along it (curves in short straight pieces); the sketch stays. They show on every level; **Sketch & measurements** in the key hides them, and **Clear sketch layer** removes them all (with Undo). On a computer only; a phone shows them. |
| Section line | X | Two clicks across the plan draw a section, square to the house unless you hold Alt. **Design › Sections** shows it, with the four elevations. |
| Grading brush | B | In **Design › Ground**: paint ground to cut or fill to a level you type or pick from a contour ([ and ] change its size). |

With Wall, Retaining wall, Measure, Stair, Sketch and a section line you can also press, drag and release to draw from one point to the other (with a finger, one finger draws and two move and zoom the plan); a click without moving works as before.

Press **?** for every keyboard shortcut. The **live section** under the plan (in Design) is a cut through the house and the ground that follows the plan as you pan and zoom; drag a level band in it to move that floor up or down.

**Top of view** (under **Site › More**) turns the plan and the 3D view so north, east, south, west or any bearing is at the top, or keeps the plan square to the house; **North up** in the view bar does the same in one click.

**Ground vs this floor** (in the plan's key, on by default) shows how the floor you're drawing sits on the slope before you go to 3D: blue where the floor is above the natural ground (fill, or piers) and orange where it's below (cut), a shade darker every 0.5 m, with a bold line where the ground meets the floor. The tint keeps to within 4 m of the house and whatever you're drawing, and fades out past that; on an empty plan it covers the whole block to help you choose where to start. The top left says which level you're drawing on and its floor RL; the dashed lines are the walls of the level below. Point anywhere on the block to read the ground level there against the floor, and while you draw or drag walls, slabs and decks each corner shows how far the floor is above (+) or below (−) the ground, in metres. A selected room shows the range of ground under it. Upper levels work the same way, with a lighter tint.

Undo and redo with Ctrl+Z / Ctrl+Shift+Z: one order across the plan, the site features and the costs, so the latest change anywhere is what goes; the buttons name the step ("Undo: move wall"), and a step taken back on another screen is said in a note with **Show**. All three histories survive a reload, in the same order. Each level has its own walls; a new level starts with a copy of the external walls below. **Design › Rooms & areas** shows room areas and the floor area to the outside of the walls; **Design › Place** shows the ground levels under the house and the distances to each boundary.

Plans save automatically in the browser. **Design › More › House plan file** exports or imports the house plan on its own as JSON; the project file (below) holds everything.

## Projects

Keep several projects in the one browser: **All projects…** (in the project menu at the top right, or `#/projects`) shows each one as a card with a sketch of the block and house, when it was last edited, and its site area, floor area and FFL. From there you can start a **New project** from another survey, **Open**, **Duplicate** (a full, separate copy, handy for trying an option), **Rename**, **Archive** and **Delete…** (after a review of what will go, with Undo). Archived projects stay under **Archived** until you **Restore** them. With seven or more projects there is a search box and a sort (last edited or name). The same project open in two tabs stays in step: a tab takes in what the other saved, or asks which version to keep if both had changes. Opening a project file someone sent you always makes a new project, so it never overwrites yours. Each project keeps its own survey, plan, last view and print settings, and opens on the area and tab you left it on. A browser that had one project before Projects existed opens it straight away as the first project, named after the plan (or "My house").

## Furniture

The **Furniture** tool (U) places furniture and fittings in common Australian sizes, drawn as simple architectural symbols:

- **Bedroom**: single, king single, double, queen and king beds, bedside table, wardrobe.
- **Living**: 2- and 3-seat sofas, corner sofa, armchair, coffee table, TV unit.
- **Dining**: tables for 4, 6 and 8, drawn with their chairs.
- **Kitchen**: a 600 deep bench run, an L-shaped bench run with a return, pantry cupboard, island bench, 900 wide fridge space, cooktop and oven, sink, dishwasher.
- **Laundry**: washing machine, dryer, laundry tub.
- **Bathroom**: toilet, vanity basin, 900 × 900 shower, 1700 bath.
- **Study**: desk, L-shaped corner desk and desk chair.
- **Garage and outdoor**: a 4.9 × 1.9 m car, outdoor table for 4, BBQ, 5000 L rainwater tank, 7 × 3.5 m swimming pool. Outside the house on the lowest level, the pool and tank **Sit** in the ground (dug straight down from the ground to their depth below the top edge, which follows the ground at the highest corner or takes a typed RL) or above ground on a level base (the mean ground under it, or a typed RL). A new pool starts in the ground and a tank above it; one from an older project stays as drawn until you pick. Their cut and fill is in the volumes, 3D, sections and costs, but not in the earthworks checks.

Handed pieces (the corner sofa, the L-shaped bench and desk, the bath and the pool) can be mirrored left to right: **Mirror** on the piece's card, the right-click menu, or H.

Pieces that stand against a wall snap their back flush to the wall face when you bring them close, turn to face into the room, and slide into a corner when the side wall is close too; tables, chairs, the island and the car stay where you put them. Drag a piece to move it, drag its round handle to turn it (it snaps to square, then 5° steps), or type the angle in its card. Width, depth and height are there too; changing the depth keeps the back against its wall. Delete removes it, and undo works as usual. On a phone or tablet, press and hold a piece in the list, then drag it onto the plan; a plain tap still picks it.

Furniture shows in the 3D view (turn it off under **Show** on the 3D view), on the PDF floor plans in thin lines (turn it off under **PDF plans**), and is left out of the 3D print unless you tick **Include furniture**.

**Design › Finishes** (or **Finishes** on the 3D view's bar) sets how the house looks in 3D: the outside walls plain, brick, rendered or weatherboard, the roof plain, metal sheeting or tiles, each in a colour from a short palette or any colour, the inside wall colour, and timber, tiles, carpet or concrete floors by kind of room. They change only the picture, not the drawings, numbers, costs or 3D print. A **Lower part of the walls** puts a second finish round the bottom of the house (a brick base under weatherboard, say), and an outside wall's card gives that wall its own finish or two finishes with the height where they change (the elevations show that line).

## Roofs

Each roof has a type (hip, gable, skillion or flat), a pitch and an eave overhang. Hip and gable roofs are built as a weighted straight skeleton of the outline, so L, T and U shaped houses get proper hips, valleys and ridges. Select a roof to:

- Click the **H** or **G** marker on an edge to switch that end between a hip and a gable.
- For a skillion, click **low** on the edge that should be the low side.
- Drag its corners, or **Fit to walls** to snap it back to the walls below.

A selected roof's card shows the top-of-roof RL, its height above the natural ground (for height limits) and the sloping roof area.

## Stairs

Stairs can be straight, L shaped or U shaped with a landing halfway. The number of risers is worked out from the height to the next level, with no riser over 190 mm, and the stair's card checks the going against the 2R + G comfort range (550 to 700 mm). A stair cuts its own opening in the floor it arrives at. An outdoor stair can start on the ground and runs down to meet it in 3D.

## Slabs, piers and cut and fill

Rooms on the lowest level sit on a slab by default; set a room to **piers** to raise it on posts with a subfloor gap instead. Areas can be:

- **Concrete slabs**, with their own top level, for patios, landings and paths.
- **Driveways**, which run from the garage slab out to the street (one that stops short of the house follows the ground). **Design › Driveway** shows the direction as an arrow on the plan, with Swap ends, then the levels, the grade and the crossing checks.
- **Decks**, raised on posts.
- **Garden or lawn**, which follows the ground.

The house slab and every concrete slab is levelled into the ground, with cut and fill batters (or a retaining wall, if you pick one instead of a slope) out to the natural ground. **Design › Ground** shows the cut and fill volumes, the deepest cut and fill, and warns when the batters run into a boundary. **Balance cut and fill** raises or lowers the whole house until the two match. In 3D, cut shows in orange and fill in blue, and the contours follow the finished ground.

Volumes are bank measure, so allow extra for spoil bulking when ordering trucks.

**Retaining walls** are drawn with the Retaining wall tool (T) anywhere on the block, or added for you: setting a levelled thing's **Edges** to **Walls** in **Design › Ground › Cut and fill** puts one along each side of its level ground, and the Cut & fill tab suggests walls where a batter would need one. They aren't part of the house (no rooms, floor area or roof), but the cut and fill stops at them: batters from the house and slabs can't cross a retaining wall, so the ground behind it stays natural, and they only wrap round its ends. Each wall's height follows the finished ground either side, standing 100 mm above the higher side. Select one to see how much it holds back, the RL of its top and its face area, which is what retaining walls are usually priced on. **Design › Retaining walls** totals them up. They show in 3D, on the PDF site plan with their heights, and on the printed terrain.

## Approvals

**Review › Checks** runs the design against the planning rules as you draw: the Housing Code for a complying development certificate (CDC), or a council's LEP and DCP for a development application (DA), for the councils covered so far. Each row says what it measured, the clause and how sure the research is, and **Go to fix** takes you to where it's changed; a red pin on the plan marks where a check fails. Setbacks, height, site coverage, landscaped area, cut and fill, retaining walls, tree protection zones, the driveway's crossing, winter sun to the neighbours and what the planning maps say about zoning, heritage, bushfire, flood and landslide are among them. A check that needs something not drawn yet says **Not drawn yet** rather than passing.

**BASIX** gathers what the official BASIX tool will ask for from the plan (window and glass door areas by facade, living areas, roof area, the tank; a door's card has a Glass door tick, on by default for sliding, bifold and double doors) and your answers, as a checklist to download. **Stormwater** sizes the roof catchment and the tank and says whether the block drains to the street. The **DA pack** is a PDF a town planner or designer can start a DA from: a cover checklist, site plan, floor plans, elevations and sections, shadow diagrams for 21 June, a cut and fill plan, the stormwater concept and a table of the planning controls. It is a concept pack, never ready to lodge.

## Costs

**Review › Costs** prices the design from its own quantities (floor, walls, windows, roof, cut and fill, retaining walls, driveway) at starting rates, as a likely range 20% either way, with a cross-check against what custom-built houses at that finish usually cost and rough council and government fees. Pick a builder or yourself as owner-builder (each line then splits into materials and labour), change the **Materials**, add **Quotes** as they come in, and change any rate under **Review › Costs**. It is a guide for budgeting, not a quote.

## Print and share

**Share › 3D print** shows the model as it will print, assembled or pulled apart.

**3D print.** Pick a scale (1:50, 1:75, 1:100, 1:150, 1:200 or 1:250) and your printer's bed size. At 1:50 the model is twice the size of 1:100 each way, so a typical block prints as several terrain tiles and takes about eight times the plastic; 1:75 sits between, at about 2.4 times the plastic of 1:100. The model comes in separate parts:

- **Terrain**: the finished ground on a solid base, with the slabs, decks, outdoor stairs and piers on it. When it's bigger than the bed it is cut into tiles (A1, B1, ...; letters run west to east, numbers south to north) to glue together on a board.
- **One part per level**: the floor with its walls standing on it. Stair openings are cut through. A floor bigger than the bed is cut into pieces (A1, B1, ...) to glue together before it goes on the part below.
- **Roof** for each level that has one, cut into pieces the same way when it's bigger than the bed.

Parts key together so they sit square but lift off to look inside: the lowest floor drops into a shallow pocket in the terrain, and walls stand a little proud of their floor and drop into slots under the floor or roof above. Walls too thin to print are thickened to the thinnest wall your printer can manage, and the panel says what was changed. Each part prints the way up it sits, flat side down, with no supports. **Fine tuning** sets the thinnest wall, the gap between parts, the key depth and the base thickness. **Include furniture** stands the furniture on the floor of its level, thickened where it's too thin to print; pieces outside the house are left out.

**Download 3MF** gives one file with every part named, coloured and set out side by side (use your slicer’s Arrange to fit your bed), for Bambu Studio, PrusaSlicer or Cura. **Download STLs** gives a ZIP with one STL per part. The geometry engine ([Manifold](https://github.com/elalish/manifold)) loads the first time you open the tab.

**Plans (PDF).** A3 or A4 sheets with a title block, scale bar and north arrow (turned to match **Top of view**): a site plan with contours, boundary lengths, distances from the house to each boundary and the key numbers (site area, footprint, coverage, floor level, cut and fill); a floor plan for each level with wall lengths, overall dimensions, doors, windows, stairs, furniture and room areas; a roof plan; and, where there are any, sections and elevations, a shadow diagram for 21 June and the site features. Scales are chosen from the usual architectural ones so the drawing fits the sheet. The project's name (in the project menu) goes on the title block.

**Export.** A DXF in the survey's coordinates for your surveyor or drafter, a picture of the plan or the 3D view, and the door and window schedule as a CSV. **3D model** saves the whole model as the 3D view shows it (ground, each level's walls, floors, roofs and stairs, outdoor areas, furniture), in real metres with the origin at the middle of the block, each part named and grouped by level, as:

- **.glb** (glTF): Blender, Windows 3D Viewer, web 3D viewers and most renderers.
- **.dae** (COLLADA): SketchUp Pro (File › Import), 3ds Max, Cinema 4D, with the colours.
- **.ifc** (IFC 4, BIM): Revit, ArchiCAD, SketchUp Pro and free IFC viewers. Walls, slabs, roofs, stairs, doors, windows and furniture come in as their own IFC kinds, on a storey per level at its floor level; the ground is terrain.
- **OBJ** with its `.mtl` and textures in a ZIP: nearly every 3D program.
- **.stl**: one plain mesh in millimetres, no colours, for SketchUp for Web (the free one) and anything else.

The .glb and OBJ are Y up, north −Z; the .dae, .ifc and .stl are Z up, north +Y.

**Send.** **Download project file** saves the survey and the plan as one `.project.json`. Whoever you send it to opens it on the start screen (or with **Open a project file**) and sees exactly what you see. It holds the survey, so only send it to people you'd send the survey to.

**View-only link.** Where the app has its cloud (not on GitHub Pages), **Share › Send and comments** makes a link that opens the latest saved plan, 3D view and numbers on any phone or computer, with no sign-in and no way to change anything. It shows the survey too. A link works for 30 days, or 90 days or a year if you pick that; **Add 30 days** keeps one going (up to a year from today), and **Turn off** stops it at once. You can let people leave comments on the plan from a link, which come back to **Share › Send** and show as pins on your plan. A link sends the project's name and the survey, coordinates included, but not the survey file's name. Accounts sign in with a passkey.

## How the terrain is built

1. Contour vertices and spot levels are triangulated (Delaunay TIN).
2. The TIN is sampled onto a regular grid (0.25 m on a typical house block) with two light smoothing passes, which removes the flat "terraces" a contour-only TIN produces.
3. The grid is trimmed exactly to the lot boundary and closed with side walls and a base, giving a watertight solid that later becomes the printable terrain base.

## Working offline

Once Contour & Gable has been opened in a browser, it opens and works with no connection: drawing, the checks, costs, 3D, PDF plans, exports, 3D print files and saving on this device. The top bar says **Offline** meanwhile; sign-in, cloud saves, share links, comments and the NSW map say they need a connection, and come back when it does. Where the browser offers it (Chrome, Edge), **Project menu › Install Contour & Gable** adds it as an app; on an iPhone or iPad use **Share › Add to Home Screen**.

How it works: a hand-written service worker (`src/offline/sw.ts`, built as `sw.js` by `scripts/offlinePlugin.ts` with the list of every built file) keeps each version's files in a cache of its own. The page loads from the network first, so a deploy is picked up straight away, and from the cache when offline; the Worker API and other sites are never touched. A new version installs in the background and the app shows **A new version is ready · Reload**; it takes over only when someone chooses Reload, after their work is saved. It is built for both deployments (GitHub Pages under `/development-planner/`, Cloudflare at `/`) and never runs in `npm run dev` or the tests.

**Kill switch**: if the service worker ever misbehaves on the live site, set `SERVICE_WORKER_OFF = true` in `src/offline/killSwitch.ts` and push to main. That build's `sw.js` deletes the app's caches and unregisters itself the next time a browser checks for an update (each page load, and hourly), and the app stops registering one; open pages carry on and nothing reloads by itself. Set it back to `false` to turn offline working on again.

## Desktop app

The same app in its own window for Windows, Mac and Linux (built with [Tauri](https://tauri.app), in `src-tauri/`), for what a browser can't do:

- **Files go straight into folders**, with no save box: project files into **Documents/Contour and Gable/Projects**, everything else (PDFs, DXFs, 3D models, print files) into **…/Exports**. Change either under **Share › Export › Where files are saved**. The toast says where each file went, with **Show in folder**.
- **Keep each project's file up to date as I work** (on by default) writes the open project's `.project.json` into the projects folder a few seconds after each change, and at once when you go to All projects, open another project or close the app (which waits a few seconds at most; on a Mac, Quit from the Dock and logging out don't wait), as well as keeping it in the app. Each project has a file of its own, named from its name and a short part of its id (`my-house-3f9a.project.json`) when it's first written; renaming the project keeps the name, and the app never writes over another project's file. A file an older version kept under the project's name alone is renamed to the new name when it's that project's, and left alone when it isn't. Ticking the setting, or choosing another projects folder, writes the open project's file straight away. If a file can't be written, the app says so once, with a way to choose another folder. All projects lists the other project files in that folder to open with a click; the files kept for projects still in the app are left out, as those are on the cards above.
- **Open** uses the computer's own file picker, starting in the projects folder, and reads the file straight from disk, however big.
- **Open in slicer** (Share › 3D print) saves the 3MF into the exports folder and opens it in your slicer in one go. It finds OrcaSlicer, PrusaSlicer, Bambu Studio, ElegooSlicer, Creality Print, UltiMaker Cura, SuperSlicer, Anycubic Slicer Next and FlashPrint where they're usually installed; pick another app, or your computer's own app for 3MF files, from the list beside it.

**Signing in.** The desktop app signs in to the same account as the website (contourandgable.com), so projects saved there open in the app and changes are saved back. Passkeys belong to the website's address, so **Sign in with your browser** opens the website with a short code; signed in there, you check the code matches the one in the app and choose **Let the app in** (`worker/src/appLink.ts`). The app then holds a session token of its own, sent as `Authorization: Bearer`; it never uses a cookie, and the API answers CORS for the app's origin only. A code by email signs in without the browser, except while the bot check below is on: the app's window can't run it, so the email code is asked for on the website, through **Sign in with your browser**. Accounts and passkeys are made on the website. The desktop app has every file with it, so it needs no service worker.

**Getting it**: the **Desktop app** workflow builds the installers for every pull request that changes the desktop app (in the run's **Artifacts**), and puts them on a draft release for a tag like `desktop-v0.5.0`. The Mac app needs macOS 13.3 or later (older ones don't have the web engine it runs on, and say so rather than open it). It is signed with a Developer ID and notarised by Apple once these repository secrets are set (**Settings › Secrets and variables › Actions**); until then it's signed ad hoc, and you right-click it and choose **Open** the first time. The Windows installer isn't signed: choose **More info › Run anyway**.

| Secret | What it is |
| --- | --- |
| `APPLE_CERTIFICATE` | The **Developer ID Application** certificate with its private key, exported from Keychain Access as a `.p12`, then base64: `base64 -i DeveloperID.p12 \| pbcopy` |
| `APPLE_CERTIFICATE_PASSWORD` | The password you gave the `.p12` when exporting it |
| `APPLE_SIGNING_IDENTITY` | The certificate's full name, as `security find-identity -v -p codesigning` lists it: `Developer ID Application: Your Name (TEAMID1234)` |
| `APPLE_ID` | The Apple Account email of the developer account |
| `APPLE_PASSWORD` | An app-specific password for that account (account.apple.com › Sign-In and Security › App-Specific Passwords), not the account password |
| `APPLE_TEAM_ID` | The 10-character Team ID (developer.apple.com › Account › Membership details) |

The first three sign the app; the last three notarise it. The Mac job's **Check the Mac signature** step shows what it was signed with and whether Gatekeeper accepts it.

**Updates**: **Check for updates** downloads and installs a newer version inside the app, then restarts it (`src/desktop/updates.ts`, Tauri's updater). It reads `latest.json` on the newest published release, which the release job makes from the signed updates: the Mac `.app.tar.gz`, the Windows setup and the Linux AppImage. Each is signed with the update key, whose public half is `plugins.updater.pubkey` in `src-tauri/tauri.conf.json`; the app installs nothing that key didn't sign. Its private half is the secret `TAURI_SIGNING_PRIVATE_KEY` (no password, so `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` stays unset). Keep a copy of it somewhere safe: without it no new version can be signed, and the apps already installed would need a manual install of one with a new key. Without the secret, builds work as before, the release has no `latest.json`, and the app falls back to a link to this computer's installer (as it does for a Linux `.deb` or `.rpm` install, or the Windows `.msi`, which the updater can't replace). The release's tag has to be `desktop-v` and the version in `src-tauri/tauri.conf.json`; the build stops if it isn't.

**Building it yourself**: install [Rust](https://rustup.rs) and, on Linux, the [Tauri system libraries](https://tauri.app/start/prerequisites/), then:

```sh
npm install
npx tauri dev      # the desktop app on the dev server
npx tauri build    # installers in src-tauri/target/release/bundle
cargo test --manifest-path src-tauri/Cargo.toml
```

## The cloud's bot check

Cloudflare Turnstile checks that a person, not a script, is creating an account, asking for an email sign-in code, or starting a desktop app sign-in from anywhere but the app (`worker/src/turnstile.ts`, `src/cloud/turnstile.ts`). Cloudflare's script loads only for those steps, and its widget shows only if it wants a click. The Worker checks each token with Cloudflare (siteverify): it has to pass, be made on the site's own address and for that step, and it works once. The rate limits stay behind it. Passkey sign-in and view-only links don't use it. The desktop app's own window never runs it (it isn't a website): it starts its sign-in link without it, which does nothing until a signed-in browser approves it, and sends email sign-in to the browser.

The widget is made, for `contourandgable.com`, and its site key (`0x4AAAAAAGZXkbX7XZsGo_fa`) is built in: it's public, it goes into the app (as `VITE_TURNSTILE_SITE_KEY`) and is passed to the Worker. A repository variable `TURNSTILE_SITE_KEY` (**Settings › Secrets and variables › Actions › Variables**) overrides it, for a new widget. The check stays off, and everything works as before, until the Worker also has the secret key:

1. In the Cloudflare dashboard, **Turnstile**, open the widget and copy its **secret key**. Check its hostnames include `contourandgable.com`.
2. Give it to the Worker in the dashboard under **Workers & Pages › block-and-house-planner › Settings › Variables and secrets › Add › Secret**, named `TURNSTILE_SECRET` (or `wrangler secret put TURNSTILE_SECRET --name block-and-house-planner`, which reads it from the keyboard). Never put it in the repository.
3. Run the **Deploy to Cloudflare** workflow (or push to main). `/api/health` then says `"human": true`. Until both are in, the Worker's log says once that the check is off, and which key is missing.

Once on, a step with a missing, bad or reused token is refused, and so is every step while Cloudflare's check can't be reached. The tests use Cloudflare's documented test keys (site key `1x00000000000000000000AA`, secret `1x0000000000000000000000000000000AA`) with siteverify stubbed; to try the whole thing, use the real keys on the real address.

## Opening accounts to everyone

`SIGNUP` in `wrangler.toml` is `open`, but while the Worker has an `INVITE_CODE` secret it still asks for an invite (`signupState` in `worker/src/auth.ts`). To open the doors, in this order:

1. Delete the repository secret `SIGNUP_INVITE_CODE` (**Settings › Secrets and variables › Actions**), if it's there. Each deploy hands it to the Worker again, so leaving it would close the doors at the next one.
2. Delete `INVITE_CODE` in Cloudflare (**Workers & Pages › block-and-house-planner › Settings › Variables and secrets**). It takes effect at once: `/api/health` then says `"signup":"open"`, and the sign-up form no longer asks for a code.

To close them again, set `INVITE_CODE` in the same place (or `SIGNUP = "closed"`). Accounts already made keep working either way.

## Development

```sh
npm install
npm run dev      # start the app at http://localhost:5173
npm test         # unit tests
npm run lint
npm run build
```

`samples/sample-block.dxf` is a made-up survey laid out like a surveyor's DXF (made by `node scripts/make-sample-survey.mjs`); the end-to-end tests run on it. To check your own survey the same way without adding it to the repo:

```sh
SURVEY_DXF=/path/to/survey.dxf npx vitest run real-survey
```

Built with React, TypeScript, Vite and Three.js (via react-three-fiber).
