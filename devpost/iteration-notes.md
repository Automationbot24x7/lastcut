# LastCut iteration notes

## Round 1: polish (25 Nov 2026)

v1 worked but looked like a placeholder. This round makes it look and feel like a finished tool, keeps every done criterion passing, and adds a few things a real printmaker would expect.

### What changed and why

**The test print now lands beside the block, the right way round.**
In v1 the print stood up behind the block, so the block had to carry the picture upside down. Now the print works like a real pull: the paper appears face down on the inked block, its near corner lifts first, and the sheet turns over the block's right edge and lands face up on the mat to the right, the same size as the block. Turning a sheet over sideways is exactly what flips a print left to right, so the block now shows the picture mirrored left to right and the print shows it the right way round. Nothing is upside down any more. The test print folds away (lifts and fades) when you start carving again.

**Smooth carve edges.**
The carve grid is now 1 mm cells (v1 used 2 mm), and every texture is drawn at 0.5 mm with softened edges, so cuts read as smooth curves at a seated distance. Carved areas look cut into the lino: a darker floor with light catching one wall and shadow on the other.

**Clean ink on dark paper.**
Flat, bright orange and violet ink with a very faint mottle, on dark paper with a soft fibre grain. The v1 dark speckles are gone. Violet prints over orange, as it would on a real press.

**A stray mark you cannot miss.**
A missed ridge prints as solid ink in exactly its own shape. A pink outline pulses gently around that spot on the print and around the same spot on the block, so you know where to carve.

**A cutting mat instead of the brown slab.**
A real-size 60 x 45 cm mat with faint light grid lines. It is mostly dark on purpose: the glasses show black as see-through, so on device only the grid shows and the block and print stand out.

**The lino block.**
Pale grey-green lino with a fine grain, 1 cm thick, with a bevelled rim around the 20 x 15 cm picture area. Printmakers bevel block edges so they do not print, and here the rim is also where you grab the block.

**Carving feel.**
A small V-gouge (beech handle, brass ferrule, steel blade) sits on the pointer and follows the pinch-drag, leaning back along the stroke and trembling slightly while it cuts. Little lino shavings curl off the blade and land on the mat beside the block. A soft scraping sound plays while the blade is actually cutting and goes quiet when it glides over lino that is already cut.

**The guide is welded to the block.**
Pinch the bevelled rim along an edge to slide the block on the mat; pinch it near a corner to turn it (up to 60 degrees each way, so the print stays readable). The carve guide, carved areas, stray pulse, gouge and the print beside the block all move with it, because they are all attached to the block. The button panel follows the block's position so it stays in front of it, without turning.

**First use and progress.**
A short line above the block, "Pinch and drag on the glowing area to carve", fades out after the first cut. Beside the block's far left corner, two swatches show the colours, a ring around the active one fills as that colour is cleared, and a label reads "Colour 1 of 2" (then "Colour 2 of 2", then "Both colours printed"). The guide now uses diagonal hatching inside the glowing outline, the printmaker's usual mark for "cut this away".

**New artwork.**
A new two-colour design: a plump bird on a thick branch with leaves and a big sun, all bold, chunky shapes that are easy to carve with a mouse. The bird's wing stays violet inside the orange body, a small reduction-print puzzle for colour 2.

**Cleanup.**
Removed `tempAssetGen/` (old sound generator scripts, not used by the Lens) and the preview helper object from the scene.

### How the art is made

- The image service in our toolchain was out of quota for this round (until 26 Nov, 8:57 pm), so the design was drawn as flat vector shapes by `tools/draw_art.py`, in the same three colours the brief asks for.
- `tools/art_to_masks.py` turns any three-colour picture into the paper, orange and violet masks (`Assets/Textures/masks/`), the 1 mm carve grid the Lens uses (`Assets/Scripts/LastCutArtData.ts`) and the two glowing guide textures. A generated image can be swapped in later by saving it as `Assets/Textures/gen/LinoArtBirdBranch.png` and rerunning that script.
- `tools/make_textures.py` makes the lino surface and the cutting mat. The paper grain is made in the Lens itself.
- No picture contains text, logos or watermarks.

