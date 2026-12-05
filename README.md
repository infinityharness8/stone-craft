# StoneCraft

A voxel sandbox on an alien world — three suns, three moons, and a crust full of
things worth digging up. Runs in the browser on WebGL2.

It is also a playable Genesis. The same ground carries a calendar walked out of
the begat chains, seven places you designate on your own map, and twenty-five
chapters that come to pass around you between the garden and the tower. You
witness and you take part; you cannot prevent any of it. See
**[The account](#the-account)**.

```bash
npm install
npm run db:up    # Postgres 17 in Docker, on host port 5433
npm run dev      # API on :8787, client on http://localhost:5173
```

`npm run dev` starts both the API server and the Vite client; Vite proxies
`/api` to the server. The world plays fine with the database down — you just
lose saving.

**Which world you get.** With no `?seed=` in the URL, StoneCraft resumes the
world you played most recently and writes its seed into the address bar. Add
`?seed=12345` to open a specific one. Rolling a fresh random seed on every load
means every reload strands you in a new world with your previous build sitting
in one you have no way to name — the seed is shown in the HUD for the same
reason.

Other scripts: `npm run db:psql` for a shell, `npm run db:reset` to wipe the
volume, `npm run check` to typecheck, `npm start` to serve the built bundle.

## Controls

| | |
|---|---|
| `WASD` | move |
| `Shift` | sprint |
| `Space` | jump / ascend while flying |
| `C` | descend while flying |
| `F` | toggle flight |
| `L` | toggle headlamp |
| `E` | inventory and crafting |
| `Q` | swap tool (blade colour is set in `E`) |
| `X` | ignite / extinguish the sabre — or switch the farglass's amplifier |
| `I` | raise the tricorder to your face to read it |
| `I` | or raise the farglass to your eyes — scroll to zoom |
| `G` | talk to ARC — opens the panel and the microphone |
| `Z` | next sensor signature (`Shift+Z` for previous) |
| `V` | switch tricorder mode |
| `R` | eat the selected produce |
| `U` | pick up what you are aiming at — or mount the drake's saddle / ask him to land |
| `M` | survey map |
| `F5` | cycle first person / third person / third person front |
| `T` | hold to fast-forward the sky (~60×) |
| `H` | show / hide the controls panel |
| Left click | strike — hold to repeat at the tool's cooldown |
| Right click | place (consumes from inventory) — or breathe plasma, mounted |
| `1`–`9` | select a visible hotbar slot |
| scroll | cycle through everything you carry |
| `Esc` | release the cursor |

The controls panel is grouped by activity and folds itself away after 25
seconds, leaving an `H` hint in its place — open for long enough to be
discovered, not long enough to own the corner. Toggling it by hand cancels the
timer, since an explicit choice should not be overridden.

## The world

Terrain is a 2D height field — continentalness, mid-frequency hills and ridged
noise for the spires — carved by a 3D cave field, then decorated per biome.
Chunks are 16 × 96 × 16.

**Biomes** (measured distribution across a 6000-block sample): Ashen Flats 36%,
Lumen Fields 18%, Spire Ridge 16%, Cryo Shelf 14%, Crystal Basin 12%,
Void Scar 4%.

### Where a newcomer arrives

Not the origin. The spawn search used to walk outward from (0, 0) for the first
land above sea level, which is a pure function of the seed — so **every player
who ever joined landed on the same block**. In a shared realm that is not a
spawn point, it is a doorway everyone stands in.

The *server* picks the place now, because it is the only side that knows who
else is here, and the client finds solid ground near it. A newcomer arrives
**90 to 140 blocks from the last arrival's own spawn**, on a bearing hashed from
their id so opening the world twice before saving offers the same place twice.
Render distance is nine chunks — 144 blocks — so the far end is the edge of
sight and the near end is a neighbour visible through the fog; a homestead
reaches 24, so even the closest pair have forty blocks of ground between their
walls.

Each arrival chains off the last, so a settlement grows outward as people join
rather than ringing a point nobody chose. `StonePlayer.spawnX/spawnZ` is written
**only on create** — putting it in the update path would drag the settlement
around behind whoever last moved.

Water sits at y=30 and never above it. Caves keep a five-block seal beneath
any underwater column: they skip Solvent itself, but nothing originally
stopped them eating the ground *underneath* the sea, which left it hanging as
a sheet over open voids that read as holes between landmasses from the air.

Liquid surfaces fade toward opaque with the depth of the column beneath them.
At one fixed alpha the seabed reads through the whole sea at equal strength,
and its blocky contours look like stacked terraces of water at different
levels rather than one body with a varying floor.

**Ores** sit in depth bands and get rarer as you go down. Two noise lookups
place them: a *vein* field decides whether there is ore at all and how deep into
the vein a block sits, and a *kind* field breaks ties between ores sharing a
band. Rarest wins, so rich ore forms the core of a vein with commoner ore in the
rind around it.

| Ore | Max depth | Role |
|---|---|---|
| Flux | y ≤ 62 | common, cyan — energy |
| Veridium | y ≤ 46 | green — structural |
| Pyron | y ≤ 30 | orange — heat |
| Voidstone | y ≤ 18 | violet — exotic |
| Aurelite | y ≤ 12 | rare, gold — the good stuff |
| Silver | y ≤ 34 | cold white — money, and only money |
| Lodestone | y ≤ 52 | common, magnetic — magnets and motors |

Silver exists because Article II §7 of the realm's constitution admits nothing
but gold and silver coin as a tender, and half that clause was unenforceable
without it. It is the **last block id there is**: 64 blocks, 0..63, and
`ITEM_BASE` is 64.

The band order in `ORE_BANDS` is "rarest first: earlier entries win the block",
and that is not cosmetic. Silver went in second at first, above Voidstone —
and because its threshold is *lower*, it took every block Voidstone would have
had. The tricorder went on offering a signature the ground no longer contained,
which is precisely what `tools/sensorcheck.ts` exists to notice. The scanner
now derives its ore list from the terrain's rather than keeping a second copy.

## Mining, inventory and crafting

Blocks take time to break, scaled by hardness — Regolith 0.45s up to Aurelite
Ore at 4.5s, and Bedrock never. A crack overlay builds through eight stages on
the targeted block and debris bursts out when it gives. Progress is bound to a
specific cell, so looking away mid-swing restarts it rather than resuming.

Mined blocks drop into the inventory and placing spends from it. The hotbar
carries **everything you are holding** — every block, tool, component, weapon
and scrap. It used to filter to what could be *used* on the world, which quietly
hid about a third of the bag: you could see a Storm Hammer in the inventory
panel and had no way to select one, which reads as items going missing rather
than as a filter doing its job.

What made that filter defensible was that selecting a Flux Cell did nothing.
That is no longer true — **anything with no other use is put down**. Right click
with a tool or a component selected and it lands on the floor in front of you as
a small spinning object; aim at it and the MINE control becomes **PICK UP**
(`U` on a keyboard). These are the first item entities in this world, and they
are saved with it, because a Storm Hammer on the floor of your workshop is a
thing you own and losing it to a reload would be indistinguishable from the game
eating it.

**A dropped tool is the tool.** It gets the same model you were holding — the
hammer with its head and haft, the lance with its barrel — rather than a
coloured cube, because those models already exist and dropping one as a cube
threw all of it away and made every weapon in the game look identical on the
floor. Anything with no held model keeps the cube, which is the right answer for
a bale of wool or an ingot: they have no shape to show.

There is deliberately no pick-up-on-touch. You put something down in order for
it to stay down, and an item that leapt back into your bag as you walked past
would make the floor unusable as somewhere to leave things.

The hotbar is driven by what you actually carry rather than a fixed list, so
anything you mine or craft is immediately selectable; scrolling walks the whole carried set and the
nine slots page along with it. Clicking a stack in the inventory panel jumps
straight to it. There is a **Grant 1000 of everything** button in that panel for
testing. Crafting (`E`)
is a vertical chain rather than a wide tree: each tier consumes the previous
one, so the rare deep ores are only reachable through components made from the
common ones. Ore rarity already rises with depth, which makes the recipe tree
double as the progression curve.

| Tier | Recipe | Inputs |
|---|---|---|
| 1 | 4x Alloy Plate | 4 Crust + 1 Veridium Ore |
| 1 | 2x Crystal | 2 Silica + 1 Cryoice |
| 1 | 4x Glass | 3 Silica + 1 Cryoice |
| 1 | 2x Light Panel | 2 Silica + 1 Flux Ore |
| 2 | Flux Cell | 2 Flux Ore + 1 Alloy Plate |
| 2 | Pyron Core | 2 Pyron Ore + 1 Flux Cell |
| 3 | Void Lens | 2 Voidstone + 1 Crystal |
| 4 | Aurelite Matrix | 1 Aurelite Ore + 1 Pyron Core + 1 Void Lens |
| 4 | Beacon | 1 Aurelite Matrix + 4 Alloy Plate |

**Glass** is the one block here you can genuinely see through, and it is meant
to be as close to absent as the blend allows: about 93% of what is behind a pane
survives it, and 86% through two.

It is not Crystal at a lower alpha — Crystal is a cut stone with quantised
facets and a hard sparkle, which is exactly wrong for a pane. It has its own
surface, and that surface is almost empty: **no seam, no grain, no bevel**.

The first version had a bright bevel at every block boundary, on the reasoning
that a transparent cube only reads as a *window* if you can see where one pane
ends and the next begins. That is true of a window in a wall and quite wrong for
the thing people actually build with glass. Put up an aquarium and the bevel is
a grid of cubes hanging in front of the water — the one thing the glass was
there not to do. Faces between two glass blocks are already culled by the
mesher, so a wall is a single sheet; with the bevel gone there is nothing left
to give the grid away.

What remains is a Fresnel sheen and nothing else. Face-on, glass is a hole;
turned edge-on it catches the light and firms up, so a glazed building still
reads as glazed from outside and a pane stays findable while you are building
with it. Opacity rises with the angle for the same reason — a constant alpha
cannot be both invisible head-on and visible from the side.

The inventory icon keeps a rim and a glint that the block no longer has, because
a sixteen-pixel swatch of something invisible is a blank square.

It passes light freely (`opacity: 0`), so a glazed roof does not put the room
under it in shadow. That is the entire reason to build with the stuff.

Flux Cell through Aurelite Matrix exist only in the inventory — they have no
voxel form, which is what lets the chain have intermediate steps you cannot
simply place. The Beacon is the payoff: a placeable block at maximum light.

### Every carryable thing has a picture

Blocks can draw their own icon from their surface pattern; items cannot, so an
item without a hand-drawn sprite is a flat coloured square — fine for one or
two, a memory test for a dozen. `tools/iconcheck.ts` lists the gaps, checks
every sprite is sixteen rows of sixteen in palette colours (a short row silently
truncates the drawing; an unknown letter silently leaves a hole), and checks that
no two things claim the same id.

That last check exists because they have collided twice. The first is recorded
in `items.ts`: the stocking items were numbered straight on from the last item
and walked into the products, so a Shoal Bloom and a bale of Wool were literally
the same id. The second was found by running this audit — **produce started at
80, which is where the muster beacons start**:

| id | | |
|---|---|---|
| 80 | Sunfruit | Crimson Colossus Core |
| 81 | Emberroot | Cobalt Colossus Core |
| 82 | Frostmelon | Crimson Parade Ground |
| 83 | Glowpod | Cobalt Parade Ground |

Not cosmetic. `interact` tests for a muster beacon before it tests for something
plantable, so right-clicking the ground with a harvested Sunfruit stood up a
Colossus and ate the fruit — the harvest-and-replant loop was unreachable for
every crop in the game, and the four produce icons were silently showing the
Colossus and Parade sprites. Produce now starts at 113.

## Machines

Magnets, coils, motors and rotating structures. Two networks, kept separate on
purpose: **charge** is a scalar that floods a conduit graph, **rotation** has a
speed and a direction and travels along shafts.

**Why not redstone.** Redstone carries a *signal*, not energy — so a
redstone-based power system needs a second system bolted alongside it to carry
actual watts. Coils and magnets already are a generator, so charge is modelled
directly and a Switch is the boolean control layer on top. That is also where
redstone-style logic can slot in later without either system distorting the
other.

### The motor

A 3x3x1 axial-flux pancake — real axial-flux motors are pancake-shaped, which
is exactly why they suit a vertical output shaft.

```
   M  C  M      H = Rotor Hub      C = Field Coil
   C  H  C      M = Magnet
   M  C  M      shaft exits upward from the hub
```

Partial rings still run: `pairs` is the lesser of the coil and magnet counts,
so three coils and four magnets is a weaker motor, not a dead one. Power enters
through the **coils**, not the hub — the ring fills all eight of the hub's
horizontal neighbours, so conduit can never physically reach it from the side.

### Variable-frequency drive, instead of a gearbox

Right-click a Rotor Hub to step its drive frequency (shift-right-click steps
back). This is what replaces a mechanical transmission, the same way variable
frequency drives replaced gear trains in industry — and it is several fewer
block types to craft, place and align for the same result.

The physics gives the trade-off for free:

| Drive | Hz | RPM | Torque | Charge draw |
|---|---|---|---|---|
| 5% | 2.5 | 3 | 160 | 4 |
| 50% | 25 | 30 | 160 | 40 |
| 100% | 50 | 60 | 160 | 80 |
| 150% | 75 | 90 | 107 | 80 |
| 200% | 100 | 120 | 80 | 80 |

Below base frequency the drive holds flux constant, so torque is flat and it is
*power* that scales with speed — slow is both torquey and cheap to run. Past
base frequency there is no more voltage to give, the field weakens, and torque
falls as 1/speed at constant power. Run slow for grunt, run fast and lose it.

What a VFD does *not* replace: belts and pulleys move power across a distance,
and rope-with-weight is energy storage. Those remain separate, unbuilt.

### Rotating structures

**Voxels cannot turn.** A block occupies exactly one axis-aligned cell and
there is no representation for "37 degrees around". So a rotating structure
stops being voxels while it moves: the Bearing runs a connected-block search
from its top face, lifts those blocks out of the world, and rebuilds them as
one mesh parented to a spinning pivot. They are stamped back, snapped to the
nearest quarter turn, when it stops.

The lift is deliberately **not** recorded as an edit, so the database only ever
holds the structure at rest. A crash mid-spin restores the build rather than
losing it — at the cost of forgetting the angle, which is a far cheaper thing
to lose. The search refuses to descend to or below the bearing, and skips
machine blocks, so a bearing cannot swallow the tower holding it up or the
motor driving it.

### Building the lighthouse

Pancake motor on the ground, conduit from a Pyron Cell to one of its coils,
shaft up through the tower, Bearing on top, then build the lamp housing on the
bearing. Right-click the hub down to 20-35% for a slow sweep.

## Tools

Two, and both harvest *and* build. The difference is what they are good at, not
what they can do — a tool that was simply better would make the earlier one
dead weight the moment you crafted it.

| | Flux Lance | Plasma Blade |
|---|---|---|
| Soft matter | 1.8x | **5.0x** |
| Dense mineral | **3.5x** | 1.6x |
| Reach | 7.5 | 5.0 |

The split is by block hardness, which already tracks depth and value: the lance
is a mineral ablator that shines on crust and ore, the blade parts soft matter
instantly and labours through anything dense. Crust falls in 0.27s to the lance
against 0.57s to the blade; Xenoturf goes in 0.08s to the blade against 0.20s
to the lance.

Bare hands still mine — cracks and debris — but do not fire anything. A beam
with no emitter behind it has to start somewhere, and that somewhere was the
camera position itself: a full-screen flash rather than a shot.

In first person the barrel converges on the crosshair at the distance of
whatever it is actually pointed at. The tool is held off to one side, so aiming
it merely "forwards" points it past the target and the shot visibly leaves at
an angle and travels somewhere else. The cutting ray is also tapered — near
zero at the muzzle, widening toward the impact — because a constant-radius
beam starting half a metre from the eye subtends a huge angle and blooms into
a white flare across the screen. The sabre stays uniform; a tapered blade
would look like a spike.

In first person the tool is drawn as a held viewmodel, in its own scene with
the depth buffer cleared before it — which is how a held object avoids poking
through a wall you are standing against. Its camera shares the world camera's
field of view on purpose: a narrower one is the usual choice for reducing
viewmodel distortion, but it would put the rendered muzzle somewhere other than
where the muzzle projects to in world space, and the beam has to leave the
barrel you can actually see. The blade is canted up and inward, because a
plasma edge projected straight down the view axis foreshortens to a dot.

### Striking

Mining is discrete strikes, not a held drain. Each click lands one blow with a
cooldown; holding repeats at that rate, so digging still feels continuous
without the mechanic being two different things. Damage accumulates on one
specific cell and resets if you look away — which is what makes a hard block
feel hard, and what will let the same input swing at something that moves.

A swing that connects with nothing still swings. That is the point: the input
is an attack, not a request to start mining.

| Block | Bare hands | Flux Lance | Plasma Blade |
|---|---|---|---|
| Xenoturf (soft) | 3 | 2 | **1** |
| Crust (dense) | 7 | **3** | 4 |
| Aurelite (dense) | 33 | **13** | 19 |
| Bedrock | never | never | never |

The soft/dense multiplier is damped rather than applied whole. It was tuned to
scale *time* under the old hold-to-mine model, where 3.5x simply meant
finishing sooner; applied directly to strike damage it would put most blocks
down in one hit and remove the rhythm entirely.

Damage is forgotten the moment you release, or look at something else. Without
that the crack overlay stays painted on the last block you struck, for good.

**The two tools arm differently, because they are different things.** The
**Flux Lance is a gun** — always live, click to fire, no ignition. Its beam
draws for as long as the trigger is held; damage still lands in discrete
strikes on the cooldown, but showing the beam only during the strike window
made a mining laser stutter, which is not what a cutting beam looks like. The
**Plasma Blade is a sword** — `X` ignites it and it stays lit until you put it
out. An unlit sabre is a metal hilt, and swinging it does bare-hand damage.

**Mining** draws a beam from the tool — a ray to the target for the lance, a
fixed plasma edge for the blade — with a hot core inside a coloured sheath and
an impact flare where it lands. In first person the muzzle sits well down and
right of the optical axis, because a beam fired from the exact camera position
is edge-on and invisible.

**Placing** plays a fabrication sweep: a scan plane rises through the block
leaving a lattice behind it, bright at the plane itself. The voxel is written
the instant you click — physics and light propagation both need it to be real
immediately — so the animation plays over a block that is already there rather
than gating its arrival.

### The Bone Sabre, and five hilts

The sabre was a *hilt throwing the plasma arc* — which is what a Plasma Blade
is. However different the two models were, in the hand they were the same
weapon: cycle to the sabre and you got what looked like an ignited plasma blade
sitting where the ignited plasma blade had been.

It is a **sword** now. Whether a blade's edge is projected or carved on it is
read off `needsIgnition`, because it is the same fact twice — what has to be lit
is what has nothing there until it is — and named `hasPlasmaEdge` so the intent
is visible at the call site instead of looking like a coincidence. The sabre has
nothing to ignite, so nothing is drawn for it: a carved blade lashed to a
wrapped grip behind a pair of tusks, in segments along an arc that tightens
toward the point, with teeth down the back edge and one dark groove the length
of the flat. The lashing is the detail that says *rudimentary* better than any
amount of roughness — the edge is tied on, where a forged weapon has a tang.

The carved hilt that came out of the first attempt was worth keeping, so it
stayed as a **hilt**, and there are five:

| | |
|---|---|
| **Forged** | Machined alloy. The original, untouched. |
| **Bone** | Vertebrae and sinew, with a shard seated in the socket. |
| **Lattice** | A lit rod caged in black crystal, glimpsed between the bars. |
| **Coil** | Wound, valved and arcing — banded brass under a storm shell. |
| **Talon** | Drake plate with lit veins, guarded by a pair of claws. |

They are offered as a list of names in the bag next to the emitter colours, and
they cost nothing: a colour is a material and is paid for with the crystal it
comes from, a shape is not, and charging for one would only mean owning a blade
you cannot stand the look of.

### Two panels that show you the thing

And you can see them. Five hilts offered as five words, and "Lattice" and
"Talon" describe nothing you can picture — the only way to find out what you had
picked was to close the bag, look at your hand, and open it again for the next
one, which is not choosing, it is guessing five times. There is a small turning
preview above the list now, built from the same `buildToolModel` the world draws
for the same reason the dressing room builds a real `PlayerModel`: a hand-made
picture is a second description of the thing, and the two drift the first time
one changes shape. It is laid broadside rather than pointing away, since a
weapon aimed down the view axis is a disc. The tool clock it animates off is
already advanced by the frame loop and is a single shared uniform, so the
preview inherits a live clock by doing nothing.

The tricorder's bio tuning got the same treatment, and needed it more. That list
is twenty names, half of them things nobody has met — a Sporehawk, an Elder
Shellback — and it is the one place in the game where all twenty are written
down together, so it is also the one place that could tell you what you are
tuning *for* and did not. The blurbs say what they do; nothing said what they
look like, and the answer was a long walk away in the right biome at the right
time of day. Selecting one now turns it in a frame. The wide nets — All Life,
Land Animals — draw nothing, deliberately: a chicken standing in for "all life"
is a worse answer than an empty frame, because one of them says nothing and the
other says something false.

Both were built wrong twice over at first, and the two faults compound. The
canvas was a fixed 260 pixels wide however wide the screen was — a quarter of a
phone — and inside it the camera sat at a **guessed constant** rather than at a
distance worked out from the thing it was looking at. So `preview-frame.ts` does
both jobs for both panels: the buffer is matched to whatever width the page
actually gave the element, and the distance is solved from the subject's own
bounding box against the *turning* silhouette, since these panels spin and a
subject fitted to its width at rest swings its longest axis across the frame a
quarter turn later.

That matters here more than it sounds, because these differ in scale by a factor
of forty:

```
Fish              0.7x0.3x0.4    fills 89% of frame
Bear              2.7x1.8x1.0    fills 89%
Leviathan        11.7x3.3x5.6    fills 89%
Voidglow Drake   15.1x5.5x15.9   fills 89%
Forged hilt       0.4x0.1x0.1    fills 89%
```

There was a third fault underneath both, and it only showed *sometimes*, which
is what made it interesting. `Box3.setFromObject` walks world matrices, so a
model already parented to a **turning** pivot is measured through that rotation
— and the centre it reports is in world space while the offset gets written to a
local position. Subtract one from the other at a spin of ninety degrees and the
model is pushed sideways instead of centred: it then orbits the frame and swings
off the edge, and the distance comes out wrong too. Which hilt looked right
depended entirely on where the turn had got to when you switched. Framing now
detaches the model and measures the thing itself, from zero, so a second call
cannot stack another offset on the first.

`tools/previewcheck.ts` builds every one of the twenty animals and all five
hilts, frames each, and asserts the whole of it is inside the frustum at every
angle *and* that it uses the frame rather than sitting in the middle of an acre
of nothing. Putting the guessed distance back fails seventeen of them — a horse
at 264% of the frame, a Leviathan far worse. It also frames one subject at six
different spin angles and asserts the centre and the distance do not move;
measuring through the pivot again puts the worst offset at half a unit.

### Two controls that both looked like "pin"

A tricorder in waypoint mode has a button labelled PIN, which **cycles** which
mark you are homing on, and a trigger, which **drops** one. Nothing on screen
said which was which. Worse, the craft's marker is a *system* pin the game
places itself, so cycling with no pins of your own still answers `Tracking Orb
Craft` — true, useless, and indistinguishable from a broken button.

The messages now distinguish the three cases that matter: nothing at all, a pin
you did not make, and a pin you did.

```
No pins yet — press MINE to pin where you stand
Orb Craft — none of your own yet, MINE pins where you stand
Tracking "Hut"
```

They say *where you stand* rather than where you aim, because that is what the
pin does — `requestPin` takes no target and never has. The first wording said
"aim and press", which is instructions for a feature nobody wrote, and would
have had somebody lining up a crosshair that was never being read. The check
asserts the call is made with **zero arguments**: a target there would mean the
pin follows the crosshair, and the words would have to change with it.

And a mode that claims the trigger now **reports what it did with it**. The call
site used to announce `Scanned X` for every mode that claimed a click, so
dropping a waypoint told you that you had scanned the ground under your feet:
the pin landed correctly and the only message on screen was about something
else. `ScanContext` gained a `notify`, which is the same principle the subject
line already follows — the mode knows what it is about, and the caller does not.

`tools/pincheck.ts` asserts every claiming mode says **exactly one** thing about
what it just did. Two is a mode talking over the call site; none is a button
that looks broken.

### The bio panel, and the glass

Four labelled mode buttons that all called `cycleScanMode`. Pressing BIO did not
select BIO — it advanced one step, and you pressed it until the highlight
happened to land where you had aimed. They jump now, and the field key still
cycles, which is what a field key is for.

The creature roster no longer hides behind the mode either. Showing one list at a
time was right when both were only tunings — two rows of highlighted buttons
with no way to tell which the `Z` key was talking to — but the bio row has a
viewer attached now, which makes it a bestiary as well as a tuning, and a
bestiary you can only open by first putting the sensor into the right mode is
behind a lock with no reason to be there. The ore list stays mode-bound, since
outside a prospecting mode it does nothing.

And the picture goes on the **device**. The bio tuning could tell you a Sporehawk
was forty metres that way and nothing about what would be standing there when
you got there; the panel in the bag answers that, but the bag is the one place
you are not while tracking something. The tricorder's glass now carries the same
turning model behind its readout — the preview's own canvas, blitted live, so
there is no second copy of anything. Faint and underneath, because this is a
device with a job and a picture that competed with the bearing would make it a
worse device for the sake of a prettier one. Only when a single kind is tuned:
the wide nets have no one animal to draw, and they are also when the readout is
busiest, so leaving the glass clear there is the right way round twice over.

**Every mode fills it.** It began as a bio-only panel gated on one *kind* being
tuned, on the reasoning that a wide net has no single animal to draw. That was
true and it was the wrong conclusion: the well then appeared only after you had
narrowed the tuning, so cycling into bio mode showed the old screen and the new
one arrived a button press later — which reads as a bug rather than as a rule. A
wide net does have something to show, namely *the thing it has found*, and every
other mode has a subject of its own:

| mode | what is on the glass |
|---|---|
| bio | the creature it is tracking — tuned, or merely nearest |
| waypoint | the map, which is the answer to "where is that" |
| the rest | the block under the crosshair, or the one it is hunting |

Each mode **declares** its subject, in the same spirit as `selection`. It was
worked out at the call site instead — sniff the mode, look at the contact, guess
— and the guess was wrong in exactly the case where the two disagree. Homing on
a drake that has not been summoned falls back to tracking whatever else is out
there, which is the right thing for a *needle*, and it put ARC's picture under a
readout that said VOIDGLOW. What you are **tuned to** and what can be **found**
are different questions; the mode knows both, and nothing outside it did.

Which also fixed the behaviour rather than only the picture. A beacon that is
not out now says so — `NOT SUMMONED`, with how far away the nearest of yours is
— instead of quietly redirecting the needle to something you did not ask for.
`screencheck` asserts every mode names a subject, that a drake that is away is
still the subject while the contact stays null, and that the label agrees with
the picture. Restoring the silent fallback fails four of them.

Blocks are the same cube the world is built from, colour and surface and all, so
the ore on the screen is the ore in the wall rather than a swatch kept in step
with it by hand. It tumbles about two axes rather than one: a cube spun about
its up axis alone shows you four identical faces and never the top. And it is
**shaded per face from its own normals**, because a cube drawn in one flat
colour has no faces — the silhouette is a hexagon and every side of it is the
same value, so it reads as a torn scrap of paper rather than as a block. There
are no lights in a preview scene and there should not be: the panel shows the
block as it is, not as the suns happen to fall on it.

### SCAN grew a roster

SCAN was `selection: 'none'` — point at a wall and it tells you about the wall —
with one exception bolted on: the needle always pointed at ARC, because a
directional mode with no direction was the odd one out. That exception turns out
to be the more useful half. The problem it solves is *"where did I leave it"*,
and an android is not the only thing in this world that can be left somewhere.

So the tuning steps through the things that are **yours**: ARC, both drakes, and
the orb craft. Ranged like a waypoint rather than like a sensor — no limit at
all — because the whole point is the times the thing is not in sight. The list
is always the same four rather than only what is deployed, so it does not
shuffle under you when a drake lands; the mode falls back to whatever *is* out
there and says so on the screen, rather than showing a dead needle for a drake
you have not summoned.

The well draws whatever it is homed on, which is the fix for the other half of
the report: SCAN was already tracking ARC and the picture was of the bedrock
behind him. A drake tracked as a beacon resolves to the same model the bio list
uses — two pictures of one animal is how a Voidglow ends up looking like two
different dragons depending on which mode found it, and the check asserts they
are the same object.

The craft needed one thing removed: it carries a **sixty-block sky beam** so it
can be found across a valley, which is right in the world and hopeless in a
panel a hundred pixels wide, where a frame fitted to the beam reduces the craft
it is marking to a dot. Hiding it was not enough — `Box3.setFromObject` walks
every child whether it is visible or not — so the preview detaches it. The check
now refuses any roster entry far taller than it is wide, on the grounds that
such a thing is a locator and not a subject.

Carrying the creature's `kind` on the contact was the one piece missing. The
screen cannot look a model up from a display name — `Reef Hatchling` is for
reading and the tuning works in stable ids — and the scan is the only place that
still knows.

The map needed something else again, and it is the third time this exact thing
has come up: **a surface that is read elsewhere cannot decide for itself when it
is worth drawing.** `Minimap.update` returned early while its own panel was
closed, which is right when nothing can see it and wrong the moment something
can. It takes a `setMirrored` flag now, set from the same two facts the glass is
chosen by, so the map cannot be asked for and be blank.

It has its own well in the **lower half of the right-hand column**, rather than
sitting behind everything. That column's readout — the range, the name, the
count — is four short lines in a space that fits eight, so the viewer takes the
half nobody was using instead of the numbers being shrunk to make room. Nothing
moves when there is no picture.

`previewcheck` asserts where it lands, because the device is a canvas of
literals — a header bar here, a radar of radius fifty there, a row of density
bars along the foot — drawn in an order that says nothing about whether they
overlap. A panel dropped into the middle of that looks fine in the source and
covers the range readout on the screen. The first placement did exactly that and
the check caught it: eight pixels into the density strip. The radar is tested
against its *centre and radius* rather than a bounding box, since a corner test
passes a viewer laid straight across its face.

And they move. A creature standing perfectly still is the same picture as a
broken preview, and half the reason to look at a Sporehawk is to find out what
it does with its wings. Each family steps through a short sequence — a bird
glides, beats, then settles with its wings folded; a quadruped stands, walks,
runs; a turtle cruises, drives hard, banks; a drake flies, walks, stretches a
wing, and rears with its jaws open. There is no common interface between the
four builders and none was invented: each hands back a **closure that knows how
to work that animal**, and the loop just calls it. Nothing outside has to know
what a wing is.

That motion lives in `critter-motion.ts`, apart from the panel that shows it,
because none of it needs a renderer — it is a model, a bounding box and a
closure. A check that wanted to ask whether a wingbeat fits in the frame was
otherwise obliged to construct a `WebGLRenderer`, which meant faking a GL
context, which is a great deal of work to answer a question about geometry. The
split also deleted a second copy of the species-to-builder mapping that the
check had been carrying, and which had already shadowed the real one.

Animating it broke the framing twice, in ways worth naming:

- **A folded wing is not a spread one.** Fitted to the pose a model happens to
  be built in and then set flapping, it grows straight out of the frame. The
  fix is not a bigger margin — that shrinks every static subject to pay for one
  moving one — but measuring the movement: each animal is driven through its
  whole sequence and framed against the union.
- **Every one of these models writes its own `group.position` and
  `group.rotation`**, because they are built to be placed in a world and a
  preview is not a world. Centring the model itself lasted exactly until the
  next frame animated it back to the origin it had been told to stand on. There
  is a holder between the pivot and the animal now: the holder is the part the
  panel owns, and everything inside it belongs to the animal.

The check asks whether they move by tracking their **joints**, not their
bounding boxes. The box was tried first and is nearly useless: a chicken walking
on the spot swings every leg it has and occupies exactly the same volume
throughout, so it scored zero and looked as still as something that genuinely
was.

```
Chicken           moves   8% of its own length
Ashen Crane       moves  39%
Elder Shellback   moves  17%
Voidglow Drake    moves 179%
```

Two things had to be true before any of it appeared at all. The canvas is the
one WebGL surface in the project built with `preserveDrawingBuffer`, because the
two redraw on different clocks — the screen at a quarter of the frame rate — so
without the buffer held the copy lands on whatever the compositor has already
cleared. And an element inside a hidden panel reports a client size of **zero**:
the preview is mounted in the bag, the tricorder reads that same canvas while
the bag is shut, and `fitToElement` dutifully made the buffer one pixel square.
Nothing looked broken. Nothing appeared either. It does not size from the layout at
all now: the buffer is fixed and CSS scales the element over it, because a
surface that is *read* by something else must not depend on whether anything is
on screen.

`tools/screencheck.ts` hands the real `ScannerScreen` a canvas that records
every call instead of drawing, drives it with a real bio readout, and asks what
happened — that the picture is drawn, that it lands inside its well and fills
it, that the well has its border, and that the column above still fits on the
glass. It also checks the two negatives: nothing drawn when there is nothing to
show, and a one-pixel surface refused rather than blitted as a dot. Those are
the cases that look identical to a stale build from the couch, which is exactly
why they are worth a test rather than another guess.

`toolcheck` asserts all five build **different shapes** — a list of names where
two entries produce the same object is worse than not offering the choice, since
you pick one, nothing changes, and there is no way to tell whether it took — and
that the sword ignores the setting entirely. If a hilt ever started reaching it,
the sword would silently turn back into a hilt with no blade, which is precisely
what it was.

Its long-axis limit went up in the same round. A sword is a long object; 1.36
from pommel to point is the right answer, not a runaway. What the limits are
really guarding is bulk, which is what the two shorter axes measure.

### The Flux Lance

Five parts: a box, a pipe and a ring — and the Terra Tiller was the *same* five,
so the two most-used tools in the game were one object in two colours.

The idea now is one thing seen through another. A live core runs the length of
the weapon with lightning crawling over it, and the housing around it is a
**lattice** rather than a shell — six faceted ribs with gaps between them, bound
by eight-sided collars — so the light is glimpsed between the bars from every
angle instead of being a lamp bolted to the outside. That is what makes the core
read as contained, and it is why the housing is built as separate members and
not as a tube. The rest is the pipework such a thing would need if anyone had to
build it: a pressure vessel at the back with hoops and a gauge, conduits with
elbows running forward into the breech, and a four-vane aperture at the mouth.

`ToolSurface.Crystal` is what the housing is made of. The difference between
crystal and any other dark material is that crystal is *faceted* — flats meeting
at edges, with the light collecting along the edges rather than across the
faces. So the cells are sheared (a square grid reads as tiling however it is
shaded), each takes one flat tone with no gradient across it, and nearly all the
brightness goes into the seams. The base colour is almost black on purpose:
against a mid-grey the faces wash out and the lattice stops reading as one.

**The bug this shipped with, for about ten minutes.** The enum got `Crystal` and
the shader did not. The branch chain is a ladder of `uToolSurface < n.5` tests
ending in an `else`, so a surface with no arm of its own falls into whichever
arm is last — and the last arm is Storm, which `discard`s wherever there is no
arc. The lance's entire housing would have been invisible. Nothing existing
could have caught it: the shader still compiled, still ran, and the enum still
had the value.

Two things now catch it. `glslcheck` counts the arms in the generated fragment
source and asserts there is one per surface; and it also, for the first time,
**parses the tool shaders at all**. They are not a shader file — they are a
patch applied inside `onBeforeCompile`, a callback that only runs on a real GPU,
so every surface added since the first had shipped on the strength of being a
valid TypeScript string. Running the callback by hand against three's stock
source gives the same text a driver would see.

`toolcheck` gained a size limit in the same round, for a related reason: a rib
rolled about the wrong axis stays perfectly connected and lies *across* the
weapon instead of along it. The lance came out two and a half times wider than
it was tall, still passing every check, and the only thing that noticed was a
number in the listing that looked odd. Limits are by longest-to-shortest rather
than per axis, since which way a tool is long is its own business — what none of
them may be is bulky in two directions at once.

### The Mini Nuke Launcher

It was a tube, three bands, a box and a rail — nine parts. That is the *shape* of
a launcher without being the look of one: nothing about it said the thing inside
levels a hillside. What makes heavy ordnance read as heavy is layering, so it
has some now: overlapping armour plates set at their own angles so the seams
catch the light differently, a run of ribs over the breech, charge coils behind
the mouth, a flared muzzle brake with vents cut through it, warhead canisters on
the flank, and lit channels let into the armour with an additive storm shell
over each so what you see is arcs crawling in a slot rather than a painted line.
52 parts, still one connected piece.

The coils, the bore and the flash are **blue**, and stay blue whatever the yield
is set to. The trim is a readout — the weapon wears its setting, green through
amber to red, so what it is dialled to is legible from the weapon itself rather
than only from a notification you read four seconds ago. Colouring the machinery
with the same value would throw that away; keeping them apart lets the weapon
say two things at once.

Firing leaves a flash: a white-blue core at the bore, a cone of lightning
chasing the shot out, and a ring driven off the brake, each on its own curve
because they are three different events. The cone reuses the sabre's arc shader
on a shape that flares instead of running parallel — the discharge leaving the
launcher and the discharge crawling up the blade are the same substance, and a
second kind of lightning could only ever disagree with the first.

`tools/launchercheck.ts` checks both halves, and the flash half guards a
near-miss worth naming. Every overlay in `ToolEffects` was created through one
helper that filed it under the blade, and `hideBeam` hides everything filed
there — which runs every frame the trigger is not held, which after firing a
launcher is every frame. The flash would have been extinguished a sixtieth of a
second after it started. So the check drives the real object and calls
`hideBeam` the whole way through; filing the flash back under the blade fails
three of its assertions, starting with `0 pieces lit on the first frame`.

Which surface each part wears is now recorded on the material as well as
compiled into it. It otherwise exists only inside `onBeforeCompile`, which never
runs without a GL context, so "the launcher has lit panels on it" was a claim
nothing off-screen could check. One assignment makes it answerable.

### The Storm Hammer, and parts that touch

The hammer's head floated a third of a unit above the top of its haft for as
long as the hammer existed. The cause was structural rather than a typo: the
haft and the head were positioned independently in the model root, each with its
own rotation, so nothing tied them together and adjusting either moved one
without the other. The head is now parented to the haft's own frame, which makes
them one object that cannot come apart at any angle.

`tools/toolcheck.ts` proves it, and proves it for every other tool at once: it
takes the bounding box of every part, unions the ones that overlap, and asserts
the result is a **single connected lump**. A part touching nothing else is
floating in the air beside the weapon, which is exactly the failure. Nothing
else would have caught it — a model is a list of boxes at coordinates, and
nothing checks that the coordinates make an object; you find out by holding it
and looking.

The head is also rebuilt to look like one: squared off and wider than it is
deep, with a lit core set into each striking face, channels let into the top,
and a ribbed grip. Around it sits a **cage of lightning** — a shell drawn with a
new `Storm` surface, two octaves of ridged noise drifting in different
directions so the arcs wander and fork rather than slide as a sheet, stuttering
several times a second the way a real discharge re-strikes. It is drawn on a
shell rather than on the metal so the arcs crawl *around* the head instead of
looking painted on it.

### The plasma sabre

The blade was the cutting beam wearing a different width: two additive cylinders
of flat colour, the outer one double-sided so every pixel got it twice. Flat
additive colour has no falloff in it — every pixel across the bar carries the
same value — so the blade clipped to white across a third of the screen and took
the room with it. What that looked like was not a bright blade. It was a blade
with **no interior**.

It is three things now, one per word of the description:

- a thin **white core**, the only part allowed to burn out;
- **arcs** crawling around that core and travelling hilt to tip;
- a **blue halo** that fades from the axis outward.

The halo is the interesting one. A shell can only be shaded where it is, which
is why stacking shells never looks like a glow — each is a flat ring and the eye
reads the steps. Here the shell exists only to give the rasteriser something to
run on: each fragment computes **how close the eye ray passes to the blade's
axis**, which is a property of the volume, not the surface. That gives a smooth
falloff from the centre outward at any angle, including looking straight down
the blade, from one draw. It is drawn single-sided on purpose — the falloff is
the blade's whole contribution already, and letting the back face add it again
is counting the same light twice, which is how the old one blew out.

The arcs are three helices wandering under their own noise rather than a texture
across the surface, because a cylinder's angle has a seam where it wraps and any
texture-space pattern draws that seam as a line down the blade. Angular distance
wraps by itself.

`tools/bladecheck.ts` puts numbers on all of it, and parses the GLSL with a real
grammar so the maths it reproduces cannot drift from source that no longer
compiles. The measurement that matters is not "is the blade brighter than 1.0" —
the old sheath was 0.72 and would have passed that while plainly whiting out the
screen. The blade is *additive*, so it adds to what is already there, and a lit
stone wall is most of the way up the range before the blade arrives. Against
that background:

```
old:  100.0% of the blade's width saturates
new:   11.8%  — the filament, and nothing else
```

Two follow-up reports — "too thin" and "too long" — were both screen-space
facts, and neither is visible anywhere in the blade's own numbers. A blade can
be any radius you like and still be a few pixels wide, and it can be a fixed
1.9 blocks and still appear to run to the horizon.

The length was barely the issue. Three quarters of the old aim vector pointed
*away* down the view axis, and a bar aimed that way foreshortens into a line
converging on the vanishing point. Over a textured wall you read that as a sword
receding; against open sky, with nothing behind it to set its scale, you read it
as a beam with no end — which is why it looked wrong while flying and passable
on the ground. The blade now sweeps **across** the frame, so its apparent length
is close to its real one.

The arcs could not be seen because they sat where the halo was still near its
peak: a small bump on a bright field is not a bump. Moved out to where the halo
has dropped by half, they have something to be brighter than.

`bladecheck` grew a section that measures the thing that was actually reported —
what it looks like on a 1080-wide phone held upright:

```
blade crosses the frame               2.04 screen-heights
does not run away down the view axis  52% of the blade points away, was 75%
blade is thick enough to see          523px wide, was 293px
arcs are clear of the core            arcs at 176px across, core 67px
```

Each filament is then drawn **twice**: the thread itself, and a much softer,
much wider bloom around it. The bloom is the part that carries the colour. A
bare filament reads as a white wire however it is tinted, because at that width
there are not enough pixels of it for the eye to judge a hue; giving each arc a
halo of its own puts the blade's colour on screen over an area big enough to
see. The fragment shades white where the thread is and the blade's colour where
only the bloom reaches, weighted by the ratio between them, so the transition
reads as the discharge cooling outward rather than a colour ramp laid over it.

## Places worth finding

The world generated terrain, biomes, caves and spires and then stopped. Every
location was therefore like every other one: there were *views* but no
**places**, nothing you would put a pin in, and nothing at the end of a walk
except more of the walk. The tutorial's last line is "the rest of it is yours to
find", which was not true of anything in particular.

Six landmarks now, sited one per region of a few hundred blocks by a hash of the
region and the world seed. That buys three things at once for nothing:

- **Everyone in a world finds the same ruins**, so they can be talked about.
- **Nothing is stored.** A landmark is a pure function of where you are, so a
  map can mark one in a region nobody has visited.
- **They are spread out.** One per region is a guaranteed minimum distance,
  which is what stops six of them piling into the one good valley the way
  rejection sampling eventually always does.

| | |
|---|---|
| **Beacon Spire** | A lit crystal mast. Its job is to be *visible* — a world with no vertical landmarks is navigated by compass, one with a tower on the horizon is navigated by looking. |
| **Fallen Lander** | Somebody else's landing, and it did not go well. Stocked with what a survivor would have carried. |
| **Deadtown** | Three cottages that failed — deliberately the *same* buildings the village raises, broken. A living town means more when you have walked through one that did not make it. |
| **Lumen Grotto** | A lit hollow under the surface. The only one you find by falling into. |
| **Wyrm Roost** | Bone, ash and fangs. The dangerous one, and the shortcut for anybody who does not want to hunt at night. |
| **Sunken Vault** | Sealed and buried deep. The one you need the tricorder to find, which makes it the payoff for building the thing the tutorial ends on. |

A landmark is twenty blocks across and a chunk is sixteen, so every one of them
straddles a seam. Rather than carry state between chunks, generation asks "which
sites reach into this chunk" and writes only the cells that land inside — the
same site answers identically for each chunk it touches, so a ruin assembles
itself with nothing coordinating.

`tools/landmarkcheck.ts` surveys a hundred thousand regions and measures every
shape against what it declares. It caught two before they shipped: the Lander's
ribs trail nine blocks from centre while it declared eight, which would have
sliced the tail off along a straight line at a chunk boundary and read as a
rendering fault; and Deadtown's ruins had no walkable interior, because walls
written by *omission* leave whatever hillside was already there.

## The world survey

The minimap answers "what is around me". The full map answers **"where have I
been"** — a different question, and the one that turns a generated surface into
a place you have a history with. It is the only screen in the game that gets
better the longer you play, because what fills it in is walking. `MAP` walks a
three-state cycle: local survey, world survey, closed.

**Fog is drawn, not stored.** What is kept is a coarse grid of visited cells —
one bit per twenty-four blocks — and everything else is derived at draw time.
The alternative, a rendered fog bitmap, is a save that grows with the map's
resolution and stops lining up the moment that resolution changes. A well
travelled world is about 114KB.

The unexplored parts are **blurred and dimmed rather than hidden**, and that is
the considered part: hiding them makes the map useless for planning a journey,
while showing the shape of a coastline you have never walked gives you somewhere
to aim. You can see there is land over there. You cannot see what is on it.

Landmarks are marked **only where you have been**. They are knowable everywhere
— a pure function of the seed — so the map could list every ruin in the world
the moment you opened it. It deliberately does not: a map that hands you every
destination has replaced exploring with reading, and the thing being built here
is a reason to walk.

## The village

### The idea the whole thing rests on

A town is not buildings plus people. A building with nobody in it is scenery; a
person with nowhere to be is a wanderer; and the two put side by side stay side
by side — you get a film set with extras milling about in front of it.

What makes a place read as a community is that **every person has somewhere they
belong and a time they are there**. So the unit here is neither the building nor
the villager: it is the **plot** — a building, the person whose place it is, and
the points inside it they can be found at.

That last part is the trick. Each building declares named **anchors**: a door, a
bed, a work spot, a counter, a furrow. A villager therefore needs almost no
intelligence. It does not have to understand architecture, find a bed, or path
around furniture — it is told "your bed is here" by the building containing it,
and walking to a named point is a problem already solved for every other body in
this world. Every expensive thing a town seems to need — planners, utility AI,
navmeshes, interior pathfinding — is bought cheaply by putting the knowledge in
the *building* instead of in the head of the person standing in it.

### Villagers are a timetable, not an intelligence

The expensive way is to give everybody goals, utilities and a planner. It is a
great deal of work and — this is the part worth knowing before starting — it
does not look any different, because a player watching from twenty metres cannot
see a utility score. What they *can* see is whether the same person is in the
same place at the same time every day.

So each villager owns a home, possibly a workplace, and a day's timetable saying
which anchor to be at. Walk there, stand there, shuffle a little, move on. That
is the whole mind. Work is assigned at move-in rather than searched for daily,
so a farmer is *the* farmer — you learn who works where, which is most of what
makes a town feel inhabited rather than staffed.

### The town is a registry

`Settlement` holds plots and residents and nothing else. Raising a cottage
registers a plot with a vacancy, and a minute later somebody moves into it. That
ordering is the point: the town grows **because you built it**. A house you raise
is a neighbour you gained, not a prop you decorated with. New arrivals come one
at a time and slowly, because a town that populates instantly is a town that was
always there.

The bodies are the same `PlayerModel` the player, the peers and ARC all use —
not laziness, the point: a villager is a person, this world already knows how to
draw one, and the avatar system was carrying twenty-six looks and per-slot
colours with nobody but the local player to wear them. Only the *mesh* is
transient; the settlement is simulated whether anybody is watching or not, which
is what makes walking home at dusk and finding everyone indoors mean anything.

### The market

Villagers trade, and the interesting decision was not the interface.

**Prices are derived, never written down.** Sixty-two recipes is sixty-two
numbers somebody has to keep true, and they stop being true the first time a
recipe is rebalanced — quietly, in a direction nobody notices until a player has
bought a house with it. So a thing is worth what it takes to get: a raw material
is priced off its **hardness**, which is the game's own measure of how long you
stand there swinging at it, and a made thing is worth its inputs plus a margin
for the work. Rebalance a recipe and the market reprices itself.

```
Regolith               2      Bone Sabre            45
Aurelite Ore          11      Flux Lance            53
Alloy Plate            6      Resonance Tricorder   63
Flux Cell             20      Cottage Plan         370
```

**The invariant that matters** is that you must not be able to buy the inputs,
craft, and sell the output for more than you paid. That is not an exploit and
not a bug — it needs only a spread narrower than the crafting margin — and once
it exists every other number in the game is decoration. It comes down to one
inequality: a loop pays iff `CRAFT_MARGIN x MARKDOWN > MARKUP`, which here is
`1.25 x 0.62 = 0.78` against `1.45`.

`tools/tradecheck.ts` does not take the arithmetic's word for it. It walks all
sixty-two recipes at the prices a villager would actually charge and pay, and
then walks them **all the way down** — buy only raw materials, make every
intermediate, sell the top — because a loop can lose at every single step and
still win end to end if one intermediate is mispriced. Widening the margin past
the spread fails both checks immediately.

It caught a real hole, too, at the very bottom of the scale: both prices round
to one chit and the spread quietly vanishes. Not a printing press, but a market
with a hole in it, and holes at the cheap end are the ones nobody notices until
somebody automates them. The ask is now floored at a chit above the bid.

Stock and purses both **run out** and refill overnight. A trader with a
bottomless purse has replaced hunting with a chore, and stock deep enough to
outfit you is stock that replaces the game it sits inside. The counter closes
when you walk away, because that is what leaving a conversation is — a shop that
stays open across the valley is a shop you can use from a cave.

### Buildings the save never knew about

Plots are registered when a building is *raised*, so anything put up before the
settlement was persisted has walls, a roof and no residents for ever — the
houses stand there and nobody will ever move in. Re-placing them would cost the
materials again for a mistake that was not the player's.

They are recoverable, because each of the three has a signature nothing else
produces: a light panel with azure crystal arranged around it in a pattern only
`village.ts` makes. So the **ground is read back** rather than the save. The
heuristic is deliberately biased toward missing one rather than inventing one,
and the check reads it both ways — that each real building is found, and that
bare ground and a lamp stuck in somebody's wall are not.

### It survives being closed

The buildings were never in danger — they are world blocks, saved with the
terrain. What is *not* a block is which of them is a **plot** and who lives in
it, and the first version of this shipped without writing any of it down. A
reloaded village was a street of empty homes that nobody would ever move into,
because the vacancies had never been registered. That failure looks like nothing
at all until you notice the town has stopped growing.

It rides in the **world** blob alongside the sealife and the drakes rather than
in a player's settings, because a village in a shared realm is the same village
for everybody.

A villager's name, face and colours are all derived from its id, so restoring
the number restores the person — nobody comes back a stranger wearing somebody
else's coat, and the whole save is a handful of integers.

The shop is saved too, and that is not tidiness. Without it, reloading refills a
trader's purse and restocks their shelf — not an exploit anybody has to go
looking for, just what happens when you close the tab, and an economy that
resets on a page load is not one. `villagecheck` asserts a reload keeps an
emptied till empty *on the same day* and that the next morning refills it.

### What they deliberately are not

**Combat entities.** They cannot be hurt, and a swing aimed at one is consumed
as a greeting instead. The moment a villager can die to a wolf you own a
babysitting problem, and the first storm depopulates the town you spent an
evening building. A town that persists is worth more than a town with hit
points.

`tools/villagecheck.ts` simulates a **fortnight** in a five-plot village —
120,000 steps, a few hundred milliseconds against fourteen hours of watching.
The building checks matter most on the anchors: an anchor inside a wall is a
villager pressed into masonry for the rest of the game, and it is invisible
until somebody walks there at nine in the evening. The town checks are the ones
no screenshot can take — that they go home *every* night (14 roll-calls, 100%),
that they leave again by midday, that nobody stands inside anybody else, and
that a street is not six copies of the same person.

## Weather

The sky here has had two suns, three moons and a starfield since the beginning,
and nothing between them and the ground: no cloud, no rain, and a wind that
existed only to fill a sail. Every day looked like every other day.

### On a calendar, not a coin

Weather that rolls dice is weather nobody can plan around, and planning is the
only thing weather is *for* in a game — a storm you can see coming three days
out is a deadline, a storm that arrives at random is an interruption. So the
whole model is a **pure function of the day, the hour and the world seed**.
Nothing about it is saved, every client in a shared world sees the same front
arrive at the same time, and the readout can answer "when is the next one" by
asking about a day nobody has reached yet.

Roughly one stormy day in seven, jittered by a day either side — a fixed weekday
is a timetable, and two days of slop makes the forecast useless.

Everything the storm drives comes off **one** intensity number, so the rain, the
gloom, the wind, the lightning and the funnel cannot disagree about how bad it
is. A sky that is black over stopped rain is what happens when four systems each
keep their own idea of the storm.

### The clouds

Projected, not modelled: the view ray is intersected with a plane a fixed height
up and noise is sampled where it lands. That costs one divide and gives real
parallax — cloud overhead races past, cloud on the horizon barely moves, which
is the entire visual signature of a sky. Geometry would give the same picture
for a great deal more work and a shadow map nobody asked for.

Coverage is a **threshold**, not a multiplier. Scaling the noise would make an
overcast sky the same clouds turned up, all in the same places; lowering the bar
admits more of them, which is what a front actually does. The deck draws over
the suns, the moons and the stars, because a storm is not a filter on the sky,
it is a thing between you and it.

And it takes its cut of the light — daylight, sun colour, ambient and fog all
darken under it, applied after the celestial solve so that nothing downstream
needs to know weather exists. An overcast noon that still lights the world like
noon is a painted sky.

### Rain, bolts and the funnel

Rain is one instanced draw of six thousand streaks in a box that follows you in
**whole-block steps** rather than smoothly — sliding it continuously drags every
drop along and the rain appears to fall straight down however you move. Sheared
by the same wind that fills a sail.

Sky-strikes are spent from a running debt rather than rolled per frame, because
a per-frame probability ties the storm's violence to the frame rate: the same
storm throws twice as many bolts at 120fps.

The funnel is motes on stacked rings, each turned further than the one below —
a solid cone is a traffic bollard, and what makes a tornado read is that it is
made of things going round. It **walks**, steered rather than replaced, because
one that teleports is a special effect and one that crosses the landscape at a
speed you can outrun is a thing that is happening. Inside about twenty blocks it
drags you toward it and lifts.

`tools/weathercheck.ts` simulates a year on five seeds in a few milliseconds —
forty hours of watching. It checks the calendar (one in seven, never back to
back, never a fortnight dry, same seed same forecast, different seed different
forecast), the shape of a storm (that it *ramps*, measured as the steepest
change between samples, because a storm that snaps on and off has identical
first and last samples to one that builds), and that nothing contradicts
anything across 480 samples of a storm day.

One of its checks was wrong before the code was, again: it demanded no rain on
any non-storm day and failed the design working correctly — the evening before a
storm is *supposed* to spit, the front is already overhead. Its own message
meanwhile reported "no rain on any". A check whose message contradicts its
verdict has stopped reading.

## The opening

The honest assessment of this project, asked for and given, was that it had
extraordinary verbs and no reason to use any of them. Seventy blocks, sixty
recipes, four crafting tiers, a tamed dragon and a talking android — and nothing
anywhere that said *do this next*, or even that there was a next. Grepping for
`quest`, `objective`, `goal` or `tutorial` returned nothing at all.

Worse, and more fixable: **nothing could be lost.** Dying returned you to spawn
at full health with your bag untouched. So the wolves that hunt in packs after
dark, whose own blurb says *keep a light on*, the sabre you make to answer them,
the drakes you tame to guard you — all of it was an answer to a question nobody
was asking. The pressure was fully built and wired to no consequence.

### What dying costs

Everything you were carrying, where you fell, recoverable, with a pin dropped on
the spot. Not destroyed — the point is the walk back. Going to fetch your things
past whatever killed you is the most interesting thing that can happen in an
evening, and it costs nothing to build once the pile is real, because dropped
items were already a system.

That single change is what makes the rest of the world mean anything.

It has since grown a second half. The goods still hit the floor here, and then
**you go under the Realm** and wait out a stay before the light brings you back
— three floors of it, each reached by failing the one above. See **Death, and
what is under the Realm**.

### What the world asks

Twelve steps, in the order that teaches the game:

```
dig -> craft -> raise -> shelter -> ore -> plate
    -> hunt -> arm -> deep -> tricorder -> pin -> lance
```

**The order is the recipe tree, walked from the bottom** — read off
`crafting.ts` rather than imagined, which is why it cannot ask for something
that is not needed or skip something that is. Every tool in the game routes
through the **alloy plate**, so the plate is the first thing worth learning to
make, and learning it means learning to dig below the grass for ore. The first
chain asked for a Bone Sabre with no step for the fangs, the hide or the plate
it is made of.

Two deliberate pieces of dramaturgy. The sabre comes first because its materials
come off the thing that hunts you — you are told about the wolves on night one
and armed with them on night two. And the **tricorder before the lance**,
because a tricorder is what stops the middle game being an hour of wandering: it
finds the ore the lance needs and it finds the way home. Handing somebody a
better gun before a way to navigate is arming a lost person.

The later steps ask `toward(recipe)` — how much of a recipe is already in the
bag — rather than naming materials. One instruction with a real progress bar,
and it stays correct if a recipe is rebalanced; "mine 2 fangs, 2 hide, 1 silica,
8 crust and 2 veridium" is five instructions, a wall of text, and wrong the
moment anyone touches `crafting.ts`.

The card sits along the **top** of the screen. It was mid-screen on the
reasoning that a new player must not have to look for it, which was right about
the priority and wrong about the place: mid-screen on a phone is where MINE and
PLACE are, where the tricorder is held, and where you are *looking* while you do
the thing it is asking for. The card covered its own instruction being carried
out.

Every step is a *question about the world*, asked once a second, that passes the
moment the world answers yes. Nothing hooks a callback or knows where in the
code the thing it wants happens — which matters more than it sounds. A tutorial
wired into the mining code breaks when mining is refactored, and one that
insists you mine *its* block in *its* order is one you fight. This one cannot
tell a player following instructions from a player who was already doing it,
which is correct, because there is no difference. A save from before the chain
existed catches up silently on load.

### The hut

One item, made of one material you can dig with your hands, that arrives
finished. Laying a shelter block by block is a fine thing to do on your fourth
night and a terrible thing to require on your first: you would be learning
placement, geometry, roofing and doorways while the light goes, and the lesson
would be that the game is fiddly rather than that the dark is dangerous.

Its doorway is a **plasma field**, which already existed and already knew how to
be solid to everything except its owner and ARC. You walk through your own door
and the pack outside does not — the whole promise of a shelter, delivered as one
block rather than as a mechanism with hinges, a state, and a way to be left open
on the one night it mattered.

`openingcheck` walks the whole chain by *satisfying the actual recipes*, so if
`crafting.ts` changes what a tricorder is made of, the walk changes with it. It
also caught a real one: every gather step needs an escape for **already owning
the thing**. Somebody returning to a world with a sabre on their hip was told to
go and find the fangs for it, because the step asked whether the materials were
in the bag and they had long since been spent on the answer. That is a mistake
with one shape and twelve chances to make it, so it is checked by handing a
finished player the whole toolkit and asserting no step still stops them.

It asks the things a player would otherwise have to discover by dying. Is it sealed — walked as a shell, because a hut with the
right block count and a hole in the roof is as useless as one with no roof. Can
you stand up in it. Is it lit, since a windowless grey room is one you cannot
read your own inventory in. And is it *affordable before dark*: 40 regolith at
0.45 hardness by bare hands is **1.1 minutes of digging**, which is long enough
that the sun has visibly moved and short enough to survive a late start.

### And the night

The dark already gated which species could appear and then picked among them on
their daytime weights, so a night on the Cryo Shelf was mostly the same sheep
with the option of a wolf. Hunters now take the lion's share of the roll after
sundown — weighted rather than filtered, because a night with nothing but
predators in it reads as a scripted ambush, and the point is a world that is
worse after dark, not a different world.

### Putting the light back in the detonation

Rebuilding the mushroom cloud from three additive spheres into a crowd of soft
billboards gave it everything smoke needs — a silhouette you cannot trace, a
mass that boils, dust that outlives it — and quietly took away the thing it was
recognisable for. It stopped **glowing**.

The cause is in the blend mode, and it is not a bug so much as a consequence.
Smoke is normally blended because it *absorbs* light, and something that only
ever absorbs can never look hot. What was left emitting was the fireball: nine
small puffs, out inside two seconds, under a cloud that took 2.6 seconds to
climb. The mushroom had literally never been on screen while anything was lit.

The answer is not to make the smoke additive again — that is what made the first
version read as an orange ball. It is to put the light back as **its own layer,
through the smoke**, on its own schedule:

- **`plasma`** follows the same shape as the stem and the cap, because this is
  not a second cloud, it is the first one being hot. Sized a little larger so
  the glow reaches past the smoke it sits inside and gives the mass a lit rim
  rather than a bright patch in the middle of a grey shape. White-hot, then
  yellow, then deep red, held above 1.0 in red at the start so it clips white at
  the heart of the cloud and grades to colour at the edges — which is what a
  light source does to a camera and what flat orange never manages.
- **`wave`** is the blast: a ring thrown out along the deck at three times the
  dust's speed and gone inside a second.

Both are drawn with their own texture. The smoke's blob is a wide soft mass with
its rim eaten away, built to pile up into something with no outline; the
plasma's is built to be *bright in the middle* — a small hard centre at full
value, a steep falloff, and the falloff broken into filaments so the light has
structure instead of being an airbrushed dot. One blob cannot be both, and
sharing one meant fire with no centre.

`tools/cloudcheck.ts` spawns the real `MushroomClouds` and steps it a frame at a
time behind a stub of the two canvas calls its textures need — real layout, real
materials, real update loop — then reads the sprites. The measurement is alpha
over area, because a big faint puff and a small bright one are not the same
event:

```
                                    before        after
peak light leaving the cloud           255         1309
lit when the cap has formed             0%          33% of peak
share of the cloud that is light        38%          65%
blast wave radius at 0.5s              none         31 blocks
```

Those are the *second* set of numbers. The first set said the glow was 68% of
the cloud on a version that still looked, from the couch, like smoke with
sparks in it — and the check was wrong rather than the eyes. A sprite's
contribution is its alpha, over its area, over **the fraction of that area its
texture actually fills**, and the harness stubbed out the canvas call that bakes
the blob, so there was nothing to weight by. A tight hot dot and a broad glow
counted the same.

They are not the same. The first plasma blob covered **9.7%** of its own sprite
against the smoke's 16% — two dozen of them scattered through a cloud are
sparks, not a lit column, because what makes a mass look lit is coverage. The
blob is built to fill as well as to burn now: a flat white centre that clips,
and a wide body carried out to the rim so overlapping puffs merge into a lit
volume the way the smoke puffs merge into a solid one. 34% against 16%, and the
harness keeps the baked image and weights by it.

It also checks the ring stays a **front** and not a string of beads. A fixed
number of sprites on a circle whose circumference grows will pull apart unless
each grows with it, and nothing in the code relates the speed it sets to the
size it sets. And it checks the thing `puffFade` was made pure for in the first
place, which nobody had ever actually checked: that no moment exists where every
role has faded and the next has not arrived, which shows up as the cloud
blinking.

### Swinging it

What stood in for a strike was a gun's recoil: six millimetres of shake and a
five-centimetre nudge backwards. Right for a rifle, nothing at all for a sword —
and it could never have been more by turning the numbers up, because the problem
was structural. The tool hangs off `holder`, `holder` sits at the **hilt**, and a
rotation applied at the hilt is a wrist flick however large you make it.

So there is a pivot now, at the shoulder — behind and below the eye — and the
holder hangs off that. The swing turns the pivot, so the hilt travels through an
arc and the tip through a far larger one, which is what the motion coming from
an arm rather than a wrist actually looks like. It is three movements:

- the **draw**, easing to a stop, so there is a moment where the blade is
  visibly cocked;
- the **cut**, accelerating the whole way and still moving when it ends, because
  a blade that eases gently onto its target has not cut anything;
- the **recovery**, which starts from a standstill so the blade *hangs* at full
  extension for a beat. That is both what an arm does and what stops the return
  leg being the fastest thing on screen — a swing whose quickest movement is the
  way back reads as the blade being yanked home, and the blow disappears into
  it.

### Sailing, and why it is gone

SAIL and CANVAS were permanent buttons in the touch column: two of about a dozen
slots given to something you could only do while standing on a hull. Folding
them onto MINE freed the slots and immediately showed why the feature was not
worth them — **a hull is made of sporewood, and so is every tree in the world**.
So the test for "am I pointing at a boat" answered yes at every tree, MINE read
SAIL, and you could not chop wood.

That could have been patched — require water under the keel, and a tree is
excluded. But the patch is the tell. Mining is the verb the whole game rests on,
anything that pre-empts it has to be *certain*, and a block id is never certain.
The vehicle was charging that rent to serve a verb nobody was reaching for.

So boats are **decorations that float**. Placing one moors a single merged mesh
that heaves, rolls and pitches on the swell and is solid to nothing — no helm,
no collision, no carry-the-passenger rule, no per-frame material test, and no
way to break the verb the rest of the game rests on.

The motion is three sines on different periods, which is the whole of what
separates *floating* from *hovering*, and each is scaled by the hull's own
length: a skiff bobs like a cork and a galleon barely notices the same sea.
Getting that backwards is what makes a big ship look like a toy. She also lies
at the exact heading you were facing rather than snapped to a quarter turn —
voxels could not do that, and a mesh can.

She is built from the *same* `boatCells` the shipyard describes, so what floats
is exactly the ship the item promises; a second hand-modelled galleon would look
better for a week and then disagree with the recipe. Merged, because 791 cells
is 791 draw calls otherwise:

```
skiff       216 triangles      longboat   1,200
launch      504                galleon    9,492
```

One geometry per kind, cached — a bay with six skiffs in it holds one skiff's
worth of vertices.

### The galleon

She got the things that make a ship read as a ship rather than a hull with
poles: a **bowsprit** with a jib bent to it, a raised quarterdeck, a lit stern
lantern, pennants at all three mastheads, and a gilded transom. The bowsprit is
the one that earns its place — a hull is symmetrical enough that without it you
cannot tell bow from stern across a bay.

`tools/boatcheck.ts` checks exactly that, and its first attempt was wrong in an
instructive way: it counted cells fore and aft, got 149 against 147, and called
an obviously asymmetrical ship mirrored. A bowsprit is a thin spar and a
quarterdeck is a slab of deck. Nobody looking at her counts cells — what you see
is that she **reaches** five blocks further forward than aft and that the tall
end is the back, so that is what it measures now.

`tools/verbcheck.ts` now asserts no verb claims the trigger on a material at
all. It checks the *rule* rather than the buttons — that the
permanent column stays inside a phone's budget, and that every contextual verb
is short enough to read on a circular button and appears exactly once. Its own
first version searched only for literal `setMineVerb('X')` calls, found two of
the nine, and failed working code: most verbs arrive through a variable. A
static check that only sees the easy half is one that lies in the confident
direction.

### One button, three answers

The TOOL button had exactly one meaning: change weapons. So a plasma blade —
which arrives unlit, because swapping tools puts the old one out and you
re-ignite deliberately — was handed to you dead, by the only control on a phone
that changes weapons, which could not then start it. You had to reach for a
second control to do the obvious next thing.

It walks the whole weapon now: cycle to it, light it, put it out, then move on.
Nothing that has no ignition spends a press it does not need, so the button
does not get slower for every tool in order to serve one.

The state is tracked as *has this one had its turn* rather than as a counter,
which keeps it in step with the ignition key: lighting the blade from either
control puts it back at the top of its own sequence, and putting it out spends
it. Two controls writing one piece of state is exactly how a sequence goes
wrong, so `tools/toolbutton.ts` presses the button sixteen times and writes down
what happened, then checks the awkward crossings — lit from the other key, put
out from the other key — and that every tool is still reachable in the same
order. Reverting the button to cycle-only fails four of its assertions.

```
  3  Bone Sabre
  4  Plasma Blade
  5  Plasma Blade (lit)
  6  Plasma Blade
  7  Storm Hammer
```

Only things that are *swung* swing. A sabre and a maul are brought down on
things; a lance, a scanner and a launcher are pointed at them. The swing was
wired to every strike regardless, so firing the Flux Lance drew it back over the
shoulder and cut the air with it — the animation was right and it was on the
wrong weapon. Decided inside the viewmodel rather than at the three places that
strike, because the viewmodel is the thing that knows what is in the hand, and
asking each caller to remember is how one of them ends up not remembering.

Consecutive swings alternate direction, so holding the button is a sequence of
cuts and not a mill, and each is timed to the tool's own cooldown: a blade that
swings slower than it hits looks like it is missing, and one that swings faster
looks like it is idling.

`tools/swingcheck.ts` drives the real `Viewmodel` — not a copy of its arithmetic
— a frame at a time, and follows the blade's tip across the screen:

```
the tip actually goes somewhere    3.85 screen-heights of arc, was 0.08
it swings clear across the frame   peak 1.43 from rest
it draws back before it cuts       back 0.64 at 15% of the swing
fastest through the cut            cut 21.4 vs recovery 15.6 heights/sec
consecutive swings alternate       wind-ups opposite, dot -0.94
```

The first four checks in that file are not about the swing at all. Moving every
tool in the game onto a new parent is the kind of change that silently shifts
all of them, so each one's rest position is asserted against its authored pose —
exact to the last bit, sideways clamp included.

One of the checks was wrong before the code was: it sampled the second swing
eight frames in, which lands mid-cut, where the blade is passing back through
rest and its direction from rest is whichever way the rounding fell. It reported
a failure for a swing that alternates perfectly well. Sampling a pose means
sampling a moment the pose is actually in.

### The cut end of a tube

A crisp straight line appeared across the glow, a little ahead of the emitter,
with nothing before it. It reads as the glow starting in the wrong place. It is
not: a shell is **open at both ends**, and a rim caught anywhere near edge-on
draws itself.

Both shells hide their rims now, by different means, because they are different
kinds of thing. The arcs live on their shell's surface, so they are faded to
nothing before the geometry runs out — which is also what a discharge does, it
builds out of the emitter rather than switching on a centimetre clear of it. The
halo is computed from distance to the blade's *segment* and does not care where
the shell is, so its shell simply runs 28% past both ends: far enough that every
fragment near a rim has already decayed below the shader's discard threshold.

Both are checked against the discard threshold rather than eyeballed, so they
stay true if the falloff is retuned — along with the one failure mode a longer
shell introduces, which is the camera ending up *inside* it, where a
single-sided shell culls the glow away entirely.

A third threshold went the same way as the other two. "Filaments, not a wash"
was measured as *lit area*, which the bloom deliberately increases — so the
requested change read as a regression. It measures contrast now: a sheet of even
glow has a peak barely above its median, lightning has one many times it
(currently 15x).

Two of its own thresholds had to be rewritten in the process, both for the same
reason: they were phrased against absolute distances that silently encoded how
thick the blade happened to be when they were written, so thickening it on
purpose read as a regression. They are in falloff-lengths and core-radii now.

The arcs' direction of travel is measured by correlating the pattern against
itself a moment later, because a sign slip in a noise argument would have the
lightning draining down into the handle — invisible in a diff, obvious on a
screen. Reverting to the old blade fails six of the checks, including that one.

### Holding it

A held pose is two rotations multiplied together — the model's own frame and the
rest pose in `viewmodel.ts` — and reading them off the page tells you nothing
about where the weapon ends up. The hammer carried its carry angle *inside the
model*, so it was tilted twice and the two together laid it flat with the haft
pointing away from the eye: 63 degrees off plumb, leaning the wrong way.

The model is built plumb now, and the whole angle lives in `POSE` where every
other tool keeps its own. The pose is written in `XZY` order so its three
numbers mean what they say — tip forward, fall left, twist the grip left about
its own axis. Under the default `XYZ` that last twist happens about the world's
up rather than the tilted haft's, and the hammer swings sideways instead of
rolling in the hand.

`tools/holdcheck.ts` measures the result rather than trusting the numbers: it
applies the same transforms the viewmodel applies — including the sideways clamp
that pulls a tool in on a narrow phone — and reads the haft's direction and the
head's position back out in view space. 19 degrees off plumb, forward and left,
one striking face turned toward the eye.

### Getting the tools

The **Flux Lance is issued at spawn** and equipped automatically. Without a tool
the first minutes are bare-handed, and a mining laser is the premise of the
game rather than a reward. A recipe exists only to replace a lost one.

The **Plasma Blade is earned**: 1 Pyron Core + 2 Magnets + 1 Crystal + 2 Alloy
Plates, in the crafting panel. Its inputs sit behind the Pyron Core chain, so
it lands naturally after you have been mining a while.

### Emitter crystals

The blade's colour is a **crystal you have to find and give up**, not a menu
option. Installing one spends it. Crimson is the stock emitter and always free,
so a blade is never left unusable.

| Colour | Crystal | Where |
|---|---|---|
| Crimson | — | stock, always available |
| Azure | Azure Crystal | Cryo Shelf |
| Verdant | Verdant Crystal | Lumen Fields |
| Amber | Amber Crystal | Ashen Flats |
| Ice | Ice Crystal | Crystal Basin |
| Void | Void Crystal | Void Scar |
| Ember | Ember Crystal | Spire Ridge |
| Violet | Violet Crystal | deep rock, any region — rarest |

Crystals are biome-linked so recolouring means going somewhere specific rather
than digging anywhere long enough. They are about **0.13% of stone** in the
y 4-44 band, measured — the first threshold tried was 0.8%, common enough to
trip over while cutting a corridor, which is not a find.

Tools live outside the hotbar and are cycled with `Q`. The hotbar holds blocks
you place; a tool is neither placed nor consumed, and swapping one should never
disturb what you were building with.

## The tricorder

A handheld sensor, held up and read rather than aimed. Craft it from 1 Flux
Cell + 2 Lodestone Ore + 2 Crystal + 2 Alloy Plate — lodestone because reading
the field an ore body bends is the same trick a compass plays, and crystal
because telling one signature from another needs a lattice to resonate.

Tune it with `Z` in the field, or from the list in the inventory panel. It
reaches **25 blocks in every direction**, including through solid rock, which
is the point: it tells you where to dig rather than confirming what you already
uncovered.

**The screen** is the readout. A needle points at the nearest match *relative
to the way you are facing*, so it means "turn this way" rather than naming a
direction the world has no compass for. Beside it sits the distance, and under
that what was actually found — worth knowing when the sensor is tuned to a
whole group. Once you are standing over the target the needle stops pointing
sideways and switches to a pulsing downward chevron with the number of blocks
to dig, since a bearing is meaningless when the answer is "under your feet".
The density strip at the bottom counts every match in range, so a single flake
and a whole seam read differently before you commit to digging.

### Reading it up close

`I` brings the device in to the face — roughly twice the size on screen, turned
square-on rather than held at a slant. The pose is eased both ways, and the
walk bob is damped to 15% while it is up, because a device you are studying is
one you are holding still and full bob makes the text unreadable.

The canvas is drawn at twice its layout size for this, with the context scaled
so every coordinate in the renderer stays written in one comfortable space.
Magnification filtering is linear rather than nearest: nearest is crisper at
rest, but zoomed in it doubles text rows unevenly, which is the one place
crispness turns into a stagger.

### Signatures and modes

Fifteen mineral signatures: each of the six ores, each of the seven crystals,
plus **All Ore** and **All Crystal** for walking with a wide net — and eighteen
bio tunings alongside them, covered further down. The mineral and bio tunings
are kept as separate settings rather than one, because you switch modes far more
often than you retune, and sharing a slot would mean every trip from Prospect to
Bio and back threw away whatever the other was set to. Four modes, switched
with `V`:

| Mode | Answers | Left click | `Z` cycles |
|---|---|---|---|
| Prospect | where the nearest tuned signature is | harvests, as any tool does | signature |
| Scan | elevation, depth below surface, and how open the surrounding rock is | identifies what you are pointing at | — |
| Waypoint | the way back to a place you marked | drops and names a pin | tracked pin |
| Bio | where the nearest living thing is, and whether it is hunting you | harvests | creature |

**Bio** walks a list of creatures instead of 65,000 voxels, so it is by far the
cheapest mode here, and it fills in the *same* `Contact` the ore sweep does: the
needle, the overhead chevron and the distance readout all work with no change to
the display whatsoever. That was the point of the seam. A hostile contact turns
the whole screen red and counts how many are in range.

It hears **everything alive** — the six land animals, the four birds, whales,
dolphins, fish, and the drake — gathered from four systems that know nothing
about each other. That collection happens in the app, not in the scanner: the
scanner knows only that there are living things and what each one is, so adding
a fifth source is one line.

And it is **tuned**, exactly as prospecting is. `Z` steps through eighteen
tunings: **All Life**, three wide nets (Land, Everything Airborne, Sea Life),
and one for each of the fourteen creatures — so you can narrow it to Wolf, or to
Leviathan, or to your drake. This matters more than it sounds: standing in a
field of sheep the nearest life sign is always a sheep, so an untuned sensor
confidently reports a sheep forever while the wolf you are listening for closes
in behind you.

Range depends on the tuning, which is the same trade a real receiver makes —
listening for one signal instead of every signal buys you range:

| Tuning | Reaches |
|---|---|
| All Life | 48 |
| Land Animals | 72 |
| Sea Life | 120 |
| Everything Airborne | 160 |
| Voidglow Drake | 260 |

The drake's is not indulgence. On watch he circles out past sixty blocks and
climbs past fifty, so a 48-block bio range would lose him exactly when you
wanted to find him.

Each source range-filters *before* it allocates, using the current tuning's
range. A stocked bay is a thousand fish and this runs every frame the device is
in hand; building a thousand reading objects a frame to keep the two that are
near enough is the kind of cost that never shows up as one bad frame, only as a
game that is quietly worse whenever you hold a tool.

The kind ids the tuning matches on are produced in four files and consumed in a
fifth, with nothing in the type system connecting them — a creature whose id is
missing from the roster still compiles, still spawns, still shows under All
Life, and simply never answers its own signature. `tools/biocheck.ts` checks both
directions, because that failure reads as a broken sensor rather than as a typo.

**Scan mode claims the trigger.** Pointing a sensor at something and pulling the
trigger should tell you about it, not swing the instrument at it, so in this
mode a click pins a full report on the targeted block — for twelve seconds, or
until you click something else. Prospect leaves the click alone, because a
device being used to *find* ore should still be able to dig it out.

The report answers in the units you act in. Hardness is a number only the engine
cares about; **strikes** is the same fact expressed as the decision it informs,
and the tool that would do it faster is named rather than leaving two
multipliers to be compared:

```
FLUX ORE
  CLASS      ORE
  STRIKES    13  (6.5s)
  BEST TOOL  Flux Lance
  YIELD      Flux Ore
  EMITS      LIGHT 11/15
  DEPTH      36 BELOW SURFACE
  AT         10 32 -4
```

A mode claims the trigger by implementing `onUse`, which returns whether it
consumed the click. That is what lets a mode mean something different under the
same button without every other mode having to opt out of mining. What `Z`
steps through is likewise declared by the mode, so the key handler never has to
know which modes exist.

### Waypoints

`Waypoint` mode is the only one with no scan in it. A pin is a coordinate you
already told the device about, so the bearing and distance are one subtraction
— which is also why this mode alone has **no range limit**. Twenty-five blocks
is how far the sensor can hear; it can always do arithmetic on somewhere it has
been told about. Distances past 1000 render as `1.2K`, because five digits at
that size runs off the glass.

Clicking pins **where you stand**, not what the crosshair is on — this marks a
*place*, and "here" is the one reading that never surprises. A field opens for
the name, pre-filled with the region you are in. It deliberately does **not**
release the pointer lock: lock blocks the mouse, not the keyboard, so focusing
the field is enough, and releasing would dump you back to the click-to-enter
overlay just to name somewhere. The field stops its own key events
propagating, which is what keeps typing "West Base" out of the movement
handler.

Pins are drawn on the survey map as diamonds — never circles, so they cannot be
mistaken for the player marker — beneath the marker so one you are standing on
cannot hide you. Only the tracked pin is labelled; two dozen names at map scale
would be a mat of unreadable text, and the one you are navigating to is the one
whose name you need.

Up to 24 pins. Past that a drop is refused rather than evicting the oldest,
because silently losing a place you marked is worse than being told the list is
full. They persist in the player's `settings` JSONB alongside the blade colour
— a pin is per-player preference data of exactly that shape, and a table of its
own would buy nothing but a migration. Every field is re-validated on load, so
a malformed pin costs that pin rather than the whole list.

Switching mode, or putting the device away and raising it again, resets the
sensor. Without that a mode replays the last reading it took — which was true
of wherever you were standing when you left it, not where you are now. While
the first sweep of a fresh reading is in flight the screen says **ACQUIRING**
rather than **NO SIGNAL**: "nothing here" is a claim about the world, and
making it before the device has finished looking would be a lie.

These are the two axes the module is built to extend along, and they are
independent. A signature is one row in a table. A mode is one object
implementing `ScanMode` — it receives the world and the player's position and
returns a `Readout`, so anything that can fill in a bearing and a distance gets
a working display for free without touching the renderer.

### Why the scan is spread over frames

A full 25-block sweep reads about 65,000 voxels. Walking the sphere directly —
solving each row's x-span instead of testing and rejecting — already skips the
48% of the bounding cube that lies outside the radius, but the remainder still
costs 3-4ms. Run whole, that is a visible hitch several times a second, on a
device you are holding up and staring at.

So a `Sweep` carries its own cursor and stops when its budget runs out, the
same way chunk streaming and crop growth do. At 0.5ms a frame a sweep finishes
in about nine frames — **seven refreshes a second, and no frame paying more
than 0.6ms**, measured. The previous readout stays on screen while the next
sweep works its way down, so the needle never blinks out. The origin is
snapshotted when the sweep starts: a scan measured from a moving point could
report a contact nearer than any position it was actually taken from.

## The farglass

The second instrument, and deliberately the opposite of the first. The tricorder
tells you what a thing **is** and needs you within arm's reach of it. The
Parallax Farglass tells you where a thing **is**, and works at three hundred and
twenty blocks. Between them they answer the two questions you actually ask
standing on a ridge, and neither answers the other's.

`I` raises it, the wheel changes the magnification, the tool button switches the
amplifier. On a phone the side column swaps to `ZOOM +` and `ZOOM −`, the same
way it already swaps to the tricorder's two settings — a wheel is the natural
control for a zoom and a phone has no wheel.

### The magnification is a real magnification

The obvious implementation of 8× is `fov = base / 8`. It is wrong, invisibly at
2× and absurdly by 16×, and it is the whole reason `tools/farglasscheck.ts`
exists.

Magnification is a ratio of **angular sizes**, and the angle a camera subtends
is a tangent, not the field number. So the relation is

```
tan(fov / 2) = tan(base / 2) / zoom
```

which is the actual optics and costs exactly the same. Dividing the field of
view instead gives **18.7×** where it claims 16× — and a display that lies about
its magnification is not one you can trust the distance on either. The check
asserts both: that the real ratio is exact from 1× to 20×, and that the naive
version is still wrong, so nobody can quietly change it back.

### Sensitivity is divided by it

The single thing that decides whether a zoom is usable, and the easiest to leave
out, because at the 1× everybody tests at it changes nothing. At 16× an unscaled
flick of the wrist sweeps the entire horizon and the instrument is useless for
the one job it has. Look sensitivity is the reciprocal of the magnification, so
the angle your hand sweeps is the angle the view sweeps, whatever the glass is
doing.

The zoom itself is **multiplicative** — a notch is a fixed proportion, not a
fixed number. Stepping by a constant makes the low end unusably coarse and the
high end pointless. Twenty-three notches covers 1× to 20× and feels the same at
both ends, which is what a zoom ring does.

### The range is read from the world, not the picture

Cast from the camera rather than the eye, because at this magnification the two
are far enough apart in third person to disagree about what the crosshair is on,
and the crosshair belongs to the camera.

Three hundred and twenty blocks is well past the render distance **on purpose**.
The rangefinder reads the world, so it answers for a ridge that is still
streaming in — and being told a hill is 260 off before you can see it is most of
what a glass like this is for. Open sky reads `— — —` rather than the maximum,
because "nothing out there" is a real answer and showing the limit would look
like a find at the limit.

### Only the glass magnifies

The first build narrowed the camera's field of view, which zooms the **whole
screen**. That is what a sniper scope in a shooter does and it is wrong for a
thing you hold up to one eye: the ground at your feet cannot be at 8×, because
you are looking at it with the other eye. The mask was drawing a circle over a
picture that was already entirely magnified — so the surround was not "the world
around the glass", it was the same magnified world with a ring on it, which
reads as wrong long before you can say why.

There is no way around rendering the scene **twice**. A magnified image cannot
be un-magnified, and the two views disagree about every pixel that is not dead
centre.

The magnified one gets the expensive path, and it is not a close call: the lens
is what you are looking at, it is the smaller area, and it is where the
amplifier, the god rays and the bloom all matter. So the composer chain renders
the zoomed view exactly as it always did, and the life-size surround gets a
single plain pass into a target at 60% resolution — no post at all — because it
is peripheral and knocked back by half before anyone sees it. A composite pass
drops one disc into the other.

The cost is one extra scene render, paid only while the glass is actually
raised — a deliberate, stationary act, not something you do while running.

### You can still see where you are standing

The surround is **dimmed, not blacked out**, and the dimming lives in the
composite pass rather than in a gradient over the top — the shader is the only
thing that knows which of the two views a pixel came from, so it has to be the
thing that knocks one of them back. Fading to solid black is what a
scope overlay in a shooter does, and it is wrong for a tool you walk around
with: it throws away the whole foreground, so you cannot see the ground you are
on, what is beside you, or where you are about to step. Both your eyes are still
open — dropping the surround a couple of stops is what that actually looks like,
and it keeps the lens plainly the brighter thing without blinding you to
everything else.

The edge of the field is a **hard ring**, not a fade. A gradient edge reads as a
vignette, which is a thing done to the picture; a machined ring with a shadow
inside it reads as the end of a tube you are looking down. That is the whole
difference between a filter and an instrument.

The amplifier stops at the ring too. It is a full-screen pass, so tinting
everything was the easy version — and with the surround visible it would put the
phosphor on the ground at your feet, which is the one thing that would give away
that this is a screen effect rather than something you are looking through. The
pass takes the field radius from `lensRadiusVmin`, the same function the panel
sizes its lens with, so the amplified disc and the ring drawn over it are the
same circle by construction rather than by two numbers being kept in step by
hand.

### One circle, not two

Binoculars in film are drawn as a figure eight. Real ones are not — the two
images fuse into a single circle, and anyone who has held a pair knows it. The
double circle is a convention borrowed from *bad* binoculars, and the only thing
it reliably communicates is "this is a film about someone using binoculars".

The mask is a radial gradient rather than a clipped circle, so the field falls
off the way glass does instead of ending on a line, and it **closes in as the
magnification rises** — true of any long optic, since exit pupil shrinks with
magnification, and useful besides: it is a second, peripheral reading of the
zoom that you get without looking at the number, which is what you want while
you are tracking something.

The numbers sit **inside** the circle, low in the field where they are never
over the thing being ranged. Outside it they would be the game's HUD talking
about the tool rather than the tool talking. There is a mil scale down the left
for the same reason the mask tightens: a bare circle gives the eye nothing to
judge the magnification against, so zooming reads as the world getting bigger
rather than the glass getting longer.

### The amplifier is a pass, not a lighting change

The cheap version is to lift the ambient term in the terrain shader and tint it
green. That is wrong twice. It would miss everything that is not terrain — the
drakes, the figures, the water, the sky — so half the world would stay dark
while the ground glowed, which is exactly what would give away that this is a
filter and not an instrument. And amplification is not illumination: an image
intensifier multiplies the light that *arrived*, so a shadow with nothing in it
stays empty. That is a function of the rendered image, and only a pass has one.

Four things make it read as a tube rather than a green filter, and the tint is
the least of them:

- **A non-linear gain.** `sqrt` lifts 0.01 by ten times, 0.5 by less than half
  again, and 1.0 not at all. That is the shape of an intensifier's response, and
  unlike a multiply it cannot clip.
- **Grain that moves**, scaled by how hard the tube is working — a bright scene
  is clean and a black one boils, which is both true and the strongest single
  cue that you are looking at a sensor rather than through a window.
- **Bloom around highlights**, because the tube is overdriven there.
- **Luminance first, tint second.** Tinting a colour image green leaves a
  greenish colour picture, which reads as a filter over the lens. A monochrome
  image tinted green reads as a display with one phosphor, which is what it is.

It sits after the bloom and before the output pass, so the glass amplifies the
finished picture — the suns' glare and the ore glow included, which is what an
intensifier would actually be presented with and is why a lit vein blooms so
violently through it. The amount is eased both ways, so raising and lowering the
glass fades the tube rather than cutting it.

### What it does not do

Nothing, as a pick. Bare-hands rates, like the tricorder and for the same
reason: an instrument that also dug well would mean never holding anything else.

And raising it during a **take** does nothing to the picture. A scene owns the
camera outright, its field of view included, and a glass that kept squeezing it
would fight the keyframes for the one channel the director cares most about.

## Wildlife

Six animals on Cairn, spawning by biome around wherever you are — and eighteen
more spread across the other six bodies in the system. See
[Life on the other worlds](#life-on-the-other-worlds).

| | Temperament | Where | Drops |
|---|---|---|---|
| Chicken | skittish — bolts as you approach | Lumen Fields, Ashen Flats | poultry, feathers |
| Sheep | calm — grazes through anything | Lumen Fields, Cryo Shelf | wool, meat |
| Cow | calm | Lumen Fields, Ashen Flats | meat, hide |
| Horse | skittish, and faster than you | Ashen Flats, Lumen Fields | hide, meat |
| Wolf | hunter — packs, after dark | Cryo Shelf, Spire Ridge, Lumen Fields | fangs, hide |
| Bear | guarded — ignores you until you crowd it | Spire Ridge, Cryo Shelf | hide, meat, fang |

Everything that makes a cow a cow rather than a wolf is **one row of a table**:
size, speed, what frightens it, what it does when frightened, where it lives,
what it leaves behind. The state machine reads those numbers and contains no
per-species branches at all, which is what makes a seventh animal a data change
rather than an edit to the AI.

Temperament is four behaviours, not six:

- **calm** grazes through anything and runs only once actually hurt
- **skittish** bolts as soon as you are close, hurt or not
- **guarded** ignores you at distance and commits once you crowd it
- **hunter** closes on you unprompted — and only really after dark

### Sea turtles

Three of them, and they are one species at three ages rather than three
species: a **Reef Hatchling** (30cm), a **Tide Turtle** (a metre), and an
**Elder Shellback** (two and a half). Same body, same behaviour, three scales —
the shell darkens and the underside dulls with age, because a hatchling is
bright and an elder has spent decades in the light.

They are kept as separate *kinds* anyway, because everything in this file is
keyed by kind — the spec table, the caps, the spawner, the tricorder roster —
and three entries is far less machinery than a size field every one of those
would have to learn about.

| | Release with | Naturally |
|---|---|---|
| Reef Hatchling | Hatchling Clutch (8) | alongside a tide turtle, sometimes |
| Tide Turtle | Tide Turtle Call (4) | in ones and twos, in open water |
| Elder Shellback | Shellback Horn (1) | rare, and only in deep water |

**They row, they do not swim.** Every other swimmer here is a tapering tube that
beats a tail; a turtle is a flat disc with four flippers, the back pair lagging
the front so the stroke reads as a stroke rather than four paddles on one shaft.
That difference is the whole reason you can tell one from a fish at fifty
metres, and reusing the tube would have produced a green dolphin.
`tools/turtlecheck.ts` asserts the one measurement that proves it: a turtle is
**wider than it is long**, which no fish or cetacean here is.

They are the least urgent thing in the water. Neither of the existing behaviours
fitted — schooling is wrong for an animal that is not one of a hundred identical
bodies, and hunting is worse, since it would have them chasing fish they have no
interest in. They head for the group's goal slowly, hold off the bottom, drift up
and down the column as they go, and keep just enough distance from each other not
to overlap.

Being reptiles they breathe air, and hold a lungful far longer than a dolphin —
long enough that surfacing is an event you catch rather than a metronome.

One thing adding them nearly broke: the feeding code tested for `kind === 'fish'`
to decide what was a predator, which was true while the only non-fish *were*
predators. A turtle is neither, so it fell straight through into the hunting path
and began eating the school. The test is now stated positively — `isPredator` —
and the harness watches a school for five minutes with turtles in it to prove
the count does not drop.

### Swimming around what people build

Sealife was written for an ocean, where "the way ahead is blocked" is rare and a
flat seabed is the only obstacle worth avoiding. Player excavations are the
opposite — a crater blown into a shoreline and faced with glass leaves a
**dead-end pocket**, open to the sea on one face and solid on the other five —
and two things in the steering failed badly there. Both were invisible in open
water, which is why they survived until somebody built something.

**Goals were chosen without checking there was any water at the destination.**
A school inside a pocket drew a bearing at random, most of which pointed into
the mountain, and pressed that way for the full forty seconds of the goal
timeout while the wall avoidance shoved it back. The animals were not failing to
escape the corner; they were being told to swim into it. A destination is now
sampled until one lands in water, and a point a third of the way there is
checked too, so a goal on the far side of a headland does not count as reachable
just because the far side is sea.

**Avoidance probed one point straight ahead and always turned the same way** — a
fixed ninety degrees to port. That works against a flat wall and fails in a
corner, because the turn away from one pane points into the next. It now
measures the clearance along a fan of headings and commits to the roomiest one.
In open water this costs nothing extra: the fan is only built once the forward
probe has already found something.

Measured on `tools/tankcheck.ts`, which drops them in the back corner of a
pocket cut into the shore and waits ninety seconds, averaged over five trials:

| | escaped | median time | wedged |
|---|---|---|---|
| Fish, before | 62% | 35.0s | 3 |
| Fish, after | **100%** | **4.4s** | 0 |
| Dolphins, before | 100% | 33.9s | 0 |
| Dolphins, after | **100%** | **2.7s** | 0 |

Whales and turtles get out too, and take longer for the honest reason that they
are bigger and slower: a whale is three metres wide in a ten-metre hole and
turns at half a radian a second.

| | escaped | median time |
|---|---|---|
| Whale | 100% | 26.4s |
| Tide Turtle | 100% | 9.5s |
| Elder Shellback | 100% | 11.0s |

A dolphin also no longer breaches where there is no sky to breach into — the
leap is a real ballistic launch, and in a glassed-in tank it fired one straight
through the roof to land somewhere with no surface beneath it and never come
down. It checks for headroom first, and the arc collides with the world if it
meets something anyway.

### Committing to a reaction

A reaction lasts `persistence` seconds past the last thing that triggered it,
rather than only while the trigger holds. This is not flavour: an animal that
reacted only while you were inside its radius would stop dead the instant it
outran the boundary and trigger again as you caught up, stuttering at exactly
the radius where a fleeing animal spends all of its time. It gives up early
only if you get properly out of range — no point running from a memory.

### Bodies

Collision is the shared swept-AABB from `physics/aabb`, the same code the
player moves with. Two implementations would have drifted the moment either
was tuned, and a creature that walks through a wall the player cannot, or
sticks on a step the player clears, reads as a broken world rather than as a
different set of numbers.

Models are one parametric build — barrel, head, legs, tail — driven by the same
proportions the physics uses, so what you see is always the box you can hit.
Silhouette does the identifying: a chicken is small and upright on two legs, a
horse is tall and long-legged, a bear is wide and low-headed. That reads at
fifty blocks in a way colour never would. They render through the terrain
material, so a cow in a cave is lit by your headlamp like the floor it stands on.

An animal that cannot reach where it wants to go **hops**. Auto-step clears one
block, but a two-block wall or a corner does not move, and counting seconds of
no progress while trying to move is a cheap and honest stuck detector.

### Fighting, and being fought

A strike tests creatures before blocks and the nearer one wins — otherwise a
wolf standing against a cliff would be unhittable and you would mine the cliff.
The target label names whatever the same rule would hit, with its remaining
health once it is wounded.

Predators deal real damage, so the player now has **health** alongside stamina.
It regrows, but only after six seconds without a wound and only while you have
energy to spend on it, so backing off is a decision rather than a free reset.
Dying puts you back at the landing site, winded, **with your inventory** — a
bear should be something you learn from rather than something you reload from,
and there is no reloading here. The world is a database and it does not roll
back.

### What the drops are for

| Craft | From |
|---|---|
| Woolpack (block) | 3 wool + 2 feathers |
| Cured Ration | 2 raw meat + 1 sunfruit — five times what the raw cut is worth |
| Tanned Hide | 2 hide + 1 silica |
| **Bone Sabre** | 2 fangs + 1 tanned hide + 2 alloy plate |

The Bone Sabre is the point of the chain: a keen edge that needs **no power**
and no Pyron Core, so it is reachable long before the Plasma Blade. The wolves
that make a weapon worth carrying are the ones that supply it.

### Life on the other worlds

Three natives on each of the six bodies, and the same three roles every time:
**something that eats, something that hunts, and somebody who was already
there.**

That repetition is deliberate. Three encounters is enough for a place to have
an ecology you can read in ten minutes on the ground, and keeping the roles
constant across six worlds is what makes the *differences* between them
legible — you learn to ask "what hunts here" before you learn what the answer
looks like.

| World | Grazer | Threat | People |
|---|---|---|---|
| **Crust moon** — bare rock, cratered | Regolith Grazer, sifts dust through a plated skirt | **Crater Stalker** — eyeless, hunts the tremor of a footstep | Dustwalker, stands in the open watching you cross |
| **Ember moon** — rust and cinder | Cinder Grub, carries its heat in seams along the back | **Emberjaw** — runs in pairs, jaws lit from inside | Forgekin, squat, with a vent in the chest that breathes light |
| **Ice moon** — cryoice to the horizon | Rime Skitter (scatters of a dozen), Hollow Wader (stilt-legged, near transparent) | *Hoarkin, if you crowd it* | Hoarkin, tall and unhurried |
| **Crystal world** — spires over glowing ground | Prism Drifter, hangs a hand above the ground | *Shardback, if you get under its spires* | Lucent, lit from within and visible a long way off |
| **Gold world** — walkable aurelite seams | Gilt Browser, hide half mirror from licking metal | *Vein Digger, about whose seam it is* | Gildkin, who stop working the moment you are in sight of one |
| **Deepcrust world** — no daylight at all | Sable Drifter, sightless, enormous, lit along the flanks | **Umbral Lurker** — you will see the eyes, and that is the whole warning | Voidkin, upright, carrying nothing, and it does not stop coming |

Danger deepens the further out and the darker you go. The two near moons and
the deepcrust world have creatures that hunt you unprompted; the ice, crystal
and gold worlds only fight when crowded. What no world is allowed to be is
*entirely* safe — the ice moon briefly was, three creatures none of which could
do anything to you, and a place like that stops being watched about four
minutes after you land. `tools/xenocheck.ts` asserts it.

#### It is all still one table

Not one line of AI was written for any of this. A creature from another world
is the same row of the same table with two extra fields: **which bodies it
lives on**, and **what it will stand on**. Before those existed the only test
was the biome — and `biomeAt` answers everywhere, because it is pure noise and
has never heard of a recipe, which is precisely how a flock of sheep ended up
grazing an airless moon.

#### Three body plans, one builder

The models were the one place a second system looked tempting, and it would
have been the wrong call. What reads as alien is not a different kind of
construction; it is a body plan you do not expect from the same construction.
So the frame is a parameter:

- **beast** — the barrel-and-legs build every Cairn animal is, now with the
  option of six legs walking as two alternating tripods rather than diagonal
  pairs
- **upright** — the same barrel stood on end, with arms hung from the shoulders.
  They are pushed onto the end of the leg list on purpose, so the existing
  alternation puts each arm out of phase with the leg on its own side, which is
  what walking is
- **drifter** — no legs at all: a bell hanging a hand above the ground on a
  skirt of tendrils that travel a wave down the body and keep moving when it
  stops

Every humanoid wears a **crest**, and that is a gameplay decision rather than a
flourish. Two legs and a torso is a shape the player already owns — it is what
*they* are — so an upright alien with a plain head reads at distance as another
person standing there. The crest is the one line that breaks the resemblance
from behind.

**Light is the other silhouette.** Three of these worlds have next to no
daylight and the deepcrust world has none, so emissive trim is a signal rather
than decoration: a lit seam down a flank, or a pair of eyes crossing the dark,
is how far off you find out what is there. The Crater Stalker is the deliberate
inversion — it has the sockets and no light in them, because it hunts by tremor
and the blank face is the tell.

#### The people are not livestock

Every humanoid drops nothing, and that is a decision rather than an oversight.
The moment a Dustwalker pays out hide, a world with people on it becomes a
world with a harvest on it — and the walk across a dead moon toward something
standing still and watching you stops being the thing it is.

The animals do drop, and two of those drops are worth the flight home:
**chitin** binds into alloy plate the same way crust does, and **ichor** sealed
in blown silica makes an **Ichor Lamp** — cold light, brighter than anything
Cairn's own materials will make.

### Why animals are not saved

Terrain is a pure function of the seed and only *deviations* are stored. A
wandering creature is the opposite of a deviation — no stable position, no
player intent behind it — so the world repopulates around you and a herd left
behind is gone rather than frozen. Domesticated animals will be a different
thing entirely, because a penned cow **is** player intent, and that is exactly
where storing one starts to earn its keep.

## The drakes

There are two, and they are the same animal.

**Voidglow** is black plated scale shot through with purple, and he breathes
plasma. **Stormglass** is the identical creature cut from white crystal, and she
breathes the storm hammer's own lightning. Craft the **Drake Whistle** or the
**Storm Whistle** (both tier 3 and both among the most expensive recipes in the
game — hers costs a storm hammer, which is where her lightning comes from).
Right click the ground with either and something very large answers from a long
way off.

Everything below is true of both. That is not a coincidence, it is the design:
one class, one model builder, one flight model, run twice with a different
**skin** and a different **weapon**. Forking the class to make a second dragon
would have meant two of every bug. `tools/drakepair.ts` checks it stays that
way — that every one of the 125 parts is in the same place on both, that the
saddle and the muzzle line up exactly, and that the only things which differ are
the surface and the colour.

The white hide is a *second surface* rather than a paler vertex colour, because
scale and crystal are not the same material with different paint: scale is
plated, matte and eats light; crystal is faceted and catches it at the edges.
The flecks, the veins, the belly and the eyes are deliberately untouched — she
is the same creature.

### A note on the flare uniform

The display flare used to be one global shader uniform, and the comment on it
said in as many words that this was only legitimate because there was exactly
one drake in a world — that a second one would have to become an attribute or a
second material, and that it would be obvious, because they would flash in
unison. A second one arrived. Each drake now gets its own body material,
sharing every genuinely global uniform by reference (suns, moons, fog, clock)
and owning only the flare. Body materials are registered with the pass list too,
because fog density and lamp intensity are pushed by hand rather than
referenced, and a body that quietly stopped fogging with the world would be very
hard to notice.

He arrives out of the sky about ninety metres out, crosses to you, picks a
clear patch of ground within a dozen or so blocks of where you pointed, and
lands on it — flare, wings out, legs down. Then he folds up and **waits**, head
tracking you as you walk around him. Walk under his belly, look at the saddle,
and the MINE control becomes **MOUNT** (or press `U`).

**The whistle is never consumed.** Every other stocking item in the game is
spent to produce a thing in the world; this one is blown. There is exactly one
drake, he is the same drake every time, and blowing the whistle again while he
is already about simply calls him back to you from wherever he was. He also
comes to find you on his own if you get more than 150 blocks away, because a
flying mount that had to be fetched on foot would be worse than no mount.

### Flying him

Mounting is a committed takeoff: for the first second and a half he is climbing
and the controls do nothing, because a stick that was live from the instant you
sat down would let you fly nine metres of animal straight into the field he was
standing in.

After that the stick flies him, and it flies him like a stick — **inverted**.
Push away to put the nose down, pull back to climb, left and right to bank. He
is always moving forward; there is no throttle, only `Shift` for speed. Looking
is left completely free the whole time, so you can watch the ground go past, or
aim behind you, while he flies on.

He is **slow**, deliberately, and for two reasons that agree. The chunk pipeline
manages about twenty-five chunks a second, and the player's own sprint-flight at
34 blocks a second already outruns it — terrain lags and catches up when you slow
down. That is a fair trade for a free-fly you use to cross the map; it is a bad
one for a mount you are meant to *travel* on, where flying into unbuilt world is
the whole experience. Cruise sits under the ordinary flight speed and even the
throttle stays well below the sprint. The other reason is simply that he is nine
metres of animal with a fourteen-metre span, and a dragon that darts reads as a
dragonfly.

The MINE control becomes **LAND** while you are up there. It is a request to
*him*, not a dismount: he picks somewhere with room, glides down, flares, and
you slide off beside him once he is actually on the ground.

### Standing watch

Leave him on the ground for a minute and he puts himself back to work: he takes
off, flies a slow ring over you, and stays there. Anything that **commits to
you** — closes on you, or starts hitting you — gets a burst of plasma. He drops
to a tighter, lower ring around whatever it is while he works it over.

**The ring breathes.** A fixed circle at a fixed height is what gives a patrol
away as a script — after two laps you have seen everything it will ever do. So
it winds slowly outward and upward over four laps, from 22 blocks out and 18 up
to 62 and 56, then unwinds back in and down, and repeats. A full cycle is about
three minutes. The sweep is keyed to *laps* rather than to seconds, because the
radius sets the angular rate: on a clock, the wide laps would run through the
cycle as fast as the tight ones and the whole thing would visibly speed up as it
grew.

A threat is defined by what an animal is *doing*, not by what it is. Asking for
"hunters" would miss a bear you crowded, since a bear is `guarded` right up until
the moment it is mauling you, and would flag a wolf asleep behind a hill that has
not noticed anyone. `stalk` and `attack` are precisely the two states an animal
is in once it has committed to you, so he defends against threats rather than
against a list.

Two rules make him safe to keep overhead:

- **You cannot be hurt by his breath.** The splash damages animals and units and
  has no path to the player at all.
- **Shots he fires on watch do not cut terrain.** The rider's breath burns holes
  in the world — that is most of the appeal — but the one time he shoots without
  being asked is the one time he must not be allowed to redecorate. A pet that
  defends your base by demolishing it is a liability. The wolf still dies.

He only deals with things near *you*, not everything he can see from up there.
He is a bodyguard, not a hunting party — and a guard that opened up on every wolf
within sight of the ring would quietly clear the map of wildlife while you were
down a mine, with no way to stop it short of landing him.

### Two of them

With both drakes out, the watch **splits**: whichever goes up first takes the
sky, and the second looks up, finds it occupied, and stays down to patrol on
foot instead. There is no negotiation and no shared state — each one is handed a
flat snapshot of the other and decides for itself, which is enough to split a
pair every time and to re-split correctly on its own when you recall one.

The grounded one roams *loosely* around you rather than at heel: it picks spots
eleven to twenty-four blocks from wherever you are, walks to them, and picks
again. Because the goals are chosen around the **player** rather than around the
drake, the patrol follows you across the map with no following code at all —
walk half a mile and every goal it picks from then on is half a mile away too.

Both of them defend from the ground, and that includes while simply **waiting to
be mounted**. The minute before a drake goes on watch is exactly the minute you
are walking over to the saddle, which is exactly when the wolf that has been
following you arrives — and it used to sit and watch that happen, because by the
state machine it had not started its shift. It now fires from where it stands
and pointedly does *not* take off to do it: flying away in the seconds before
you reach the saddle would trade one problem for a worse one.

It deals with anything within forty-two blocks **from where it stands**: turns to
face it, roars, and fires. It does not charge — a charging dragon looks better
for about a second and then spends the fight standing on top of a wolf it cannot
depress its neck far enough to hit. Only a threat it cannot reach gets it
airborne, and then it hands straight off to the flying watch rather than growing
a second attack run of its own.

Both are climbable while prowling, and the crosshair recall works on either:
the flyer breaks off and lands, the walker simply turns and comes in.

**Holes.** A stride is limited to about a block and a half of rise *or drop* —
symmetric, and that symmetry is the whole thing. Only the rise was limited at
first, so a prowling drake would happily stroll down into a pit (the drop was a
step like any other) and then find every step back out was a climb it had
already refused. It sat there. A creature this size does not walk off a ledge it
cannot walk back up, and roam goals are now checked against the player's own
ground level so it is never *sent* into a ravine either.

And if it does end up boxed in anyway — mined out from under, or dropped
somewhere by a save — a run of refused steps puts it in the air on its own after
three seconds. That is exactly the workaround a player found by hand: mount it
and take off. It should not need a rider to do it.

### Saying hello

Landed near each other with nothing else to do, they notice — from seventy
blocks — walk together, and stand nose to nose for five seconds with their heads
bobbing. Then they **display**: up onto the hind legs, wings spread, heads to
the sky, and everything they have fired straight up while every lit surface on
the body burns hard. Then back down onto all fours. It will not happen again for
at least a minute.

The rear pivots about the **hind hip joint**, which is the only pivot that
leaves the back feet where they were — tipping about the body centre instead
drives the tail through the floor and lifts the whole animal off the ground. The
hind legs counter-rotate by exactly the angle the hips turned, so their feet stay
planted under joints that never move, and the front pair simply folds in as the
chest comes up. Measured in `tools/drakepose.ts`: the hind foot moves **0.00
blocks** between standing and fully reared, and he is 10.7 blocks tall up there.

The salute deliberately produces **no impact of any kind** — no crater, no
damage, nothing traced. It is a firework. Two dragons doing this every minute
beside your house would otherwise flatten it.

None of that is choreographed. Each one runs the same code independently: see
the other, walk at it, stop when close enough. Symmetry does the rest, and it is
stable because the moment either is within range it stops closing. Thirteen and
a half blocks looks far apart on paper and is not — the muzzle sits six and a
half blocks forward of the body centre, so that is exactly nose to nose.

A greeting outranks the watch timer and holds it back, because a drake that took
off mid-greeting would make the greeting look like an accident.

### Sound — currently off

They are **silent**, on purpose: `DRAKE_AUDIO` in `main.ts` is false, so no
audio context is created and nothing sounds. Proper effects are coming.

What is left running is everything either side of it. The animals still decide
when they *would* roar, croon or call — taking off on watch, rounding on a
threat, shouting across a field, heads together — and still report it as a
`calls` queue, which is still drained every frame. Wiring real effects up is
that one constant and a different `say`, rather than working out all over again
where in the behaviour a dragon ought to make a noise.

A placeholder synth sits behind it in `audio/drake-voice.ts`, unused. It also
carries the positional plumbing worth keeping: a listener that follows the
camera, and a panner per call with a distance model — so a drake calling from
the ridge behind you *is* behind you. That matters for these two, because most
of what they say to each other happens while you are busy, and a positional call
is the thing that makes you turn round and look.

`tools/drakepair2.ts` steps both animals in one field and checks the emergent
parts actually emerge: that the watch splits one and one, that they meet and
croon without walking into each other, that the ground patrol follows the player
across the map, and that a close threat is dealt with on foot while a distant one
gets it airborne.

To call one down, **put your crosshair on it once**. Not held, not a keypress —
you look at your dragon and he comes, because your hands are usually full when
you want him. He flies down, lands nearby, and the minute starts again, so the
saddle is live for a full sixty seconds before he goes back on watch.

### What he does while he waits

A landed animal that only ever tracks you is a security camera. The tell is not
that the head points at you — it mostly should — but that it points at you
*exactly* and never anywhere else, which nothing alive does.

So watching you is the default, and it gets interrupted. He looks off at
something for a few seconds, **yawns** (head back, jaw wide, and you find out he
has teeth and a tongue in there), **stretches** his folded wings partway open,
or briefly **flares** — his own light surging so the flecks in the hide come up
with the veins and the belly, so it reads as one creature lighting up rather
than three strips brightening.

Roughly three-quarters of his time is spent watching, and even then the head
drifts a few degrees around you on two slow unrelated rhythms. That drift is the
actual fix for the turret problem: the glances break the lock now and then, but
it is the drift that stops the other ninety per cent of the time looking
mechanical. He also tracks about twice as slowly on the ground as in the air —
aiming the breath wants an instant answer, an idling animal does not.

None of this means anything mechanically, which is the point. Behaviour that
exists only to be looked at is most of what separates a mount from a pet.

The flare is driven by a single global shader uniform. That is only legitimate
because there is exactly one drake in a world, so a global reaches precisely one
animal — the moment there are two it has to become an attribute, and it will be
obvious, because they will flash in unison.

### The breath

The variable button at the bottom of the cluster becomes **FIRE** while mounted
(right mouse on a keyboard). One control, two weapons, chosen by how long you
hold it:

- **Tap** — a burst of three heavy bolts. They travel, so they can be led onto
  something moving, and you can see where they are going.
- **Hold** — a continuous stream of thick blue plasma. Instant, and it stays on
  whatever you point it at.

Both burn holes in the world, and both are recorded and sent like any other
edit — a hole burned by a dragon is part of the world in exactly the way a
crater blown by a nuke is. Unlike a crater, they are written outright rather
than queued through the excavator: a stream biting eight times a second would
queue blasts faster than one-ring-per-tick can retire them, so holes would go on
opening long after you stopped firing.

### Why he looks like that

Black hide flecked with purple that glisters as it turns, neon veins branching
across the undersides of the wings, a belly lit from inside, and eyes that pulse
and blink. None of that is geometry — it is three new entries in the shader's
vocabulary of surfaces (`DrakeHide`, `DrakeVein`, `DrakeGlow`), so a flat slab
under a wing is a membrane rather than a plank.

They are in the terrain shader rather than in a material of their own for the
same reason every other body here is: he has to take the three suns, the moons
and your headlamp exactly like the ground he lands on. What is new is that these
three also return a *colour* that is added after the lighting sum, and pulse it
off one shared clock — because the one thing a lit vein must never do is dim at
dusk, and because veins, belly and eyes brightening out of step would read as
three lamps bolted to a lizard rather than as one radioactive animal.

## Death, and what is under the Realm

Dying used to be a respawn: your goods hit the floor and you stood up somewhere
else. That is a timer with no place attached, and a timer is the one part of a
game nobody remembers. Dying now takes you **somewhere**, and it costs almost
nothing to build, because a body was already a first-class thing here — its own
seed, its own recipe, its own block record, its own machine state. Hell is a
world recipe.

### The eleven seconds

Death is a sequence, not a cut. The camera pulls out of your head — borrowing
the rig that already exists for riding a drake, rather than growing a second
camera — and your body falls while the dark closes in from the edges of the
screen over eleven seconds.

**The length is load-bearing and was not chosen for drama.** Everything you were
carrying has to be written to the database before the world changes, because
`arriveAt` throws away every non-block entity and reloads whatever was last
saved for the world you are going to. Dropped items are saved on a ten-second
tick. Dying changed world in under three. So the heap went into a table that had
never been written and came back as the state from before you died — the exact
symptom reported from play: *"I went to the spot where I fell marked on the
tricorder and my stuff was not there."*

The descent now **waits on the write**, not on a fixed delay. A fixed delay is a
guess about somebody else's connection, and the failure it guesses wrong about is
losing everything the player was carrying. The write takes a fraction of a
second, so on any ordinary connection the sequence is already long enough before
it is asked to be.

Whatever was hunting you is cleared at the *start* of the sequence rather than
the end. The pack that killed you used to stand over the body for the whole
eleven seconds.

### The death loop

Worth recording because the cause was nowhere near the symptom. A player
reported being stuck dying over and over and never reaching the underworld at
all. `hurt` refuses to fire twice — it returns false once health is at zero — so
a body should stay down until `revive` picks it up.

But **regeneration never asked whether it was alive.** A corpse healed a point,
became killable again, and the wolf standing over it killed it a second time.
With an eleven-second sequence that is a loop with no exit: each death restarts
the sequence and lengthens the stay, and the only thing that ever ends it is the
fifteen-minute ceiling. One line in `loadout.ts` — *the dead do not heal.*

### Three floors

| | Body | What holds it |
|---|---|---|
| **The Underworld** | `underworld` | Wisps, Wailers, Cinderwraiths, a Hollow King |
| **The Second Deep** | `underworld-2` | All of that, and dragon demons |
| **The Pit** | `underworld-3` | All of that, more of them, and the Great Dragon |

**Die in the Realm and you go to the first floor. Die on the first floor and you
go to the second. Die on the second and you go to the Pit.** There is nothing
under the Pit — dying there restarts the stay where you stand, because a hell you
can fall out of the bottom of is not one, and because dying your way *out* of the
bottom is the one outcome that would break the whole design.

**Serve the clock on any floor and you come back to the Realm**, beside your orb
craft — near it and never in it, since `boarded` is derived from distance and a
body appearing inside the boarding radius reads as somebody who has just walked
in. Waking there is `resurrect`, and it is the only thing in the game that calls
`arriveAt(HOME_BODY)`. Going deeper is what failing costs; it is not a trap.

### You keep what you gathered

Dying in the Realm strips you: the heap lies where you fell and a pin marks it.
**Dying down there does not**, and the asymmetry is the design. Everything you
are holding on the second floor is something you found on the first, so taking it
would mean the seven minutes you just spent looking for a storm hammer bought
nothing at all. The descent is the penalty; it does not need a second one
stapled to it. It is also the only reason standing in front of the Great Dragon
is a fight rather than a formality — you arrive with two floors of scavenging.

### How long you stay, and why it is bounded

One game day: `DAY_LENGTH` is 420 seconds, so seven minutes of real time. Long
enough that dying is worth avoiding, short enough that it is not a punishment for
playing. Each recent death adds two more minutes, up to a ceiling of fifteen,
and deaths are forgotten after an hour.

**The ceiling is a constitutional number, not a round one.** A player dying
repeatedly is stuck, out of their depth, or being hunted — the three states in
which the game has least business making things harder. And now that Members can
strike each other, an unbounded escalation would hand one Member the power to
grow another's stay without limit: a penalty imposed with no hearing and no
judge. The Realm's charter forbids exactly that shape of thing — the Court may
confine a Member for at most an hour, only under a schedule the Assembly passed,
only after a hearing. So this stops well short of that hour. **Nothing that
happens without a judge should outlast what happens with one.**

The stay is a wall-clock moment rather than a countdown, so logging out does not
stop it and logging back in does not restart it. That is the one thing a timer
like this has to get right, because the alternative is that quitting is the
fastest way out. It does **not** lengthen with depth: going deeper is already the
penalty for dying down there, and stacking a longer clock on top would make the
third floor both the hardest place to survive and the longest to wait out.

### The vault overhead

Not a sky. A plasma cloud with lightning inside it, mixing between two colours
chosen by **where you are standing** — five regions, fourteen hundred blocks
across, hashed from the cell so which vault is where is fixed for the world
rather than rolled per session:

**the Ember Vault** · **the Bruise** · **the Green Deep** · **the Cold Vault** ·
**the Ashen Reach**

Noise alone would have given the vault structure and no *place* — it looks the
same everywhere, so walking a thousand blocks changes the pattern and never the
character. A region you can recognise from the colour overhead and walk back to
is a country; one you cross in twenty seconds is a stripe.

Strikes come on their own clock rather than the weather's, with the interval
redrawn after every one, because a storm that flashes on a beat reads as a lamp
with a timer. Roughly one flash in three comes out of the cloud and reaches the
ground in the vault's own colour — a cloud that only ever lights itself is
scenery, and a bolt that lands is the only thing in a sky with no horizon that
tells you how far away it is.

### The tools on the ground

You arrive from the Realm carrying nothing, so the seven minutes are either seven
minutes of standing still or seven minutes of looking for something to hold.
Fourteen pieces lie scattered within a couple of hundred blocks of wherever you
wake.

**Seeded from where they lie, not rolled per visit.** The world is fixed, so
these are too — the second time you die you know there is a lance in the ravine
east of where you woke, and going for it is a plan rather than a wander. A tool
handed to you on arrival is a loadout; a tool two hundred blocks away behind a
lava channel with a Wailer standing near it is a decision.

Two bugs worth recording, both found by playing:

- **Nothing was there at all.** The first version scattered on arrival, in the
  same breath as the world change — at which point not one chunk had generated,
  every ground query answered null, and every single tool was skipped. Nothing
  failed and nothing was logged. The intention is now held and spent on the first
  frame the ground is actually known.
- **It was always the same five tools.** The scatter took `h % kinds` off a
  linear-congruential step, and LCG low bits cycle badly. With thirteen tools it
  dealt the same five in every field, forever. It is now a mixed hash *and*
  dealt from a shuffled deck rather than rolled independently — fourteen places,
  thirteen tools, so every one of them is on the ground within reach of where
  somebody wakes. Rolling independently gave any particular tool about a one in
  three chance of being absent, which for the storm hammer means one death in
  three where the thing you were hunting was never there to find.

### Beacons

Fourteen tools over a quarter-kilometre of black rock lit only by lava were there
and invisible, which is the same as not being there. Each lies under a column of
light that goes behind a ridge and comes back as you crest one — **seen** rather
than read off a list, which is the difference between finding something and being
told where it is.

They **fade to nothing over the last few blocks.** The first version was reported
straight back: *"the beacons are very bright so that when I'm standing next to it
I can't even see the item."* A beacon is for finding something; once you are
standing over it the job is done, and a column of additive light centred on the
thing is the one object guaranteed to hide it. Each column carries its own
material so it fades on its own distance rather than the brightest one in view.

Only down here, and only for what is lying on the ground. The Realm's floor is
full of things people put down on purpose, and lighting all of them would turn a
workshop into an airfield.

### The dragons

Two flying things, built from opposite ends on purpose.

**The dragon demons** — second floor and below — are the cinderwyrm body from
`BirdModel` in a new skin. There are half a dozen in the air at once, they have
to be cheap, and what they communicate is not personality but *pressure*:
something is up there, it has seen you, and it is coming round again. They fly
**passes** rather than hovering — aiming at a point past you and slightly to one
side, so they run through and have to come back. A flying thing that parks over
your head is a turret.

Each holds a patch of sky and will not follow you out of it. The species already
down here are all `guarded` for a reason set out at length in `species.ts`: the
underworld is a place you wait out, and a thing that hunts you across a world you
cannot leave is a punishment stacked on a punishment.

**The Great Dragon** is the drake. Not a copy — a third `DrakeVariant` beside
`VOIDGLOW` and `STORMGLASS`, so the arrival, the flight model, the banking, the
head tracking, the jaw, the rearing and the breath are the same code running a
third time. He is full drake size: nine metres, and you can walk under his belly.
The comment on that interface says forking the class to make a second one would
have meant two of every bug; making the hostile one a fork would have meant it
again, with the bugs only ever appearing on the floor of hell.

`patrol` already circles a point and burns whatever is handed to it as a threat.
**He is handed you.** Your drake circles you and burns what commits to you; this
one circles you and burns *you*, and it is deliberately the same ring — the
player has watched it from the other side.

Three things the drake genuinely lacked and now has:

- **Health.** Every drake until now arrived because you blew a whistle and none
  of them had health; nothing in the game was ever pointed at one. `wild` is an
  optional field on the variant, and `underworldcheck` asserts your two never get
  it. The cost of being wrong is somebody killing their own drake with a hammer
  and not getting it back.
- **Damage to a person.** Drake impacts only ever reached wildlife. His bolt is
  95 against your 100 health and they come two to a volley, so unscaled the first
  thing that ever happened in this fight would be dying to something you had not
  yet seen. Scaled rather than re-tuned, because the numbers are right for what
  they were built for and your own drakes still fight with them.
- **Fire.** The breath colour was a constant in the renderer, on the reasonable
  grounds that everything which breathed was a drake you owned and both of them
  breathe blue. It is now a property of the variant.

He **falls** when killed — wing-over, spiral, three and a half seconds, and the
fire goes out on the way down. Nine metres of animal blinking out of existence is
the cheapest possible way to make the largest fight in the game feel like a
counter reaching zero.

Killing him is permanent, saved the instant it happens rather than on the next
ten-second tick — it is the one fact in the game that can only be earned once,
and the ten seconds after it are the ten seconds you are most likely to be killed
by everything still in the air. Afterwards **the lesser dragons keep ninety
blocks off you, forever.** They come back on later visits; he does not. A feat
you have to repeat every time you visit is not a feat.

### Two skins in the shader

`EmberHide` and `WyrmScale`, beside the drake's three. There is no vertex colour,
however hot, that glows — emissive alone gets you a flat card. What you want is
stone-cooling light: dark plate with fire showing through the cracks, which is a
pattern and therefore belongs in the shader.

Two rather than one because they are not the same creature at two sizes. **The
demons are burning through** — thin crust over something molten, cellular, with
the light in the gaps and heat that crawls fast and unevenly like a fire finding
a way out. **The Great Dragon is banded** — whole plates, fire arranged on him in
slow travelling bands rather than escaping. One looks like it is failing to
contain something; the other looks like it decided how it would burn. A creature
you are meant to be afraid of has to look designed.

Each animal gets its own body material, because the flare that gathers before a
breath is a uniform — six demons sharing one would gather their fire in unison,
which is the single most obvious way to tell a player they are looking at one
thing drawn six times. That heat gathering about a second before the bolt leaves
is the **only warning** the player gets, and it is the whole reason these are
worth a custom surface at all.

### What checks it

`npx tsx tools/underworldcheck.ts` covers the parts that fail silently:

- **The stay is bounded, forgets, and cannot be inflicted** — including that it
  stays under the Court's own hour.
- **The chain of floors, in both directions.** A player can be sent down; if the
  chain is wrong the failure is the worst this game has — somebody in a world
  with no exit, because the exit is a timer running somewhere they can no longer
  be. It asserts that the Realm's death goes to the first floor, that each floor
  knows the one under it, and that the Pit returns *itself* rather than null,
  since a null would fall through to "not in the underworld at all" and send
  somebody who died on the bottom floor back to the first — which reads as being
  rewarded for dying.
- **Every floor is a body the flight system will accept.** `Flight.load` refuses
  a body id that is not in the orb table and silently falls back to home, so a
  floor missing from `heavens.ts` would descend correctly, save correctly, and
  put the player on Cairn the moment they reloaded mid-sentence with the clock
  still running.
- **Ground to stand on, per floor.** Terrain is generated *around* sea level, so
  moving the sea moves the ground with it and the flooded fraction never changes;
  `seaDrop` is the knob that lets lava reach only the low ground. The floors
  measure 44%, 46% and 49% molten — a deliberate progression, and the Pit is half
  a point from the check refusing it.

That check earned its keep immediately. The first draft of the Pit had
**cratering at 0.78, which cut clean through to nothing** — five columns in a
nine-chunk sample with no floor at any height — and came out 53% molten, the
lake-with-islands failure the check was written about. Both were caught before
anybody stood on it.

`tools/xenocheck.ts` caught the other one. The **Hollow King** is listed on the
underworld floors and was declared able to stand on Onyx and Deepcrust but not
Pitch — and at 0.86 across and 2.7 standing he is the largest thing that walks
down there, so he is refused for want of room far more often than anything else.
With one underworld that read as rarity. With three it read as a coin toss: he
appeared on two floors and not the first, and on different ones each run.

Which exposed a second problem: **the check itself was flaky.** Its own comment
says *"'most runs' in a check is worse than useless — it teaches you to re-run
until it passes"* — written about the length of the sample, and true with more
force of the seed. The spawner rolls through `Math.random`, so the check was
reproducible in its terrain and random in its answer. It now runs the whole sweep
on one seeded stream, restored on exit. A pass is a fact rather than a good
afternoon, and a failure is reproducible, which is the difference between a bug
you can fix and a bug you can only argue about.

## ARC, the android

Craft an **Android Core** (tier 4: an aurelite matrix, a void lens, two field
coils, four alloy plates) and place it on the ground to stand ARC up. It walks
with you, and you can talk to it.

### The split

Three separate things, deliberately not one:

| Piece | Lives in | Knows about |
| --- | --- | --- |
| `entity/android.ts` | the client | where it stands, whether it is following |
| `net/android-chat.ts` → `/api/stonecraft/android` | the server | what to say |
| `net/android-voice.ts` → `/api/stonecraft/android/voice` | ElevenLabs | how it sounds |

The body keeps working when the network does not. Lose the LLM and ARC still
follows you around, still climbs ledges, still gets stopped by walls — it just
has nothing to say. Lose ElevenLabs and it answers in text. Neither failure
takes anything else down with it, which is the whole reason they are three
files instead of one.

### An agent, not a chat box

The reply route is `runChatAgent` with a `set_mode` tool, so *"wait here"* is
carried out rather than agreed to. The tool records an intention and the client
applies it — the server has no way to move anything itself, and giving it one
would mean a second authority over the world alongside the client that owns
every other entity.

The conversation is kept on the client and sent whole with each request, along
with a description of what is around you. The server holds nothing between
calls. That means ARC's sense of place is always current — it is told every
time, so it cannot describe the biome you left ten minutes ago — and a restart
loses no thread.

### Talking, out loud

`G` — or **TALK** on a phone — opens a chat window. **VOICE** turns the
microphone on, and once you do it is remembered.

That default is a reversal. The original reasoning was that the button says TALK
and a companion you talk to is the whole idea — true, and it ignored what opening
a microphone actually costs: a permission prompt, a speech service that may be
out of credit, and a recording that starts before you have decided you wanted
one. Voice is the better experience *and* the one with more ways to fail, and a
default should be the thing that works everywhere. Typing needs nothing and
cannot fail.

Off is a real mode rather than an absence of one: the microphone never opens,
replies are never spoken, and the panel behaves like a chat window. It also
switches itself off after two consecutive failures — an exhausted speech quota
answers every line the same way, so without that the loop keeps re-opening the
microphone and posting the same toast over the field you are typing into.

With voice on: speak; stop speaking; ARC answers; it is listening again. One
press at the start, and then a conversation. Pressing VOICE again, or closing the
panel, ends the exchange and lets go of the microphone.

The end of a turn is found by listening for the pause rather than by waiting to
be told. Pressing something to start talking and pressing it again to stop is
not a conversation, it is dictation with extra steps.

An analyser samples the level every 50ms. The first 300ms measure the room, and
everything after is judged against *that* rather than against a fixed number —
a quiet study and a laptop fan two feet from the mic differ by more than any
constant survives. Speech is 2.2× the floor (and never less than a hard
minimum, so a silent room cannot promote its own hiss). A 1.1s pause after
speech ends the turn; a room that never speaks at all is given six seconds and
then dropped. Two empty turns in a row and it stops listening — otherwise an
open panel in a quiet room reopens the microphone forever.

The button still works by hand: it stops and sends immediately if you would
rather not wait for the pause, and starts a fresh turn if listening has ended.
Typing cancels the open recording rather than sending it — two questions out of
one turn is worse than losing a mumble.

The button's ring is driven by the measured level. Without it, a player who is
not being picked up at all — muted hardware, wrong input device — has no way to
tell that from ARC having nothing to say.

Transcription is `/api/stonecraft/android/listen` → ElevenLabs Scribe, not the
browser's own `SpeechRecognition`. That API is free, but it exists in one
browser family, quietly ships audio to a third party the player never agreed
to, and returns nothing on most of the mobile browsers actually holding a
microphone. One round trip buys the same behaviour everywhere.

What comes back is *shown as your line first*, then answered. Being misheard
then looks like being misheard, rather than like ARC losing its mind.

The stream is opened once and kept between utterances: asking again costs a
beat everywhere and re-flashes the recording indicator on some phones, which
reads as though something is listening in between.

### What it remembers

The conversation lives on the server, keyed to the member — `StoneAndroidMemory`
— not in the tab. It used to be the other way around, which made a reload a
lobotomy and made the transcript forgeable besides.

Memory is deliberately two things:

- **`turns`** — the recent thread, verbatim. What makes a reply coherent:
  pronouns, "that one", "like I said".
- **`summary`** — everything older, folded down to prose. What makes the
  companion continuous: come back in a month and it still knows you dig for
  aurelite and that the wolves got your first base.

Folding is done by the model, into second-person notes ARC keeps about you.
Any rule *we* wrote for what to keep — first line, longest line — would keep
the wrong things. It runs in batches once the thread passes twenty turns, and
is launched without being awaited: the reply goes out first and the
housekeeping happens behind it, because a second of silence is the one thing a
conversation cannot spend.

Where it is standing is *not* remembered, and that is the same distinction:
position is a fact about right now and belongs to the client, which sends it
with every request. What you told it is a fact about you and has to outlive the
tab.

**Forget** in the panel wipes the row. It goes to the server, because a button
that cleared only the transcript would leave a companion that has plainly not
forgotten anything.

### Putting it to work

Six modes, chosen from the panel or by asking. Two are about where it stands —
**follow**, **stay** — and four are jobs, each a small state machine in
`entity/android-jobs.ts`:

| Mode | What it does |
|---|---|
| **mine** | Finds the nearest ore within 14 blocks, walks to it, cuts through whatever is in the way, and puts the drops in your bag |
| **build** | Works a plan cell by cell, bottom-up, paying for every block out of the shared bag |
| **spar** | A duel: closes, strikes on the tool's own cooldown, gives ground when hit |
| **farm** | Tills the ground around it and sows whatever produce you are carrying |

The jobs live outside `android.ts` on purpose. The body is about collision and
gait; a job is about blocks, drops and damage. A job sets a **goal** and the
body walks to it — so mining, building, sparring and farming all inherit the
same ledge climbing, the same doors and the same collision, and not one of them
contains a step of movement code.

Everything a job may do to the world goes through one `JobContext`: take from
the bag, give to it, edit a cell, hit the player. Nothing reaches for the
inventory, the claims map or the renderer directly, which is what lets all four
be tested against a plain object with no world at all.

ARC carries nothing of its own. The tool in its hand is drawn from what *you*
own — the lance to mine, the blade to spar, the tiller to farm — which is also
why it cannot hold something you have not crafted.

### Flying, but only to build

Anything more than two courses above the ground it started on is placed from
the air. It was the obvious failure the first time it was asked for a tower:
the floor and two courses went up, and then it stood at the base with the rest
of the plan out of reach.

The alternatives are worse. A builder that raises its own scaffold spends most
of the job on the scaffold, and one that places blocks it cannot reach is
placing them through walls.

Hovering replaces gravity outright rather than fighting it with thrust — a
companion that bobs while it works reads as broken, and there is nothing to
simulate lift *for* on a machine that plainly has none. The reach test goes
three-dimensional while it is up there, because "close enough" measured flat
would let it place a roof from underneath the building. The walk cycle stops
and the legs tuck: nothing sells "not touching the ground" like a figure that
has stopped pacing in mid-air.

It only ever hovers for cells that need it, so a floor is still laid on foot,
and it sets down the moment the job ends — otherwise a build that finished
twelve blocks up would leave an android hanging there indefinitely.

### What it will not do

It will not break bedrock, and it will not touch a plasma door that is not
yours: `mayEdit` is the claims map, so ARC works within exactly what you may
touch. It will not build over what is already standing — cells that are solid
are skipped, which is what lets a shelter sit on a slope rather than carve a
cube out of one. And it will not stray more than 34 blocks from you to do any
of it.

Sparring has two rules that make it sparring rather than a fight: it never
takes you below a quarter health, and it yields at low health instead of
continuing until something dies. Your blade can find it *only* while a bout is
running — an android you can cut down by accident while clearing a wall behind
it is not a companion.

### Structures

`game/blueprints.ts` is a table of shapes as functions from a size to a list of
cells: platform, wall, pillar, shelter, tower, stairs, bridge, beacon post. A
blueprint says what shape, never where — siting it, finding the ground and
deciding what is already there all happen against the real world afterwards.
Keeping the shape pure is what lets a hut be tested without a world, and what
lets the same hut be built on a hillside without the blueprint knowing hills
exist.

Cells come out bottom-up. A builder that walks to each cell and places a roof
before its walls is placing it from underneath, which the physics allows and
which looks like magic rather than like building.

The ground is taken as the *lowest* surface under the whole footprint, so a
structure on a slope digs into the hill rather than floating off it. The cells
that end up inside rock are the ones the builder skips, which is the right way
round.

### What it is allowed to do

`game/arc-powers.ts` is a capability manifest, and it exists because ARC's
limits used to be a coincidence. It happened to be given two tools, and `mayEdit`
happened to refuse other people's doors — which is not a security model. Add a
third tool six months later and a personal assistant quietly gains the ability to
act on the *Realm* rather than on the world.

The Realm solved this once already, for a harder case: an officer's tools are
**generated** from the constitutional powers they hold, so a power withheld is a
function that does not exist. ARC gets the same treatment. Eleven capabilities
granted, nine explicitly withheld — vote, petition, file a cause, answer a
summons, judge, enact, warrant, mint, bar — each refusal carrying its reason.

**The mechanism is derivation, not instruction.** The client sends what it is
prepared to carry out and the server builds the model's tool list from that, so a
withheld capability is not a rule the model is asked to respect. `set_mode` was
five powers wearing one name — walking with you and sparring are not the same
permission — so the *enum itself* is narrowed to what is granted, and a withheld
mode is not a request the model can phrase.

The server holds a ceiling the client's list can only narrow, never widen. Today
the two sets coincide and it changes no behaviour, which is exactly when it is
worth having: a request is bytes, and bytes can say anything.

`world.roam` is the subtle one. It is permission to *decide*, not a bundle of the
others — every choice free rein makes is an ordinary mode checked on its own, so
an ARC whose mining is withheld never has mining on the list to choose from.
Autonomy is not an escape hatch from the manifest.

### Plan, execute, verify

`placed` was a tally of calls the builder made. It would have read the same if
every placement had been refused, if the plan had been laid through a cliff, or
if something had come along behind and mined half of it out.

So the finished plan is read back out of the world:

```
Workshop complete. 412 of 412 verified.
Workshop: 388 of 412 verified — 20 not placed, 4 occupied by something else.
```

Three outcomes kept apart, because they mean different things: done, a shopping
list, or **somebody else has been here.** The shortfall keeps its coordinates, so
`finish_build` can be pointed at it once whatever was in the way has gone — and a
repair reports against the *structure*, not the repair. A repair plan is only the
missing cells, so left alone it would verify four of four and announce the
workshop finished: true about the work it did and a lie about the thing you asked
for.

Writing the check for this found the case that mattered most: **running out of
material ended the job with no survey at all.** Coming up short is the ordinary
way a build ends incomplete, and it was the one ending that produced no numbers
and nothing to go back to.

### Designing, rather than choosing

The eight blueprints are functions from one number to a shape, so everything ARC
built came out of a catalogue — every tower it raised was the same tower at a
different scale. Asked for anything not on the list it picked the nearest and
built that.

The builder was never the limit; it takes an arbitrary list of cells and always
has. What was missing was a way to *say* a shape nobody had named.

`game/design.ts` is that vocabulary: `box`, `room`, `slab`, `wall`, `post`,
`ring`, `roof`, and `void` for cutting doorways and windows. Letting the model
emit cells directly is wrong twice over — a hall is four hundred coordinates,
which is an enormous thing to ask it to get right, and every one is an
opportunity for a hole in a wall. Parts are the vocabulary a person designs in,
and each is correct by construction.

Cells are keyed by position, so later parts win. That is what makes `void` work,
and it stops overlapping parts placing anything twice. Twelve hundred cells is
the ceiling, and the *cost* is reported rather than the cap merely enforced: a
three-minute build is a legitimate thing to ask for and a miserable thing to get
by accident.

### Jobs, not orders

"Build me a row of houses" had no answer, because the answer is six orders — and
the only thing that could hold six orders in mind was the player.

`plan_work` lays out a job of up to twelve steps. Every step is a verb ARC could
be told on its own, which is deliberate: a goal is a way of *ordering* work
rather than a second way of doing it, so every fix to a verb is a fix everywhere
it is used.

The anchor matters more than it sounds. Siting is normally "where the player is
looking", which is right for one building and useless for six — by the time the
second is placed you have wandered off. A goal fixes its spot once and every step
places itself relative to it, so a street stays a street.

A step it does not understand is **dropped, not guessed at**, and a plan with
nothing usable left is refused. A goal that half-reads would run the steps it
understood and report the job done, which from outside is an android that built
three of your five houses. A refused step stops the job and says where.

### Free rein

A seventh mode, and a *chooser* rather than a seventh job. ARC already knows how
to mine, farm and wander; what was missing was something to pick between them and
the patience to stay with a choice.

Two rules make it read as a mind. **Never the same thing twice running** —
whatever is worth doing is usually still worth doing when the timer runs out, so a
naive chooser settles and spends the afternoon in one hole. And **it sticks**:
mining holds 45 seconds, farming 35, looking around 20. Reconsidering every frame
gives something with four intentions a second that completes none of them.

There is always one pursuit available, because an android with nothing to dig and
nothing to sow should still look like it is doing something.

### The hands

Tool choice was three hard-coded lists naming four tools between them, so a Storm
Hammer in the bag was invisible no matter how much better it was. `ToolDef`
already carries what one strike does, how often it lands and how it fares on
dense ground — so the choice is computed from the tools themselves, and adding a
tool to the game adds it to ARC.

Two narrowings sit on top, and both are statements the numbers cannot make. A
duel is fought with blades: the hammer lands fourteen where a blade lands a fifth
of one, and a duel settled by one swing is not a duel. And **digging is never done
with the hammer** — against dense ground it measures four times the rapier, so
every formula picks it, and every formula is wrong. It is a novelty weapon whose
real function is a fourteen-bolt barrage; the per-block damage that scores so well
is the residue of using it as a chisel. Purpose is not a quantity, so it is
written down rather than reverse-engineered into a weighting.

The launcher is excluded outright. A companion that decides on its own to fire a
nuclear device near you is what the manifest exists to prevent, and "it would be
very effective at clearing ore" is not an argument in its favour.

ARC carries the **real tool model** now, not a recoloured glowing bar — same
geometry your own first-person view uses, wearing your hilt. The bar survives for
the plasma blade alone, whose edge is projected rather than modelled.

Three arm-geometry bugs were found by measuring rather than reasoning, after two
wrong guesses: the tool pointed backward, the hammer's handle runs along **Y**
where every other tool runs along Z, and an aimed arm eased from a joint the walk
cycle zeroed every frame — so it sat perfectly steady and seventy degrees off the
block. `tools/handcheck.ts` builds the arm headlessly and reads off where things
actually point.

### Making and placing

`craft` and `place`, and `equip` to hold a named tool. You name things in
ordinary words and the client resolves them, because the model has no item
catalogue — that lives with the world. Matching is on *words*, not substrings:
"plasma saber" and "Plasma Blade" share no substring, and ARC once answered "I do
not know of a plasma saber" while holding one.

Placing runs as a **one-cell build job**. Not a shortcut — it is the same act,
and walking there, waiting for reach, lifting over obstructions, verifying and
recording it are all things the builder already does correctly.

A named tool **outlives the mode**. "Mine this with the flux lance" is one
sentence with two instructions, and the mode change ran second — so ARC took the
lance, then re-scored the tools and put it away before the first block.

### Saying only what happened

The reply is written by the model *before* the world is consulted, and the tool
returned `ok` the moment the arguments parsed. So when the bag was empty, or the
shape had no blueprint, the refusal went to a toast and ARC cheerfully said the
building was up.

Both halves are fixed. The tool returns "ordered" rather than "done", and the
client speaks the **refusal instead of the reply** — not after it. The model's
sentence is not incomplete, it is false, and reading it out with a correction
underneath is worse: the first thing said is what is believed.

### What it remembers building

`game/arc-works.ts`. ARC could verify a shelter block by block and have no idea an
hour later that it existed, let alone that it raised it — walking back to its own
work looked exactly like walking up to a hillside.

Kept as an extent rather than four hundred cells: what is asked of it is "did you
build that?" and "what have you put up around here?", and both are answered by a
box and a name. Keyed by world, or it would recognise a hut on an airless moon
because it built one on Cairn. Overlapping records of the same thing are merged,
so finishing a hall does not shrink it to the corner that was repaired.

### What it can see

Asking it to build means it needs to know whether there is anywhere to build.
The context sent with each question describes the spot you are looking at in
the terms the decision needs — "flat ground about 5 blocks away, Xenoturf
underfoot, 1 block of relief across 7" — rather than as a heightmap it would
have to interpret. It is also told the three biggest stacks you carry, so it
knows what a wall would be made of, and can say the bag is empty instead of
agreeing to build from nothing.

### The face

The mouth is driven by an `AnalyserNode` on the audio that is playing, not by a
timer running alongside it. It is the difference between a mouth that moves
*with* the words and one that merely moves while they play: it closes between
sentences, catches on hard consonants, and stops exactly when the audio does,
without anything having to be told where the words are.

The lit parts — eyes, mouth bar, core, seams — are unlit additive materials
rather than the terrain shader the chassis uses, so they read as *emitted*
light rather than as a pale surface. That is the difference between something
that is lit and something that is on.

### Finding it again

SCAN mode is the finder. With ARC standing somewhere, the ambient readout takes
his name, the needle points at him, and the first line says how far above or
below he is. No range limit — unlike PROSPECT, which is bounded by how far the
sensor can hear through rock, this is arithmetic on a position already known,
and the entire point of it is the times he is *not* in sight.

Height is given its own line because the needle cannot say it, and "directly
below you" is the answer to most of the times he cannot be found. Pointing at
something and clicking still wins: SCAN is an analyser first, and the finder is
what it says when it has not been asked anything.

### Walking up to it

Approaching within 4.5 blocks makes it greet you, once. The greeting is armed
by leaving (beyond 9 blocks) and spent by arriving, so standing next to it does
not produce a greeting every frame and shuffling across a single threshold does
not either — which is why arming and firing use different distances.

The greeting speaks and notifies, but deliberately does **not** open the
conversation panel. Opening it would take the keyboard, and so the ability to
walk, every time you passed the thing; that turns a companion into a hazard.
Answering is left as your move — `G` on a keyboard, **TALK** on a phone.

It walks through your plasma doors and no one else's — the same predicate the
player's own body uses. A dog goes through the gate you opened, and a companion
that has to be let in and out of your house is one that gets left outside it.
Animals are still stopped, which is what the door was for.

Past 60 blocks in follow mode it stops walking and simply arrives. Fly a few
hundred blocks and a walking companion is gone for good, which is far stranger
in play than an android that catches up. That distance is measured in three
dimensions, unlike the *follow* distance: following is a matter of walking,
which happens on the ground, but an android sealed a hundred blocks straight
down is as lost as one a hundred blocks north — and judged on x and z alone it
would sit buried directly beneath you having decided it had arrived.

On load, a following android is put back at your side rather than at its saved
spot — specifically, on the *ground* under you rather than at your altitude.
Dropped in level with a flying player it free-falls, lands a hundred blocks
below, and then never moves again: the follow distance is flat, so an android
directly beneath you reads as having arrived. It would greet you through the
floor and never be seen. The greeting is measured in three dimensions for the
same reason.

## The inhabitants

Ten agents, on the ten avatars, each with its own name, purpose, powers and bag.
**FOLK** on the touch rail, or **K**.

They are ARC — the same class, ten times. Not villagers with names on them: a
villager is a timetable with a face, and it has no world model, no capabilities,
no memory of what it did and no way to be wrong about anything. Every one of
these gets the machinery ARC has, because that machinery is the only reason ARC
is interesting.

### Making an agent something you can make twice

ARC was seventeen module-level variables in the frame loop — a body, a model, a
chat thread, a job, a queue, a goal, a tool preference, a record of what it had
built — and every function that acted on any of it reached out and took it from
the surrounding scope. That is a perfectly good shape for exactly one of a thing,
and it is the reason there could only ever be one: **a second ARC had nowhere to
keep itself.**

`entity/agent.ts` is that state gathered into something instantiable, with the
world arriving as hooks rather than being reached for. The test of whether it was
done properly is that ARC is one of these rather than the exception it used to
be — no identity, standard manifest, same boundary. A difference in who it
belongs to, not in what it is made of.

### Character is a manifest, not a paragraph

A population with different characters is easy to fake and hard to mean. The
cheap version is a line in each one's prompt — "you are an outlaw, you take what
you want" — and it is worth nothing: the agent is *asked* to behave differently
while holding exactly the powers everybody else holds, so the difference lasts
until the model has an off day.

So character is spent where it is enforceable. `world.trespass` and `world.take`
are withheld by the standard set, and **Vex is the only one who holds them.**
"Vex is an outlaw" is not an adjective here; it is a line in a table that the
same code checks as everything else. Nerin the salvager is the interesting
middle — `world.take` on *confirm*, the first real use of that grant, because
what is on the seabed was somebody's.

The boundary holds for all of them: **nobody reaches into the Realm's own
powers.** Not even the outlaw. An inhabitant is not an officer, however it
behaves.

Nothing about the outcome is written down. No enemy named, no plot. Marcus wants
ore and Vex wants what other people have, and whether that becomes a grievance
before the Court is a fact about the world afterwards rather than a story decided
in advance.

### Each carries its own bag

ARC works out of your inventory, which is right for a companion: what it digs is
yours. It would be badly wrong here. Ten inhabitants sharing your bag would empty
it between them, and a prospector whose whole purpose is to accumulate would be
accumulating *your* stone into your own pockets.

Separate property also makes trade mean something later. Two agents with their
own things can exchange them; two sharing a bag cannot.

### The muster

Three things have to be answerable at any moment without reading a log: who is
out there, where they are, and how to make them stop. A population you cannot see
is one you have to take on trust, and one you cannot stop is one you have to hope
about.

Nobody spawns themselves and nobody respawns. Stopping is per-inhabitant as well
as wholesale, because the interesting failures will not be the whole population at
once — it will be one of them digging somewhere it should not, and having to clear
the world to deal with one is blunt enough that nobody would use it.

### When two may speak

`game/company.ts` has no opinion about what anybody says. It answers whether an
exchange may happen at all, because the two failures that make artificial company
unbearable are failures of *timing* rather than of dialogue: they greet each other
every few seconds because nothing remembers that they already have, and they talk
across a valley because nothing checks that they could hear.

Twelve blocks to notice, **eighteen to part** — wider on purpose, since one radius
means a half-step backwards ends the exchange and a pair near the boundary greets
and parts several times a minute. Ninety seconds before the same two have anything
new to say. One conversation each: two at once is a crowd, not company.

**Recognition is a state, not a distance.** A first meeting is an introduction and
the hundredth is a nod, and a system that cannot tell them apart makes strangers
of everybody for ever. Meetings are counted and dated on the *unordered pair*,
because if Marcus has met Vex then Vex has met Marcus — two rows would let them
disagree, which surfaces as an agent introducing itself to an old friend.

Acquaintance survives a reload; an exchange in progress does not. That is a fact
about right now, and two agents resuming a conversation across a page load would
be stranger than starting a new one.

### And what they say

`/api/stonecraft/speak`, kept deliberately apart from ARC's own route. That one is
a player and the companion they own — a persistent thread, tools that change the
world, a persona that serves. This is an exchange between two inhabitants, neither
of whom is anybody's assistant. **Elias does not exist to help you.**

The player is just another party: near or not, met before or not, same rules. What
differs is only what comes back — two agents get the exchange in one call, a
person gets one line and the chance to answer for themselves. **Only an agent may
speak through it**; a route that would write a person's dialogue can put words in
your mouth.

One conversation at a time across the whole population. Ten in a clearing is
forty-five pairs, and firing on all of them would spend a fortune to produce a
wall of dialogue nobody could follow — which is also how a clearing full of people
actually sounds, because you cannot listen to two.

### What was said

Every line is kept: who, to whom, where, which world, and **how many times they
had met before**. Both parties by id *and* name, so the record stays joinable and
a transcript read a year later says "Marcus" rather than "prospector".

Read it in the Court panel under **WHAT WAS SAID**, grouped by pair and split on a
five-minute gap — two lines a minute apart are one conversation, two an hour apart
are two, however much the same people said them. Each exchange carries FIRST
MEETING or MET 7× BEFORE, which is the shape a relationship has.

It sits beside the blows and the spoils rather than in the Journal, deliberately:
speaking is not an act of the Realm and cites no clause. But a cause turns on what
happened, and "he told me I could" is a claim about a conversation.

### Why they stood about

Three faults, reported together and sharing one cause between two of them.

They arrived with **empty bags**. Almost every pursuit is conditional on having
something: `bestTool` scores the tools an agent *owns*, so nobody held anything;
sowing needs seed and building needs blocks, and there was neither. Every
condition answered no, so the only pursuit left standing was the unconditional
one — wandering. Ten inhabitants talked at length about the ground and the
foundations and the seam, then stood about and walked somewhere else. Their
conversation came from their `purpose`, which is a paragraph; their behaviour
came from their kit, which was nothing, so the two had no way to agree.

`Folk.carries` is now part of the character sheet. A prospector arrives with
something to cut with, an engineer with three hundred blocks, and the botanist
is the only one who arrives able to sow. It is what makes them who they say they
are — without it, "prospector" is a word in a prompt.

And `leans.build` was on every sheet from the day they were written and read by
**nothing at all**. Halden has the highest build weight on the roster and no way
to build. There is now a building pursuit, and what it puts up comes from the
lineage: an inhabitant with designs behind it varies the one that stood best,
one with nothing behind it raises a plain starter it can afford, and either way
the outcome is measured and goes into the pool. A weighting that steers nothing
is a character sheet, not a character.

### Solidity

They had **no bodies**. No health, which makes something invisible to every
weapon in the game — see `entity/mortal.ts`, which exists because exactly this
had already happened to the villagers of Enoch — and no girth, which makes a
body one ten people can stand inside at once. Both were reported the same way:
they pass through each other, and nothing can strike them.

They now register with the strike registry, and being struck down sends them
home rather than deleting them. The villagers of Enoch are deliberately outside
combat — the moment one can be killed by a wolf you own a babysitting problem,
and the first storm depopulates the town you spent an evening building. These
are the opposite case: named agents with property and a transcript, standing in
a world where Members strike each other. But a mis-aimed swing at a block behind
Halden should not delete a person, so going down is a muster away from coming
back.

Separation is a shove, not a barrier. Terrain physics already owns where a body
may stand, and a second authority arguing with it produces bodies wedged into
walls — so two who meet drift apart over a moment. The failure being fixed is
standing dead-still on the same square, not brushing shoulders. The player
counts as somebody to make room for; being walked through is most of what made
them read as scenery.

### Hitting back

They can die and could not defend themselves, which is only half a body. Now
they fight back — and the whole design is in when they *stop*.

A player swings at a block and catches somebody standing in front of it, or
takes a friendly poke at Bracken to see what happens. Neither is a reason for a
named inhabitant with a transcript to draw on you, and a population that turned
on you for a mis-click is one nobody would stand near. But a wolf, a bear and
somebody who means it all share the property that tells them apart from an
accident: **they do it again**.

So provocation is counted, not detected. The second blow inside eight seconds
turns somebody; a single blow gets a flinch and a word. Blows further apart than
that are separate incidents and the count starts over — without that, a player
who catches somebody by accident on Monday and again on Thursday slowly turns
the whole Realm against themselves one mis-click at a time. Ten seconds after
the last blow they stand down and go back to their own business.

`defend` is in the mode type and deliberately **not** in `ANDROID_MODES`.
Everything that turns a request into a mode reads that list — the validator, the
panel, the enum handed to the model — so there is no order, no tool call and no
button that puts anybody in it. The world puts you there by hitting you and
takes you out by stopping. It is in the capability manifest all the same, so
there is no hole in it, and granted by default: defending yourself is not a
power somebody hands you.

`DefendJob` is `SparringJob` with the mercy taken out and the target made a
parameter. A bout has rules and all of them are about not winning — start at
full health, stop at twenty, stop again the moment the other party is hurt —
which is right for a friendly duel with the person you belong to and wrong for a
wolf. It gives up on anything that has run twenty-six blocks, because something
that far away is not attacking and a defender that pursues it is an inhabitant
leaving the Realm at a dead run.

Who threw the punch is not in the blow. `Mortal.hurt` carries a direction and a
number, which is all every other population in the game has ever needed, so
rather than widen that interface across every creature in the world the
attacker is resolved from where the blow came from — the nearest thing standing
at that point. It can be wrong and being wrong is survivable: two wolves on the
same side may get each other's grudge, and the defender turns on a wolf either
way.

### Wolves that can see them

A wolf could not. `Animal.update` steers by a position and had only ever been
handed the player's, so as far as every predator in the game was concerned the
player was the only warm thing in the world — ten people with health stood in
the open and nothing knew they were there. A bear that walks past Ilse to get to
you is not a bear.

`Animals.update` now takes a quarry supplier and hunts whoever is nearer.
Nearest rather than a preference between kinds, deliberately: a predator that
reliably ignored the inhabitants for you, or you for them, would be making a
judgement no animal makes. It goes for what is closest and it is nobody's ally.

Being bitten is a blow like any other, so it runs through the same provocation
rules a mis-aimed swing does. The difference is only that a wolf lands the
second one.

### What draws an eye

`game/regard.ts`.

Free rein used to be a chooser over a fixed list: mine if there is ore, sow if
there are seeds, otherwise wander. So everything an inhabitant did when left
alone was decided by what it *carried* — its own leanings and its own bag — and
nothing at all by what had been happening around it. You could cut a quarry
twenty blocks from Marcus and he would keep walking his circle, not because he
had considered the quarry and preferred the circle, but because there was no
mechanism by which a quarry could ever be a consideration.

Now things that happen leave a mark on the place they happened — digging,
building, voices, a fight, a structure left half-built — marks fade, and an
agent with nothing pressing goes and looks at the brightest one within earshot.

Heat rather than an event log, because the question is not "what happened" but
"what is going on around here", and that is a rate: one block broken is noise,
forty out of one hollow in two minutes is a dig. Repeated notice at the same
place accumulates into one warmer mark, capped so the longest activity cannot
own the whole list, and halving every ninety seconds so recency is folded into
the same number as strength rather than multiplied in afterwards.

Going to look enters the pursuit list only while there is something to see. The
chooser already refuses to repeat itself when there is an alternative, so a
commotion starting is a new option appearing in the pool and the agent breaks
off toward it; when the heat fades the option leaves again. No timer, no
priority, no special case. And it is a detour rather than a move — always
shorter than idle wandering, so whoever went to look comes back to their own
business.

Range-gated at forty-four blocks, which is the difference between a thing an
inhabitant could have noticed and a thing it simply knew. An agent setting off
toward a fight two hundred blocks away in fog reads as omniscience, and the
player can see it happen.

Arriving finishes it, for that one agent. Without a notion of arrival this is a
loop — the mark is still the warmest thing within earshot the moment you turn
away from it, so you turn round again — and speech compounds it, because
everyone who arrives has a conversation that warms the spot further. Reported
from the world as inhabitants gathering in one place, walking off, and coming
straight back. The mark stays warm for everybody else, because a commotion does
not stop being interesting to people who have not seen it.

Deliberately **not saved**. What was interesting four hours ago is not
interesting. Reloading into a world whose people all set off toward a hole you
finished digging yesterday would be a bug wearing a memory's clothes.

ARC gets the same figures in words — *"heavy digging 30 blocks north-east; a
fight 12 blocks south"* — so it can remark on a noise instead of only walking
toward it. Deliberately the same figures the chooser is acting on: a companion
whose feet and whose mouth ran on two different accounts of the world would be
caught out the first time you followed it.

### What they come to know

`game/lore.ts`.

Marcus dug because his leanings said so and found ore because the mining job
scanned fourteen blocks around wherever he happened to be standing. Both were as
true on his first minute in the world as on his thousandth. Nothing he had ever
done made him better at it and nothing he had ever found was anywhere he could
go back to — so the prospector was a label on a random walk.

Now things get written down: a seam struck, a place the player came to harm,
something raised, an opinion of somebody. Notes with coordinates are places to
return to, and the pursuits an agent chooses from consult them. **Mining is now
worth doing when there is ore underfoot *or* ore it remembers** — which is the
whole of what separates prospecting from a random walk that keeps being called
prospecting.

A note is a belief, not a fact. The world moves: a seam gets mined out, and a
memory that cannot be wrong turns straight into the worst behaviour an agent
has — walking back to an empty hole for ever because it is *certain*. So every
note carries how sure it is. Going back and finding it holds raises that;
finding nothing lowers it by two, and a note that runs out of confidence is
forgotten rather than defended. The asymmetry is on purpose: an agent too slow
to give up on a worked-out seam looks stupid to anyone watching, and one too
quick to forget a good one merely walks further than it had to.

Forty notes a head, and when it is full the least sure goes — a note nothing has
confirmed is a note that was never useful. Confidence shows in the wording
rather than as a number, because a number invites the model to reason about it
and the only thing it should do with it is hedge: *"there is ore east of the
ridge"* against *"I think there is ore east of the ridge"*.

This one **is** saved, and the contrast with attention above is the point. What
is happening now is loud, shared by everybody standing there, and worthless in
an hour. What one inhabitant has learnt is quiet, private to them, and the only
thing they have that a reload should not take away. A world whose people forgot
everything they knew each time you signed in would have no people in it, only
appearances.

### What they learn to build

`game/lineage.ts`.

Designing its own structures let ARC stop picking from eight blueprints, which
was right and stopped one turn short: every design still began from nothing. A
tower that came out beautifully and a tower whose upper half turned out to be
hanging in mid-air were, the moment they were finished, worth exactly the same
to whoever designed them — nothing, because nothing kept either. Ten inhabitants
building for a month produced a month of unrelated buildings.

Now a finished design is measured and kept, and the next one can descend from
it. The `design` tool takes a `from`: naming an earlier design with no parts asks
for a variation of it, naming one *with* parts is a deliberate revision. Either
way the child records its parent, so what stood and what did not accumulates.

Merit is mostly about whether it stood up. Symmetry, hollowness, variety of
parts and whether there is a way in are all in there and are the smaller half —
because a design is a claim about ground it has not seen, and the interesting
failures are all failures of that claim. Verification already measures exactly
this, `standing` out of `planned`, and it is the one number that comes from the
world rather than from arithmetic about a drawing. A design that scores
beautifully and does not survive contact with the ground is not a beautiful
design. It is a drawing.

Variation is small and selection is weak, both deliberately. Large mutations
mean the child has nothing to do with the parent — that is not descent, it is a
fresh design wearing a lineage. And always breeding from the champion collapses
everything to one shape within a handful of generations, which is the failure
that makes evolved things monotonous rather than wrong. So parts move a block or
two, parents are drawn by a three-way tournament the second-best wins often
enough to matter, and four of the forty remembered slots are reserved by
recency — pure truncation would cull every new design on arrival, so nothing
novel would ever be selected from and every mutation needing a second generation
to pay off would die in its first.

`tools/lineagecheck.ts` measures the loop rather than the pieces: it runs
selection and variation against a fitness with a known right answer and checks
the population walks toward it. That is what caught the seeding bug. A bare
xorshift seeded with a small number returns a small number first — seeded with 1
its opening draw is 0.0001, and across the first two hundred seeds *every*
opening draw came in under 0.15. `vary` takes a fresh seed each call and spends
its first draw on the first part's x offset, so the first part of every design
moved every single generation while everything else moved at the rate the code
said. A lineage that reliably drifts in one coordinate and nowhere else, from a
generator that looks perfectly uniform the moment you measure it over ten
thousand draws. The seed is now mixed and the generator warmed before anybody is
allowed to look at it.

## Sound, under a psalm

This game had no sound for a long time and the reason was not neglect. It is
played inside a radio station: `site-chrome.tsx` keeps `RadioBar` mounted and
merely hidden while you are in the world, because unmounting it would stop the
music, and a psalm playing while you work is the reason the realm is on this
site rather than somewhere else. Sound that competes with the broadcast is worse
than silence, because the music is the point and the game is not.

So every decision in `audio/bus.ts` is about fitting *around* something already
playing. Read alone, several look like mistakes.

**The master gain is low and cannot reach full.** A game whose sound arrives at
the same level as the broadcast has silently decided which of the two matters,
and decided wrong. There is a slider in the inventory panel beside the
appearance and the blade, because the balance is the listener's call.

**There is a hole in the midrange.** A dip around 2.5 kHz, which is where a sung
consonant lives. This is the one that actually protects the words — anything
sitting flat across that band eats intelligibility long before it sounds loud,
which is how a game can be objectively quiet and still make a lyric hard to
follow. Below that, a high-pass at 90 Hz: low frequencies are where music keeps
its energy, and two sources sharing that band do not sound like two things, they
sound like mud. A block landing keeps the part of its thud you feel and loses
the part that only fights the bass.

**There is no way to loop anything.** Deliberately, and it is the most important
rule in the file. Ambience is the first thing anybody reaches for and the single
worst thing to put under music — a wind bed beneath a psalm is mud with a fan in
it. `Bus.open` requires a duration and disposes of itself; no drone can be
expressed. A rule nobody can break beats a rule in a comment.

**Everything is a transient.** The ear picks a transient out of a mix easily and
a sustain not at all, so a click of eighty milliseconds is audible at a level
where a hum of the same loudness would only thicken the music. No material rings
for longer than a third of a second.

### Why it is synthesised

The same argument `drake-voice.ts` makes, and stronger here. These sounds fire
constantly — working a seam is several a second, ten inhabitants at once is
several times that — and constant sounds need *variation* above all else.
Sampled, that is a folder of a dozen takes per material and a random picker, and
it still machine-guns the moment two land together. Generated, a material is six
numbers (`body`, `ring`, `bright`, `decay`, `bite`, `gain`) and every strike is a
slightly different one.

It also keeps the download at nothing, which matters more on this site than
most. People arrive to listen to a broadcast; a world that costs them four
megabytes of block-breaking samples before it will open is a world they do not
open.

The material table in `audio/foley.ts` is **by exception**, not exhaustive.
Stone is the fallback and is right for most of what this world is made of; what
is listed is what would be *wrong* as stone — soil, leaf, wood, ice, glass, ore,
alloy, and the deep floors. A table with every block in it goes stale the first
time somebody adds one.

Throttling is per *kind*, not per source: two agents working ten blocks apart
still make one wall of noise at the ear, and throttling per source would let ten
through at once. Cutting is capped hardest because it fires every frame.

One context for the whole game. `DrakeVoice` now runs through the shared bus
rather than making its own — two `AudioContext`s is not untidiness but a bug:
separate listeners, so the drakes would be placed relative to one camera and
everything else relative to another, mobile Safari limits how many a page may
have, and each is another thing mixing itself against the broadcast with no
knowledge of the other.

### The recordings, and where they earn their place

About three hundred and fifty kilobytes of Kenney's CC0 packs ship in
`public/sfx` — thirty-five takes — and they cover the two cases the synthesis
argument does not reach.

A **button** does not need variation. It is pressed once, deliberately, and the
same sound every time is the point rather than a defect; an interface whose
click wandered would feel broken. Five kilobytes buys a better one than forty
lines of oscillator, so the interface sounds are recorded outright.

A **pick striking stone** has a character no envelope reproduces — the scatter
of grit after the strike, the room it happened in. That one is layered
*underneath* the generated strike at about four tenths of its level, so the
pitch variation still comes from the synthesiser and the texture from the
recording. At equal level the two read as a double hit rather than as one better
one. Footsteps go the other way and are sampled outright with the generated step
as fallback, because it is the sound a player hears more than any other and a
repeat is most obvious there; the takes are detuned per step on top of the
bank's own five variants, since five takes at one pitch still reads as five
takes.

Four surfaces against forty block types, and that ratio is the design. The
recordings cover the common ground and the synthesiser covers the world — a
material with no bank is not missing anything, it gets what every material got
before the recordings arrived.

**A missing file is never an error.** Offline, a bad deploy, a dev server
without the folder: every one is survivable and none may take the sound of the
game with it. Each entry point answers "did that play?" and falls back to
synthesis when the answer is no, so the first seconds in the world sound
generated and then quietly gain texture as the banks arrive.

The ten megabytes of originals live in `audio-source/` and are gitignored. They
are the source for anything added later, not a build input. `tools/soundcheck.ts`
asserts that every take a bank names is on disk, that the shipped total stays a
rounding error, and — the quietest possible bug in this system — that every
material points at a bank that exists. A typo'd bank name returns false, the
synthesiser covers it, and the recording nobody notices missing was the whole
reason for downloading anything.

### The one thing that is allowed to be held

An ignited blade hums, and that broke the no-drone rule honestly rather than
sneaking round it. A hum lasting as long as you hold the weapon lit is not
ambience — you caused it, it is about something in your hand, and it stops when
you stop. So `Bus.hold` exists, fenced three ways, each aimed at the failure the
rule was worth having for: a **cap of two**, so nobody accumulates a soundscape;
a **deadline**, because the real risk is not somebody writing a wind bed but a
stray `return` leaving a hum running for the session; and **no sample path**, so
everything sustained has to be made and stays thin by construction.

The hum is three tones and a wobble: a fundamental, its octave, and the third
partial a fifth above that. The octave gives weight, and the third is what stops
it sounding like a test tone — a sine and its octave read as an organ, and the
third partial is what makes it read as a *machine*. The two lowest are detuned
by seven cents, which is the whole trick: perfectly tuned they lock and sit dead
still, a little apart they beat slowly against each other, and that breathing is
what separates something powered from something recorded. It is also the
quietest thing in the game by a distance, because a sustained tone is the one
shape that never gets out of a singer's way.

Striking with it **bends the hum** rather than adding to it. A sabre does not go
clang on top of its own note; it surges and drags as the blade is driven through
something, so a strike is a pitch dip, a filter opening, and a swell in the
sound already playing. Layering an impact would be two weapons in one hand.

Which weapons hum is read off `needsIgnition`, not an item list. `toolLive` is
true for everything that is *not* ignitable, so a list would have had a lump of
bone humming like a reactor for as long as you held the sabre. What earns a
sustained tone is precisely a weapon that has to be switched on.

### The rest of the arsenal

Everything that did something visible and made no sound now has a voice, and
each is shaped by what the thing actually does rather than by how big it is.

The **storm hammer** does not cut anything — it calls fourteen bolts down over a
patch of ground — so it makes a *charge*: a rising sweep that stops, and then
the sky answers. Two sounds separated in time, which is also what stops the
whole event being one undifferentiated bang. Each bolt cracks or rolls depending
on how far from you it lands, because the panner alone changes level and not
character. Throttled hard: all fourteen inside a second is a wall, three or four
across it is a barrage.

The **whistles** are two tones a few cents apart — the beat between them is the
shrillness — with breath either side, because a clean tone reads as an alarm
rather than as something somebody blew. The storm whistle is the higher, so the
pair are told apart by ear as well as by what turns up.

The **transporter** is one sweep run in both directions: up for something
assembling, down for something coming apart. One function rather than two,
because writing them separately guarantees they eventually stop matching.

The **tricorder** answers in pitch — rising for a reading it got, falling for one
it did not. Three blips rather than one, because a scanner that answers
instantly reads as a button and one that takes a moment reads as an instrument.

The **launcher** fires from where you are and lands where you aimed, and the gap
between the two is most of what makes it read as a launcher rather than a wand.
The blast is the longest sound in the game and a deliberate exception to the
everything-is-a-transient rule: a tactical device going off is the one moment
the game has earned the right to be the loudest thing in the room, and it is
rare enough that a psalm survives it.

**Buttons** click through a single delegated listener on the interface root,
not a call at each of the ninety-odd controls. Delegation is not laziness here:
a per-button call is a thing to remember at every control added afterwards, and
a new one that is silent while everything round it clicks reads as a bug in the
sound rather than as a missing line. On `pointerdown`, so the click answers the
finger going down rather than arriving after it.

### What is still to come

Sampled atmosphere, for the handful of things synthesis cannot fake — weather,
water, the underworld floors, creature calls beyond the drakes. Those are few,
they play rarely, and they are the right use of a sound library. Everything that
fires constantly stays generated.

## Playing on a television

`player/gamepad.ts`. The game speaks pointer-and-keys and it speaks fingers; a
controller is the third dialect, and the only one that works from the other side
of a room.

| | |
|---|---|
| **Left stick** | move &middot; **Right stick** look &middot; **L3** sprint |
| **RT** | strike &middot; **LT** place |
| **A** | jump &middot; **B** use what you are looking at |
| **X** | next tool &middot; **Y** flight &middot; **D-pad up/down** ascend, descend |
| **LB / RB** | hotbar &middot; **Menu** bag &middot; **View** map &middot; **R3** talk |

Three things that are not obvious. The Gamepad API reports **nothing until you
press something** — a page cannot enumerate your devices unprompted — so the first
press of a session introduces the pad and is swallowed. A pad **counts as
playing**: there is no pointer to lock, and gating movement on the lock is exactly
what made this unplayable on a phone before touch existed. And look is a **rate,
not a delta** — a mouse reports how far it moved and a stick reports how far it is
pushed, so it is integrated over time or the view turns at whatever the frame rate
happens to be.

Only `mapping: "standard"` pads are accepted. Anything else is ignored rather than
guessed at: a pad where jump digs is worse than a pad that does nothing.

## Plasma doorways

Frame an opening with two columns of **Field Emitters** and the gap between
them fills with plasma — see-through, faintly lit, and impassable to animals
while you walk straight through it.

There is no door object with a size. Each emitter pairs with the one directly
opposite it, so a doorway is however tall you build the columns and however
wide you space them, up to a twelve-block span. Craft emitters from 1 Flux Cell
+ 1 Magnet + 2 Alloy Plate.

The field is written as **real blocks**, not drawn as an effect. That gets
rendering, lighting, persistence and multiplayer relay for nothing — a door
built on one machine is a door on every other — where an effect would have been
a second kind of world state each of those systems had to learn about.

### Who it stops

Solidity is normally a property of the block, but a plasma door is deliberately
solid to some bodies and not others; that is the whole point of it. So the
exception lives on the **body** rather than the block: the world still has one
answer to "is this solid", and only the things allowed to disagree carry the
disagreement.

Animals never cross one. **You cross your own, and nobody else's** — a door
is a lock, not a turnstile. The test is positional rather than by block id,
because two doors made of the same plasma can belong to different people.

### Whose door it is

Every stored edit carries an `owner`, and it is **taken from the session, never
from the request body**. A client can say that a block was placed; it cannot
say who placed it. That single rule is what makes this a lock: renaming
yourself locally opens nothing, because the name that matters was written by
the server that authenticated you.

Ownership arrives by three routes, none of which trusts a client about its own
identity:

| Route | Where the name comes from |
|---|---|
| chunk load | the `owner` column, stamped by the API when it was written |
| live relay | the socket connection the edit arrived on, which it authenticated |
| your own building | you, by construction |

Only emitters and fields are tracked. Everything else is common ground — you
can mine anyone's wall — and a sparse map keyed by position costs nothing for
a handful of blocks in a world of millions.

An **unclaimed** field lets everyone through, deliberately. A field with no
recorded owner is one built before ownership existed, or one whose claim failed
to arrive, and locking people out of their own doors because a record went
missing is a far worse failure than a door standing open.

Targeting passes through it too, for the same reason walking does — a doorway
that blocked your aim would mean never being able to build or mine anything
beyond your own door.

### Raising and dropping it

- Placing an emitter throws a field at any partner facing it across clear air
- Placing anything **into** a live doorway parts the field on both sides
- Clearing that obstruction closes it again
- Removing either post drops the whole span

Fields cannot be mined — hardness is infinite. A barrier defeated by hitting it
is not a barrier, so the only way to open a doorway permanently is to dismantle
what is making it. They cannot be carried either: a loose field in a pocket
would be a wall nothing was maintaining and nothing could take down.

Removing a post also asks its neighbours to project again, which is what makes
three posts in a row behave: take out the middle one and the outer two connect
across the whole span rather than leaving a hole where it stood.

## Farming

Wild plants grow in the world already — find one, harvest it, then either eat
the produce or plant it back. Planting is gated: ground must be **tilled** with
the Terra Tiller first, so a garden is somewhere you prepared rather than
anywhere you happened to stand.

| Crop | Grows wild in | Yield | Nourishment |
|---|---|---|---|
| Sunfruit Vine | Lumen Fields | 2 | 26 |
| Emberroot | Ashen Flats | 3 | 18 |
| Frostmelon | Cryo Shelf | 1 | 34 |
| Glowpod | Crystal Basin | 4 | 12 |

Wild plants generate **ripe**, so a first harvest always pays. Planted ones
start as seedlings and pass through four stages, widening, rising and
brightening as they go — one block id rendering every stage, read from the
block's metadata byte.

Crops are not cubes. Each is two crossed vertical quads with a fruit box on
top once ripe, which is how a voxel world draws a plant: the shape reads as
foliage from any angle for four triangles and no model. Both windings are
emitted rather than switching to a double-sided material, so crops can render
in the opaque pass and a field of them depth-sorts against itself.

The growth sweep is budgeted to 1.5ms per frame, skips chunks holding no crops,
and staggers each chunk's first due time. All three matter: chunks are lit in a
burst during streaming, so a shared deadline made every one of them come due on
the same frame — a 107ms stall, repeating, which starved chunk streaming and
tore visible holes in the world as you flew.

**Growth is derived from elapsed wall-clock time, not simulated per frame.**
That is not only cheaper: a crop must keep growing while its chunk is
unloaded, or a garden only advances while you stand and watch it. Loaded
chunks carry the time they were last grown; unloaded ones catch up from
`block_edits.updated_at` when they come back. Both paths run the same rule, so
they cannot drift apart.

Eating restores **energy**, which sprinting and cutting spend. Run it flat and
you drop to a walk until you eat or rest.

## The account

Everything above is a sandbox on an alien world. The rest of this is the other
half of the project: **Genesis, on the same ground, as something that happens
to you rather than something you are shown.**

It shares the world deliberately. A separate mode would have been easier and it
would have made the account a cutscene with a door on it — you go somewhere
else to see the story, and the place you actually live is untouched by it. Here
the garden is planted in your terrain, the ark is built in your yard out of the
same blocks you mine, and the flood is the water table you have been swimming
in. There is one world, and the account is a thing that comes to pass in it.

Five systems, each one consumed by exactly one engine: a **chronology** that
says when everybody was alive, a **calendar** that says when *you* are, a set of
**domains** that say where things happen, a **spine** of chapters that say what
happens, and a rule about **who may know what** that keeps the people in it from
being narrators doing a voice.

### The years are derived, never typed

The obvious way to write `chronology.ts` is a table of birth years. It would be
shorter and it would be wrong, because a birth year is not something Genesis
*says* — it is something Genesis *implies*, and the implication is a chain of
additions nine links long. Typing the answers puts the arithmetic somewhere it
cannot be checked, and makes an error in link three look exactly like an error
in link nine.

So the source data is what the text actually states: how old each man was when
he fathered the next, and how long he lived afterwards. The years are walked out
of that. Adam is created in year 0 and everything is measured from him.

Genesis 5 also states each total independently — "and all the days of Adam were
nine hundred and thirty years" — and this file **records those totals and never
uses them**, because a stated total that agrees with the two numbers either side
of it is a free check on the transcription, and one that disagrees is a mistake
worth being told about. `tools/chronocheck.ts` runs it.

That is why the file exists. Genesis 5 is not a list of ages, it is a
**calendar**, and reading it as one produces facts no summary of the chapter
ever mentions:

- The flood is not typed anywhere. It falls out of Noah's six hundredth year,
  Genesis 7:6, and lands on **1656**.
- **Methuselah dies in the flood year itself.**
- Adam dies a hundred and twenty-six years before Noah is born.
- Lamech overlaps Adam by fifty-six years and is the last man alive who could
  have known the first one.

Those are dramatic events that arithmetic hands over for nothing, and a world
with a clock in it can put you in the room for them. `chronocheck` caught two of
those moments listed the wrong way round, which is precisely the kind of thing
that is trivial to get right from the chain and easy to get wrong from memory.

Where the text contradicts itself the seam is named rather than smoothed. Genesis
5:32 has Noah at five hundred when he begat Shem, Ham and Japheth, which puts
Shem at 1556; Genesis 11:10 says plainly that Shem was a hundred years old and
begat Arphaxad two years after the flood, which puts his birth at 1558. Both
cannot be his birth year. The explicit statement wins over the inferred one, so
11:10 is used — and the two years are written down in the file, because it is a
real seam and a later reading may want the other side of it. Abram's birth
carries the same note about Acts 7:4, which would move him sixty years and is
one line to change.

### Where the text gives nothing, a window

Most people in Genesis are undated. The line of Cain has no years at all, the
wives are mostly unnamed, and 1 Enoch is not a genealogy. Inventing dates for
them would be inventing scripture, so they get a **window** — a span they are
known to fall inside, with the reason written down beside it. A wide window is
information; a narrow invented year is not.

```
dated      born and died, walked from a begat chain
window     a span, with the verse that bounds it
timeless   the cherubim and the angel of the LORD. Not in the count.
```

A window counts as alive throughout, which is the only thing it can mean: asking
whether Cain is alive in year 400 has the honest answer "as far as Genesis says,
yes."

The windows also expose a limitation the file names and does not solve. Cain is
conceived *after* the expulsion, so his line cannot begin in the year the man was
formed — but that bound is an **event**, and a window can only express years. So
Cain is notionally alive in year five of a slow playthrough where the fall has
not happened yet. Tightening it needs the spine, and the spine is downstream of
this file for good reasons.

Several links of Genesis 11 — Arphaxad, Salah, Peleg — are in the chain with ids
that resolve to nobody. They are load-bearing for the count and they are not
characters, and that is a finding in itself: the post-flood genealogy is a gap
in the cast.

### The calendar

`calendar.ts` holds one number, and it belongs to the **world** rather than to
you. Two people standing in the same realm are standing in the same year, or it
is not one place — so the year rides with the village and the drakes in the
world's own state, not in your settings. It runs from creation to `LAST_YEAR`,
which is the year Joseph dies and Genesis closes.

It does not advance on its own. See **Known limits**.

### The places are designated, not built

A domain does not make terrain. The world already has hills, shores, plains and
mountains, and rebuilding a landscape to hold a city would throw away the one
thing a procedural world is good at. So a domain is **an area of the map you
point at** — a centre, a radius, and a set of features stamped into whatever
ground is already there.

That also makes the siting yours, and it has to be. Genesis places these
relative to each other and almost never absolutely: Nod is "on the east of Eden"
and that is the whole of its geography. Where east of Eden actually *is*, in a
world that generated its own continents, is a question only the person looking
at the map can answer. Where the text does state a bearing, the founding checks
it and **remarks** if you have put it somewhere else. Never refuses. It is your
map.

| Domain | Reaches | Stands | Sited by |
|---|---|---|---|
| Eden | 48 | 0–1656 | you |
| The land of Nod | 96 | 0–1656 | east of Eden, Genesis 4:16 |
| The city of Enoch | 46 | 0–1656 | within Nod, Genesis 4:16-17 |
| Mount Hermon | 52 | 460–1656 | you |
| The ark yard | 60 | 1536–1656 | you |
| The mountains of Ararat | 44 | 1656–2309 | you |
| The plain of Shinar | 56 | 1757–2309 | you |

Every one of those year bounds is derived. Hermon opens in Jared's birth year
because 1 Enoch 6:6 puts the descent in his days; the yard opens a hundred and
twenty years before the flood because Genesis 6:3 says so; Shinar opens at
Peleg's birth. Nothing in that column was typed.

`within` exists because Genesis 4 does it in two consecutive verses: Cain dwells
in the land of Nod, and Cain builds a city. The city is *in* the land — so Cain
is in both, and a model that could not say so would either have to leave the
builder out of his own city or invent a second Cain.

**Features go down as ordinary recorded edits.** Landmarks are stamped during
chunk generation, which is free and permanent and completely useless here: it
would mean a domain only appeared in ground nobody had visited, and the
interesting ground is exactly the ground you have already walked. So features are
laid on a budget, the way the gardener plants and the shipwright builds, and they
persist because every other edit does. Taking a designation back leaves what it
built standing where it is.

**The residents are a function of the year.** Nobody is stored. Who is standing
in the city of Enoch is worked out from the domain's roster and the calendar
every time either changes — so moving the clock from year 500 to year 1500
empties the place of one generation and fills it with another, and there is no
bookkeeping to get wrong.

Each domain carries its `witness`: every line of scripture about the place, from
every source, each with its citation. That is the point of the field — Genesis
gives Eden four rivers and two trees, **Ezekiel 28** gives it nine precious
stones and **Ezekiel 31** gives it cedars. Genesis says the sons of God came
down; **1 Enoch 6** says which mountain and why it is called that. Genesis has
Noah building; **2 Peter 2:5** says he was preaching the whole time. Anything
outside the canon is marked as such, so nobody has to guess which claims are
Genesis and which are Enoch.

The city of Enoch is the one domain with no features, because it is not stamped
— it is **raised by a mason from a field function**. Genesis 4:17 has Cain
building a city, and four verses later the same line has produced tents and
herds, the harp and the organ, and brass and iron, which is the whole of what
the account says a city *is*: not walls, but the trades that appear once people
stop moving. So the districts are those trades and each cites its verse. Written
as `at(u, v)` — "what stands at this point of the plan?" — rather than as a list
of buildings, so it composes by construction and can be sampled in any order,
which is what a builder laying a few hundred cells a frame needs. The wall is a
hundred and ten blocks out; the circuit takes a couple of minutes to walk. It
replaced an eighteen-block ring with three tents in it, which was a hamlet with
a fence.

The mason **samples** rather than copies, and that distinction is the whole of a
bug that put holes all over the first city. A list of columns is in the plan's
own frame and has to be rotated *forward* into the world, and rounding a
rotation forward maps two plan columns onto one world column and leaves its
neighbour untouched — at forty-five degrees, one world column in six never built
at all, a floor with holes in it exactly where somebody is trying to walk.
Sampling runs the other way: walk every world column, turn each one *back* into
the plan's frame, ask what goes there. Nothing can be missed, because the loop is
over the thing being built rather than over the thing being copied.

### The spine

Twenty-five chapters, the garden through the tower. Every one cites its verse
and quotes it, because **the quotation is the specification**: what you are
asked to do has to be recognisably the thing the verse describes, and putting
the two side by side is the only way that stays true as the tasks are edited.

A chapter is a **question about the world**, asked once a second, and it passes
the moment the world answers yes. Nothing fires on a click, hooks a callback, or
knows where in the code the thing it wants happens. So the spine cannot tell the
difference between somebody following it and somebody who was already doing
that — which is correct, because there is none.

Two kinds, and the distinction is not cosmetic:

- **Dated.** A year brings it, whether or not anybody is watching. Enoch is
  taken in 987 and the flood comes in 1656 because those years arrive.
- **Wrought.** It waits for somebody. The garden is planted, the yard is
  designated, the ark is finished. These are the ones you are *in*.

```
garden      wrought   Designate Eden, and let the garden be planted.
serpent     wrought   Go to the tree in the midst of the garden.
fall        wrought   Stay at the tree. You cannot stop this.
descent     dated     1 Enoch 6:6, in the days of Jared.
enoch-walks dated     Genesis 5:24. He is the only man in the chapter
                      whose entry does not end in "and he died".
ark         wrought   Finish her. Three hundred cubits by fifty by thirty.
flood       dated     Genesis 7:11.
tower       dated     Genesis 11:8.
```

**Every pending chapter is considered on each tick, not merely the first.**
Scanning the head of the list was a bug, and it was a stance error rather than a
coding one: an unfinished *wrought* chapter blocked every **dated** one behind
it, so a player who never went up Hermon to see the giants would find that Enoch
was never taken and the flood never came. That is exactly the thing the design
says cannot happen. Order is still kept, because order is expressed where it
actually lives — in each chapter's `after` — and Genesis 7:11 has no
prerequisite, and should not: the flood arrives in 1656 whether or not the ark
was ever finished.

More than one chapter passing on a tick is normal, and has to be. Jumping the
clock past several dated years should not take several seconds to catch up.

### Witnessed, or merely happened

Every chapter that comes to pass records whether anybody was in the right place
for it. A sited chapter is witnessed only if you were standing in it; one with no
place is witnessed by being in the world when it happened.

Both are permanent and both are true — the flood happens either way — but the
world remembers which of them you *saw*. That distinction is free to keep and it
is the difference between a history and a scrapbook.

### You cannot prevent any of it

The agreed stance, and it decides the shape of everything above. There is no
chapter you can fail and none you can stop. What you can do is **be there**.

Which is why the fall is played rather than recorded. Every chapter of Genesis 3
was once written as "the chapter before this one has passed" — which reads like
an ordering and is in fact a tautology, and since the spine re-scans until
nothing more fires, standing in Eden with Adam, Eve and the serpent all present
passed **eleven chapters in a single frame**. The garden was planted, the woman
was made, she ate, they hid, they were driven out and Cain killed Abel, all in
one tick. The serpent never spoke to Eve, because nothing in the game had ever
connected them: it waited at the tree and talked to the player.

The account was being *recorded* rather than *played*. `eden-scene.ts` is the
playing of it, and the spine now waits on what actually came to pass there —
`w.did('eaten')`, `w.did('hidden')` — rather than on its own list.

**Every word spoken in that scene is scripture, verbatim, in order. Not one line
is generated.** That is the standing rule for these characters and it matters
most exactly here: this is the most consequential conversation in the book, and
an agent improvising it would be putting words in the mouth of the serpent and,
four beats later, in the mouth of God. What the characters remain free in is
everything around the words — where they walk, how they carry themselves, and
what they say to *you* before and after.

Once begun it runs to the end whether or not you stay. Walking away costs you
the sight of it and nothing else.

### The ark

Genesis 6:14-16 gives three instructions and this build takes all three
literally. Gopher wood, rooms, pitched within and without — so the hull is
timber, the interior is partitioned, and the shell is tarred on both faces,
which is why an ark is black rather than the colour of wood. Three hundred
cubits by fifty by thirty, converted at the common eighteen-inch cubit, gives
**137 × 23 × 14 blocks**. Unlike the giants of 1 Enoch those numbers are
entirely buildable at true scale, so they are built at true scale.

Two places the text is read rather than followed, both written down:

**She is a box, not a boat.** Genesis gives three numbers and no shape. The word
is *tebah*, a chest, and every line of the specification is that of a rectangular
vessel. Artists have given it a bow and a keel for centuries; the text has not.

**"In a cubit shalt thou finish it above"** is read as the *tsohar* being an
opening of one cubit running under the eaves — light and air along the whole
length — rather than a roof finished to a peak. Both readings are defensible;
this one is taken because it is the one that does something for a person
standing inside.

The shipwright **converges rather than plays**. The obvious shape is a queue
that lays cells until it runs out, which gives a timelapse you can watch once
and only forwards — no use at all when the sequence is going to be *scrubbed*
far more often than it is watched. So the state is a single number: how much of
the ark exists. The cells are a fixed ordered list, laid in the order a
shipwright would lay them, and "half built" means the first half of that list is
in the world. Ask for less and it takes cells back out, in reverse. The
timelapse runs backwards as readily as forwards, and dragging the playhead
through the build raises and lowers the hull under your finger.

The *target* is a pure function of time; the world is not. Thirty-odd thousand
blocks cannot be written in the frame you flick the scrub bar, so the ark
converges over the next few frames at a fixed budget. A fast scrub lags about a
second and then catches up exactly. It never ends up wrong, only late.

**Nothing about the voyage is keyframed.** Whether she floats is one comparison
— is the water over her keel — and where she grounds is another. Both are read
from the world every frame. If lifting were a keyframe you would have to find
the exact second the water passed the hull and put a number there, and find it
again every time the flood curve was retimed. Deriving it means the flood is the
only thing anybody keys, and the ship does what a ship does. It also means she
grounds wherever the water leaves her, which is how the account has it: Genesis
8:4 puts her on Ararat because that is where the water left her, not because she
was steered.

Aground she is blocks, so you can walk into her. Afloat she is one mesh, because
that many blocks cannot sit at a fractional height or move a metre a
second. The mesh is switched on *before* the blocks come out and off *after*
they go back, so there is never a frame with neither.

### What a character may know

**Scripture, backwards only.** A character knows what has already come to pass
in this world at or before the year they are standing in, and nothing after. Eve
must not know about the crucifixion. Cain must not know he is about to be
cursed. Lamech must not have heard of Noah, who is not born for another hundred
and eighty years.

This is the single decision that separates a character from a narrator doing a
voice. A person can be ignorant, wrong and surprised, and none of those are
possible for anything holding the whole book.

It costs almost nothing, because both halves already exist. The chronology says
who is alive in a year; the spine records what came to pass and when. A
character's knowable world is the intersection — chapters that **happened**, and
happened **before now**. Both conditions carry weight: the first means a history
nobody made is not known to anybody, and the second means travelling back to
year 100 finds an Adam who has not yet heard what happens in 400.

The one thing that cannot be derived is **prophecy**, so it is granted. Each
figure's identity carries `told`: what was revealed to them, with its verse. That
field is the difference between a coherent Noah and a man building a ship on dry
ground for no reason.

And because a model will always reach for the famous part of the story, replies
are checked for names the speaker could not have said. Blunt on purpose — an
Adam who mentions Abel in year nought has leaked, and no amount of prompt tuning
makes that acceptable, so it has to be *detectable*. Names under four letters
are skipped, because a check that fires on "Ham" inside "hammer" would be worse
than none.

### Speaking to them

One harness, many identities. The route is not "Adam" — it is the engine that
speaks as whoever the client names, given who they are and what they may know.
Adding a speaking part is a record on a figure; nothing in the server changes.
That is the same shape every content system here uses: books declare figures,
domains declare places, the spine declares chapters, and one engine consumes
each.

**The boundary is computed in the game, not in the route.** The request arrives
carrying the scripture this character may draw on, and the server adds nothing
to it. Answering "what has come to pass at or before their year" needs the
chronology and the spine, both of which live in the client, and deriving it a
second time on the server would be a second implementation of the one rule that
must never disagree with itself. So the prompt is emphatic about the boundary
but does not enforce it — enforcement is the shape of the input. There is
nothing from after their year for the model to reach for.

ARC is deliberately not this. ARC is a character in your own world with its own
memory and its own name, and an ARC that could become Lamech would stop being
ARC. What was generalised is ARC's harness, not ARC.

The thread lives on the **client**, which is the opposite of the android and for
a reason. ARC is one companion following one player and what it remembers has to
survive a reload. A conversation with Adam in the year 400 is a *scene* — it
belongs to the moment you are standing in front of him, and storing every
exchange keyed by player, character and year is a great deal of storage for
something nobody asked to keep. A thread lasts as long as you are talking.

A reply may also carry what the character decided to do with their body — a
pose, a direction of gaze, somewhere to walk. Those are **intentions, not
commands**: the server has no way to move anything, and inventing a channel for
it to do so would mean a second authority over the world. It says what the
character wanted; the client decides whether it is possible. Same contract ARC's
tools use.

Speech has shipped for Adam and Eve. Speech only, no tools, on purpose.

### Standing them up

Eighty-six figures across two books — sixty-three in Genesis, twenty-three in 1
Enoch — and every one of them is a valid avatar. Select the **casting stone** and
the roster opens; it closes when you put it away.

An id is unique across the whole **library**, not within a book. `azazel` means
one person whichever file defines him, so a scene set in Genesis 6 can put a
Watcher from 1 Enoch beside a daughter of men from Genesis without either book
importing the other. That is the only property that makes a cross-referencing
library work.

The roster is a list of names grouped by book and then by that book's own parts,
with the verse under each — a list rather than a carousel of portraits, because
you know who you are looking for before you open it and reading a name is faster
than recognising a thumbnail of a voxel figure the size of a fingernail. The
verse is not decoration: half of these people are known by one line, and the line
is what tells you which brother this is.

**A book that is not canon says so on its own heading.** Semjaza and Abraham
appearing in the same list without that distinction would be a claim this
project has no business making silently.

The year filter is **shown rather than enforced**. Knowing that Abraham is three
centuries from being born is useful the instant it is visible; refusing to let
you stand him up in year 200 is a rule, and a rule should arrive after the thing
it governs is visible enough to argue about. So it is a toggle, and it starts
off — nothing you could do yesterday has been taken away.

### What checks it

`chronocheck` re-derives both begat chains and holds them against the totals
Genesis states independently. `spinecheck` steps the chapters. `knowcheck`
checks the knowledge boundary in both directions. `domaincheck`, `edencheck`,
`enochcheck` and `arkcheck` cover the places and what is raised in them, and
`livingcheck` covers the people standing in them.

They are hand-run. See **Known limits**.

## Films

The account owns what permanently happened. This is the other authoring
system, and it owns the opposite: **sequences you can run, scrub, retime and
run again, leaving the world exactly as it found it.**

They are two systems rather than one on purpose, and the tension between them
is worth stating before any of the machinery. A scene is built on
*restorability* — the whole value of it is that a take changes nothing. The
account needs permanence — the flood has to still have happened tomorrow. So
films are demoted to **set pieces inside** the timeline rather than being an
extension of the director, and the spine waits on what the world did rather
than on what a film played.

### A scene is a pure function of time

The one rule everything else follows. Nothing advances by `dt` and nothing
accumulates. You hand it a moment and it tells you what everything looks like
at that moment, from scratch, with no memory of the moment before.

That is not tidiness, it is the whole feature. It buys three things that are
each worth the constraint on their own, and which are close to unobtainable if
you build the obvious `advance(dt)` state machine instead:

- **You can scrub.** Authoring a twenty-minute film means jumping to 6:32 and
  looking at it. A state machine has to be replayed from zero to know what 6:32
  looks like; a function of time is called with 392.
- **It cannot drift from the music.** The clock is the audio element's own
  playback position, so a dropped frame costs a stutter rather than the rest of
  the take.
- **It survives being paused, backgrounded, or run at 12fps.** All three break
  an accumulator and none of them touch this.

Anything that genuinely cannot be expressed as a function of time — a particle
system, a physics settle — must **not** be driven from here. It gets a flag
turned on and off by a channel and owns its own continuity. The ark is the
worked example: its target is a pure function of time, the world is not, and it
converges over the following frames.

### Channels, not a shot list

A camera path is one track of a film. The opening of Genesis needs the screen
to go from black, to stars, to sky, to ground, with words on it — and the camera
barely moves. So the unit is a **channel**: a named, typed property of the world
that something knows how to apply.

Making something directable is therefore: name a channel, say what kind of value
it carries, and register a function that applies it. Nothing in the timeline
changes, no existing scene changes, and the new channel is immediately
keyframeable, scrubbable and saveable like every other. That is the whole
extensibility story and it is deliberately the only one.

Twenty-five so far, in seven groups:

| Group | Channels |
|---|---|
| Camera | `camera.pose`, `camera.shake` |
| Film | `fade.black`, `fade.white`, `film.bars`, `film.hud`, `caption.line`, `caption.credit` |
| Sky | `sky.stars`, `sky.presence`, `sky.timeOfDay`, `sky.storm`, `sky.rainbow` |
| World | `ground.reveal`, `ground.soften`, `ark.built`, `ark.door`, `ark.boarding`, `ark.landing`, `flood.level` |
| Life | `life.plants`, `life.sea`, `life.sky`, `life.beasts` |
| Time | `time.year` |
| Cast | `actor.<id>.pos`, `.yaw`, `.act`, `.visible` |

The cast group is a **pattern** rather than a list — a binder is manufactured
when a scene names an actor — because the alternative is registering eighty-six
figures times four properties against the chance somebody uses one.

Two rules hold it together, and `scenecheck` enforces both:

1. **Every channel is restorable.** The director records what a channel was
   before a scene touched it and puts it back on stop. A film you cannot
   rehearse — because the first take permanently changed the weather — is not a
   film, it is a one-shot cutscene. A channel that cannot be read back and
   rewritten does not belong here.
2. **Every channel has a sensible default.** A scene describes only what it
   directs; everything it is silent about stays as the world had it. That is
   what lets a two-line scene exist beside a hundred-track one.

`world: true` marks a channel as a fact about the world rather than about the
picture. Purely advisory, and it exists for the human: a scene that drives the
weather will look different if the player is standing somewhere else when it
runs, and that is worth being told once.

### The audio is the clock

Not a counter kept in step with it — the actual `currentTime` of the element,
read fresh every frame. Nothing ever adds a delta to anything.

The alternative fails in a way you cannot patch over. An accumulating clock
drifts by every frame the browser drops, a phone drops plenty, and eight minutes
in the visuals are a second and a half early with no way to catch up that is not
visible. Reading the audio's own position means the picture is wherever the
music is, always — and it makes scrubbing free, because moving the playhead is
setting `currentTime` and letting the next frame sample.

Silent scenes keep a wall clock instead, for sequences scored later or never.
Both shipped films currently run on it; see **What ships**.

### Cuts layer, they do not queue

Genesis 1 is eight minutes and thirty-one verses. Writing that as one scene
means a single timeline with several hundred keyframes on it, which is
unworkable for the reason a screenplay is not one paragraph: you cannot find
anything, reorder anything or reuse anything.

So a film is a list of **cuts** — a scene, and the second it starts at. The
scenes stay small enough to hold in your head, and moving verse nineteen thirty
seconds later is editing one number.

The obvious model is a queue, one scene at a time. This does something slightly
more general for no extra machinery: **every cut live at a moment is sampled, in
order, and later ones win per channel.** Queueing is what you get by writing
cuts that do not overlap, so nothing is lost. What you gain is that a scene can
be *underneath* another — an eight-minute establishing shot holding the sky and
the ground, with short scenes laid over it that touch only the captions and the
cast. Inventing a second concept for that later would mean two things to learn
instead of one.

A film's audio is the clock and a scene's own audio is ignored inside one. Two
elements playing two files cannot be kept in step, and the whole point of the
system is that there is exactly one thing time comes from.

A lone scene is wrapped into a film of one cut rather than handled by a second
code path. Two paths through a transport is two places for the clock, the
restore and the sound to disagree, and they would.

### Rehearsable, or it is not a film

A **binder** is "how to apply this channel to the world", registered by id. It
is the only thing you write to make something new directable, and it reports two
operations rather than one: how to *write* a value, and how to *read* the
world's current one.

The read is what makes a take rehearsable. Everything a scene touches is
recorded on the way in and put back on the way out, so running a sequence leaves
the world exactly as it found it — including when a channel is removed from a
scene halfway through a take, which `scenecheck` covers specifically.

### The cast is summoned, not borrowed

The obvious thing is to let a scene direct whoever happens to be standing about
— this villager, that drake. It is the wrong unit, for two reasons that only
show up once you try to shoot anything.

A scene has to be able to run **in a world where its cast does not exist**. A
sequence about Adam and Eve cannot require that somebody has planted the garden
first, or it is not a film, it is a cutscene attached to a save. So an actor
named by a scene is built on demand from the avatar registry.

And a scene has to be able to put somebody somewhere **without that being a
change to the world**. The villagers have homes, jobs and a timetable; moving
one to hit a mark and leaving it there has broken a town. Cast members exist
only for the take and vanish with it.

**Nobody keys a walk cycle.** A director says where somebody is at second four
and where they are at second eight, and whether that is a stroll or a run is
arithmetic. The gait is derived from the movement between frames, so the legs
are right even while the scene is being dragged by hand at whatever speed the
finger is moving.

### Staged, or sited

A scene declares `frame: 'world'` or `frame: 'stage'`.

A world scene is written against a place — marks are world coordinates, the
establishing shot frames a gate somebody built. A **staged** scene reads every
position in it as an offset from wherever the take began, turned by the heading
you were facing, so the sequence is a piece of choreography rather than a place
and can be performed anywhere.

All eight scenes of the flood are staged. That is what makes it runnable at
whatever ark you have built, on whatever hillside, without a coordinate in it —
build her, then stand off her starboard beam about forty paces facing the door,
and start the take from there.

### Keying it from inside the game

MARK captures a camera pose and nothing else, which was enough to prove the
system and not enough to write a film in: every caption, every fade and every
actor's mark still had to be typed into a source file. The keyframe panel is the
rest of it — the channels a scene drives, their keys, and a way to add one at
the playhead.

**One editor per kind, and the kind decides.** A number gets a slider, text gets
a field, a flag gets a switch, a position gets "put it where I am", a pose gets
"use my view". That falls out of the channel registry rather than being a list
kept in the editor, so a channel added tomorrow is editable today. It is also
why the registry carries a `range`: a slider needs to know what its ends mean,
and asking the author to remember that a reveal is measured in blocks and a fade
in units is exactly the sort of thing that makes a tool tiring.

**Everything commits immediately.** There is no apply button. Dragging a slider
changes the world *now*, because the take stays running while you edit — you set
a fade by looking at it, not by picking a number and pressing play. Which is why
the director can swap in an edited scene without dropping its hold on the world.

The film layer itself — black, white, bars, captions, credits, transport — is
DOM rather than shader, and that is right for all of it. A fade drawn in the
scene leaves the hotbar and the crosshair floating on top of a black screen,
which has not faded anything; a caption drawn in the scene has to solve type
rendering. The page already has a compositor that is very good at both, sitting
above the canvas, doing nothing.

The transport is deliberately tiny and deliberately includes a **scrub bar**.
Authoring twenty minutes of anything means looking at second 392 over and over,
and a system you can only watch from the beginning is one nobody will finish a
film in.

### Score, layers and cues

Three kinds of sound, and they are three rather than one because they behave
completely differently the moment you drag the playhead — which is the only
thing that matters, since dragging the playhead is how a film gets made.

- **The score.** One track, and it is the clock. Everything reads its position;
  nothing writes to it except the transport.
- **Layers.** Continuous sound that starts partway in and runs alongside —
  narration, a room tone, a river. Seekable exactly like the score, because a
  layer is a function of time in the same way: at scene-second 90, a narration
  bed that began at 60 is 30 seconds into itself, whether you got there by
  listening or by dragging.
- **Cues.** One-shots. A thunderclap, a door, a footstep.

**Cues are the one documented exception to the rule the rest of the system is
built on.** A sound that has already played cannot be un-played, and a sound at
second 12 has no meaningful state at second 11.5. So cues are *events*: fired
when the playhead crosses them going forward, never fired by a seek. Drag
backwards over a thunderclap and it does not sound; drag forwards over ten at
speed and you get one, not ten. That is written down in `scene/audio.ts` because
an exception nobody documented is a bug somebody will one day 'fix' by making
cues retrigger on every scrub.

### Your scenes shadow the shipped ones

Editing a built-in saves a copy under the same id, and lookup checks yours
first. So the shipped version is never lost and never edited — reverting is
deleting your copy, which is one action rather than a version history — and a
build that improves a built-in does not silently overwrite work somebody did on
top of it.

Scenes ride with the village and the gates as **world** state, not in your
settings, because a scene is written against a place: marks are world
coordinates and the cast stands where the garden is. Two people in one realm
each holding half the film is not a thing that should be possible. Staged scenes
are the exception and are portable by construction — they do not care which
world they were saved in.

Films are kept beside the scenes rather than inside them, because the
relationship runs the other way: a scene knows nothing about which films use it,
which is exactly what lets the same twenty seconds appear in two.

### What ships

Sixteen scenes across two films — 221 tracks and 570 keys.

| Film | Length | Cuts |
|---|---|---|
| Genesis 1 — the six days | 8:22 | 7 |
| Genesis 7-9 · The Flood | 8:18 | 8 |

**Neither has a score in this repository**, and that is a decision rather than
an omission. The Genesis 1 timings are not estimates — they were tapped against
the recording and snapped to measured vocal onsets, so every caption lands on
the syllable it belongs to — but the track is an 11 MB mp3 and this is a game.
So `audio` is left unset and the film runs on the transport's wall clock at
exactly the right length. To score it, drop the file at
`Psalm-Radio/public/audio/genesis-1.mp3` and set `audio` on the film. That path
is outside `public/stonecraft`, which `build:realm` deletes and rebuilds every
time.

The tempo was a gift. The track is **60.1 BPM**, so a beat is 0.998 seconds and
a bar is 3.99 — the timeline's seconds *are* beats, and every bar line falls on
a multiple of four. Nothing converts anything: a cut written at 61.30 is on the
beat because the beat is there.

**Genesis 1:1** is twenty seconds and the camera barely moves. The line has
three clauses in a strict order, and the temptation is to fill the time with
camera work. The text does not want camera work; it wants things to come into
existence in the order named. So: three seconds of absolute black — not a dark
scene, black, no stars, no horizon, no interface, long enough to stop reading as
a loading screen and start reading as a held shot. Then the stars, with the
camera slowly turning, because a static starfield is a texture and the same
starfield with parallax across it is space. Then the sky bleeding up behind
them as the camera begins to tilt down, which is what makes "and the earth" feel
like a consequence of the first half of the line rather than a cut. Then the
horizon, and the ground filling in from beneath the camera outward.

That last one is the **reveal radius growing**, not blocks being placed. You
cannot lay a hundred and fifty thousand blocks in time with a bar of music, and
the earth arriving should not be an edit anybody can mine.

**The flood** keys the camera, the words, the light, the storm, the door and the
people — and almost nothing about the ark herself. She lifts when the water
passes her keel and grounds when it leaves her, both read from the world every
frame, so retiming the deluge is dragging two keyframes and Ararat is wherever
she happens to be. Which is how 8:4 has it.

The animals go up the ramp as a **function of one number**. A hundred and six
creatures filing aboard could be a queue with a state machine each; it is one
0-to-1 progress instead, with each creature given a slot in the file, so
dragging the playhead backwards walks the column back down the ramp. They follow
one route — a long approach, a turn at the foot, the climb — offset a little to
the side so a pair walks abreast, which is what "two and two" looks like from
the outside and costs one lerp. A model is built when a creature starts moving
and thrown away when it is through the door, so the file on screen is perhaps
thirty of them.

It is not "two of every kind", either. The line everybody remembers is 6:19;
Genesis 7:2-3 then gives the real manifest and it is three counts, not one —
seven pairs of every clean beast, seven pairs of every bird, and a single pair
of everything else. The reason is given later: 8:20 has Noah sacrifice of every
clean beast and every clean fowl the moment he lands, and a species that boarded
as one pair could not survive that.

Nothing that lives in the water boards, on 7:22 — "all in whose nostrils was the
breath of life, of all that was in the **dry land**, died". A flood is not a
threat to a fish. The eighteen creatures of the other six worlds are left off for
exactly the same clause: the flood came upon the earth, and a thing standing on
the ember moon was never on the dry land it counts. They are **ruled on** rather
than forgotten — the reason is written down beside each one, and a check asserts
that nothing which walks on Cairn is excused and nothing which does not is
carried.

### Where it meets the account

`time.year` is a channel like any other, which is the whole of how the timeline
is made elastic: **keyframe spacing is the speed.** Two keys a minute apart
holding four hundred years is four hundred years in a minute, and slowing a
passage down is dragging a key. Nothing needed a rate control, because the
editor already had one.

The direction that does not work is the reverse. A film restores what it
touched, and the account must not be restorable — so a film can *show* the flood
and only the world can *have* it. The spine watches the world, not the
transport.

### What checks it

`scenecheck` is the big one: every channel answerable and restorable, and the
world put back after a take is restarted and reset thirty times a second.
`castcheck` covers the summoned bodies, `previewcheck` the editor's own
rendering, and `arkcheck` the build and the voyage the flood film drives.

## The system

Cairn is one body among eight. There are three moons over it, a crystal world
sunward, a world of aurelite well out, a small hot moon around that, and Sable
in the outer dark.

### Nothing stores how big anything looks

The sky had three suns and three moons with their angular sizes **typed in**,
which is fine for a game with one world and useless the moment there are
several — because the whole point of going somewhere is that the sky changes
when you arrive, and a typed size cannot do that. It would mean a second table
for the view from every body, and a third the first time an orbit moved.

So bodies carry a physical radius and an orbit, and

```
angular radius = atan(radius / distance)
```

does the rest. Everything falls out of that one line without being implemented
separately:

| Cairn seen from | across |
|---|---|
| Halcyon, its own moon | 12.18° |
| Facet | 0.2332° |
| Aurelith | 0.1240° |
| Sable, the outer dark | 0.1197° |

Home fills the sky from its own moon at twenty-four times the size of our Moon,
and is a hard point of light from the far edge of the system. Nobody tuned that
per destination and it cannot disagree with where the ships actually are,
because it is derived from the same positions. `atan` rather than the
small-angle `r/d` because at twelve degrees the two answers differ by enough to
see — the cheap version goes wrong in exactly the case most worth getting right.

`heavenscheck` asserts the *relations* rather than the numbers: that home
shrinks monotonically as you go out, that a moon travels with its world
wherever that world has got to, and that doubling the distance halves the disc.

### Other worlds are drawn, and light nothing

They get their own slots in the sky shader rather than joining the moons, and
the split is not cosmetic. A moon is a **light source** — its colour is summed
into the night and the terrain shader reads it. A world four million blocks away
is a bright point contributing nothing anybody could measure. Merging them would
mean either lighting your nights by Sable or carrying a dead intensity on every
moon.

They are drawn hard — no corona, almost no falloff — because a soft point looks
like a lens flare and a hard one looks like a planet. There is a floor on the
drawn size, since the outer worlds are honestly a fraction of a pixel and would
alias into flickering nothing; bright things smaller than a pixel do not vanish
in life either, which is why a star has an apparent size at all. Past the floor
the true size takes over, so the *ordering* stays real even where the scale
cannot be.

### A world is a recipe, not a generator

The obvious way to add a crystal planet is to write a crystal terrain
generator. Do that five times and there are five copies of the cave carver and
five places for the seabed seal to be fixed in four of them — the exact failure
the biome system exists to avoid *inside* one world. A world is not a different
algorithm; it is the same algorithm with a different palette, a different amount
of relief, and a different answer to whether anything lives there.

So `world/recipes.ts` declares them as data and the one generator consumes them:

| Body | Ground | Relief | Craters |
|---|---|---|---|
| Cairn | six biomes over crust, a sea, and things growing | 1.0 | none |
| Halcyon | bare crust | 1.45 | heavy |
| Ossuary | crust over deepcrust, Pyron running shallow | 1.30 | heavy |
| Vane | cryoice | 0.85 | some |
| Facet | silica over solid crystal, a shallow sea | 1.60 | almost none |
| Aurelith | ordinary skin over **seams of aurelite** | 1.10 | some |
| Sable | deepcrust over voidstone | 0.70 | some |

**`sea: null` is not sea level zero.** It skips the fill, the seabed seal and the
shore rules entirely, so an airless body's canyons run to their own floor
instead of being flooded to a waterline that never existed. With `flora: false`
beside it, that is most of what makes a moon read as dead without one line of
moon-specific code.

**Biomes belong to Cairn.** A biome is what you get when a world has weather,
water and things growing to sort themselves into regions; a dead moon has none
of those, so giving it six would be inventing a history it never had. What
varies elsewhere is the *terrain* — relief and cratering — which is what varies
on a real one.

Craters are ridged noise inverted: its sharp peaks become sharp rims and the
smooth ground between them becomes the bowl. A plain subtracted bowl gives
dimples that read as erosion; the raised lip is what makes an impact look like
an impact, and ridged noise has one for free.

Ore weightings scale the **threshold**, not the noise. Scaling the noise would
move ore bodies around; scaling what counts as a vein grows and shrinks the ones
already there — so a world with three times the Pyron has the same veins in the
same places, reaching further, which is what a richer world is.

`worldscheck` generates real chunks for every body and counts them, because a
recipe is a promise and a promise about generated terrain is worth nothing until
somebody measures it. It also asserts that **Cairn is identical block for block**
through the new path, which is why the recipe parameter defaults: people have
built cities in that world.

### Where a block is

The realm is shared, so a base on Aurelith is the *same* base for everybody who
flies there, exactly as the city of Enoch is. That makes a body another
**coordinate** on an edit rather than another save file — one world row, one
ownership story, one socket, and a column that says where. The primary key is
`(worldId, body, x, y, z)`.

The body is validated against the registry rather than taken as free text,
because it is part of that key: an unvalidated one lets a client write into a
namespace nobody else will ever read — a private world hidden inside a shared
one. An unknown name resolves to home rather than erroring, since a client that
has never heard of the system is on Cairn by definition.

The storage arrived before the travel deliberately. It is far easier to add a
dimension to an empty table than to a full one, and this one had two and a half
million rows in it before the system existed.

## The freighter

A light freighter, folded into an item. Aim at open ground and place her.
**Walk into her and she takes off.** Place the key again and she moves to
wherever you are pointing — there is only ever one of her.

She is twenty-eight by thirty-seven by eight, a forked bow and a glazed cockpit
off the starboard side.

### She is a mesh, and only a mesh

The first build made her real blocks on the ground and a mesh only while
flying, borrowing the ark's bargain: blocks can be walked inside, a mesh can
move. It was the wrong trade for a vehicle, and what gave it away was what it
did to a world.

Every landing wrote **fourteen hundred recorded edits**, and a recorded edit is
permanent — the same kind of thing as a wall somebody built. Take off and the
hull stayed behind; land again and a second one was written beside it. A few
test flights left three freighters overlapping outside a house. That is not a
bug in the landing code. It is what happens when a vehicle is *built* rather
than parked.

So she is one mesh. She moves with you, she writes nothing, and setting her down
disturbs the ground no more than a boat riding at anchor does.

**What was given up** is walking around inside her, and it cost less than it
sounds. The inside only ever existed so you could reach a seat.

### Walking into her is boarding

There is no button and no seat to find. What boarding actually means is "I want
to fly", and standing in the ship is an unambiguous way to say it — the same
test the orb craft has used all along, and for the same reason: it is the one
gesture that needs no control and cannot be misread.

The arming rule comes from there too. You are put out *at* the ship when you
land, which would board you again on the very next frame — so boarding is armed
only once you have walked clear of her, with a wider radius than boarding uses,
because a single threshold arms and fires on the same step.

### A hull is a shape, not an inventory

`at(u, v, y)` — "what is at this point of the ship?" — the same field function
the city of Enoch and the garden are written as. It is now the *only*
description of her: the mesh is built by walking it, one box per solid cell,
with fully-enclosed cells skipped since nothing can see them through a hull
nobody enters. There is no cell list any more, because a second description of
the same hull is one more thing to keep in step with the first.

`shipcheck` measures the shape rather than trusting it — headroom, floor, that
the bow fork is really a gap, that the canopy is glazed — and then flies the
part that went wrong: that landing twice moves one ship rather than making two,
that lifting leaves nothing on the pad, and that walking in boards her once
rather than once a frame.

## The voyage## The voyage

Take the seat in the cockpit and press `U`. She lifts, the ground falls away,
the air thins out and the stars come up. Out there the stick is live: turn until
the nose is on a world, and `U` again commits you. A warp, a descent through
that world's atmosphere, and you are down on it — out of the seat, on the ramp,
free to walk away. Get back in and she takes you up again from wherever you are.

### Why it is a state machine and not a scene

The scene system would draw a better launch than this does. It is built for
exactly this — a camera on a timeline, scrubbable, with the ship as an actor —
and it is the wrong tool for the same reason the account is not a film: **a take
restores the world it ran in, and a voyage must not.** You are somewhere else at
the end of it. A launch written as a scene would put you back on the pad the
moment it stopped.

So the cinematic parts are states with a clock, and the clock is all they share
with a scene. What they get in exchange is permanence.

### One state reads the stick

`space` is the only phase that does. Launch, warp and descent are on rails, and
deliberately: a launch you can steer is a launch that can be flown into the
ground, and a landing you can steer is a landing that can miss the planet. Your
job in this loop is to *choose* a destination and to aim at it. Arriving and
departing are the ship's.

Nothing can go wrong, either — no fuel, no failure. The same stance the account
takes: this exists to get you somewhere worth standing, and a voyage you can
lose is a voyage you replay rather than a place you visit.

### The rails are curves, not ramps

Altitude through the launch is **cubed**: she hangs, and then she goes, which is
13% of the climb done at the half-way point. Linear altitude looks like a lift.
The descent is the mirror at a square rather than a cube, so she is braking on
the way down and slowest at touchdown — the cube would drop her like a stone and
stop her dead, which reads as a crash she survived. The warp streaks ramp in and
out on a bell, because starting or ending at full is a cut.

`flightcheck` flies the whole loop and asserts it closes: that sitting down
reaches space, that warping puts you down on a *different* body, and — the one
that matters — that you can take off again from wherever you arrived and get
home. A loop that only runs once is a trip.

### Where the world actually changes

Between the warp and the descent, never at the end of it. The ground you drop
through has to be the ground you are landing on; swapping worlds during the
descent would show you a hillside of the world you left.

`World.travelTo` throws away every loaded chunk, mesh and pending queue rather
than converting any of it. Terrain is a pure function of the seed and the
recipe, so a chunk from Cairn has nothing in common with the chunk at the same
address on Aurelith. The pending queues are the part most easily forgotten: a
chunk half-way through lighting when the drive fired would otherwise finish, and
be meshed into a world it does not belong to.

### Aiming, and what the sky is doing about it

Aiming is a **cone**, not a ray — a few degrees, nearest to centre wins.
Requiring a ray would mean a warp control that mostly refuses, and the choice
being made is *which world*, of which there are eight.

The bodies also swell in space, which is a lie told for one reason. Their true
angular sizes are correct and tiny — a hard point is exactly what a planet looks
like — and a point is not something you can aim a ship at with a mouse. Out
there they are drawn as **targets** rather than as sights, which is what the
cockpit of a ship choosing a destination is actually showing you. On the ground
the true size is restored, so nothing about the view from a hillside changes.

Leaving the atmosphere is one number in the sky shader, applied at the end. It
removes the *air* term specifically — the gradient, the horizon, the cloud deck
— rather than fading the finished picture toward black, which would take the
stars out with it. Everything else in that sky is light arriving from something
real, and none of it should dim on the way up.

### The tunnel

The warp carried a `streak` value on its rail for a while that **nothing
whatsoever drew**, so a jump was four seconds of an unchanged starfield. The
number being right is not the same as anything happening, which is why
`flightcheck` now asserts the geometry moves rather than that the curve is a
bell.

**The streaks are not the sky's stars.** Stretching those was the obvious
implementation and it does not work, for a reason that is geometry rather than
art: the sky is a dome at infinity, so every star on it is the same distance
away. Smearing it gives you a smeared photograph — nothing *passes* you. What
says "moving" is parallax, things at the edge of vision tearing past while
things ahead barely shift, and a dome has no near and no far to tell them apart
with. So the tunnel is its own points, in a volume, at real distances.

**They are lines, not particles.** At this speed a point crossing the frame in
two frames is two dots, which reads as noise. The eye needs the *path*, and a
line segment is exactly that. Length comes from speed, so the same geometry is
a still field at rest and a wall of light at full stretch.

**It is a cylinder with a hole down the middle**, not a sphere. A sphere puts
most of its points behind you where they cannot be seen, and fills the centre of
the view with streaks that have nowhere to go — a star dead ahead does not move
across the frame at all. Clearing the middle leaves the vanishing point empty,
which is what makes it read as somewhere you are going *into*.

Two details do most of the work. Streaks stretch **more the further they are
from the axis**, because that is the shape of real motion and giving them all
one length reads as rain. And they **fade at both ends of the tunnel**, which
hides the fact that they are a recycled loop — points winking into existence at
the far end is the single most obvious tell.

### A reload does not strand you

Only where you are is saved, never what you were doing. Reloading mid-warp puts
you standing on the body you had reached, not four seconds into an animation
with a camera on rails and no ship under it. A journey is not worth resuming;
the place at the end of it is.

Which world you are on is **player** state rather than world state, and that is
the shared-realm answer rather than a shortcut: the ground on Aurelith is the
same ground for everybody, but which of the eight you happen to be on is a fact
about you. Two people in one realm can be on different worlds, the way two
people can be in different chunks.

## Block state and ticks

Chunks carry a `meta` byte per block alongside `blocks` and `light`. A block id
says *what* something is; meta says what condition it is in — a crop's growth
stage today, whatever needs state tomorrow. Kept as a parallel array rather
than packed into the id so the id space stays a simple registry lookup, and
persisted through `block_edits.meta`.

## The camera and the figure

`F5` cycles first person, third person, and a front-facing third person. The
player model is built from boxes carrying the same vertex attributes as chunk
geometry, so it renders through the terrain shader and is lit by the suns, the
moons and the headlamp exactly like the world around it — a separate material
would have left a figure that stayed bright in a cave and flat at noon. Its
proportions match the collision box (1.8 tall, 0.6 wide), so what you see is
what the physics uses.

The third-person camera is pulled in whenever terrain would come between it and
the player, reusing the voxel traversal the block cursor already uses. It snaps
in when blocked and eases back out when clear; easing both ways would let the
camera spend a frame inside a wall on the way in. Block targeting still runs
from the player's eyes rather than the camera, so mining reach does not change
with the view.

## The survey map

`M` toggles a top-down biome map covering 704 blocks around you, with a legend
and a heading marker. It samples the generator directly rather than the loaded
world — terrain is a pure function of the seed, so the map can show ground far
beyond render distance.

Worth knowing if you are looking for a particular biome: the six regions are
**not** fixed quadrants. They are noise fields, so they form irregular patches
that recur all over the world — there are many Void Scars, not one. The map is
the fastest way to see the pattern.

Painting is incremental under a per-frame budget, with a floor of eight rows
per frame: a pure time budget ties the fill rate to frame rate, and the frames
when the map most needs painting are exactly the slow ones, because the world
is streaming at the same time.

## Persistence

### A failed read is not a new player

The guard worth knowing about before anything else here. `loadPlayer` answers
`null` for *every* kind of failure — a 502 from a server mid-restart, a dropped
connection, an expired session — and `null` is **not** the same as "there is no
such player". Until the two were told apart, a reload that landed in a deploy
window looked exactly like a new account: the world booted a fresh start, and
the ten-second autosave wrote it over three weeks of play. The block edits
survived only because they live in a different table.

So `boot` branches three ways, not two — a row came back, the server said there
is none, or the request failed — and `Api` refuses to write at all until a read
has actually returned. `savePlayer` *and* the unload beacon both check it; a
page closing is exactly when a destructive write goes unnoticed. `loadPlayer`
retries six times first, because a deploy takes seconds and the request that
decides who you are has no second chance.

`npx tsx tools/savecheck2.ts` drives the real `Api` through all three outcomes.

### Two authorities over one inventory

The client owns what you are carrying and `savePlayer` replaces the **whole**
snapshot. That is fine while the client is the only thing that changes it — and
it is not, any more: the mint takes ore and gives coin on the server, because a
client that could say what it had spent could say it had spent nothing.

Whoever writes last wins, and the client writes every ten seconds. So every
server-side exchange hands back the counts it produced and the client
`Inventory.set`s them and saves at once. Miss that and the transaction is
silently undone — which is exactly what happened the first time coins were
struck, leaving a Treasury that believed it held two thousand ore for two
hundred coins nobody had.

Postgres, via a small Express API. **Back up before anything destructive:**
`npm run db:backup` writes a timestamped dump to `backups/` and keeps the last
twenty. Automated tests must point `DATABASE_URL` at `stonecraft_test`
(`npm run db:test` creates it) — a test that wants clean state reaches for
TRUNCATE, and TRUNCATE against the live database destroys a world with no way
back. This is not hypothetical; it happened, and it is why the guard and the
backup script exist. The world itself is never stored — terrain
is a pure function of the seed, so only your *deviations* from it are
persisted. The table grows with how much you have built, not with how far you
have walked.

| Table | Holds |
|---|---|
| `worlds` | one row per seed |
| `block_edits` | every placed or broken block, keyed `(world_id, x, y, z)` |
| `players` | position, orientation, flight, time of day |
| `inventory` | item stacks |

`block_edits` stores chunk coordinates alongside block coordinates, so the
common query — every edit in these chunks — is an index range scan rather than
arithmetic over `x` and `z`. The server is otherwise ignorant of world
geometry: the client sends chunk coordinates with each edit, which keeps
chunk-size constants in exactly one place.

Loading has to beat the lighting stage. A chunk's stored edits change which
blocks are solid and which emit light, so if they arrive after the flood fill
the chunk is lit wrong and has to be redone. Chunks are parked with
`editsPending` the moment they generate, and the streaming pipeline refuses to
light them until their edits land. Writes go the other way: they collect in a
map keyed by position, so repeatedly reshaping one block collapses to a single
write, and flush on a timer well away from the frame.

## Light

Two channels, both 0-15, packed into one byte per block. `sky` falls from
above; `block` is radiated by ores, lumen canopy and panels. They are stored
separately so the shader can scale sky by time of day with no remeshing — a
cave stays dark at noon and the surface darkens at night, from a single bake.

The interesting part is removal. When a light source is destroyed you cannot
just clear its cell, because neighbours still hold light that came *from* it.
The removal pass walks outward clearing only cells strictly dimmer than where
it came from, and collects any brighter cell as a seed for the re-propagation
that follows.

Lighting a chunk started at ~180ms and now runs at ~17ms. What mattered, in
order: chunk coordinates became a shift and a mask instead of a divide and a
modulo (chunk width is a power of two, and an arithmetic shift already floors
toward negative infinity); the passes that only touch one chunk's own cells
went straight to the storage arrays; block and light reads fused into one
lookup; the seed pass learned to skip cells that do not border anything darker;
and Solvent stopped emitting light, which had been seeding every block of an
ocean into the queue.

## Sky

Six bodies, each on its own great-circle orbit at its own rate. The suns share a
loose orbital group — spread across independent planes they would almost never
share a single field of view, which defeats the point. All three are up together
about 38% of the cycle, with a median pairwise separation of 40°. Their slightly
detuned speeds still let them drift into and out of conjunction over many days.

A full cycle is 420 real seconds.

| | Suns | Moons |
|---|---|---|
| | Kaine — large, warm white | Halcyon — large, pale |
| | Vesh — blue-white | Ossuary — small, amber |
| | Ruhn — small red dwarf | Vane — tiny, cyan |

## How it renders

- **Meshing.** Hidden-face removal with per-vertex ambient occlusion. Each chunk
  is copied into a padded scratch buffer first so every AO lookup is a flat
  array index rather than a hash lookup. Quads flip their diagonal when AO is
  asymmetric, which removes the seam artifact across shaded corners.
- **Lighting.** One shader pass sums the visible suns and moons, plus a
  sky-tinted ambient. Emissive blocks (ores, lumen canopy, light panels) ignore
  the sun entirely and drive an `UnrealBloomPass` whose threshold sits above lit
  terrain, so only genuinely glowing surfaces bloom.
- **Headlamp.** Propagated light covers caves that contain ore, but a bare
  tunnel still has none of its own. The lamp is a distance-attenuated term
  around the camera that eases to full strength when the player drops below the
  surface and backs off to a trace in daylight.
- **Streaming.** Generation, lighting and meshing run on the main thread under
  a 9 ms per-frame budget, split 20/55/25 by measured cost per chunk (~5 ms,
  ~17 ms, ~11 ms). The split matters: with each stage running to exhaustion in
  turn, a full render-distance backfill spends every frame in the first one and
  nothing reaches the screen until the whole ring is done. Work is pulled
  nearest-first so the view resolves outward from the player. Terrain generates
  one ring wider than it is lit, because lighting a chunk needs all four
  neighbours present.

## The government

Six buildings you can raise, two panels you can open, and two constables who
will come and find you. The law itself lives on the Psalm Radio server — see
**The government of the Stone Realm** in that repo's README — and this side is
where you meet it.

### The seats

Each is a `Plan` sampler like the city and the homestead, raised by the mason
from a plan item, and each is **lit its own colour** so a settlement can be read
at night:

| | Colour | What it is |
|---|---|---|
| **Courthouse** | violet | A raised bench, two stands, twelve jury places, no door |
| **Town Hall** | amber | Round. Eleven seats ringing a sunken floor |
| **Steward's House** | azure | One room, no wall, no gate |
| **Watch House** | ember | A public desk, and three sealed cells |
| **Treasury** | ice | A mint counter, and a vault behind glass |
| **Bank** | verdant | A counter, a window, and a teller |

The colour is not decoration. The first five are institutions of the realm —
one of each, and raising a second *moves* it. A bank is a business: there should
be several, so raising one **adds** it, and it wears the one colour the realm's
own buildings do not.

**Every one of them argues its Article in blocks**, and `tools/*check.ts` asserts
the argument rather than the looks:

- The **Courthouse has no door**, because Article IV §3 holds trials publicly
  and a court that can be shut is not public. The bench is raised exactly two —
  enough to see the room, not enough to be a throne — and the two stands are
  byte-identical, because a room that seated the complainant nearer the bench
  would be arguing the case before it opened.
- The **Town Hall is round** where the Courthouse is axial. A court is
  adversarial; an assembly argues with itself. The speaking floor is the
  **lowest point and in the middle**, so a Member who stands to speak has the
  eleven people with votes arranged *around* them rather than above. It is
  built for eleven because Article II §2 caps the Assembly there — eight chairs
  stand empty, which is a fairly plain statement about how small the realm is.
- The **Steward's House has no wall.** The executive is the branch that can
  seize and banish, and the Constitution answers that with a warrant
  requirement; the building answers it by being the most exposed structure in
  the realm. Every other seat of executive power ever built has been a fortress.
- The **Watch House cells have no gate.** You are carried in and carried out —
  a gap you can walk in through is one you can walk out through. They are lit,
  windowed and benched, because Amendment VIII is not satisfied by a dark box.
- The **Treasury vault is sealed *and* glazed.** Either alone is easy; together
  they are the grille. A solid grille renders as a perfectly good wall, which is
  why the check asserts the glass as hard as it asserts the seal.
- The **bank window is one course high.** Two is a person-sized hole: a body
  needs two clear blocks, so a waist-high counter with a head-height gap is a
  stile you vault straight over into the strongbox.

### The Court panel

**COURT** on the touch rail, or **P**. Always available — a summons is about
something that happened to you, not somewhere you are standing — and the button
**pulses** when something is waiting.

Four tabs, wrapped rather than scrolled, because a tab you have to swipe to
find is a tab nobody knows exists:

- **My causes** — the docket, and above it whatever you owe. Paying comes out of
  your bank balance and is always something *you* do: taking coin to satisfy a
  judgment would be a seizure, and Amendment IV puts seizure behind a warrant.
- **File a grievance** — and the coordinates are never typed. It captures where
  you are standing when the panel opens (frozen then, not at submit, or you
  would be complaining about wherever you wandered to while typing), and the
  respondent is chosen from Members who have actually built nearby. That leaves
  one field needing a keyboard: what happened.
- **Lay a bill** — you cannot pass a law. A Delegate must table it or refuse it.
  What it is *about* is chosen from the clauses of Article II §5 — the whole of
  what the Assembly has power over — and those are shown in full. They were
  clipped at 64 characters until 2026-08-21, which made choosing a subject a
  matter of guessing from half a sentence.
- **The law** — every act the Assembly has passed, whole.

That last tab exists because there was nowhere to read the law. Three acts were
in force and none of their text appeared anywhere in the game, while Article IV
§4 lets the Court sentence somebody under exactly those acts. A realm whose
people cannot read its own law is not asking them to obey it, it is asking them
to guess.

Each act folds open to its full text, the clause that authorised it **quoted**
so the grant can be checked against the exercise, and whichever schedule it
carries — the offences with their ceilings, or the coinage ratio. Acts the
Assembly refused are kept below the ones in force, with the Steward's reason if
he returned it; what was rejected is part of the record too. The Constitution
sits underneath, all seven articles and the ten amendments, each clause carrying
its own citation so it can be quoted back at an officer.

A summons sorts to the top in amber, with ANSWER and DECLINE. Declining is a
real act, not silence.

### Somebody in the buildings

Every civic plan was raised with a post in it — a bench on the dais, eleven seats
in the ring, a place behind each counter — and for a long time only the two
counters had anybody on them, and those two were standing **inside the floor**.

Two separate mistakes, and the second hid the first.

`civic.raise` was handed the block the crosshair landed on, because that is the
only height there is at the moment a plan is laid. The mason then scans the
column at the centre and settles one course *above* the topmost solid block, a
frame or two later once the chunk has streamed in. Everything a plan exports is
an offset from the mason's level, so every civic building sat one course below
where it thought it did and every officer placed by offset was buried to the
waist. The bank behaved perfectly the whole time, because a counter is reached by
distance in x and z and does not care about y. The client now corrects itself
from `mason.level`, exactly as a Tesla coil already did.

The posts themselves were also wrong, in a way nothing could have caught: `SEAT`
in the Courthouse pointed at the Justice's *chair* — two courses of joinery — and
the Assembly's `seatOf` at the benches. There is no sitting pose in this game, so
a body placed on a seat stands inside the furniture. Officers now stand *at* their
seats: the Justice beside the chair at the bench, a Delegate one pace in from
their own numbered place on the speaking floor, the Treasury and Watch staffed
from **behind** their counters rather than shoulder to shoulder with the customer.
`tools/officialcheck.ts` surveys every post — floor under it, air at head height,
inside the walls, and on the Realm's side of the glass.

Who appears comes from `/api/gov/officers`, and **an empty seat stays empty**. The
Assembly seats eleven and three are filled; standing eight extras in the other
chairs would be a lie about how far along this Realm is, and the empty benches are
the most honest thing in the room. The two counters are the exception and are
staffed whether or not a term is running — a teller holds no clause and takes no
term, and the window is open because the building is open.

Each branch wears the crystal its own building is lit with: the Court azure, the
Assembly amber, the Steward ember, the Treasury and the banks verdant. Not
decoration — it is how you tell at a glance which officer you have walked up to.

### Watching the Assembly sit

Stand inside the Town Hall and a strip appears at the top of the screen: **THE
ASSEMBLY SITS IN 12:34**, counting down to the hour's sitting. When it convenes,
the banner says so and each Delegate's words appear in a bubble **over the body
that said them**, one turn at a time, with what they actually did — tabled a
bill, voted, took up a petition — accumulating as chips underneath.

The reason it exists: three officers reasoned about the Realm, disagreed, and
voted, and the whole of it happened inside a Node process on a cron and went to
a log file on a server. The Journal keeps what was *done*, which is right for a
Journal, but a tally is not a debate — it cannot tell you that a Delegate voted
down the bill they had themselves brought back, or why. This is a government
whose entire claim is that its officers are real, and the cheapest way to make
that claim checkable is to let somebody stand in the room.

**Written as it goes, not at the close.** Each turn is saved the moment it
finishes, so a client polling during a sitting sees the second Delegate answer
the first. A sitting that appeared all at once would be a transcript, not a
meeting. A sitting that falls over is closed and marked failed, because a
sitting left open looks exactly like the Assembly thinking very hard, and that
is the one failure a spinner cannot distinguish.

**Paced by length.** A Delegate who answers in a line does not hold the floor as
long as one who writes a paragraph. Tapping the banner moves it on.

**And an hourglass while they read.** Several minutes pass between the sitting
convening and the first Delegate speaking, which without something on screen is
indistinguishable from the Assembly being broken. A considering indicator runs
between speakers as well as before the first — the gap after the second Delegate
finishes is the same gap and needed the same answer.

**The Steward's House works identically.** Same watcher, same bubbles, same
countdown, same considering indicator — one class serving both rooms rather than
a second implementation that would drift. The Steward sits alone, so his is a
single body speaking rather than a ring, but everything a player learns from
watching the Assembly transfers.

The countdown runs on the **Realm's clock**, not the device's — a phone four
minutes fast would otherwise show the Assembly as overdue and then appear to
convene late, which reads as the government being broken rather than the handset
being wrong. Everything here, polling included, hangs off standing in the hall:
a player who never goes near it never makes a single request for any of it.

Bubbles are sprites, drawn without depth testing. The Assembly sits in a ring, so
from most places in the Hall one Delegate is behind another, and a depth-tested
bubble would be half eaten by a shoulder.

`npx tsx tools/watchcheck.ts` holds the two constants that live in two places
each: the sitting minute (a route cannot read a crontab, so the schedule is
written down twice and would otherwise drift by a whole hour while looking
perfectly normal), and the seat numbering — the database counts seats from one
and the ring from zero, and an off-by-one there misattributes a debate rather
than merely misplacing it.

### The Claims Register

The Assembly passed the Uniform Claims and Recording Act on 2026-08-21 and the
world had no register to record anything in — which had a consequence nobody
noticed for a day: section 3 says *"No claim of ground or of a structure is
valid against another Member unless it is recorded in the Claims Register."* With
nowhere to record one, **no claim in the Realm was valid**. The legislature had
legislated a registry into being and the world had not built it.

**CLAIMS**, in the Court panel. It shows whether the ground you are standing on
is claimed, lets you record a square around yourself, and publishes everybody
else's — section 2 requires publication, and section 3 is why that matters: a
claim is valid *against another Member*, and a Member who cannot see it has no
way to respect it.

**Recording does not fence the ground.** This is the important part and the panel
says so on screen. The Realm's blocks are common by design — you can mine
anyone's wall, and the answer to somebody who does is a cause rather than a force
field. Section 3 is a proposition about *evidence*, not physics: a recorded claim
goes to the Court with the rest of the record, and an unrecorded one is something
you assert and cannot show. Reading it as a protection field would quietly
convert a legal system into an access-control list.

Bounds are rectangles, and only rectangles, because section 4 has to be
**decidable**: no claim may be recorded over ground already claimed, and deciding
overlap between two arbitrary regions is a problem the register would get wrong
occasionally and silently. Two rectangles either intersect or they do not.

Every refusal names its section, so a Member who is told no can tell what to
change. Public ground is read out of the **Public Ground Act itself** rather than
hard-coded — repeal the Act and the ground opens up, with nobody editing a file.
Releases and strikings-out are kept beside what they replaced; a register that
forgets what it struck cannot answer the question anybody asks of it later.

Nothing goes in the Journal. The first draft appended an entry and the Journal
refused it for citing a clause that grants a different power — which was the
Journal working. **Recording a claim is not an act of the Realm**: no branch does
it, no clause grants it, and a Member writes in the Assembly's book under a
statute the way one Member pays another under the commerce clause. Same line the
bank ledger draws. `npm run claimcheck` proves the four testable sections against
the real database and puts it back as it found it.

### Signboards

Five blocks of lit glass on a post, and the first thing in this world whose
*content* you write. Craft one from glazing, plate, azure crystal and a cell,
aim at open ground, and it stands up facing you — which is the only heading
anybody wants for a sign, since you place it from where it is meant to be read.

The editor opens the moment it goes up. Standing a blank board up and then
having to discover a second control to make it say anything is two steps for one
intention. After that, walk to it and press **N**, or **SIGN** on the touch rail
— which appears only while you are at a board, the same rule TELLER follows at a
counter.

**Four lines, thirty-two characters each, and the type sizes itself.** One size
for the whole board, because lines each set as large as they individually fit is
a ransom note. Width is guaranteed rather than hoped for: the fitted width goes
to `fillText`, which condenses rather than spilling, so running off the glass is
impossible. The character cap is then chosen so the condensing stays mild —
`signcheck` holds the arithmetic to it and will tell you what the cap has to
become if the board size, the padding or the minimum type ever change. It caught
the first version, where a forty-character line overflowed at the smallest legible
size.

The words are **drawn on a canvas**, not built out of blocks. A legible capital
in cubes is five wide and seven tall, so a four-word line is a wall — and every
cube would be a recorded edit, permanent, in a game that has already had to
unlearn writing structures into the ground once. See the freighter.

The frame takes the world's material and weathers with everything else. The pane
does not: it is drawn unlit at full value, which is the whole of what makes it
read as switched on rather than painted. That split is why a board is a group
rather than one mesh.

Boards belong to the **world**, not to whoever raised one — a sign exists to be
read by somebody else, and kept in your own settings it would be a note you wrote
to yourself. They are per-body, and cleared when you fly: a board naming the road
to the mill has no business standing on an airless moon. Taking one down hands
the item back, because a sign is a thing people reposition twice before they are
happy with it.

The line caps are enforced on the way **in** as well as out. The blob is the
world's and a client wrote it; a cap that only lives in the panel is a cap
enforced only against the honest.

### Amending it

The Assembly can only legislate on subjects the Constitution lists. That list was
short, and the first instinct on running out of it was to extend it — which is
the one thing a legislature may never do to its own charter. **Article V exists
for exactly this**, and using it instead is the difference between a constitution
and a wish list.

**AMEND**, in the Court panel. It shows every amendment currently seeking
seconds, every one before the Members, and what is already in force.

Two thirds of the Delegates must call for an amendment before it reaches anybody
else; three quarters of the Members voting carry it, over a three-day poll. Those
are Article V's own numbers, not tuned ones.

**Ratified amendments are a database overlay, not an edit.** The Constitution
stays in TypeScript where `constitutioncheck` can hold it to account, and
`subjectsInForce()` merges what has been carried on top of it. An amendment that
rewrote the source file would make the charter a thing whose history lives in
`git log`, and the whole argument of this system is that the charter is data you
can cite.

**Delegates propose amendments when nothing is before them.** Given the record —
the acts in force, the causes decided, the claims recorded, and the full
catalogue of everything craftable in the Realm — an idle Delegate evaluates
whether the charter has kept up with the world and proposes accordingly. This is
what turns three officers on a cron from a queue-processor into something that
notices.

That produced one bug immediately and it is instructive. The brief did not list
amendments already standing, so three Delegates independently proposed the same
one, three times. Telling them to *join one of these* instead produced three
Delegates each joining a different one — and therefore three open questions where
there should have been a single amendment with three seconds. It now refuses a
duplicate clause id outright and names the first standing amendment specifically.
**"Join one of these" is not an instruction to three agents acting at once.**

As of 2026-08-24: two amendments ratified — offences against the person, and the
protection of public works, land and waters — one before the Members, and **the
Constitution itself ratified** under Article VII §1 by the Members' own vote.
Before that the government had been running on it under the provisional clause.

### Roads

A **Road Stake** lays 21-block-wide road in sweeping curves, from a hand-drawn
design. It is laid in two acts — a stake where it starts, and a second placement
where it should reach — because a road that follows your feet is a path, and the
point of a road is that it is *planned*.

A new run leaves along the heading the last one finished on and turns into its
bearing, which is the whole reason a road sweeps rather than cornering at the
join. A wireframe preview shows the run, the curve and the grade before a single
block is placed.

Four things it got wrong first, all reported from play and all now checked by
`tools/roadcheck.ts`:

- **Holes on the curves**, from sampling the centreline too sparsely.
- **The tangent swept 190° the wrong way**, because the leave angle was computed
  from the wrong side of the centre.
- **It could not turn.** Arc-then-tangent gives you a road that goes straight
  with minimal deviation; arc-*through*-target is what lets you corner.
- **It followed the ground.** *"If I go over a crack or hump in the ground it
  follows the ground and my road has humps and cracks."* A road is a surface you
  cut *into* terrain — so it now grades, with a maximum, and cuts and fills to
  hold it.

Roads are recorded against the Realm, because the Assembly legislated about
laying them before there was anything to lay. Twelve are on the ground.

### Blows, and what was on the ground

Members can strike each other. **Damage is construed as consensual unless a
complaint is filed** — which is a legal position rather than a combat setting,
and it is the only one consistent with a Realm whose answer to force is a cause
rather than a rule preventing it.

The trust boundary is the important part. A blow is recorded by the **socket**,
not by the client that swung: the relay already knows both parties' positions and
decides whether they were close enough for the blow to have landed, so what is
kept is a blow that *happened* rather than a blow somebody claimed. The same line
this codebase draws everywhere — a client may say *that* something was built,
never *who* built it.

Death drops everything you were carrying, and **the heap itself goes in the
record**: what was on the ground, where, and whether another Member took it. A
blow proves the force; this is the only thing that can show the taking, which is
what dispossession actually is. Written whether or not anybody is ever accused —
a heap that lies untouched is the answer to the charge as much as one that
vanishes is evidence for it.

It is fire-and-forget on the socket. A blow that fails to write is a gap in the
Court's evidence and nothing else, and putting a database round trip in the path
of a sword swing would trade a fight that stutters for a fight the record missed.

### The constables

A warrant is served at an address. Two of them leave the Watch House on foot and
go to **your hut** first — the one place the realm can reasonably know about —
and if you are not there they sweep an expanding ring around it, eight points at
a time. They only see you within 34 blocks.

They walk at 5.2 and you sprint at 6.4, so **running works**, and the check
asserts it: if "a Member who keeps running is not caught" ever starts failing,
somebody has made the pursuit unloseable and the arrest is a teleport with a
delay. There is no pathfinder, deliberately — one that solved a maze would make
hiding pointless, one that gave up at the first wall would make it trivial.

When one of them reaches you, everyone is carried to a cell at once. The
interesting part of an arrest is whether it happens; watching three figures
retrace two hundred blocks in single file is not.

You can also walk into the Watch House and give yourself up, which is recorded.

### Money

**Silver Ore** is new, and it is the last block id there is: 64 blocks, 0..63,
`ITEM_BASE = 64`. Anything further needs the item space renumbered.

Gold comes in two forms and the mint takes either — **Aurelite Ore**, the deep
mined ore, and **Gold**, the metal itself out of Eden. It spends the refined
first, because the ore is worth keeping for the things only ore makes.

**Coins are not craftable.** Article II §5 c3 reserves coining to the Assembly
and §7 forbids a settlement to coin its own, so a workbench recipe would let
every Member do what the Constitution reserves to the realm. They come from the
mint. Dropped, they lie as a disc rather than a cube — the one item in the game
whose silhouette everybody already knows.

**TELLER** appears on the rail only at a counter, because banking is a place you
go to. Deposit, withdraw, send, and — at the Treasury alone — mint. Every amount
is a **stepper**, never a text field: typing a number on a phone costs a
keyboard, half the screen and a dismiss, to say "five". The account page shows
the realm's liabilities and its specie beside your own balance, so the hard-money
claim stays checkable by the people holding the coin.

### Where the buildings are remembered

`game/civic.ts` records a seat's **origin and heading**, not its parts, and
applies the mason's own transform — which is its own inverse. Storing the
transform means the Watch House can grow a fourth cell without anything else
needing to know.

Recorded when the mason is *set going*, not when it finishes: a building takes
ninety seconds to rise, and a warrant served in that window would find no
station to muster from.

## The Stone Realm — running inside Psalm Radio

StoneCraft ships two ways from one source.

```bash
npm run dev            # standalone: Vite + the Express API on :8787
npm run build          # standalone bundle, served from /
npm run build:realm    # the realm bundle, copied into Psalm Radio's public/
```

`build:realm` is `vite build --mode embed` plus a copy. The only difference
between the two builds is the base path every asset URL is written against —
`/stonecraft/` instead of `/` — and the game itself has no idea which one it is
running as.

The API base follows from that base path rather than being configured:
standalone it is `/api`, where the Express server lives; embedded it is
`/api/stonecraft`, because the station already owns `/api/tracks`,
`/api/stream` and a dozen others. Neither build has to be told which it is.

### Identity

`PLAYER_NAME` used to be the literal string `'local'`, which meant every player
in the database was the same row. It is now whatever `/whoami` says, resolved
once at boot:

- **standalone** — the Express server answers `local`, and solo play is
  unchanged
- **embedded** — a Next route reads the Auth.js session cookie and answers with
  the signed-in user id

The client never asserts who it is. A client that can name itself can name
someone else, and a save keyed on a name the browser chose would let anyone
open anyone else's.

### One realm, one seed

Terrain is a pure function of the seed, so a shared world means a shared seed.
The realm's seed is the **server's** to decide: `/worlds/latest` hands it out
before the client generates anything, and `POST /worlds` refuses any other seed
with a 409 rather than letting a player build in ground nobody else can see.
Refusing drops that client into offline mode, which is the safe failure — the
alternative is edits landing in other players' worlds at coordinates that mean
something completely different there.

Deploying: run `npm run build:realm` here **before** `./deploy.sh` in
Psalm-Radio, or the realm ships with a stale bundle.

### Seeing each other's tools

`ToolEffects` owns exactly one beam, one blade and one muzzle flash, which is
right for what it is — the effects of the tool in *your* hands, of which there is
always precisely one. It has no idea how to draw two.

So in a multiplayer world nobody could see anybody else use anything. A player
cutting a seam forty blocks away was a figure standing still with its arm moving,
and so was ARC. **The only person who could see a Flux Lance fire was the person
holding it.**

`render/world-beams.ts` is the pooled version, keyed by owner, using the same two
nested cylinders the first-person beam does — so you cutting and somebody watching
you cut are looking at the same weapon. Each carries its own flicker phase; two
players side by side pulsing in unison would look like one effect drawn twice,
which is what it would be.

The protocol carries **what you are holding and whether you are using it**, sent
only when either changes. Positions go out twelve times a second; reaching into
your bag happens twice a minute, and putting the tool in the position packet would
pay continuously for news that rarely arrives.

The aim point is **not sent at all.** That is the expensive one, because unlike
the tool it changes every frame — and it is unnecessary: yaw and pitch already
stream with position, so the receiving client raycasts to whatever is in the way.
The same calculation the shooter's own client did. Nothing new goes on the wire
per frame.

### Seeing each other

A WebSocket layer carries two things and nothing else: where the other players
are, and what they just changed.

It is deliberately **not** the record. Edits are still written and read through
the HTTP API exactly as before — what comes down the socket is a *preview* of a
write that already happened somewhere else, applied locally so a wall appears
as it is built rather than on the next chunk load. That is why losing the
connection is survivable: you stop seeing people, and nothing about the world
becomes wrong. Reconnecting re-syncs nothing, because the database was never
behind.

Positions are broadcast on an 80ms tick rather than relayed per message. Ten
players moving at 12Hz is 120 messages a second inbound, and forwarding each to
everyone else would square that; one frame carrying every position is linear,
and it arrives on a cadence the client can interpolate against. Peers are drawn
with the same `PlayerModel` as your own figure in third person, lit by the
chunk they are standing in, with a name tag that stays legible through terrain.

```bash
npm run dev             # realtime rides along on the API server at :8787
```

Standalone there are no accounts, so the socket admits every connection as
`local` and you see exactly one peer — yourself, which the client drops. It is
wired up anyway so the multiplayer path is exercised in development rather than
existing only in production.

### How the socket knows who you are

It does not know what Auth.js is, and that is on purpose. Teaching it would
mean handing it `AUTH_SECRET` and pinning it to next-auth's token format, so
every session-strategy change became a change in two codebases.

Instead an authenticated Next route mints a **one-time ticket** valid for
thirty seconds; the browser presents it on connect; the socket redeems it with
`DELETE ... RETURNING`, which is what makes it genuinely single-use — two
connections racing the same token cannot both come back with a row, because
only one delete can succeed. Tickets travel in a URL, where they can end up in
a proxy log; by the time one could be read out of a log it has already been
spent.

Under nginx:

In production the socket is **not** run from this repo. `build:realm` copies
`server/realtime.ts` into Psalm Radio's `socket/`, which ships with that site's
own deploy and runs under systemd as `stone-realm-socket` — one deploy, one
`.env`, one place secrets live. The copy is generated and stamped as such, so
the protocol has exactly one source and the two halves that speak it cannot
drift apart. See `deploy/stone-realm-socket.service` there.

## Known limits

The honest edges of this build, roughly in the order worth fixing.

The one that used to head this list — *ten of the twenty-four creatures barely
move in the creature preview* — is gone, and how it went is worth a line.
`previewcheck` was measuring **pivots**, via `getWorldPosition`, and a pivot
never moves however hard the limb hanging off it swings. The animals had been
animating correctly the whole time. It now measures the geometry's bounding-box
centre in world space and passes.

1. **Two players in the realm at the same time overwrite each other's world.**
   The socket carries three things — positions, appearance, and block edits —
   and blocks are the only one of them that is also *written* through the API.
   Everything else that is not implied by a block rides in a single JSONB
   document per world: both drakes, the released sealife and birdlife, the
   units, the village, the figures you stood up, the ark, the voyage, the
   moored hulls, the gates, the year, the domains and the spine. Every client
   rewrites that document from its own local simulation every ten seconds.

   Two guards are already on it and neither covers this. Merging by key stops
   an old client *deleting* a subsystem it has never heard of. The session
   claim stops a superseded tab **of the same player** writing a frozen
   snapshot over a live one. But player B's claim is B's own and passes, so B's
   ten-second write lands B's copy of the village and the drakes on top of
   whatever A just did to them. Alone it is invisible; with two people it is
   silent loss.

   The fix is not another guard. Block edits got this right by being addressed
   — one row per cell, so two writers touching different cells never meet — and
   the rest of the world needs the same treatment: subsystems addressed
   separately and written by whoever owns them, rather than one document owned
   by whoever saved last. There is also no size cap on the blob.
2. **Nothing makes a sound.** `DRAKE_AUDIO` in `main.ts` is false, so no audio
   context is created; `audio/drake-voice.ts` is a placeholder synth that is
   never constructed. `SoundStage` plays a film's score, layers and cues, and
   that is the whole of the audio in this build — in ordinary play there is no
   mining, no footstep, no tool, no weather and no creature. The behaviour that
   would drive it is all running and reporting: the animals still decide when
   they *would* call, and still queue it. See **Sound — currently off**.
3. **The year does not advance.** `calendar.ts` moves it for nobody — it is set
   explicitly and stays where it is put. So the account is a timeline you scrub
   rather than one that passes, and every dated chapter waits on a hand. The
   year is world-scoped and saved with the world, so making it run is a rule
   about rate and a decision about what a day is worth, not a change of shape.
4. **Generation, lighting and meshing all run on the main thread.** A per-frame
   budget split three ways keeps it from hitching, but filling the full render
   distance takes some seconds of wall clock and the world resolves outward
   from the player. Moving the pipeline into a worker would remove that. There
   is no `Worker` anywhere in this codebase.
5. **Block light is monochrome.** A Pyron vein and a Flux vein light their
   caves the same warm colour, because propagating three channels triples the
   flood-fill cost. The blocks' own faces still glow their real colour.
6. **One draw call per chunk mesh.** ~500 at render distance 9. Fine on a real
   GPU; merging chunks into larger buffers would help low-end hardware.
7. **Two systems are written, paid for and switched off.** `SHADOWS` and
   `WATER_FLOW_ENABLED`, both in `main.ts`, both false. Each is off completely
   rather than idling — with `SHADOWS` false the height field is never blitted
   and the shader's guard fails before a single fetch — so they cost nothing
   but the reading. Turning either back on is one word, and neither has been
   through a session since.
8. **A rotating contraption has no collision.** Its blocks have left the voxel
   grid, so you fall through them while they turn. Fine for a lamp housing
   overhead; not yet fine for a moving platform you want to stand on.
9. **Rotation is about the vertical axis only.** The pancake lies flat and the
   shaft runs up. Horizontal axes need an orientation on the hub.
10. **No belts, pulleys, ropes or weights yet.** The VFD covers speed control;
    moving power across a gap and storing it are still to build.
11. **The account runs to Babel and no further, and two people speak.** The
    spine is twenty-five chapters, the garden through the tower, and the
    pre-flood era was deliberately taken end to end before anything after it
    was touched. Every one of the eighty-six figures is a valid avatar, but
    the speaking harness has shipped for Adam and Eve — and speech only, with
    no tools, on purpose. Adding a voice is a record on a figure; adding an era
    is chronology, domains and chapters behind it.
12. **Eighty-one checks and nothing that runs them.** `tools/` holds a check
    per subsystem and they are thorough — `chronocheck` re-derives Genesis 5
    against its own stated totals, `drakepair2` steps both animals in one field
    to see whether the emergent parts emerge. They are also hand-run scripts
    with no runner, no `npm test` and no CI, so a regression is caught exactly
    when somebody remembers which check covers it.
13. **One bundle, unsplit.** 1.3 MB of JavaScript in a single chunk, most of it
    Three.js, fetched in full before the first frame. It is behind a membership
    gate and a deliberate click, which is the only reason this sits last.
