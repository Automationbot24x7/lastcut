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
  viewSpanDeg,
} from "./LastCutLeafHelpers"

/** Criterion 1: the block sits on the table with the glowing, mirrored outline for colour 1. */
@component
export class C1BlockAndMirroredGuide extends Scenario {
  async run(): Promise<void> {
    await sleep(INIT_WAIT_MS)
    const main = getMain()

    expect(isEnabledInHierarchy("CuttingMat")).toBe(true)
    expect(isEnabledInHierarchy("BlockRig")).toBe(true)
    expect(isEnabledInHierarchy("LinoBlock")).toBe(true)
    expect(isEnabledInHierarchy("CarveSurface")).toBe(true)

    // Below eye level, about half a metre away.
    const cam = WorldCameraFinderProvider.getInstance().getWorldPosition()
    const surfacePos = findSceneObjectByName("CarveSurface").getTransform().getWorldPosition()
    const dist = surfacePos.distance(cam)
    print(`[C1] block distance from eyes ${dist.toFixed(1)} cm, drop ${(cam.y - surfacePos.y).toFixed(1)} cm`)
    expect(dist).toBeGreaterThan(35)
    expect(dist < 70).toBe(true)
    expect(cam.y - surfacePos.y).toBeGreaterThan(5)

    // Block and controls tray fit one glasses view (30 x 37 degrees) from the seat.
    const span = viewSpanDeg(main.getBlockCornersWorld().concat(main.getTrayCornersWorld()), cam)
    print(`[C1] block and tray span ${span.wide.toFixed(1)} x ${span.tall.toFixed(1)} degrees`)
    expect(span.wide < 30).toBe(true)
    expect(span.tall < 37).toBe(true)

    // Colour 1 guide is on.
    expect(main.getLayer()).toBe(0)
    expect(main.isGuideVisible()).toBe(true)
    expect(main.getCarvedCount()).toBe(0)

    // The guide is the art, mirrored top to bottom (the proof turns up over the block's far
    // edge): block cell (i, j) prints at (i, h - 1 - j).
    const w = main.getGridWidth()
    const h = main.getGridHeight()
    let targets = 0
    let mirroredMismatch = 0
    let unmirroredMismatch = 0
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const t = main.isCellTarget(i, j)
        if (t) targets++
        if (t !== (main.getArtClassAtPrint(i, h - 1 - j) === 0)) mirroredMismatch++
        if (t !== (main.getArtClassAtPrint(i, j) === 0)) unmirroredMismatch++
      }
    }
    print(`[C1] colour 1 target cells ${targets}, mirrored mismatches ${mirroredMismatch}, unmirrored mismatches ${unmirroredMismatch}`)
    expect(targets).toBeGreaterThan(100)
    expect(mirroredMismatch).toBe(0)
    expect(unmirroredMismatch).toBeGreaterThan(50)
    expect(main.getRemainingTargetCount()).toBe(targets)
    expect(main.isTestPrintShowing()).toBe(false)

    // First-use hint and step label are up before the first cut.
    print(`[C1] hint visible ${main.isHintVisible()}, step label "${main.getStepLabel()}"`)
    expect(main.isHintVisible()).toBe(true)
    expect(main.getStepLabel()).toBe("Colour 1 of 2")
  }
}
