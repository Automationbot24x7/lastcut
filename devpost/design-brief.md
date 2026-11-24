---
status: approved
---

# Design brief: LastCut

<!-- Filled in by plan-lens from the learner's interview. Use the learner's words. Mark any value they didn't choose as (default). -->

LastCut is a carving guide for lino printing. The glasses draw the next area to carve right on your lino block, already mirror-flipped. Before you ink, you pinch "Test print" and see exactly what the print will look like.

## Who it's for
Lino printmakers at every level: a beginner making a first two-colour print at the kitchen table, and a professional printing a multi-colour edition in a studio. Every cut is permanent and everything is carved mirror-image, so one missed spot ruins every print, and you only find out after inking. For a professional, that can mean a whole edition and days of work lost.

## The one spatial moment
One hand holds the block, the other holds the carving tool. Glowing outlines sit on the block showing what to clear next. I pinch "Test print", and a paper sheet peels back beside the block showing a stray ink mark where I forgot a ridge. I carve that ridge, test again, and the mark is gone.

## Why it belongs on glasses
- Uses: draws in the world (the mirrored guide sits on the block itself, at real size) and leaves your body free (both hands stay on the block and the carving tool, eyes stay on the cut).
- Why it's better than the phone or laptop version: on a phone I'd have to look away, flip the picture in my head and match it to the block with a sharp blade in my hand.

## Product or overlay
- Type: overlay: it responds to something real (the lino block and what has been carved on it).
- What the real version would sense: where the block sits on the table, and which areas the carving tool has already cleared.
- Stand-in for the preview: the Lens provides a lino block at real size (20 x 15 cm) on a virtual table. Dragging with a pinch stands in for the real carving tool and clears material only where you drag. The test print is always made from what you've actually carved, so a mistake really shows up.

## Where things live
- Where the user is looking during the main task: down at the block on the table, about half a metre away, below eye level.
- Lino block: on the virtual table about half a metre from the eyes, below eye level, flat, 20 x 15 cm. The glowing carve outline sits on its top surface, mirror-flipped.
- Test print: right beside the block (to its right (default)), on the table, the same size as the block, peeling back like a sheet of paper. The print is not mirrored.
- Buttons: a short row of three big buttons along the near edge of the block, within easy reach.
- Colour layer marker: two small swatches (orange, violet) at the block's far corner showing which colour you are carving for (default).
- Colours: bright inks (orange, then violet) on dark paper, because the glasses show black as see-through.
- Artwork: one built-in two-colour picture, a bird on a branch (default).

## Hands and input
- Carve: pinch-drag on the block. Material clears only where you drag.
- Test print: big pinch button. Makes a print from the block as it is now.
- Print this colour: big pinch button. Inks the current colour and moves the guide on to colour 2.
- Show finished picture: big pinch button. A quick ghost of the end result.
- Targets are big and highlight when aimed at.
- Voice (if any) and the button that does the same job: none.

## When things show
- Carve outline: shows only for the current colour; hides when that colour is printed.
- Test print: shows when you pinch Test print; folds away when you start carving again.
- Finished-picture ghost: shows when you pinch Show finished picture; fades after a few seconds (3 s (default)).
- Stray mark: pulses on both the test print and the block, so you know where to fix it; stops once that spot is carved.
- Chime: a soft chime when a colour's area is fully cleared.
- If something needs attention out of view: none. Block, print and buttons all sit together on the table inside the view.

## Done criteria
Each one can be checked in Lens Studio's preview.
1. The block sits on the table with the glowing, mirrored outline for colour 1.
2. Dragging across the block clears material only where you dragged.
3. Test print shows a print matching what's carved; a missed ridge shows as a stray mark that also pulses on the block.
4. After fixing it, a new test print is clean, and "Print this colour" moves the guide to colour 2.
5. Finishing colour 2 shows the final two-colour print beside the block, with a chime.

## Out of scope
- Tracking a real carving tool or recognising a real block (the stand-ins above do this job in the preview).
- More than two colours in this version. The same carve, test print, print loop applies to a professional's five-colour edition.
- Choosing or uploading your own artwork: the demo uses one built-in design.
- Saving progress between sessions, or counting prints in an edition.

## Risks and open questions
- Carving with a pinch-drag is a stand-in for a real carving tool: feel unproven.
- Fine detail with a mouse may be hard, so carve areas should be big enough to clear comfortably (default).
- Dark ink would vanish on the glasses, so inks are bright on dark paper.
- Comfort over a long carving session and real hand tracking near a blade: feel unproven.

## Build notes for CLAD
- Build for SPECS so it runs and can be demonstrated in Lens Studio's preview. No SPECS device is available.
- Use Spectacles Interaction Kit (SIK) and UI Kit for all interactions, so they work with the mouse in Interactive Preview and with LEAF.
- Build any stand-in exactly as described above, and keep it obvious in the scene.
- Use real-world scale in centimeters. Keep content inside the user's view during the main task.
- The display is additive: black renders as transparent. Don't rely on black or very dark content to be seen; keep text light and readable from where the user stands.
- Get the basic flow working first, then add detail.
- Write LEAF scenarios for each done criterion, run them in preview, and report which pass. Say which criteria have no test.
- Don't record, identify, or follow people.

## After the build: judge it
This part is for you, after CLAD finishes.

1. **Does it work?** Ask your agent which LEAF tests passed and which done criteria have no test.
2. **Walk around it.** Open the preview in Interactive Preview. Use WASD to move, Q and E to go down and up, and right-drag (or hold Shift) to look around. Clicking acts as a pinch. Stand where a user would and look at the task.
3. **Ask the three questions.**
   - Does it use what I'm looking at?
   - Does it put something in my space, where it belongs?
   - Does it free my hands or let me keep my eyes up?
   - Would it be just as good on a phone? If so, what would make it need the glasses?
4. **Check comfort.**
   - Everything I need is in view while I do the task. Nothing sits at the edges, behind me, or stuck to my face.
   - Every control is within reach of someone standing there.
   - Text reads easily from where I stand. No dark UI disappearing.
   - Things show when needed and get out of the way.
5. **Label what you know.** Write "logic proven" next to anything the tests and preview show working, and "feel unproven" next to anything only real glasses could tell you (comfort over time, real hand tracking, real recognition).
6. **Fix with design notes, not code.** Tell your agent what to change in design terms, for example: "Move the step card 15 cm lower and next to the pan. Make the Next button twice as big. Re-run the tests." If a fix takes under a minute, like nudging a panel, do it yourself in the scene.
7. **Submit.** Record a video under 3 minutes of your Lens in the preview, public on YouTube. Make your repo public with your Lens Studio project and this `devpost/` folder. Details are on the hackathon site: https://learn-specs.devpost.com/resources
