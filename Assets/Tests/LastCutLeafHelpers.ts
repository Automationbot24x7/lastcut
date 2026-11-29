/**
 * LastCutLeafHelpers: shared helpers for the LastCut LEAF scenarios.
 *
 * CarveLeafInteractor drives the real InteractionKit interaction pipeline (hover, trigger,
 * drag events on the CarveSurface Interactable), but aims its ray at a chosen point on the
 * block instead of the block centre. That stands in for a hand pointing at a spot.
 * Everything else (which cells clear, what the print shows) is computed by the Lens itself;
 * these helpers only read its public state.
 */
import {DefaultLeafInteractor} from "Leaf.lspkg/Interactors/interactor/DefaultLeafInteractor"
import {findInteractableByName} from "Leaf.lspkg/Interactors/InteractableUtils"
import {findSceneObjectByName, sleep} from "Leaf.lspkg/Utils/common/Utils"
import {Interactable} from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"
import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"
import {LastCutMain} from "../Scripts/LastCutMain"

/** Gouge radius in cm (LastCutCarveController.brushRadiusCm). Used only to plan where to tap. */
export const BRUSH_RADIUS_CM = 0.6
export const CELL_CM = 0.1

export class CarveLeafInteractor extends DefaultLeafInteractor {
  private aimPoint: vec3 | null = null
  private cameraFinder = WorldCameraFinderProvider.getInstance()

  constructor() {
    super("CarveLeafInteractor")
  }

  protected async setTarget(target: Interactable): Promise<void> {
    if (this.aimPoint === null) {
      return super.setTarget(target)
    }
    this.overrideInteractable = target
    this.startPoint = this.cameraFinder.getWorldPosition()
    this.endPoint = this.aimPoint
  }

  /** Pinch once at a world point on the target (one gouge). */
  async tapAt(target: Interactable, worldPoint: vec3): Promise<void> {
    this.aimPoint = worldPoint
    try {
      await this.trigger(target)
    } finally {
      this.aimPoint = null
    }
  }

  /** Pinch at a world point and drag; perUpdate is the move per drag update (cm). */
  async dragFrom(
    target: Interactable,
    worldPoint: vec3,
    perUpdate: vec3,
    durationMs: number,
  ): Promise<void> {
    this.aimPoint = worldPoint
    try {
      await this.drag(target, perUpdate, durationMs)
    } finally {
      this.aimPoint = null
    }
  }
}

export function getMain(): LastCutMain {
  const root = findSceneObjectByName("LastCutWorkbench")
  if (isNull(root)) {
    throw new Error("LastCutWorkbench not found")
  }
  const main = root.getComponent(LastCutMain.getTypeName()) as LastCutMain
  if (isNull(main)) {
    throw new Error("LastCutMain component not found on LastCutWorkbench")
  }
  return main
}

export function getCarveSurface(): Interactable {
  const surface = findInteractableByName("CarveSurface")
  if (isNull(surface)) {
    throw new Error("CarveSurface interactable not found")
  }
  return surface
}

export async function pressButton(name: string): Promise<void> {
  const button = findInteractableByName(name)
  if (isNull(button)) {
    throw new Error(`Button ${name} not found`)
  }
  const interactor = new DefaultLeafInteractor("ButtonPresser")
  await interactor.trigger(button)
  await sleep(300)
}

/** The print pixel class that block cell (i, j) prints to (through the Lens's own mirror). */
export function printClassOfCell(main: LastCutMain, i: number, j: number): number {
  const p = main.printPixelOf(i, j)
  return main.getPrintPixelClass(p.px, p.py)
}

/** The art class at the print pixel that block cell (i, j) prints to. */
export function artClassOfCell(main: LastCutMain, i: number, j: number): number {
  const p = main.printPixelOf(i, j)
  return main.getArtClassAtPrint(p.px, p.py)
}

export function isEnabledInHierarchy(name: string): boolean {
  const obj = findSceneObjectByName(name)
  return !isNull(obj) && obj.isEnabledInHierarchy
}

/**
 * Taps the carving surface (one pinch per tap, through the real interaction pipeline) until
 * every remaining target cell of the current layer is cleared, except cells the protect test
 * keeps standing (a deliberately missed ridge). Tap centres are chosen to cover the most
 * remaining target cells while avoiding uncarved cells that should stay (to keep overcarving
 * low), and never put the gouge over a protected cell. Returns the number of taps.
 */
