// LEAF scenario for one done criterion in devpost/design-brief.md. Each ordinary scenario starts from a freshly reset Lens.
import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {findSceneObjectByName, sleep} from "Leaf.lspkg/Utils/common/Utils"
import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"
import {
  CarveLeafInteractor,
  INIT_WAIT_MS,
  PEEL_WAIT_MS,
  carveWithMissedRidgeAndTestPrint,
  clearTargets,
  countRemaining,
  getCarveSurface,
  getMain,
  inRidge,
  isEnabledInHierarchy,
  pressButton,
  artClassOfCell,
} from "./LastCutLeafHelpers"

/** Criterion 4: after fixing it, a new test print is clean, and Print orange moves the guide to colour 2. */
@component
export class C4FixRidgeCleanPrintNextColour extends Scenario {
  async run(): Promise<void> {
    await sleep(INIT_WAIT_MS)
    const main = getMain()
    const surface = getCarveSurface()
    const carver = new CarveLeafInteractor()
    await carveWithMissedRidgeAndTestPrint()
    expect(main.getLastTestPrintStrayCount()).toBeGreaterThan(0)
    const chimesBefore = main.getChimeCount()

    // Carve the ridge. Starting to carve folds the print away.
    await clearTargets(main, carver, surface)
    await sleep(600)
    print(`[C4] remaining colour 1 targets ${main.getRemainingTargetCount()}, block strays ${main.getBlockStrayCount()}`)
    expect(main.getRemainingTargetCount()).toBe(0)
    expect(main.getBlockStrayCount()).toBe(0)
    expect(isEnabledInHierarchy("BlockStrayMarks")).toBe(false)
    expect(main.isTestPrintShowing()).toBe(false)
    expect(main.getChimeCount()).toBe(chimesBefore + 1)
    // All carved: the tray's next-step glow moves to Test print.
    print(`[C4] next step after the fix: ${main.getNextAction()}, status "${main.getStatusText()}"`)
    expect(main.getNextAction()).toBe("test")

    // New test print is clean.
    await pressButton("TestPrintButton")
    await sleep(PEEL_WAIT_MS)
    expect(main.isTestPrintShowing()).toBe(true)
    expect(main.getLastTestPrintStrayCount()).toBe(0)
    expect(isEnabledInHierarchy("PrintStrayMarks")).toBe(false)
    // Clean: the outline moves to the print button, named after the colour it inks, and the
    // status says so in three words.
    print(`[C4] next step after a clean test print: ${main.getNextAction()} ("${main.getPrintLabel()}"), status "${main.getStatusText()}"`)
    expect(main.getNextAction()).toBe("print")
    expect(main.getPrintLabel()).toBe("Print orange")
    expect(main.getStatusText()).toBe("Clean. Print orange")

    // Print orange moves the guide to colour 2 (paper and orange areas, mirrored), and the
    // button now reads Print violet.
    await pressButton("PrintColourButton")
    await sleep(1500)
    expect(main.getLayer()).toBe(1)
    expect(main.isGuideVisible()).toBe(true)
    const w = main.getGridWidth()
    const h = main.getGridHeight()
    let mismatch = 0
    let newTargets = 0
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const t = main.isCellTarget(i, j)
        if (t !== artClassOfCell(main, i, j) <= 1) mismatch++
        if (t && !main.isCellCarved(i, j)) newTargets++
      }
    }
    print(`[C4] colour 2 guide mismatches ${mismatch}, cells to carve for colour 2: ${newTargets}`)
    expect(mismatch).toBe(0)
    expect(newTargets).toBeGreaterThan(100)
    expect(main.getStepLabel()).toBe("Colour 2 of 2")
    print(`[C4] print button now "${main.getPrintLabel()}", View reference shown ${main.isReferenceButtonVisible()}`)
    expect(main.getPrintLabel()).toBe("Print violet")
    expect(main.isReferenceButtonVisible()).toBe(true)
    // Carving again: no button glows until colour 2 is cleared.
    expect(main.getNextAction()).toBe("none")
  }
}