### Layout (seated, eyes at the origin)

- Mat centre 47 cm ahead and 17.5 cm below the eyes. Block centre about 50 cm from the eyes, slightly left of straight ahead; the print lands to its right with a 2 cm gap.
- The glasses' view is narrow (about 30 degrees across in the preview), so block and print do not fit in view at once. The turning sheet leads the eye to the right, and a small head turn (about 20 degrees) shows the whole print.
- The button panel sits flatter and nearer than in v1, so it no longer covers the near edge of the block.

### Test results (LEAF, preview, run once each at the end)

| Scenario | Result | Evidence |
|---|---|---|
| c1 block and mirrored guide | PASS | block 49.9 cm from the eyes, 16.5 cm below; 3935 target cells, 0 mismatches against the art mirrored left to right; hint and "Colour 1 of 2" showing |
| c2 drag clears only where dragged | PASS | 866 cells carved, 0 outside the stroke band; hint gone after the first cut |
| c3 test print shows missed ridge | PASS | 204 stray cells on the print and the block, 0 print vs block mismatches, 201 ink cells where the ridge was missed |
| c4 fix ridge, clean print, next colour | PASS | 0 left to carve, 0 strays, clean test print, colour 2 guide 0 mismatches, label "Colour 2 of 2" |
| c5 final two-colour print | PASS | final print matches the artwork on 96.4% of pixels, chime played |
| c6 grab, slide and turn the block (new) | PASS | slid 4.2 cm; guide, carved cell, stray pulse and print all moved the same 4.2 cm; turned 20.9 degrees with no drift; print stayed 22.6 cm beside the block; a cut after the move landed on the right cell |

### Still open

- The print lies flat on the mat, so from a seated angle it looks foreshortened. A gentle curl of the paper or a slightly higher viewpoint could help.
- Turning by wrist rotation is not used; turning is by pinching a corner, which also works with a mouse.
- Feel unproven without glasses: carving comfort, real hand tracking near the block, and how the dark mat reads on the display.

## Round 2: one view, crisp prints, glasses view (25 Nov 2026)

An outside review of round 1 scored it Design 6, Technical 7.5, Innovation 8.5, Presentation 5.5. Its biggest point: the block, the print and the buttons did not fit in the glasses' view together. This round fixes that and the other things it found, and keeps every done criterion passing.

### What changed and why

**Everything fits one view. The print now stands behind the block.**
In round 1 the print turned over sideways and landed flat on the mat beside the block. Block plus print came to 45 cm across, and the glasses only show about 30 degrees, so you had to turn your head to read the print, and the flat print looked squashed from a seat. Now the proof is hinged along the block's far edge, like paper taped to a registration board: its near corner lifts first, the sheet turns up over the far edge and comes to rest leaning back at 60 degrees just behind the block, facing you, like a proof on a stand. The block is now 16 x 12 cm (a common lino size). From a seat about 55 cm away, looking down about 30 degrees, block, standing print and buttons together take up about 20 x 23 degrees of the 30 x 37 degree view (measured by the c3 test).

Turning a sheet over the far edge flips it top to bottom, so the block now carries the picture upside down and mirrored, and the print reads the right way round: not mirrored, not upside down. That is exactly what a real pull does.

**Crisp final prints.**
- The drag is smoothed with a lazy-mouse string: the gouge tip follows the pointer only once it is pulled 3 mm, so a shaky drag becomes a smooth cut.
- The cut snaps to the guide line. While the gouge tip is on the glowing area or within 3 mm of its edge, the cut stops at the line, and a sliver thinner than 3 mm left against the line is closed. A tip that strays further out cuts for real, and an area you skip is never touched. The cursor ring shows which: cool white while the snap holds the cut, warm amber when it would cut for real.
- Result: the c5 test's final print matches the artwork on 99.6% of pixels (96.4% in round 1). Without the snap, the same careful carving on the new, more detailed art would match 80.7% (checked in a simulation of the carving code). A skipped ridge still shows as a stray mark (c3: 203 cells left standing, one stray spot).

