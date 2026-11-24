// LastCutPrintSheet: component on LastCutWorkbench (always enabled, never on PrintHinge).
// Owns: the paper sheet and its page turn. A test print starts face down on the inked block,
// its near-left corner lifts first, and the sheet turns over the block's right edge and lands
// face up on the mat beside the block (a real pull: the turn is what mirrors the picture
// back the right way round). Fold away lifts the corner again and fades the sheet out.
// Also owns the test/final showing flags, the finished-picture ghost (show and fade), and the
// shared pulse of the stray outlines on the print and on the block.
// Inputs: printHinge (container, child of BlockRig), printFace and paperBack (the two sides
// of the sheet, sharing one moving mesh), printStrayMarks (outline over the landed print),
// finishedGhost, blockStrayMarks, peelSeconds, foldSeconds, ghostSeconds, ghostAlpha, pulseHz.
// Must not: compose prints, read carve state, play audio, assign the BlockStrayMarks texture
// (LastCutMain owns it), or touch any other component from onAwake.

import { LastCutTextures } from "./LastCutTextures"
import { LastCutLayout, LastCutDefaults } from "./LastCutSceneContracts"
import { SheetGrid, buildQuadXZ } from "./LastCutMeshes"
import { SURFACE_HALF_W_CM, SURFACE_HALF_D_CM } from "./LastCutArtwork"

export type LastCutPrintKind = "test" | "final"

type SheetAnim = "none" | "peel" | "fold"

const GRID_NX = 24
const GRID_NZ = 18
const LEAD_SPREAD = 0.6 // how far the lifted corner runs ahead of the far corner

@component
export class LastCutPrintSheet extends BaseScriptComponent {
  @input @hint("PrintHinge container under BlockRig (starts disabled)") printHinge!: SceneObject
  @input @hint("RenderMeshVisual on PrintFace (printed side of the sheet)") printFace!: RenderMeshVisual
  @input @hint("RenderMeshVisual on PaperBack (back of the sheet)") paperBack!: RenderMeshVisual
  @input @hint("RenderMeshVisual on PrintStrayMarks") printStrayMarks!: RenderMeshVisual
  @input @hint("RenderMeshVisual on FinishedGhost") finishedGhost!: RenderMeshVisual
  @input @hint("RenderMeshVisual on BlockStrayMarks") blockStrayMarks!: RenderMeshVisual
  @input @widget(new SliderWidget(0.4, 3.0, 0.05)) peelSeconds: number = 1.25
  @input @widget(new SliderWidget(0.1, 1.0, 0.05)) foldSeconds: number = 0.4
  @input @widget(new SliderWidget(1.0, 10.0, 0.5)) ghostSeconds: number = 3.0
  @input @widget(new SliderWidget(0.1, 1.0, 0.05)) ghostAlpha: number = 0.65
  @input @widget(new SliderWidget(0.3, 4.0, 0.1)) pulseHz: number = 1.1

  private wired = false
  private ready = false
  private grid: SheetGrid | null = null

  // Sheet geometry in the block frame.
  private readonly sheetW = 2 * LastCutLayout.blockHalfW
  private readonly sheetHalfD = LastCutLayout.blockHalfD
  private readonly hingeX = LastCutLayout.blockHalfW + LastCutLayout.printGap / 2
  private readonly startY = 0.08
  private readonly restY = -LastCutLayout.blockThick + 0.03

  // Turn progress 0 (face down on the block) to 1 (face up on the mat).
  private progress = 0
  private sheetAlpha = 1
  private anim: SheetAnim = "none"
  private animFrom = 0
  private animTo = 0
  private animDuration = 1
  private animElapsed = 0

  private testShowing = false
  private finalShowing = false

  private ghostShowing = false
  private ghostElapsed = 0

  private pulseTime = 0

  onAwake(): void {
    const missing: string[] = []
    if (!this.printHinge) missing.push("printHinge")
    if (!this.printFace) missing.push("printFace")
    if (!this.paperBack) missing.push("paperBack")
    if (!this.printStrayMarks) missing.push("printStrayMarks")
    if (!this.finishedGhost) missing.push("finishedGhost")
    if (!this.blockStrayMarks) missing.push("blockStrayMarks")
    if (missing.length > 0) {
      print("LastCutPrintSheet: " + missing.join(", ") + " not wired")
      return
    }
    this.wired = true
    this.createEvent("UpdateEvent").bind(() => this.onUpdate())
  }

  // ---- Public API (called by LastCutMain from its OnStart onward) ----

