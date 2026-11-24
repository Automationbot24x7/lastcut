// LastCutHud: component on BlockHud (child of BlockRig, just past the block's far left corner).
// Owns the small layer marker that travels with the block: the orange and violet swatches,
// a progress ring around the active swatch that fills as the current colour is cleared, and
// the step label ("Colour 1 of 2"). Also owns the first-use hint above the block ("Pinch and
// drag on the glowing area to carve"), which fades out after the first cut. Both face the
// viewer (they turn toward the camera every frame), so they stay readable when the block is
// turned on the mat.
// Inputs: flatMaterial (opaque unlit, cloned per part), hintRoot (FirstUseHint object),
// labelSize, hintSize.
// Must not: hold game state. LastCutMain calls setup, setLayer, setProgress, dismissHint.

import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"
import { RoundedRectangle, RoundedRectBlendMode } from "UIKit.lspkg/Scripts/Visuals/RoundedRectangle/RoundedRectangle"
import { buildArcXY, buildDiscXY } from "./LastCutMeshes"

const SWATCH_R = 0.68
const SWATCH_GAP = 2.2
const RING_IN = 0.9
const RING_OUT = 1.13
const LABEL_X = 3.4
const HINT_TEXT = "Pinch and drag on the glowing area to carve"
const HINT_W = 19.5
const HINT_H = 2.3

@component
export class LastCutHud extends BaseScriptComponent {
  @input @hint("Opaque unlit material, cloned for each part") flatMaterial!: Material
  @input @hint("FirstUseHint object (child of BlockRig)") hintRoot!: SceneObject
  @input @widget(new SliderWidget(10, 40, 0.5)) labelSize: number = 32
  @input @widget(new SliderWidget(10, 40, 0.5)) hintSize: number = 34

  private camera = WorldCameraFinderProvider.getInstance()
  private built = false
  private swatchObj: SceneObject[] = []
  private swatchMat: Material[] = []
  private trackVisual: RenderMeshVisual | null = null
  private ringObj: SceneObject | null = null
  private ringVisual: RenderMeshVisual | null = null
  private ringMat: Material | null = null
  private label: Text | null = null
  private hintText: Text | null = null
  private hintPlate: RoundedRectangle | null = null

  private inks: vec3[] = [new vec3(1, 0.56, 0.12), new vec3(0.63, 0.4, 1)]
  private layer = -1
  private shownProgress = -1
  private progress = 0
  private hintState: "showing" | "fading" | "gone" = "showing"
  private hintAlpha = 1
  private clock = 0

  onAwake(): void {
    if (!this.flatMaterial || !this.hintRoot) {
      print("LastCutHud: flatMaterial or hintRoot not wired")
      return
    }
    this.build()
    this.createEvent("UpdateEvent").bind(() => this.onUpdate())
  }

  // ---- Public API ----

  setup(orange: vec3, violet: vec3): void {
    this.inks = [orange, violet]
    this.layer = -1
  }

  /** 0 and 1 are the colours being carved, 2 is finished. */
  setLayer(layer: number): void {
    if (!this.built || layer === this.layer) return
    this.layer = layer
    for (let k = 0; k < 2; k++) {
      const active = k === Math.min(layer, 1)
      const done = k < layer
      const level = active || done ? 1 : 0.45
      const ink = this.inks[k]
      this.swatchMat[k].mainPass.baseColor = new vec4(ink.x * level, ink.y * level, ink.z * level, 1)
      this.swatchObj[k].getTransform().setLocalScale(vec3.one().uniformScale(active && layer < 2 ? 1 : 0.8))
    }
    if (this.ringObj) {
      const k = Math.min(layer, 1)
      this.ringObj.getTransform().setLocalPosition(new vec3(k * SWATCH_GAP, 0, 0.02))
      this.ringObj.enabled = layer < 2
    }
    if (this.trackVisual) this.trackVisual.getSceneObject().enabled = layer < 2
    if (this.ringMat) {
      const ink = this.inks[Math.min(layer, 1)]
      this.ringMat.mainPass.baseColor = new vec4(ink.x, ink.y, ink.z, 1)
    }
    if (this.label) {
      this.label.text = layer >= 2 ? "Both colours printed" : "Colour " + (layer + 1) + " of 2"
    }
    this.shownProgress = -1
    this.setProgress(this.progress)
  }

  /** Fraction of the current colour's area that is cleared, 0 to 1. */
  setProgress(fraction: number): void {
    this.progress = Math.max(0, Math.min(1, fraction))
    if (!this.ringVisual) return
    const step = Math.round(this.progress * 100)
    if (step === this.shownProgress) return
    this.shownProgress = step
    if (step <= 0) {
      this.ringVisual.getSceneObject().enabled = false
      return
    }
    this.ringVisual.getSceneObject().enabled = true
    this.ringVisual.mesh = buildArcXY(RING_IN, RING_OUT, step / 100)
  }

  dismissHint(): void {
    if (this.hintState === "showing") this.hintState = "fading"
  }

  isHintVisible(): boolean {
    return this.hintState !== "gone" && !!this.hintRoot && this.hintRoot.isEnabledInHierarchy
  }

  getStepLabel(): string {
    return this.label ? this.label.text : ""
  }

  getProgress(): number {
    return this.progress
  }

  // ---- Build ----