**New artwork, still drawn by script.**
`tools/draw_art.py` now draws a hand-carved lino look that is still easy to carve with a mouse: chunky wedge sun rays, bold leaves with an uncarved centre line, a few gouge strokes carved into the sky, bark lines on the branch, a forked tail and a wing with two feather lines. Every outline wobbles a little, like a hand-cut edge. The beak now stands 1.7 cm clear of any other dark shape (round 1 had it touching a bump on the branch). It keeps the three regions (paper, orange, violet), and `tools/art_to_masks.py` still turns any three-colour picture into the masks, guides and carve grid, so a generated design can be swapped in later.

**Glasses view.**
A Glasses toggle on the tray fades the stand-in block to 10% and hides the stand-in mat, gouge and shavings, so only the guide, the carved areas and the stray marks show, as they would over a real block on real glasses. Off by default; carving still works while it is on.

**Smaller, craft-specific controls.**
- The tray is about 40% smaller (15.8 x 3.5 cm, round 1 was 16.4 x 5.8 cm) and leans on the mat against the block's near edge. It follows the block when you slide or turn it. A tray half the size could not fit "Show finished picture" on one line at a readable size, so we stopped at this size.
- The colour marker (two swatches, progress ring, "Colour 1 of 2") moved into the tray's status line, so nothing floats behind the block where the print now stands.
- New icons, drawn as SVG (`tools/make_icons.py`, sources in `tools/icons/`): a print with a peeling corner for Test print, a brayer roller for Print this colour, an eye for Show finished picture, and glasses for Glasses view. The office printer, paint brush and photo icons are gone.
- Every label fits on one line. The toggle reads "Glasses" because "Glasses view" did not fit its button.

**Shavings.**
Seven different curl shapes (different turns, curl size, width and corkscrew drift). A curl rolls up out of the blade while you cut, pops off near the tip, falls onto the block or the mat beside it, rests a while and shrinks away. No more identical rings.

**No dark shadows.**
What looked like a black shadow under the gouge was the carved groove, which round 1 drew dark. An additive display cannot show dark marks, so carved areas are now a light, fresh-cut tone with a bright rim on the lit wall. A faint warm glow sits under the gouge tip where it meets the lino, brighter while it cuts.

**Smaller fixes.**
- The cutting mat's material had lost its texture link (it showed pink in Lens Studio). Relinked.
- The first-use hint fades while a print or the finished-picture ghost stands behind the block, then comes back if you have not cut yet.
- "Show finished picture" now shows the ghost on the stand, where the print appears.

### Demo setting for the video

- **Environment:** Lens Studio's interactive preview offers six simulated scenes: Evening Outdoor (the street we used before), Sunlit Outdoor, Plane, Sunlit Room, Evening Room and Colorful Home. Choose **Evening Room**: a tidy living room in warm evening light, with a low round table right under the cutting mat and a wooden sideboard behind. Sunlit Room is the same room by day, but the preview mimics the glasses' additive display, so the bright room washes out the dark paper, the mat and the button text. Colorful Home is busy and bright, with a chair in the middle of the view. To set it: in the Preview panel, choose Interactive, then the Evening Room scene.
- **Hiding the LEAF test text:** the green line at the top of the preview ("RUNS ...", "[c3-...] PASSED") is the LEAF test framework's own on-screen log. It only appears while a test scenario runs and fades out about 5.5 seconds after the result. Before recording, press the preview's reset (or wait a few seconds after the last test). Nothing in the Lens shows it otherwise, so a normal recording has no test text.
- **Viewpoint:** look down at the block from the start position (right-drag), so the block, the tray and the standing print are all in frame.

### Test results (LEAF, preview, final run once each)