  setup(textures: LastCutTextures): void {
    if (!this.wired) {
      print("LastCutPrintSheet: setup skipped, inputs not wired")
      return
    }
    // Own a private material per visual so texture and alpha writes never leak.
    this.ownMaterial(this.printFace)
    this.ownMaterial(this.paperBack)
    this.ownMaterial(this.printStrayMarks)
    this.ownMaterial(this.finishedGhost)

    this.grid = new SheetGrid(GRID_NX, GRID_NZ)
    this.printFace.mesh = this.grid.mesh
    this.paperBack.mesh = this.grid.mesh

    const face = this.passOf(this.printFace)
    if (face) {
      face.baseTex = textures.printTexture
      face.twoSided = false
      face.cullMode = CullMode.Back
      face.blendMode = BlendMode.Normal
      face.depthWrite = true
    }
    const back = this.passOf(this.paperBack)
    if (back) {
      back.baseColor = new vec4(0.24, 0.23, 0.26, 1)
      back.twoSided = false
      back.cullMode = CullMode.Front
      back.blendMode = BlendMode.Normal
      back.depthWrite = true
    }

    // Overlays over the landed print, the picture area only (the paper has a margin).
    const restX = this.hingeX + this.sheetW / 2
    this.printStrayMarks.mesh = buildQuadXZ(SURFACE_HALF_W_CM, SURFACE_HALF_D_CM, 0)
    this.printStrayMarks.getSceneObject().getTransform().setLocalPosition(new vec3(restX, this.restY + 0.03, 0))
    const strayPass = this.passOf(this.printStrayMarks)
    if (strayPass) {
      strayPass.baseTex = textures.printStrayTexture
      this.makeTransparent(strayPass)
    }

    this.finishedGhost.mesh = buildQuadXZ(LastCutLayout.blockHalfW, LastCutLayout.blockHalfD, 0)
    this.finishedGhost.getSceneObject().getTransform().setLocalPosition(new vec3(restX, this.restY + 0.06, 0))
    const ghostPass = this.passOf(this.finishedGhost)
    if (ghostPass) {
      ghostPass.baseTex = textures.ghostTexture
      this.makeTransparent(ghostPass)
      ghostPass.baseColor = new vec4(1, 1, 1, this.ghostAlpha)
    }

    const blockStrayPass = this.passOf(this.blockStrayMarks)
    if (blockStrayPass) {
      this.makeTransparent(blockStrayPass)
    }

    this.progress = 0
    this.applySheet()
    this.ready = true
  }

  showPrint(kind: LastCutPrintKind): void {
    if (!this.wired) return
    this.printHinge.enabled = true
    this.progress = 0
    this.setSheetAlpha(1)
    this.applySheet()
    this.startAnim("peel", 0, 1, this.peelSeconds)
    this.testShowing = kind === "test"
    this.finalShowing = kind === "final"
  }

  foldAway(): void {
    this.testShowing = false
    this.finalShowing = false
    if (!this.wired) return
    if (this.printHinge.enabled) {
      this.startAnim("fold", this.progress, Math.min(this.progress, 0.72), this.foldSeconds)
    } else {
      this.anim = "none"
    }
  }

  setPrintStrayActive(on: boolean): void {
    if (!this.wired) return
    this.printStrayMarks.getSceneObject().enabled = on
    if (on) this.writeAlpha(this.printStrayMarks, this.currentStrayAlpha() * this.landedFactor())
  }

  setBlockStrayActive(on: boolean): void {
    if (!this.wired) return
    this.blockStrayMarks.getSceneObject().enabled = on
    if (on) this.writeAlpha(this.blockStrayMarks, this.currentStrayAlpha())
  }

  showGhost(): void {
    if (!this.wired) return
    this.finishedGhost.getSceneObject().enabled = true
    this.ghostElapsed = 0
    this.ghostShowing = true
    this.writeAlpha(this.finishedGhost, this.ghostAlpha)
  }

  isTestPrintShowing(): boolean {
    return this.testShowing
  }

  isFinalPrintShowing(): boolean {
    return this.finalShowing
  }

  isGhostShowing(): boolean {
    return this.ghostShowing
  }

  /** 0 while the sheet is on the block, 1 once it lies on the mat. */
  getTurnProgress(): number {
    return this.progress
  }

  /** Block-frame centre of the landed print. */
  getRestCentreLocal(): vec3 {
    return new vec3(this.hingeX + this.sheetW / 2, this.restY, 0)
  }

  // ---- Update ----

  private onUpdate(): void {
    if (!this.wired) return
    const dt = getDeltaTime()
    this.updateSheet(dt)
    this.updateGhost(dt)
    this.updateStrayPulse(dt)
  }

  private updateSheet(dt: number): void {
    if (this.anim === "none") return
    this.animElapsed += dt
    const t = Math.min(1, Math.max(0, this.animElapsed / this.animDuration))
    if (this.anim === "peel") {
      this.progress = this.animFrom + (this.animTo - this.animFrom) * this.easeInOut(t)
    } else {
      this.progress = this.animFrom + (this.animTo - this.animFrom) * this.easeInOut(t)
      this.setSheetAlpha(1 - t)
    }
    this.applySheet()
    if (t >= 1) {
      const finished = this.anim
      this.anim = "none"
      if (finished === "fold") {
        this.printHinge.enabled = false
        this.progress = 0
        this.setSheetAlpha(1)
      }
    }
  }

