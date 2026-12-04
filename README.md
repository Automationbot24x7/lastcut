# LastCut

**A carving guide for lino printing, for Snap SPECS.** The glasses draw the next area to carve right on your lino block, already mirror-flipped. Before you ink, you pull a test print and see exactly what the print will look like, made from what you have actually carved. A missed ridge shows up as a stray mark on the proof, and the same spot pulses on the block, so you fix it before it ruins a print run.

Built for Devpost's *Learn AR with SPECS* (round 2). Runs in the Lens Studio preview; no SPECS device needed.

**Demo video (2:37):** https://youtu.be/Prga3nz1r4s

![LastCut in the Lens Studio preview](devpost/media/lastcut-preview.png)

## Who it's for

Lino printmakers at every level: a beginner making a first two-colour print at the kitchen table, and a professional printing a multi-colour edition in a studio. Every cut is permanent and everything is carved mirror-image, so one missed spot ruins every print, and you usually only find out after inking.

## Why glasses

- **The guide sits on the block itself**, at real size and already mirrored. No looking away to a phone, flipping the picture in your head and matching it to the block with a sharp blade in your hand.
- **Your hands stay on the work.** One hand holds the block, the other holds the gouge.
- **The proof answers to the block.** A stray mark on the test print is matched to the exact ridge on the block that caused it.

## How it works

1. A glowing outline on the block shows what to clear for the first colour. Carved areas go light; shavings curl off the gouge.
2. **Test print** lifts a proof over the block's far edge, like a real pull, and stands it up behind the block. It is computed from the carve state, so anything you missed prints as a stray mark, outlined in white on both the proof and the block.
3. Carve the pulsing spot, test again: clean. **Print orange** inks the first colour and moves the guide on to the second.
4. Carve for violet, test, **Print violet**: the finished two-colour print stands behind the block.

You can also:
- grab the block to slide or turn it; the guide, the cuts and the marks stay welded to it
- switch **Glasses** view, where the stand-in block fades so only the guide, the grooves and the marks show, as they would over a real block

Bright inks on dark paper are deliberate: SPECS shows black as see-through.

## What the preview fakes

The preview cannot see a real block or a real tool, so the Lens supplies stand-ins:
- **The block:** a virtual 16 x 12 cm lino block on a virtual cutting mat.
- **Carving:** a pinch-drag (the mouse in the preview) stands in for the gouge. The carve data comes from those pinch strokes.
- **The test print:** always computed from the actual carve state, never a prepared image.

A real version would track the block and the cutting tool. Comfort over a long carving session, and hand tracking near a blade, are unproven without glasses.

## Try it

1. Install [Lens Studio](https://ar.snap.com/download) 5.25 or later.
2. Clone with Git LFS (images, sounds and packages are stored with LFS):
   ```
   git lfs install
   git clone https://github.com/Automationbot24x7/lastcut.git
   ```
3. Open `LastCut.esproj` in Lens Studio.
4. In the Preview panel choose **Interactive** and the **Evening Room** scene.
5. Move with WASD, Q and E for down and up, right-drag to look. A click is a pinch.

## Tests

Eight LEAF scenarios in `Assets/Tests/`, all passing in the preview:

| Scenario | Checks |
|---|---|
| C1 | The block sits on the mat with the mirrored guide for colour 1 |
| C2 | Dragging clears material only where you dragged |
| C3 | A test print matches the carve state; a missed ridge shows on the proof and the block |
| C4 | After the fix the print is clean, and printing moves the guide to colour 2 |
| C5 | The final two-colour print matches the artwork on over 99% of pixels |
| C6 | Grabbing, sliding and turning the block keeps everything welded to it |
| C7 | Glasses view fades the stand-ins and carving still works |
| DemoMissFix | Leave one ridge, catch it on the proof, carve it, retest clean |

Open the LEAF panel in Lens Studio, start a session, add a scenario and run it.

## How it was built

- **Planned** with the Devpost Learn `plan-lens` skill: `devpost/design-brief.md` is the approved brief, and `devpost/interview-notes.md` records how it was made.
- **Built** by a coding agent through Snap's CLAD plugin, Lens Studio 5.25 and the Lens Studio MCP server. It started from the brief, then went through four reviewed polish rounds.
- **Tested** with LEAF after every round.
- **Design notes** for each round, with what changed and why, are in `devpost/iteration-notes.md`.

```
Assets/Scripts/   Lens logic: carve state, carve controller, print sheet, block grab, HUD, audio
Assets/Tests/     LEAF scenarios
Assets/Textures/  artwork, guides, mat, icons
tools/            scripts that turn the artwork into masks and make textures and icons
devpost/          planning brief, interview notes, iteration notes
```

## Credits and disclosure

- Everything here was made during the submission period, starting from Lens Studio's SPECS Base Template.
- Snap packages from the Lens Studio Asset Library: Interaction Kit, UI Kit, LEAF, Icons, Motion, plus the preview helper packages the agent tools install.
- The print artwork was made with an image generator, then cleaned into three colour masks by the scripts in `tools/`. Icons are drawn as SVG by `tools/make_icons.py`. Sounds and music were synthesised locally by script.
- No other pre-existing code.

## License

MIT
