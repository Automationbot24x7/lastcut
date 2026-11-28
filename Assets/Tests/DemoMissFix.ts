// LEAF scenario for the demo: the carve, test print, fix, test print loop on one obvious miss.
// It is also the rehearsal script for the video. The carve data comes from pinch strokes on
// the block in the preview (CarveLeafInteractor pinches through the real interaction
// pipeline); the Lens computes every print from what those pinches cleared.
//
// Parameters: stop_at (miss, proof, fixed, end) stops after that moment so it can be
// captured; hold_ms is the pause after each moment for a camera; glasses (off, on) turns
// Glasses view on at the stopping moment, to show what the real block would carry.
import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {ScenarioConfig} from "Leaf.lspkg/Scenarios/scenario/ScenarioConfig"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"
import {
  CarveLeafInteractor,
  INIT_WAIT_MS,
  PEEL_WAIT_MS,
  clearTargets,
  countRemaining,
  getCarveSurface,
  getMain,
  inRippleRidge,
  isEnabledInHierarchy,
  pressButton,
  printClassOfCell,
} from "./LastCutLeafHelpers"

/** Miss one ridge in the ripple, see it on the proof and the block, carve it, test print again: clean. */
@component
export class DemoMissFix extends Scenario {
  async run(config?: ScenarioConfig): Promise<void> {
    const stopAt = (config && config.get("stop_at")) || "end"
    const hold = Math.max(0, parseInt((config && config.get("hold_ms")) || "1500", 10) || 0)
    const glasses = ((config && config.get("glasses")) || "off") === "on"
    const finish = async (): Promise<void> => {
      if (glasses) {
        await pressButton("GlassesViewButton")
        await sleep(1200)
        expect(getMain().isGlassesView()).toBe(true)
      }
    }
    await sleep(INIT_WAIT_MS)
    const main = getMain()
    const surface = getCarveSurface()
    const carver = new CarveLeafInteractor()
    const camera = WorldCameraFinderProvider.getInstance()
    const eye0 = camera.getWorldPosition()
    const inMiss = (i: number, j: number): boolean => inRippleRidge(main, i, j)

    // 1. Carve colour 1 with pinch strokes, but leave the left side of the ripple ring standing.
    const taps = await clearTargets(main, carver, surface, inMiss)
    await sleep(300)
    const missed = countRemaining(main, inMiss)
    const left = countRemaining(main)
    print(`[demo] colour 1 carved in ${taps} pinches; left standing in the ripple: ${missed} cells (${left} in all)`)
    expect(missed).toBeGreaterThan(30)
    // Everything left standing is that one ridge (the gouge could not reach right up to it).
    expect(countRemaining(main, (i, j) => !inRippleRidge(main, i, j, 8))).toBe(0)
    if (hold > 0) await sleep(hold)
    if (stopAt === "miss") return finish()

    // 2. Test print: the ridge prints as a stray mark, outlined on the proof and on the block.
    await pressButton("TestPrintButton")
    await sleep(PEEL_WAIT_MS)
    const strays = main.getLastTestPrintStrayCount()
    print(`[demo] test print 1: ${strays} stray cells on the proof, ${main.getBlockStrayCount()} outlined on the block, status "${main.getStatusText()}"`)
    expect(main.isTestPrintShowing()).toBe(true)
    expect(strays).toBe(left)
    expect(main.getBlockStrayCount()).toBe(strays)
    expect(isEnabledInHierarchy("PrintStrayMarks")).toBe(true)
    expect(isEnabledInHierarchy("BlockStrayMarks")).toBe(true)
    expect(main.getStatusText()).toBe("1 stray mark: carve the pulse")
    expect(main.getNextAction()).toBe("none")
    // The stray ink on the proof is exactly where the ring was left standing.
    let strayInk = 0
    let strayElsewhere = 0
    for (let j = 0; j < main.getGridHeight(); j++) {
      for (let i = 0; i < main.getGridWidth(); i++) {
        if (!main.isCellTarget(i, j) || main.isCellCarved(i, j)) continue
        if (printClassOfCell(main, i, j) !== 1) continue
        if (inRippleRidge(main, i, j, 8)) strayInk++
        else strayElsewhere++
      }
    }
    print(`[demo] stray ink in the ripple ${strayInk} cells, anywhere else ${strayElsewhere}`)
    expect(strayInk).toBe(strays)
    expect(strayElsewhere).toBe(0)
    if (hold > 0) await sleep(hold)
    if (stopAt === "proof") return finish()

    // 3. Carve that ridge. Starting to carve folds the proof away.
    await clearTargets(main, carver, surface)
    await sleep(600)
    print(`[demo] after the fix: ${main.getRemainingTargetCount()} left to carve, ${main.getBlockStrayCount()} strays on the block, next "${main.getNextAction()}"`)
    expect(main.getRemainingTargetCount()).toBe(0)
    expect(main.getBlockStrayCount()).toBe(0)
    expect(isEnabledInHierarchy("BlockStrayMarks")).toBe(false)
    expect(main.isTestPrintShowing()).toBe(false)
    expect(main.getNextAction()).toBe("test")
    if (hold > 0) await sleep(hold)
    if (stopAt === "fixed") return finish()

    // 4. Test print again, from the same viewpoint: clean, and the print button is next.
    const moved = camera.getWorldPosition().distance(eye0)
    await pressButton("TestPrintButton")
    await sleep(PEEL_WAIT_MS)
    let mismatch = 0
    for (let j = 0; j < main.getGridHeight(); j++) {
      for (let i = 0; i < main.getGridWidth(); i++) {
        const expected = main.isCellCarved(i, j) ? 0 : 1
        if (printClassOfCell(main, i, j) !== expected) mismatch++
      }
    }
    print(`[demo] test print 2: ${main.getLastTestPrintStrayCount()} strays, print vs block mismatches ${mismatch}, eye moved ${moved.toFixed(2)} cm, status "${main.getStatusText()}", next "${main.getNextAction()}" ("${main.getPrintLabel()}")`)
    expect(moved < 0.5).toBe(true)
    expect(main.isTestPrintShowing()).toBe(true)
    expect(main.getLastTestPrintStrayCount()).toBe(0)
    expect(isEnabledInHierarchy("PrintStrayMarks")).toBe(false)
    expect(mismatch).toBe(0)
    expect(main.getStatusText()).toBe("Clean. Print orange")
    expect(main.getNextAction()).toBe("print")
    expect(main.getPrintLabel()).toBe("Print orange")
    if (hold > 0) await sleep(hold)
    await finish()
  }
}
