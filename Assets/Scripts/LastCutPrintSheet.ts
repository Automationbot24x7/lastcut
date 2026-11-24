// LastCutPrintSheet: component on LastCutWorkbench (always enabled, never on PrintHinge).
// Owns: the sheet quad and texture binding for PrintFace, PaperBack, PrintStrayMarks and
// FinishedGhost; the hinge peel (0 to rest, ease-out) and fold away (to 180, then disable
// PrintHinge); the test/final print showing flags; the ghost show and fade; and the shared
// stray pulse on the PrintStrayMarks and BlockStrayMarks materials.
// Inputs: printHinge, printFace, paperBack, printStrayMarks, finishedGhost, blockStrayMarks,
// restAngleDeg, peelSeconds, foldSeconds, ghostSeconds, ghostAlpha, pulseHz.
// Must not: compose prints, read carve state, play audio, assign the BlockStrayMarks mesh or
// texture (LastCutMain owns those), or touch any other component from onAwake.

import { LastCutTextures } from "./LastCutTextures"
import { LastCutLayout, LastCutDefaults } from "./LastCutSceneContracts"

export type LastCutPrintKind = "test" | "final"

type HingeAnim = "none" | "peel" | "fold"

@component
export class LastCutPrintSheet extends BaseScriptComponent {
  @input @hint("PrintHinge pivot (starts disabled)") printHinge!: SceneObject
  @input @hint("RenderMeshVisual on PrintFace") printFace!: RenderMeshVisual
  @input @hint("RenderMeshVisual on PaperBack") paperBack!: RenderMeshVisual
  @input @hint("RenderMeshVisual on PrintStrayMarks") printStrayMarks!: RenderMeshVisual
  @input @hint("RenderMeshVisual on FinishedGhost") finishedGhost!: RenderMeshVisual
  @input @hint("RenderMeshVisual on BlockStrayMarks") blockStrayMarks!: RenderMeshVisual
  @input @widget(new SliderWidget(90, 180, 1)) @hint("Print rest angle: the print layout knob") restAngleDeg: number = 115
  @input @widget(new SliderWidget(0.2, 2.0, 0.05)) peelSeconds: number = 0.9
  @input @widget(new SliderWidget(0.1, 1.0, 0.05)) foldSeconds: number = 0.35
  @input @widget(new SliderWidget(1.0, 10.0, 0.5)) ghostSeconds: number = 3.0
  @input @widget(new SliderWidget(0.1, 1.0, 0.05)) ghostAlpha: number = 0.6
  @input @widget(new SliderWidget(0.5, 4.0, 0.1)) pulseHz: number = 2.0

  private wired = false
  private ready = false

  // Hinge state. phi is the hinge angle in degrees.
  private phi = 0
  private animKind: HingeAnim = "none"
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
    if (!textures) {
      print("LastCutPrintSheet: setup skipped, textures missing")
      return
    }

    // Own a private material per sheet visual so texture and alpha writes never leak
    // into a material shared with another object.
    this.ownMaterial(this.printFace)
    this.ownMaterial(this.paperBack)
    this.ownMaterial(this.printStrayMarks)
    this.ownMaterial(this.finishedGhost)

    const quad = LastCutTextures.buildSheetQuad()
    this.printFace.mesh = quad
    this.paperBack.mesh = quad
    this.printStrayMarks.mesh = quad
    this.finishedGhost.mesh = quad

    const facePass = this.passOf(this.printFace)
    if (facePass) {
      facePass.baseTex = textures.printTexture
      facePass.twoSided = true
    }

    const backPass = this.passOf(this.paperBack)
    if (backPass) {
      backPass.twoSided = true
    }

    const strayPass = this.passOf(this.printStrayMarks)
    if (strayPass) {
      strayPass.baseTex = textures.printStrayTexture
      this.makeTransparent(strayPass)
    }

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

    this.ready = true
  }

  showPrint(kind: LastCutPrintKind): void {
    if (!this.wired) return
    this.printHinge.enabled = true
    this.phi = 0
    this.applyPhi()
    this.startAnim("peel", 0, this.restAngleDeg, this.peelSeconds)
    this.testShowing = kind === "test"
    this.finalShowing = kind === "final"
  }

  foldAway(): void {
    this.testShowing = false
    this.finalShowing = false
    if (!this.wired) return
    if (this.printHinge.enabled) {
      this.startAnim("fold", this.phi, LastCutLayout.foldAngleDeg, this.foldSeconds)
    } else {
      this.animKind = "none"
    }
  }

  setPrintStrayActive(on: boolean): void {
    if (!this.wired) return
    this.printStrayMarks.getSceneObject().enabled = on
    if (on) this.writeStrayAlpha(this.printStrayMarks, this.currentStrayAlpha())
  }

  setBlockStrayActive(on: boolean): void {
    if (!this.wired) return
    this.blockStrayMarks.getSceneObject().enabled = on
    if (on) this.writeStrayAlpha(this.blockStrayMarks, this.currentStrayAlpha())
  }

  showGhost(): void {
    if (!this.wired) return
    this.finishedGhost.getSceneObject().enabled = true
    this.ghostElapsed = 0
    this.ghostShowing = true
    this.writeGhostAlpha(this.ghostAlpha)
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

  // ---- Update ----

  private onUpdate(): void {
    if (!this.wired) return
    const dt = getDeltaTime()
    this.updateHinge(dt)
    this.updateGhost(dt)
    this.updateStrayPulse(dt)
  }

  private updateHinge(dt: number): void {
    if (this.animKind === "none") return
    this.animElapsed += dt
    const t = Math.min(1, Math.max(0, this.animElapsed / this.animDuration))
    const eased = this.animKind === "peel" ? this.easeOutCubic(t) : this.easeInOutCubic(t)
    this.phi = this.animFrom + (this.animTo - this.animFrom) * eased
    this.applyPhi()
    if (t >= 1) {
      const finished = this.animKind
      this.animKind = "none"
      if (finished === "fold") {
        this.printHinge.enabled = false
      }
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
    const k = fade > 0 && remaining < fade ? Math.max(0, remaining / fade) : 1
    this.writeGhostAlpha(this.ghostAlpha * k)
  }

  private updateStrayPulse(dt: number): void {
    this.pulseTime += dt
    if (!this.ready) return
    const a = this.currentStrayAlpha()
    if (this.printStrayMarks.getSceneObject().enabled) {
      this.writeStrayAlpha(this.printStrayMarks, a)
    }
    if (this.blockStrayMarks.getSceneObject().enabled) {
      this.writeStrayAlpha(this.blockStrayMarks, a)
    }
  }

  // ---- Helpers ----

  private startAnim(kind: HingeAnim, from: number, to: number, seconds: number): void {
    this.animKind = kind
    this.animFrom = from
    this.animTo = to
    this.animDuration = Math.max(0.01, seconds)
    this.animElapsed = 0
  }

  private applyPhi(): void {
    this.printHinge
      .getTransform()
      .setLocalRotation(quat.fromEulerAngles(-this.phi * MathUtils.DegToRad, 0, 0))
  }

  private easeOutCubic(t: number): number {
    const u = 1 - t
    return 1 - u * u * u
  }

  private easeInOutCubic(t: number): number {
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

  private writeStrayAlpha(visual: RenderMeshVisual, a: number): void {
    if (!this.ready) return
    const pass = this.passOf(visual)
    if (pass) pass.baseColor = new vec4(1, 1, 1, a)
  }

  private writeGhostAlpha(a: number): void {
    if (!this.ready) return
    const pass = this.passOf(this.finishedGhost)
    if (pass) pass.baseColor = new vec4(1, 1, 1, a)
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
