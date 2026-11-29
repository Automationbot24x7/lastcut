// LEAF scenario for the Glasses view toggle (polish round 2). Each ordinary scenario starts from a freshly reset Lens.
import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {
  CarveLeafInteractor,
  INIT_WAIT_MS,
  getCarveSurface,
  getMain,
  isEnabledInHierarchy,
  pressButton,
} from "./LastCutLeafHelpers"

/**
 * Glasses view: the toggle fades the stand-in block and mat almost away and hides the
 * stand-in gouge, so only the guide, the carved areas and the marks show, as they would over
 * a real block on real glasses. Thin white ticks mark the block's 16 x 12 cm corners and the
 * tray's plate lightens. Carving still works in Glasses view, and the toggle turns everything
 * back.
 */
@component
export class C7GlassesView extends Scenario {
  async run(): Promise<void> {
    await sleep(INIT_WAIT_MS)
    const main = getMain()
    const surface = getCarveSurface()
    const carver = new CarveLeafInteractor()

    expect(main.isGlassesView()).toBe(false)
    expect(main.getBlockAlpha() > 0.99).toBe(true)
    expect(isEnabledInHierarchy("CuttingMat")).toBe(true)

    await pressButton("GlassesViewButton")
    await sleep(700)
    print(`[C7] glasses view ${main.isGlassesView()}, block opacity ${main.getBlockAlpha().toFixed(2)}, mat shown ${isEnabledInHierarchy("CuttingMat")}`)
    expect(main.isGlassesView()).toBe(true)
    expect(main.getBlockAlpha() < 0.3).toBe(true)
    expect(isEnabledInHierarchy("CuttingMat")).toBe(false)
    expect(main.isGuideVisible()).toBe(true)
    expect(isEnabledInHierarchy("CarveGuide")).toBe(true)
    const plate = main.getTrayPanelColour()
    print(`[C7] corner ticks ${main.areBlockCornerTicksVisible()}, tray plate ${plate.x.toFixed(2)} ${plate.y.toFixed(2)} ${plate.z.toFixed(2)} ${plate.w.toFixed(2)}`)
    expect(main.areBlockCornerTicksVisible()).toBe(true)
    expect(plate.x > 0.18).toBe(true)

    // Carving still works, and the stand-in gouge stays hidden while it cuts. Block cell
    // (120, 80) prints in open night sky, well clear of the bird and the water line.
    const ci = 120
    const cj = 80
    await carver.tapAt(surface, main.cellToWorld(ci, cj))
    await sleep(200)
    print(`[C7] cut in glasses view: cell carved ${main.isCellCarved(ci, cj)}, gouge shown ${isEnabledInHierarchy("GougeTool")}`)
    expect(main.isCellCarved(ci, cj)).toBe(true)
    expect(isEnabledInHierarchy("GougeTool")).toBe(false)
    expect(isEnabledInHierarchy("CarveSurface")).toBe(true)

    await pressButton("GlassesViewButton")
    await sleep(700)
    print(`[C7] back to normal: glasses view ${main.isGlassesView()}, block opacity ${main.getBlockAlpha().toFixed(2)}`)
    expect(main.isGlassesView()).toBe(false)
    expect(main.getBlockAlpha() > 0.99).toBe(true)
    expect(isEnabledInHierarchy("CuttingMat")).toBe(true)
    expect(main.areBlockCornerTicksVisible()).toBe(false)
    expect(main.getTrayPanelColour().x < 0.12).toBe(true)
  }
}
