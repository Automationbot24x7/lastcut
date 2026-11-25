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
  viewSpanDeg,
} from "./LastCutLeafHelpers"

/** Criterion 3: the test print matches what is carved; a missed ridge is a stray mark that also pulses on the block. */
@component
export class C3TestPrintShowsMissedRidge extends Scenario {
  async run(): Promise<void> {
    await sleep(INIT_WAIT_MS)
    const main = getMain()
    await carveWithMissedRidgeAndTestPrint()

    expect(main.isTestPrintShowing()).toBe(true)
    // The proof stands on its stand, and while a stray mark waits to be carved no button glows.
    print(`[C3] proof stand shown ${main.isProofStandVisible()}, next step ${main.getNextAction()}, status "${main.getStatusText()}"`)
    expect(main.isProofStandVisible()).toBe(true)
    expect(main.getNextAction()).toBe("none")
    expect(isEnabledInHierarchy("PrintHinge")).toBe(true)

    const strays = main.getLastTestPrintStrayCount()
    print(`[C3] stray marks on the test print: ${strays}, still on the block: ${main.getBlockStrayCount()}`)
    expect(strays).toBeGreaterThan(0)
    expect(main.getBlockStrayCount()).toBe(strays)
    expect(isEnabledInHierarchy("PrintStrayMarks")).toBe(true)
    expect(isEnabledInHierarchy("BlockStrayMarks")).toBe(true)

    // The proof stands just behind the block, leaning back, facing the user, the right way
    // up: its top row comes from the block's near edge, which the turn over the far edge
    // carries to the top. Block, proof and tray all fit one glasses view.
    const cam = WorldCameraFinderProvider.getInstance().getWorldPosition()
    const blockPos = findSceneObjectByName("BlockRig").getTransform().getWorldPosition()
    const printPos = main.getPrintRestWorld()
    const n = main.getPrintRestNormalWorld()
    const up = main.getPrintRestUpWorld()
    const toEye = cam.sub(printPos).normalize()
    const tiltDeg = Math.asin(Math.max(-1, Math.min(1, up.y))) * MathUtils.RadToDeg
    const ahead = blockPos.sub(cam)
    const behind = new vec3(ahead.x, 0, ahead.z).normalize().dot(printPos.sub(blockPos))
    print(`[C3] proof ${behind.toFixed(1)} cm behind the block centre, tilt ${tiltDeg.toFixed(1)} deg, facing the eye ${n.dot(toEye).toFixed(2)}`)
    expect(behind).toBeGreaterThan(7)
    expect(tiltDeg > 50 && tiltDeg < 70).toBe(true)
    expect(n.dot(toEye)).toBeGreaterThan(0.5)
    expect(main.printPixelOf(10, main.getGridHeight() - 1).py).toBe(0)
    expect(main.printPixelOf(10, 20).px).toBe(10)
    const span = viewSpanDeg(main.getBlockCornersWorld().concat(main.getPrintCornersWorld(), main.getTrayCornersWorld()), cam)
    print(`[C3] block, proof and tray span ${span.wide.toFixed(1)} x ${span.tall.toFixed(1)} degrees`)
    expect(span.wide < 30).toBe(true)
    expect(span.tall < 37).toBe(true)

    // The print matches the block, cell by cell, through the top-to-bottom mirror:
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
