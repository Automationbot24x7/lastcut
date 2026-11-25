// LastCutPrintSheet: component on LastCutWorkbench (always enabled, never on PrintHinge).
// Owns: the paper sheet and its pull. A test print starts face down on the inked block,
// hinged along the block's far edge (a top hinge, as on a registration jig). Its near-right
// corner lifts first, the sheet turns up over the far edge and comes to rest leaning back at
// printTiltDeg just behind the block, facing the user, like a proof on a stand. Turning the
// sheet over the far edge is what flips the picture back the right way round. Fold away
// lowers the sheet part way and fades it out.
// Also owns the test/final showing flags, the finished-picture ghost (shown on the stand,
// then faded), and the shared pulse of the stray outlines on the print and on the block.
// Inputs: printHinge (container, child of BlockRig), printFace and paperBack (the two sides
// of the sheet, sharing one moving mesh), printStrayMarks (outline over the standing print),
// finishedGhost, blockStrayMarks, peelSeconds, foldSeconds, ghostSeconds, ghostAlpha, pulseHz,
// printTiltDeg.
// Must not: compose prints, read carve state, play audio, assign the BlockStrayMarks texture
// (LastCutMain owns it), or touch any other component from onAwake.

import { LastCutTextures } from "./LastCutTextures"
import { LastCutLayout, LastCutDefaults } from "./LastCutSceneContracts"
import { SheetGrid, buildQuadXZ } from "./LastCutMeshes"
import { SURFACE_HALF_W_CM, SURFACE_HALF_D_CM } from "./LastCutArtwork"

export type LastCutPrintKind = "test" | "final"

type SheetAnim = "none" | "peel" | "fold"

