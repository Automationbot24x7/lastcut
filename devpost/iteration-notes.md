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