| Scenario | Result | Evidence |
|---|---|---|
| c1 block and mirrored guide | PASS | block 54.7 cm from the eyes, 28 cm below; block and tray span 20.4 x 10.8 degrees; 2952 target cells, 0 mismatches against the art mirrored top to bottom |
| c2 drag clears only where dragged | PASS | 610 cells carved, 0 outside the stroke band; hint gone after the first cut |
| c3 test print shows missed ridge | PASS | proof 10.2 cm behind the block, tilted 60 degrees, facing the eye (0.99); block, proof and tray span 20.4 x 23.3 degrees; 206 stray cells on print and block, 0 print vs block mismatches |
| c4 fix ridge, clean print, next colour | PASS | 0 left to carve, 0 strays, clean test print; colour 2 guide 0 mismatches |
| c5 final two-colour print | PASS | final print matches the artwork on 99.6% of pixels, chime played |
| c6 grab, slide and turn the block | PASS | slid 7.2 cm and turned 26.2 degrees; guide, carved cell, stray pulse and print all moved together; print stayed 11.8 cm from the block centre |
| c7 glasses view (new) | PASS | block opacity 0.10, mat hidden, a cut still lands, gouge hidden; everything back after the second press |

### Captures

`_notes/shots/r2-1-block-guide.png`, `r2-2-test-print-stray.png`, `r2-3-final-print.png`, `r2-4-carving-feel.png` and `r2-5-glasses-view.png` (new), all in the Evening Room from the seated viewpoint.

### Still open

- The tray text is small (readable in the preview, about 0.25 degrees tall). Comfort on real glasses is unproven.
- The proof stands on its own without a drawn stand. A thin easel prop could make it read even more like a proof on a stand.
- In this session Lens Studio's preview stopped responding once, right after the inspection helper was added while the bright Sunlit Room scene was loaded. A restart fixed it, and it did not happen again with the Evening Room.
- Feel unproven without glasses: carving comfort, hand tracking near the block, and how the light carved areas read over a real grey block.

## Round 3: legibility and grounding (25 Nov 2026)

An outside review of round 2 scored it Design 7, Technical 8.5, Innovation 8.5, Presentation 6, and said it still looked like a developer test scene: a muddy stray mark, tiny tray text, a grey grid everywhere, a proof floating in mid air, a low-poly gouge and shavings like wire springs. This round fixes how it reads at a glance. The artwork is unchanged; a new illustrated design comes next round.

### What changed and why

**A stray mark you cannot miss.**
The pink outline on orange ink looked like a smudge. The pulsing outline is now a bright white ring with a thin dark navy halo on both sides, on the print and on the block. White with a dark edge stands out on orange, on violet, on the pale lino and on the light carved grooves alike. We chose white over cyan because the carve guide is already cyan: a cyan ring on the block would melt into the guide line around the very spot it marks. On the glasses the dark halo adds no light, so only the white ring shows. The ring is wider than before and pulses from 40% to full. On the print there is no tint inside the ring any more, so the stray ink itself shows clearly.