export async function clearTargets(
  main: LastCutMain,
  interactor: CarveLeafInteractor,
  surface: Interactable,
  isProtected: (i: number, j: number) => boolean = () => false,
  maxTaps: number = 1600,
): Promise<number> {
  const w = main.getGridWidth()
  const h = main.getGridHeight()
  const rCells = BRUSH_RADIUS_CM / CELL_CM
  const reach = Math.ceil(rCells)
  let taps = 0

  // Gouge centres whose disc would touch a protected cell are off limits.
  const prot = new Uint8Array(w * h)
  const forbidden = new Uint8Array(w * h)
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      if (!isProtected(i, j)) continue
      prot[j * w + i] = 1
      for (let dj = -reach; dj <= reach; dj++) {
        for (let di = -reach; di <= reach; di++) {
          if (di * di + dj * dj > rCells * rCells) continue
          const x = i + di
          const y = j + dj
          if (x >= 0 && y >= 0 && x < w && y < h) forbidden[y * w + x] = 1
        }
      }
    }
  }
  const centreAllowed = (ci: number, cj: number): boolean => forbidden[cj * w + ci] === 0

  while (taps < maxTaps) {
    // Find the first remaining target cell that some allowed centre can cover.
    let best: {ci: number; cj: number; score: number} | null = null
    for (let j = 0; j < h && best === null; j++) {
      for (let i = 0; i < w && best === null; i++) {
        if (!main.isCellTarget(i, j) || main.isCellCarved(i, j)) continue
        if (prot[j * w + i]) continue
        // Candidate centres within 4 cells of (i, j) that still cover it.
        for (let cj = j - 4; cj <= j + 4; cj++) {
          for (let ci = i - 4; ci <= i + 4; ci++) {
            if (ci < 0 || cj < 0 || ci >= w || cj >= h) continue
            if ((ci - i) * (ci - i) + (cj - j) * (cj - j) > (rCells - 0.5) * (rCells - 0.5)) continue
            if (!centreAllowed(ci, cj)) continue
            let score = 0
            for (let dj = -reach; dj <= reach; dj++) {
              for (let di = -reach; di <= reach; di++) {
                if (di * di + dj * dj > rCells * rCells) continue
                const x = ci + di
                const y = cj + dj
                if (x < 0 || y < 0 || x >= w || y >= h) continue
                if (main.isCellCarved(x, y)) continue
                score += main.isCellTarget(x, y) ? 1 : -3
              }
            }
            if (best === null || score > best.score) {
              best = {ci, cj, score}
            }
          }
        }
      }
    }
    if (best === null) break
    await interactor.tapAt(surface, main.cellToWorld(best.ci, best.cj))
    taps++
  }
  return taps
}

/** Counts remaining target cells, optionally only where `only` holds. */
export function countRemaining(
  main: LastCutMain,
  only?: (i: number, j: number) => boolean,
): number {
  let n = 0
  for (let j = 0; j < main.getGridHeight(); j++) {
    for (let i = 0; i < main.getGridWidth(); i++) {
      if (only && !only(i, j)) continue
      if (main.isCellTarget(i, j) && !main.isCellCarved(i, j)) n++
    }
  }
  return n
}

export const INIT_WAIT_MS = 1500
export const PEEL_WAIT_MS = 1400

// The "missed ridge" for c3 and c4: a 1.2 cm wide band of block columns that the first
// carving pass deliberately leaves standing. Its colour 1 cells are strips of night sky
// above and below the diving kingfisher, and the end of the outer ripple ring.
export const RIDGE_LO = 60
export const RIDGE_HI = 71

// The demo's missed ridge: the left arm of the inner ripple ring, from its tip inward, in
// print millimetres (the print's top-left is 0, 0). Left standing, it prints as a bar of ink
// across the dark ring.
export const RIPPLE_RIDGE_MM = {x0: 70, x1: 92, y0: 94, y1: 103}

/** Whether block cell (i, j) prints inside the demo's missed ripple ridge, grown by `growMm`. */
export function inRippleRidge(main: LastCutMain, i: number, j: number, growMm: number = 0): boolean {
  const p = main.printPixelOf(i, j)
  const r = RIPPLE_RIDGE_MM
  return p.px >= r.x0 - growMm && p.px <= r.x1 + growMm && p.py >= r.y0 - growMm && p.py <= r.y1 + growMm
}

/**
 * Angular size of a set of world points seen from `eye`, in degrees, measured across and up
 * a view aimed at their middle. This is what has to fit the glasses' view.
 */
export function viewSpanDeg(points: vec3[], eye: vec3): {wide: number; tall: number} {
  let mid = vec3.zero()
  for (const p of points) mid = mid.add(p.sub(eye).normalize())
  const f = mid.normalize()
  const r = f.cross(vec3.up()).normalize()
  const u = r.cross(f).normalize()
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9
  for (const p of points) {
    const d = p.sub(eye)
    const z = d.dot(f)
    const ax = Math.atan2(d.dot(r), z) * MathUtils.RadToDeg
    const ay = Math.atan2(d.dot(u), z) * MathUtils.RadToDeg
    x0 = Math.min(x0, ax)
    x1 = Math.max(x1, ax)
    y0 = Math.min(y0, ay)
    y1 = Math.max(y1, ay)
  }
  return {wide: x1 - x0, tall: y1 - y0}
}
export const inRidge = (i: number): boolean => i >= RIDGE_LO && i <= RIDGE_HI

/** Shared setup for criteria 3 and 4: carve colour 1 but leave a ridge standing, then test print. */
export async function carveWithMissedRidgeAndTestPrint(): Promise<number> {
  const main = getMain()
  const surface = getCarveSurface()
  const carver = new CarveLeafInteractor()
  await clearTargets(main, carver, surface, inRidge)
  await sleep(200)
  const ridgeLeft = countRemaining(main, inRidge)
  print(`[ridge] target cells left standing in the ridge: ${ridgeLeft}; outside it: ${countRemaining(main) - ridgeLeft}`)
  if (ridgeLeft <= 0) {
    throw new Error("Setup failed: the missed ridge was carved")
  }
  await pressButton("TestPrintButton")
  await sleep(PEEL_WAIT_MS)
  return ridgeLeft
}
