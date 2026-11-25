// LEAF scenario for the block grab (polish round 1). Each ordinary scenario starts from a freshly reset Lens.
import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {findSceneObjectByName, sleep} from "Leaf.lspkg/Utils/common/Utils"
import {findInteractableByName} from "Leaf.lspkg/Interactors/InteractableUtils"
import {
  CarveLeafInteractor,
  INIT_WAIT_MS,
  PEEL_WAIT_MS,
  getCarveSurface,
  getMain,
  isEnabledInHierarchy,
  pressButton,
} from "./LastCutLeafHelpers"

function worldPos(name: string): vec3 {
  return findSceneObjectByName(name).getTransform().getWorldPosition()
}

function fmt(v: vec3): string {
  return `(${v.x.toFixed(1)}, ${v.y.toFixed(1)}, ${v.z.toFixed(1)})`
}

/**
 * The guide is welded to the block: grab the block by its rim and slide it, then turn it
 * by a corner. The carve guide, the carved areas, the stray pulse and the test print standing
 * behind the block all move with it, and carving still lands where the pinch points.
 */
@component
export class C6GrabSlideTurnBlock extends Scenario {
  async run(): Promise<void> {
    await sleep(INIT_WAIT_MS)
    const main = getMain()
    const surface = getCarveSurface()
    const carver = new CarveLeafInteractor()
    const rim = findInteractableByName("BlockRig")
    expect(isNull(rim)).toBe(false)

    // Carve one spot and pull a test print, so there is a cut, a stray pulse and a print.
    const ci = 60
    const cj = 40
    await carver.tapAt(surface, main.cellToWorld(ci, cj))
    await sleep(200)
    expect(main.isCellCarved(ci, cj)).toBe(true)
    await pressButton("TestPrintButton")
    await sleep(PEEL_WAIT_MS)
    expect(main.isTestPrintShowing()).toBe(true)
    expect(isEnabledInHierarchy("BlockStrayMarks")).toBe(true)

    const rig0 = worldPos("BlockRig")
    const cell0 = main.cellToWorld(ci, cj)
    const guide0 = worldPos("CarveGuide")
    const stray0 = worldPos("BlockStrayMarks")
    const print0 = main.getPrintRestWorld()
    const printOffset0 = print0.sub(rig0)

    // 1. Slide: pinch the right-hand rim (an edge, not a corner) and drag it left and nearer.
    const edgePoint = main.blockLocalToWorld(new vec3(8.45, 0, 0))
    await carver.dragFrom(rim, edgePoint, new vec3(-0.25, 0, 0.12), 900)
    await sleep(500)
    const rig1 = worldPos("BlockRig")
    const moved = rig1.sub(rig0)
    print(`[C6] slide: block moved ${fmt(moved)}, ${moved.length.toFixed(1)} cm`)
    expect(moved.length).toBeGreaterThan(3)
    expect(Math.abs(moved.y) < 0.05).toBe(true)

    const cellMoved = main.cellToWorld(ci, cj).sub(cell0)
    const guideMoved = worldPos("CarveGuide").sub(guide0)
    const strayMoved = worldPos("BlockStrayMarks").sub(stray0)
    const printMoved = main.getPrintRestWorld().sub(print0)
    print(`[C6] carved cell moved ${fmt(cellMoved)}, guide ${fmt(guideMoved)}, stray pulse ${fmt(strayMoved)}, print ${fmt(printMoved)}`)
    expect(cellMoved.sub(moved).length < 0.1).toBe(true)
    expect(guideMoved.sub(moved).length < 0.1).toBe(true)
    expect(strayMoved.sub(moved).length < 0.1).toBe(true)
    expect(printMoved.sub(moved).length < 0.1).toBe(true)
    expect(main.isCellCarved(ci, cj)).toBe(true)
    expect(main.isGuideVisible()).toBe(true)
    expect(isEnabledInHierarchy("BlockStrayMarks")).toBe(true)

    // 2. Turn: pinch the near right corner and swing it away from you.
    const yaw0 = main.getBlockYawDeg()
    const cornerPoint = main.blockLocalToWorld(new vec3(8.45, 0, 6.45))
    await carver.dragFrom(rim, cornerPoint, new vec3(0.12, 0, -0.16), 900)
    await sleep(500)
    const yaw1 = main.getBlockYawDeg()
    const rig2 = worldPos("BlockRig")
    print(`[C6] turn: block yaw ${yaw0.toFixed(1)} -> ${yaw1.toFixed(1)} deg, centre drift ${rig2.sub(rig1).length.toFixed(2)} cm`)
    expect(Math.abs(yaw1 - yaw0)).toBeGreaterThan(5)
    expect(rig2.sub(rig1).length < 0.3).toBe(true)

    // The print stays behind the block: same distance, turned with it.
    const printOffset2 = main.getPrintRestWorld().sub(rig2)
    print(`[C6] print offset from the block ${printOffset0.length.toFixed(1)} cm before, ${printOffset2.length.toFixed(1)} cm after the turn`)
    expect(Math.abs(printOffset2.length - printOffset0.length) < 0.2).toBe(true)
    expect(Math.abs(printOffset2.y - printOffset0.y) < 0.2).toBe(true)

    // 3. Carving still lands exactly where the pinch points on the moved, turned block.
    const ti = 120
    const tj = 90
    expect(main.isCellCarved(ti, tj)).toBe(false)
    await carver.tapAt(surface, main.cellToWorld(ti, tj))
    await sleep(200)
    print(`[C6] carve after the move: cell (${ti}, ${tj}) carved ${main.isCellCarved(ti, tj)}`)
    expect(main.isCellCarved(ti, tj)).toBe(true)
  }
}