**A tray you can read at a glance.**
- Every status line is six words or fewer, at about twice the round 2 size (34, was 18), on one line: "Colour 1 of 2: carve the glow", "All carved. Pinch Test print", "1 stray mark: carve the pulse", "Clean. Print orange", "Orange printed. Now carve violet", "Colour 2 of 2: carve the glow", "Finished: your two-colour print".
- The small "Colour 1 of 2" label beside the swatches is hidden, because the status line now says it. The two swatches and the progress ring stay.
- The button to press next gets a pulsing cyan ring (the guide's colour, which already means "act here") and a cyan label: Test print once a colour is all carved, Print this colour after a clean test print. While there is carving to do, no button glows.
- Disabled buttons fade their icon and label to a quarter, so they clearly look off.
- Finished is obvious: the status turns gold, the tray gets a gold border, and Test print and Print this colour both go dim. Show finished picture and Glasses stay on.
- The tray grew only as much as the bigger line needed: 3.75 cm tall (was 3.5). Block, standing proof and tray still take 20.4 x 23.5 degrees of the 30 x 37 degree view (c3).

**Grounding: a craft table, not a test scene.**
- The grey grid was our own cutting mat texture, not a preview floor or grid overlay: a 60 x 45 cm mat with bright grid lines and diagonals that filled the whole view. It is now an A3 self-healing mat (45 x 32 cm, a common size for printing at a table) in deep green, with a very faint 1 cm grid and slightly stronger 5 cm lines, a border band with ruler ticks, and four light L-shaped registration marks near the corners. No diagonals, no bright lines. Its edges now sit in view, with the room's table around it, so it reads as a mat on a table. Being dark, it adds almost no light on the glasses, where only the light ticks would show.
- The standing proof now has a stand: a pale ash easel with two legs just outside the sheet's sides, a crossbar behind it, a rail on the mat, and two small L-clips over the sheet's side edges. It comes up with the proof (or the finished-picture ghost) and goes with it, so no empty frame stands behind the block while you carve.
- The dark frame around the proof turned out to be the paper itself: we checked it pixel by pixel, and the band is the sheet's 0.8 cm margin in the paper's own colour, with nothing behind it. A real print has that margin too (the block's bevelled rim does not print), so it stays, and the sheet now has a thin pale cut edge so it reads as a sheet of paper and not as a frame.

**Glasses view looks anchored.**
In Glasses view thin white L ticks mark the four corners of the block's 16 x 12 cm carving area, and the proof's four corners while it stands. On real glasses the guide, the grooves and the print then sit inside a marked rectangle on the real block instead of floating. The stand-in stand fades out with the mat. The tray's plate lightens from near black to a slate grey, so it still reads as a plate on the display; the white text stays easy to read on it.

**Gouge and shavings.**
- The gouge handle is smooth now: the lathe shares one ring of vertices per profile point with proper normals (32 sides, a 20-point mushroom profile), so light rolls over it without facets. The beech is a warmer, softer brown.
- The shavings are wide, thin strips that lie flat along the cut for a moment and then roll into a low, flattened curl of under one and a half turns. Their inside is the pale fresh-cut lino colour. They hop only a little and land within about a centimetre of the cut, lying low. They read as lino curls, not springs.

**Tests now check the new states.**
c3 checks the proof stand and that no button glows while a stray mark waits. c4 checks the glow moves to Test print after the fix and to Print this colour after a clean test print, with the status "Clean. Print orange". c5 checks the finished look (gold, both buttons off, the status). c7 checks the corner ticks and the lighter tray in Glasses view, and that both go back.

### Test results (LEAF, preview, final run once each)

| Scenario | Result | Evidence |
|---|---|---|
| c1 block and mirrored guide | PASS | block 54.7 cm from the eyes, 28 cm below; block and tray span 20.4 x 10.9 degrees; 2952 target cells, 0 mismatches against the mirrored art |
| c2 drag clears only where dragged | PASS | 472 cells carved, 0 outside the stroke band; hint gone after the first cut |
| c3 test print shows missed ridge | PASS | 206 stray cells on print and block, 0 print vs block mismatches; proof 10.2 cm behind the block, tilt 60 degrees; span 20.4 x 23.5 degrees; stand shown, no glow, "1 stray mark: carve the pulse" |
| c4 fix ridge, clean print, next colour | PASS | glow on Test print after the fix, on Print this colour after the clean print ("Clean. Print orange"); colour 2 guide 0 mismatches |
| c5 final two-colour print | PASS | final print matches the artwork on 99.6% of pixels, chime played; finished look on, Test print and Print this colour off |
| c6 grab, slide and turn the block | PASS | slid 3.9 cm and turned 16.8 degrees; guide, carved cell, stray pulse and print all moved together; print stayed 11.8 cm from the block centre |
| c7 glasses view | PASS | block opacity 0.10, mat hidden, corner ticks shown, tray plate lightened; a cut still lands; all back after the second press |

### Captures

`_notes/shots/r3-1-block-guide.png`, `r3-2-test-print-stray.png`, `r3-3-final-print.png`, `r3-4-carving-feel.png` and `r3-5-glasses-view.png`, from the same seated viewpoint in the Evening Room as round 2.

### Notes for the next session

- Lens Studio's preview interaction helper (a handler object it adds at the scene root the first time the preview is driven by hand) slows the preview a lot. With it in the scene, c2's stroke came out short (111 cells) and failed; with it removed, c2 passed. It is removed from the saved scene. Run LEAF without it, and delete it before saving.
- The first LEAF run after a recompile is still sometimes cancelled by a Lens reload. Run it again.
- Lens Studio deleted `.agents/skills/plan-lens` on save again; restore with `git checkout -- .agents`.

### Still open

- The proof stand appears with the proof. A real stand would always be on the table; we chose this so no empty frame stands behind the block while carving.
- Button labels stay at their round 2 size: "Show finished picture" already fills its button. Shorter labels would let them grow.
- c6 slid the block 3.9 cm (7.2 in round 2): the test's drag moves a fixed step per frame, so it travels less on a busier preview. The smaller mat still leaves 13 cm of room sideways and 8.7 cm forward and back.
- Feel unproven without glasses: how the white stray ring, the corner ticks and the lighter tray read on the real display.

## Round 4: illustrated art and a provable loop (28 Nov 2026)

The final review of round 3 said the payoff moment works (a mark on the proof, traced back to the ridge on the block) but asked for three things: a print worth pulling, buttons that say what to do next, and proof on camera that the loop is real. This round does those three things.

### Where the carve data comes from

Every carve in the preview comes from pinch strokes on the block: a pinch-drag with the mouse in Interactive Preview, or the LEAF tests' pinches, which go through the same interaction pipeline as a hand. The Lens computes every test print from the cells those pinches cleared. Nothing is a stored picture. Sensing a real lino block is not part of this build and is unproven.

### What changed and why

**A new picture: a kingfisher diving into a ripple.**
- An image generator in our toolchain made three flat three-colour variants from one brief (prompts saved next to the chosen image). We picked variant B: a violet kingfisher against a dark night sky, diving at a broad ripple in violet water, with a burnt-orange breast and its reflection. Its beak and eye are dark paper against the violet, as the review asked, and it has no thin black outline round every shape (variants A and C did), so it is far easier to carve. On the glasses the dark sky is see-through, so the bird and the water sit on the real block.
- `tools/clean_kingfisher.py` cleans that master into `Assets/Textures/gen/LinoArtKingfisher.png` by hand, in code: it pads the picture to the block's 4:3 with more sky and water, straightens the horizon, redraws the ripple (a splash under the beak tip, one ring broken round the beak, a near-side arc, all with slightly wobbly, tapered edges), moves the eye back on a rounder head, spreads the reflection bands, and trims small details back until neighbouring carved details stay at least 6 mm apart. It measures that gap exactly for both colours: the closest neighbours are 6.0 mm apart for colour 1 (dark paper) and for colour 2 (dark paper plus orange).
- `tools/art_to_masks.py` turns it into the masks, guides and carve grid as before (default input is now the kingfisher). Colour 1 now has 8691 cells to carve (it was 2952), mostly the night sky: broad, easy strokes, and the edge snap keeps the bird's outline crisp. Colour 2 has 1468.
- The old bird art and `tools/draw_art.py` are removed; they stay in the repo history. The Lens's own ink colours are unchanged: the master uses burnt orange, the Lens keeps a brighter orange because the glasses show dark colours faintly.

**Labels that say what to do next.**
- The print button is named after the colour it inks: "Print orange", then "Print violet" (was "Print this colour").
- The button to press next gets a brighter, wider cyan outline that never fades below 80%.
- "Show finished picture" is now "View reference", and it hides once both colours are printed, so nobody wonders whether the finished print is a stored image.
- With the shorter labels, button text grew from 17 to 21. In Glasses view (block faded to 10%, tray plate lightened) every label still reads clearly against the room (`r4-5-glasses-view.png`).

**The loop, provable on camera: a new LEAF scenario, demo_miss_fix.**
It carves colour 1 with pinches but leaves the left side of the ripple ring standing. Test print: the proof shows a bar of orange across the dark ring with a white outline, and the same outline sits on that spot on the block. It then carves that ridge and test-prints again from the same viewpoint (the eye moved 0.00 cm): clean, and "Print orange" is next. Its `stop_at` setting (miss, proof, fixed, end) stops at each moment for rehearsal and capture, `hold_ms` sets a pause after each moment, and `glasses` (on) ends in Glasses view.

**Tests kept up to date with the new art.** c2's stroke now runs across the night sky (its old row crossed the feather cuts, where the edge snap rightly holds the cut). c4 checks "Print orange" then "Print violet"; c5 checks View reference is hidden at the end. The test carver can now leave any patch of cells standing, not only a band of columns.

### Test results (LEAF, preview, final run once each on the final code)

| Scenario | Result | Evidence |
|---|---|---|
| c1 block and mirrored guide | PASS | block 54.7 cm from the eyes, 28 cm below; block and tray span 20.4 x 10.9 degrees; 8691 target cells, 0 mismatches against the mirrored art |
| c2 drag clears only where dragged | PASS | 360 cells carved, 0 outside the stroke band; hint gone after the first cut |
| c3 test print shows missed ridge | PASS | 450 stray cells on print and block, 0 print vs block mismatches; proof 10.2 cm behind the block, tilt 60 degrees; span 20.4 x 23.5 degrees |
| c4 fix ridge, clean print, next colour | PASS | outline on Test print after the fix, on "Print orange" after the clean print; then "Print violet", colour 2 guide 0 mismatches |
| c5 final two-colour print | PASS | final print matches the artwork on 100.0% of pixels, chime; finished look, View reference hidden |
| c6 grab, slide and turn the block | PASS | slid 8.9 cm and turned 35 degrees; guide, carved cell, stray pulse and print moved together |
| c7 glasses view | PASS | block opacity 0.10, mat hidden, corner ticks, tray plate lightened; a cut still lands |
| demo_miss_fix (new) | PASS | colour 1 carved in 145 pinches with one ridge left (72 cells); test print 1: 72 stray cells, all in the ripple, 0 elsewhere, same 72 outlined on the block; after the fix 0 left; test print 2: 0 strays, 0 mismatches, eye moved 0.00 cm |

### Captures

`_notes/shots/r4-1-block-guide.png`, `r4-2-test-print-stray.png`, `r4-3-final-print.png`, `r4-4-carving-feel.png`, `r4-5-glasses-view.png`, and the demo loop: `r4-miss-1-ridge-left.png`, `r4-miss-2-proof-shows-it.png`, `r4-miss-3-ridge-carved.png`, `r4-miss-4-clean-retest.png`. Same seated viewpoint in the Evening Room as rounds 2 and 3.

### Notes for the next session and the video

- To rehearse the demo, run demo_miss_fix from the LEAF panel. With `stop_at` set, it stops at that moment and leaves the Lens there, so you can talk over it. The green LEAF result text fades about 5.5 seconds after a run.
- c4 and c5 now take about 60 seconds (colour 1 has three times as many cells), just over the LEAF tool's wait; read the Lens Studio log for their result.
- The first LEAF run after a recompile was again swallowed by a Lens reload; run it again.
- Lens Studio's preview interaction helper (a handler object it adds at the scene root) was used once for the carving shot and deleted before saving.
- Lens Studio deleted `.agents/skills/plan-lens` again; restore with `git checkout -- .agents`.

### Still open

- Hiding View reference leaves its slot empty in the finished tray.
- On the proof the night sky is dark paper, so in the preview it reads as part of the dark room; on the glasses that is by design.
- Feel unproven without glasses: carving a large sky area by hand, and how the brighter outline and labels read on the real display.

## Round 4b: a kingfisher that reads at a glance (29 Nov 2026)

An outside check scored the round 4 finished print 4 out of 10 as a hero image. The wing with its parallel slots read as an oven mitt, the violet head ran straight into the violet water so the bird seemed to sit on it, and the curved bare-paper beak looked like a spoon stirring a bowl. This round changes only the artwork, and the few test settings that depend on where things sit in the picture.

### The new picture

- The image generator in our toolchain made four new variants from the round 4 brief plus the fixes. We picked the third one (`Assets/Textures/gen/LinoArtKingfisherDive.png`, prompt saved next to it): the whole bird points down in a steep dive, the wing is a swept-back crescent, the beak is a straight dagger, and dark sky shows clearly between the bird and the water. Two variants dived too shallowly and one looked like a hovering hummingbird; they are kept in `_notes/art/r4b-variants`. The round 4 master moved to `_notes/art/r4-variants` and stays in the repo history.
- `tools/clean_kingfisher.py` is rewritten for the new master. Measured on the 16 x 12 cm block:
  - The bird is airborne: 11.4 mm of dark sky between its body and the water line. Only the beak tip crosses the line, into a dark splash.
  - The beak is a straight, sharp dagger at 57 degrees below level; the body is tilted 45 degrees to match.
  - The wing is a crescent with two tapered cuts that point back to the shoulder. Three cuts do not fit with 6 mm of violet round each, so it has two. To make room for them, the wing's back edge fills out by 3 mm and the top of the orange breast steps down 3 mm.
  - The thin dark line the generator drew between breast and head is gone, the ragged orange tufts at the flank are trimmed, and the eye sits on a round head with 6 mm of violet all round it.
  - The water is redrawn: a dark splash round the beak tip, two broad ripple rings in front of it, and the breast's reflection broken into three wavy orange bands.
  - The carving rule holds: the closest separately carved details are 6.0 mm apart for colour 1 (dark paper) and for colour 2 (dark paper plus orange).
- `tools/art_to_masks.py` turned it into the masks, guides and carve grid as before. Colour 1 now has 12,877 cells to carve (8,691 in round 4), because there is more night sky above the water; colour 2 has 671.

### Test settings that followed the art

- demo_miss_fix: the missed ridge is now the left arm of the inner ripple ring, from its tip inward (`RIPPLE_RIDGE_MM` in `Assets/Tests/LastCutLeafHelpers.ts`). The test carver loses about two columns where the box cuts across the ring, so the box covers the whole arm: 68 cells stay standing (72 in round 4).
- c7: its test cut moved to open night sky. The old spot is now water just under the water line, where the edge snap rightly holds the cut.

### Test results (LEAF, preview, final run once each on the final code)

| Scenario | Result | Evidence |
|---|---|---|
| c1 block and mirrored guide | PASS | block 54.7 cm from the eyes, 28 cm below; block and tray span 20.4 x 10.9 degrees; 12877 target cells, 0 mismatches against the mirrored art |
| c2 drag clears only where dragged | PASS | 330 cells carved, 0 outside the stroke band; hint gone after the first cut |
| c3 test print shows missed ridge | PASS | 616 stray cells on print and block, 0 print vs block mismatches; proof 10.2 cm behind the block, tilt 60 degrees; span 20.4 x 23.5 degrees |
| c4 fix ridge, clean print, next colour | PASS | 0 left after the fix; "Clean. Print orange"; then "Print violet", colour 2 guide 0 mismatches, 671 cells to carve |
| c5 final two-colour print | PASS | final print matches the artwork on 100.0% of pixels; finished look, View reference hidden |
| c6 grab, slide and turn the block | PASS | slid 6.7 cm and turned 23.5 degrees; guide, carved cell, stray pulse and print moved together |
| c7 glasses view | PASS | block opacity 0.10, mat hidden, corner ticks, tray plate lightened; a cut still lands |
| demo_miss_fix | PASS | colour 1 carved in 186 pinches with the ring's left arm left standing (68 cells); test print 1: 68 stray cells, all in the ripple, 0 elsewhere; after the fix 0 left; test print 2: 0 strays, 0 mismatches, eye moved 0.00 cm |

c3, c4, c5 and demo_miss_fix take 55 to 100 seconds now, longer than the LEAF tool waits; their results come from the Lens Studio log. Start the next scenario only after the log shows the last one finished: starting one cuts off the run in progress.

### Captures

`_notes/shots/r4b-3-final-print.png` and `r4b-miss-2-proof-shows-it.png`, from the same seated viewpoint in the Evening Room as round 4 (Preview 1).

### Still open

- The finished print's night sky is dark paper, so in the preview it still reads as part of the dark room; on the glasses that is by design.
- The reflection bands sit a little left of the breast, to stay 6 mm clear of the ripple rings.