const GRID_NX = 20
const GRID_NZ = 18
const LEAD_SPREAD = 0.65 // how far the lifted corner runs ahead of the hinge side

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
  @input @widget(new SliderWidget(0.1, 1.0, 0.05)) ghostAlpha: number = 0.7
  @input @widget(new SliderWidget(0.3, 4.0, 0.1)) pulseHz: number = 1.1
  @input
  @widget(new SliderWidget(40, 85, 1))
  @hint("Resting angle of the proof from the table, in degrees (it leans back, facing the user)")
  printTiltDeg: number = 60

  private wired = false
  private ready = false
  private grid: SheetGrid | null = null

  // Sheet geometry in the block frame. The paper is the block's size.
  private readonly sheetHalfW = LastCutLayout.blockHalfW
  private readonly sheetD = 2 * LastCutLayout.blockHalfD
  private readonly hingeZ = -LastCutLayout.blockHalfD
  private readonly hingeY = LastCutLayout.printHingeY

  // Pull progress 0 (face down on the block) to 1 (standing behind it).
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
  private ghostLevel = 0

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
      back.baseColor = new vec4(0.3, 0.29, 0.33, 1)
      back.twoSided = false
      back.cullMode = CullMode.Front
      back.blendMode = BlendMode.Normal
      back.depthWrite = true
    }

    // Overlays on the standing print: the stray outline over the picture area, and the
    // finished-picture ghost over the whole paper.
    this.printStrayMarks.mesh = buildQuadXZ(SURFACE_HALF_W_CM, SURFACE_HALF_D_CM, 0)
    this.placeOnStand(this.printStrayMarks.getSceneObject(), 0.04)
    const strayPass = this.passOf(this.printStrayMarks)
    if (strayPass) {
      strayPass.baseTex = textures.printStrayTexture
      this.makeTransparent(strayPass)
    }

    this.finishedGhost.mesh = buildQuadXZ(LastCutLayout.blockHalfW, LastCutLayout.blockHalfD, 0)
    this.placeOnStand(this.finishedGhost.getSceneObject(), 0.08)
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
      this.startAnim("fold", this.progress, Math.min(this.progress, 0.55), this.foldSeconds)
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
    this.writeAlpha(this.finishedGhost, 0)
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

  /** Whether a proof or the finished-picture ghost is up, or on its way up (not folding away). */
  isProofPresent(): boolean {
    if (!this.ready) return false
    return this.ghostShowing || (this.printHinge.enabled && this.anim !== "fold" && this.sheetAlpha > 0.05)
  }

  /** How much a proof or the finished-picture ghost stands on the stand right now, 0 to 1. */
  getStandingAlpha(): number {
    if (!this.ready) return 0
    const proof = this.printHinge.enabled ? this.landedFactor() * this.sheetAlpha : 0
    const ghost = this.ghostShowing ? this.ghostLevel : 0
    return Math.max(proof, ghost)
  }

  /** 0 while the sheet lies on the block, 1 once it stands behind it. */
  getTurnProgress(): number {
    return this.progress
  }

  /** Block-frame centre of the standing print. */
  getRestCentreLocal(): vec3 {
    const th = this.restAngle()
    const h = this.sheetD / 2
    return new vec3(0, this.hingeY + h * Math.sin(th), this.hingeZ + h * Math.cos(th))
  }

  /** Block-frame normal of the standing print's printed side (toward the user). */
  getRestNormalLocal(): vec3 {
    const th = this.restAngle()
    return new vec3(0, -Math.cos(th), Math.sin(th))
  }

  /** Block-frame direction up the standing print (toward the top of the picture). */
  getRestUpLocal(): vec3 {
    const th = this.restAngle()
    return new vec3(0, Math.sin(th), Math.cos(th))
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
    this.progress = this.animFrom + (this.animTo - this.animFrom) * this.easeInOut(t)
    if (this.anim === "fold") this.setSheetAlpha(1 - t)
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

  // Angle of the sheet about the hinge when it stands: past upright, leaning back.
  private restAngle(): number {
    const tilt = Math.max(30, Math.min(89, this.printTiltDeg > 0 ? this.printTiltDeg : LastCutLayout.printTiltDeg))
    return Math.PI - tilt * MathUtils.DegToRad
  }

  // Moves every sheet vertex for the current progress. Each row turns about the hinge line
  // by its own angle: the near-right corner leads and the hinge side trails, which reads as
  // paper peeled up by one corner, then the whole sheet settles on the stand.
  private applySheet(): void {
    const g = this.grid
    if (!g) return
    const p = this.progress
    const k = LEAD_SPREAD
    const rest = this.restAngle()
    const w = 2 * this.sheetHalfW
    for (let c = 0; c <= g.nz; c++) {
      const sAlong = (this.sheetD * c) / g.nz
      const nearness = c / g.nz
      for (let a = 0; a <= g.nx; a++) {
        const x = -this.sheetHalfW + (w * a) / g.nx
        const lead = 0.6 * nearness + 0.4 * (a / g.nx)
        let q = p * (1 + k) - k * (1 - lead)
        q = q < 0 ? 0 : q > 1 ? 1 : q
        const ang = rest * this.smoother(q)
        const ca = Math.cos(ang)
        const sa = Math.sin(ang)
        g.setVertex(a, c, x, this.hingeY + sAlong * sa, this.hingeZ + sAlong * ca, 0, -ca, sa)
      }
    }
    g.commit()
  }

  // Puts a flat XZ quad on the standing print: centred on it, lifted `lift` cm toward the user.
  private placeOnStand(obj: SceneObject, lift: number): void {
    const tr = obj.getTransform()
    const centre = this.getRestCentreLocal().add(this.getRestNormalLocal().uniformScale(lift))
    const tilt = Math.PI - this.restAngle()
    tr.setLocalRotation(quat.angleAxis(tilt, vec3.right()))
    // The quad's parent may not be the block frame: convert through world space.
    const blockFrame = this.printHinge.getParent()
    const parent = obj.getParent()
    if (blockFrame && parent && blockFrame !== parent) {
      const world = blockFrame.getTransform().getWorldTransform().multiplyPoint(centre)
      tr.setLocalPosition(parent.getTransform().getInvertedWorldTransform().multiplyPoint(world))
      const blockRot = blockFrame.getTransform().getWorldRotation()
      const parentRot = parent.getTransform().getWorldRotation()
      tr.setLocalRotation(parentRot.invert().multiply(blockRot).multiply(quat.angleAxis(tilt, vec3.right())))
    } else {
      tr.setLocalPosition(centre)
    }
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
    this.ghostLevel = kIn * kOut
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
