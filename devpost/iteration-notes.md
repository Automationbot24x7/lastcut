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