  private build(): void {
    const root = this.getSceneObject()
    for (let k = 0; k < 2; k++) {
      const o = this.child(root, k === 0 ? "SwatchOrange" : "SwatchViolet")
      o.getTransform().setLocalPosition(new vec3(k * SWATCH_GAP, 0, 0))
      const v = o.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
      v.mesh = buildDiscXY(SWATCH_R)
      const m = this.flatMaterial.clone()
      m.mainPass.twoSided = true
      v.mainMaterial = m
      this.swatchObj.push(o)
      this.swatchMat.push(m)
    }

    const ring = this.child(root, "ProgressRing")
    this.ringObj = ring
    const track = this.child(ring, "ProgressTrack")
    const tv = track.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    tv.mesh = buildArcXY(RING_IN, RING_OUT, 1)
    const tm = this.flatMaterial.clone()
    tm.mainPass.blendMode = BlendMode.Normal
    tm.mainPass.depthWrite = false
    tm.mainPass.twoSided = true
    tm.mainPass.baseColor = new vec4(1, 1, 1, 0.22)
    tv.mainMaterial = tm
    this.trackVisual = tv

    const arc = this.child(ring, "ProgressArc")
    arc.getTransform().setLocalPosition(new vec3(0, 0, 0.01))
    const av = arc.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    av.mesh = buildArcXY(RING_IN, RING_OUT, 0.01)
    this.ringMat = this.flatMaterial.clone()
    this.ringMat.mainPass.twoSided = true
    av.mainMaterial = this.ringMat
    this.ringVisual = av
    arc.enabled = false

    const labelObj = this.child(root, "StepLabel")
    const label = labelObj.createComponent("Component.Text") as Text
    label.size = this.labelSize
    label.horizontalAlignment = HorizontalAlignment.Left
    label.verticalAlignment = VerticalAlignment.Center
    label.horizontalOverflow = HorizontalOverflow.Overflow
    label.verticalOverflow = VerticalOverflow.Overflow
    label.layoutRect = Rect.create(LABEL_X, LABEL_X + 10, -0.9, 0.9)
    label.textFill.color = new vec4(0.97, 0.95, 0.9, 1)
    label.depthTest = true
    label.text = "Colour 1 of 2"
    this.label = label

    // First-use hint: a light line on a dark rounded plate.
    const plateObj = this.child(this.hintRoot, "HintPlate")
    try {
      const plate = plateObj.createComponent(RoundedRectangle.getTypeName()) as RoundedRectangle
      plate.size = new vec2(HINT_W, HINT_H)
      plate.cornerRadius = HINT_H / 2
      plate.gradient = false
      plate.backgroundColor = new vec4(0.07, 0.08, 0.11, 0.82)
      plate.border = true
      plate.borderSize = 0.07
      plate.borderColor = new vec4(0.35, 1.0, 0.95, 0.7)
      plate.blendMode = RoundedRectBlendMode.Normal
      this.hintPlate = plate
    } catch (e) {
      print("LastCutHud: hint plate unavailable, showing text only. " + e)
    }
    const hintObj = this.child(this.hintRoot, "HintText")
    hintObj.getTransform().setLocalPosition(new vec3(0, 0, 0.05))
    const ht = hintObj.createComponent("Component.Text") as Text
    ht.size = this.hintSize
    ht.horizontalAlignment = HorizontalAlignment.Center
    ht.verticalAlignment = VerticalAlignment.Center
    ht.horizontalOverflow = HorizontalOverflow.Shrink
    ht.verticalOverflow = VerticalOverflow.Overflow
    ht.layoutRect = Rect.create(-HINT_W / 2 + 0.6, HINT_W / 2 - 0.6, -HINT_H / 2, HINT_H / 2)
    ht.textFill.color = new vec4(0.97, 0.97, 0.94, 1)
    ht.depthTest = true
    ht.text = HINT_TEXT
    this.hintText = ht

    this.built = true
  }

  private child(parent: SceneObject, name: string): SceneObject {
    const o = global.scene.createSceneObject(name)
    o.setParent(parent)
    o.layer = parent.layer
    return o
  }

  // ---- Update ----

  private onUpdate(): void {
    if (!this.built) return
    const dt = getDeltaTime()
    this.clock += dt
    this.faceViewer(this.getSceneObject())
    if (this.hintRoot.enabled) this.faceViewer(this.hintRoot)

    if (this.hintState === "fading") {
      this.hintAlpha = Math.max(0, this.hintAlpha - dt / 0.45)
      this.applyHintAlpha()
      if (this.hintAlpha <= 0) {
        this.hintState = "gone"
        this.hintRoot.enabled = false
      }
    } else if (this.hintState === "showing") {
      // A slow breath so the hint reads as alive without nagging.
      this.hintAlpha = 0.86 + 0.14 * Math.sin(this.clock * 2.2)
      this.applyHintAlpha()
    }
  }

  private applyHintAlpha(): void {
    if (this.hintText) {
      const c = this.hintText.textFill.color
      this.hintText.textFill.color = new vec4(c.x, c.y, c.z, this.hintAlpha)
    }
    if (this.hintPlate) {
      this.hintPlate.backgroundColor = new vec4(0.07, 0.08, 0.11, 0.82 * this.hintAlpha)
      this.hintPlate.borderColor = new vec4(0.35, 1.0, 0.95, 0.7 * this.hintAlpha)
    }
  }

  // Turns the object so its front (+z) faces the camera, keeping it upright.
  private faceViewer(obj: SceneObject): void {
    const tr = obj.getTransform()
    const cam = this.camera.getWorldPosition()
    const dir = cam.sub(tr.getWorldPosition())
    if (dir.length < 1e-3) return
    tr.setWorldRotation(quat.lookAt(dir.normalize(), vec3.up()))
  }
}
