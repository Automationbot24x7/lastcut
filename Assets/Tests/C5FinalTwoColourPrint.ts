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
} from "./LastCutLeafHelpers"

/** Criterion 5: finishing colour 2 shows the final two-colour print on its stand behind the block, with a chime. */
@component
export class C5FinalTwoColourPrint extends Scenario {
  async run(): Promise<void> {
    await sleep(INIT_WAIT_MS)
    const main = getMain()
    const surface = getCarveSurface()
    const carver = new CarveLeafInteractor()

    await clearTargets(main, carver, surface)
    expect(main.getRemainingTargetCount()).toBe(0)
    await pressButton("PrintColourButton")
    await sleep(1500)
    expect(main.getLayer()).toBe(1)

    await clearTargets(main, carver, surface)
    await sleep(300)
    expect(main.getRemainingTargetCount()).toBe(0)
    const chimesBefore = main.getChimeCount()

    await pressButton("PrintColourButton")
    await sleep(PEEL_WAIT_MS + 300)
    expect(main.getLayer()).toBe(2)
    expect(main.isFinalPrintShowing()).toBe(true)
    expect(isEnabledInHierarchy("PrintHinge")).toBe(true)
    expect(main.isGuideVisible()).toBe(false)
    expect(main.getChimeCount()).toBe(chimesBefore + 1)
    // Finished is obvious: gold status, Test print and Print violet both disabled, no outline,
    // and View reference is gone (the real print stands there now).
    print(`[C5] finished look ${main.isFinishedLook()}, status "${main.getStatusText()}", test print enabled ${main.isTestPrintEnabled()}, print enabled ${main.isPrintColourEnabled()}, next ${main.getNextAction()}, View reference shown ${main.isReferenceButtonVisible()}`)
    expect(main.isFinishedLook()).toBe(true)
    expect(main.getStatusText()).toBe("Finished: your two-colour print")
    expect(main.isTestPrintEnabled()).toBe(false)
    expect(main.isPrintColourEnabled()).toBe(false)
    expect(main.getNextAction()).toBe("none")
    expect(main.isReferenceButtonVisible()).toBe(false)

    // Final print has both inks and dark paper, and matches the artwork.
    const w = main.getGridWidth()
    const h = main.getGridHeight()
    const counts = [0, 0, 0]
    let matches = 0
    for (let py = 0; py < h; py++) {
      for (let px = 0; px < w; px++) {
        const c = main.getPrintPixelClass(px, py)
        counts[c]++
        if (c === main.getArtClassAtPrint(px, py)) matches++
      }
    }
    const matchRatio = matches / (w * h)
    print(`[C5] final print: paper ${counts[0]}, orange ${counts[1]}, violet ${counts[2]}; matches the artwork on ${(matchRatio * 100).toFixed(1)}% of pixels`)
    expect(counts[0]).toBeGreaterThan(100)
    expect(counts[1]).toBeGreaterThan(300)
    expect(counts[2]).toBeGreaterThan(1000)
    // The edge snap keeps careful carving inside the guide lines: a crisp final print.
    expect(matchRatio).toBeGreaterThan(0.99)
  }
}
