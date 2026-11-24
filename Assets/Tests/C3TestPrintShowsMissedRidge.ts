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
  printClassOfCell,
} from "./LastCutLeafHelpers"

/** Criterion 3: the test print matches what is carved; a missed ridge is a stray mark that also pulses on the block. */
@component
export class C3TestPrintShowsMissedRidge extends Scenario {
  async run(): Promise<void> {
    await sleep(INIT_WAIT_MS)
    const main = getMain()
    await carveWithMissedRidgeAndTestPrint()

    expect(main.isTestPrintShowing()).toBe(true)
    expect(isEnabledInHierarchy("PrintHinge")).toBe(true)

    const strays = main.getLastTestPrintStrayCount()
    print(`[C3] stray marks on the test print: ${strays}, still on the block: ${main.getBlockStrayCount()}`)
    expect(strays).toBeGreaterThan(0)
    expect(main.getBlockStrayCount()).toBe(strays)
    expect(isEnabledInHierarchy("PrintStrayMarks")).toBe(true)
    expect(isEnabledInHierarchy("BlockStrayMarks")).toBe(true)

    // The print matches the block, cell by cell, through the left-right mirror:
    // uncarved prints orange, carved prints paper.
    const w = main.getGridWidth()
    const h = main.getGridHeight()
    let mismatch = 0
    let strayInkInRidge = 0
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const expected = main.isCellCarved(i, j) ? 0 : 1
        const got = printClassOfCell(main, i, j)
        if (got !== expected) mismatch++
        if (inRidge(i) && main.isCellTarget(i, j) && !main.isCellCarved(i, j) && got === 1) strayInkInRidge++
      }
    }
    print(`[C3] print vs block mismatches ${mismatch}; ink where the ridge was missed: ${strayInkInRidge} cells`)
    expect(mismatch).toBe(0)
    expect(strayInkInRidge).toBeGreaterThan(0)
  }
}
