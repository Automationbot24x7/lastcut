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

/** Criterion 2: dragging across the block clears material only where you dragged. */
@component
export class C2DragClearsOnlyWhereDragged extends Scenario {
  async run(): Promise<void> {
    await sleep(INIT_WAIT_MS)
    const main = getMain()
    const surface = getCarveSurface()
    const carver = new CarveLeafInteractor()

    const before = main.getCarvedCount()
    const startI = 15
    const row = 37
    expect(main.isCellCarved(startI, row)).toBe(false)

    // Drag to the right (+x) from cell (15, 37).
    await carver.dragFrom(surface, main.cellToWorld(startI, row), new vec3(0.25, 0, 0), 900)
    await sleep(300)

    const after = main.getCarvedCount()
    print(`[C2] carved cells before ${before}, after ${after}`)
    expect(after).toBeGreaterThan(before)

    // Along the stroke: carved.
    expect(main.isCellCarved(startI, row)).toBe(true)
    expect(main.isCellCarved(startI + 5, row)).toBe(true)

    // Find how far the stroke went, then check nothing outside its band was touched.
    let maxI = startI
    let outside = 0
    for (let j = 0; j < main.getGridHeight(); j++) {
      for (let i = 0; i < main.getGridWidth(); i++) {
        if (!main.isCellCarved(i, j)) continue
        if (Math.abs(j - row) > 4 || i < startI - 4) outside++
        if (j === row && i > maxI) maxI = i
      }
    }
    print(`[C2] stroke reached column ${maxI}; carved cells outside the stroke band: ${outside}`)
    expect(maxI).toBeGreaterThan(startI + 10)
    expect(outside).toBe(0)
    // Far from the stroke stays uncut.
    expect(main.isCellCarved(startI, row + 15)).toBe(false)
    expect(main.isCellCarved(startI, row - 15)).toBe(false)
    expect(main.isCellCarved(Math.min(maxI + 8, main.getGridWidth() - 1), row)).toBe(false)
  }
}