  // Moves every sheet vertex for the current progress. Each point turns about the hinge
  // line by its own angle: the near-left corner (lead 1) leads, the far side near the
  // hinge trails, which reads as paper lifted by one corner.
  private applySheet(): void {
    const g = this.grid
    if (!g) return
    const p = this.progress
    const k = LEAD_SPREAD
    const shiftStart = -LastCutLayout.printGap / 2
    const hy = this.startY + (this.restY - this.startY) * this.smooth(p)
    const shift = shiftStart * (1 - this.smooth(p))
    for (let c = 0; c <= g.nz; c++) {
      const tz = -this.sheetHalfD + (2 * this.sheetHalfD * c) / g.nz
      const nearness = c / g.nz
      for (let a = 0; a <= g.nx; a++) {
        const s = (this.sheetW * a) / g.nx
        const lead = 0.5 * (a / g.nx) + 0.5 * nearness
        let q = p * (1 + k) - k * (1 - lead)
        q = q < 0 ? 0 : q > 1 ? 1 : q
        const ang = Math.PI * this.smoother(q)
        const ca = Math.cos(ang)
        const sa = Math.sin(ang)
        const x = this.hingeX + shift - s * ca
        const y = hy + s * sa
        g.setVertex(a, c, x, y, tz, sa, ca, 0)
      }
    }
    g.commit()
  }

  private updateGhost(dt: number): void {
    if (!this.ghostShowing) return
    this.ghostElapsed += dt
    if (this.ghostElapsed >= this.ghostSeconds) {
      this.finishedGhost.getSceneObject().enabled = false
      this.ghostShowing = false
      return
    }
    const remaining = this.ghostSeconds - this.ghostElapsed
    const fade = Math.min(LastCutDefaults.ghostFadeSeconds, this.ghostSeconds)
    const kIn = Math.min(1, this.ghostElapsed / 0.25)
    const kOut = fade > 0 && remaining < fade ? Math.max(0, remaining / fade) : 1
    this.writeAlpha(this.finishedGhost, this.ghostAlpha * kIn * kOut)
  }

  private updateStrayPulse(dt: number): void {
    this.pulseTime += dt
    if (!this.ready) return
    const a = this.currentStrayAlpha()
    if (this.printStrayMarks.getSceneObject().enabled) {
      this.writeAlpha(this.printStrayMarks, a * this.landedFactor() * this.sheetAlpha)
    }
    if (this.blockStrayMarks.getSceneObject().enabled) {
      this.writeAlpha(this.blockStrayMarks, a)
    }
  }

  // ---- Helpers ----

  private landedFactor(): number {
    return Math.max(0, Math.min(1, (this.progress - 0.9) / 0.1))
  }

  private startAnim(kind: SheetAnim, from: number, to: number, seconds: number): void {
    this.anim = kind
    this.animFrom = from
    this.animTo = to
    this.animDuration = Math.max(0.01, seconds)
    this.animElapsed = 0
  }

  private setSheetAlpha(a: number): void {
    this.sheetAlpha = a
    if (!this.ready && !this.grid) return
    this.writeAlpha(this.printFace, a)
    this.writeAlpha(this.paperBack, a)
  }

  private smooth(t: number): number {
    return t * t * (3 - 2 * t)
  }

  private smoother(t: number): number {
    return t * t * t * (t * (t * 6 - 15) + 10)
  }

  private easeInOut(t: number): number {
    if (t < 0.5) return 4 * t * t * t
    const u = -2 * t + 2
    return 1 - (u * u * u) / 2
  }

  private currentStrayAlpha(): number {
    const lo = LastCutDefaults.strayAlphaMin
    const hi = LastCutDefaults.strayAlphaMax
    const s = 0.5 + 0.5 * Math.sin(2 * Math.PI * this.pulseHz * this.pulseTime)
    return lo + (hi - lo) * s
  }

  private writeAlpha(visual: RenderMeshVisual, a: number): void {
    const pass = this.passOf(visual)
    if (!pass) return
    const c = pass.baseColor
    pass.baseColor = new vec4(c.x, c.y, c.z, a)
  }

  private ownMaterial(visual: RenderMeshVisual): void {
    const mat = visual.mainMaterial
    if (mat) visual.mainMaterial = mat.clone()
  }

  private passOf(visual: RenderMeshVisual): Pass | null {
    const mat = visual.mainMaterial
    if (!mat) return null
    return mat.mainPass
  }

  private makeTransparent(pass: Pass): void {
    pass.twoSided = true
    pass.blendMode = BlendMode.Normal
    pass.depthWrite = false
  }
}
