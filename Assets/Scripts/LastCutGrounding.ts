// LastCutGrounding: plain module (not a component), created and driven by LastCutMain.
// Owns: the proof stand and the Glasses view corner ticks, all welded to the block frame.
//   Proof stand: a pale ash easel behind the standing proof. Two legs rise from the mat just
//   outside the sheet's sides, a crossbar runs behind the sheet, a rail joins the feet on the
//   mat, and two small L-clips wrap the sheet's side edges, so the proof is visibly held up.
//   It comes up with the proof (or the finished-picture ghost) and goes with it, so no empty
//   frame stands behind the block while you carve. A stand-in prop: it also fades out in
//   Glasses view, like the mat, where the proof's corner ticks take over.
//   Corner ticks: thin white L ticks at the four corners of the block's 16 x 12 cm carving
//   area and of the standing proof. They show only in Glasses view, where the stand-in block
//   is faded, so the guide, the grooves and the print read as anchored to a real block and a
//   real sheet. The proof's ticks follow the proof (only while it stands).
// Inputs: the block frame, an opaque and a transparent palette material to clone, the
// palette texture, and the proof's rest geometry in the block frame.
// Must not: read carve state, decide when Glasses view is on, or reach other components.

import { LastCutLayout } from "./LastCutSceneContracts"
import { PaletteSlot } from "./LastCutTextures"
import { SURFACE_HALF_W_CM, SURFACE_HALF_D_CM } from "./LastCutArtwork"
import { buildBars, buildCornerTicks, V3 } from "./LastCutMeshes"

/** Proof rest pose in the block frame (from LastCutPrintSheet). */
export type LastCutProofPose = { centre: vec3; up: vec3; normal: vec3 }

const STAND_LEG_OUT_CM = 0.55 // legs stand this far outside the sheet's sides
const STAND_THICK_CM = 0.32
const STAND_CLIP_THICK_CM = 0.22
const STAND_HOLD_AT = 0.7 // crossbar height up the sheet (0 = hinge, 1 = top edge)
const STAND_FOOT_BACK_CM = 3.2 // feet this far behind the crossbar, on the mat
const TICK_ARM_CM = 1.5
const TICK_WIDTH_CM = 0.13
const TICK_OUT_CM = 0.25 // ticks sit just outside the corner they mark
const TICK_ALPHA = 0.95
const STAND_FADE_PER_S = 4.0

export class LastCutGrounding {
  private readonly stand: SceneObject
  private readonly standMat: Material
  private readonly blockTicks: SceneObject
  private readonly blockTickMat: Material
  private readonly proofTicks: SceneObject
  private readonly proofTickMat: Material
  private readonly standBlend: BlendMode
  private standFading = false
  private tickAlphaShown = -1
  private proofTickAlphaShown = -1
  private standAlphaShown = -1
  private standPresence = 0

  constructor(blockFrame: SceneObject, opaque: Material, transparent: Material, palette: Texture, proof: LastCutProofPose) {
    const L = LastCutLayout

    // ---- Proof stand ----
    this.stand = this.child(blockFrame, "ProofStand")
    const c = proof.centre
    const up = proof.up
    const back = proof.normal.uniformScale(-1)
    const hinge = c.sub(up.uniformScale(L.blockHalfD))
    const hold = hinge.add(up.uniformScale(2 * L.blockHalfD * STAND_HOLD_AT)).add(back.uniformScale(0.22))
    const legX = L.blockHalfW + STAND_LEG_OUT_CM
    const matY = -L.blockThick + STAND_THICK_CM / 2
    const footZ = hold.z - STAND_FOOT_BACK_CM
    const p = (x: number, y: number, z: number): V3 => [x, y, z]
    const front = proof.normal.uniformScale(0.5)
    const bars: { a: V3; b: V3; thick: number }[] = [
      // Legs: mat to the crossbar, leaning toward the sheet.
      { a: p(-legX, matY, footZ), b: p(-legX, hold.y, hold.z), thick: STAND_THICK_CM },
      { a: p(legX, matY, footZ), b: p(legX, hold.y, hold.z), thick: STAND_THICK_CM },
      // Crossbar behind the sheet, and the rail joining the feet on the mat.
      { a: p(-legX - 0.2, hold.y, hold.z), b: p(legX + 0.2, hold.y, hold.z), thick: STAND_THICK_CM },
      { a: p(-legX - 0.2, matY, footZ), b: p(legX + 0.2, matY, footZ), thick: STAND_THICK_CM },
    ]
    // L-clips: from each leg top forward past the sheet, then inward over its side edge.
    for (const sx of [-1, 1]) {
      const top = new vec3(sx * legX, hold.y, hold.z)
      const fwd = top.add(front.uniformScale(1.0))
      const inner = new vec3(sx * (L.blockHalfW - 0.55), fwd.y, fwd.z)
      bars.push({ a: p(top.x, top.y, top.z), b: p(fwd.x, fwd.y, fwd.z), thick: STAND_CLIP_THICK_CM })
      bars.push({ a: p(fwd.x, fwd.y, fwd.z), b: p(inner.x, inner.y, inner.z), thick: STAND_CLIP_THICK_CM })
    }
    const standVisual = this.stand.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    standVisual.mesh = buildBars(bars, PaletteSlot.standLight, PaletteSlot.standShade, PaletteSlot.standDark)
    this.standMat = opaque.clone()
    this.standMat.mainPass.baseTex = palette
    this.standMat.mainPass.baseColor = new vec4(1, 1, 1, 1)
    this.standBlend = this.standMat.mainPass.blendMode
    standVisual.mainMaterial = this.standMat

    // ---- Corner ticks (Glasses view) ----
    this.blockTicks = this.child(blockFrame, "BlockCornerTicks")
    const btv = this.blockTicks.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    btv.mesh = buildCornerTicks(
      [0, L.blockStrayY + 0.02, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0],
      SURFACE_HALF_W_CM + TICK_OUT_CM, SURFACE_HALF_D_CM + TICK_OUT_CM, TICK_ARM_CM, TICK_WIDTH_CM, PaletteSlot.white
    )
    this.blockTickMat = this.tickMaterial(transparent, palette)
    btv.mainMaterial = this.blockTickMat
    btv.setRenderOrder(13)

    this.proofTicks = this.child(blockFrame, "ProofCornerTicks")
    const ptv = this.proofTicks.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    const pc = c.add(proof.normal.uniformScale(0.1))
    ptv.mesh = buildCornerTicks(
      [pc.x, pc.y, pc.z], [1, 0, 0], [up.x, up.y, up.z], [proof.normal.x, proof.normal.y, proof.normal.z],
      L.blockHalfW + TICK_OUT_CM, L.blockHalfD + TICK_OUT_CM, TICK_ARM_CM, TICK_WIDTH_CM, PaletteSlot.white
    )
    this.proofTickMat = this.tickMaterial(transparent, palette)
    ptv.mainMaterial = this.proofTickMat
    ptv.setRenderOrder(14)

    this.blockTicks.enabled = false
    this.proofTicks.enabled = false
  }

  /**
   * glassesMix: 0 normal view, 1 Glasses view (eased). proofPresent: the proof or ghost is up
   * (or on its way up). proofAlpha: how much it stands on the stand right now, 0 to 1.
   */
  update(dt: number, glassesMix: number, proofPresent: boolean, proofAlpha: number): void {
    // Stand: comes and goes with the proof, and fades out with the mat in Glasses view.
    const want = proofPresent ? 1 : 0
    const step = Math.max(0, dt) * STAND_FADE_PER_S
    this.standPresence = want > this.standPresence ? Math.min(want, this.standPresence + step) : Math.max(want, this.standPresence - step)
    const ease = this.standPresence * this.standPresence * (3 - 2 * this.standPresence)
    const standA = Math.round((1 - glassesMix) * ease * 1000) / 1000
    if (standA !== this.standAlphaShown) {
      this.standAlphaShown = standA
      const fading = standA < 0.999
      if (fading !== this.standFading) {
        this.standFading = fading
        this.standMat.mainPass.blendMode = fading ? BlendMode.Normal : this.standBlend
        this.standMat.mainPass.depthWrite = !fading
      }
      this.standMat.mainPass.baseColor = new vec4(1, 1, 1, standA)
      this.stand.enabled = standA > 0.01
    }
    // Ticks: only in Glasses view; the proof's only while the proof stands.
    const tickA = TICK_ALPHA * glassesMix
    if (tickA !== this.tickAlphaShown) {
      this.tickAlphaShown = tickA
      this.blockTickMat.mainPass.baseColor = new vec4(1, 1, 1, tickA)
      this.blockTicks.enabled = tickA > 0.01
    }
    const proofA = tickA * Math.max(0, Math.min(1, proofAlpha))
    if (Math.abs(proofA - this.proofTickAlphaShown) > 0.004 || (proofA === 0) !== (this.proofTickAlphaShown === 0)) {
      this.proofTickAlphaShown = proofA
      this.proofTickMat.mainPass.baseColor = new vec4(1, 1, 1, proofA)
      this.proofTicks.enabled = proofA > 0.01
    }
  }

  isStandVisible(): boolean {
    return this.stand.enabled
  }

  areBlockTicksVisible(): boolean {
    return this.blockTicks.enabled
  }

  areProofTicksVisible(): boolean {
    return this.proofTicks.enabled
  }

  private tickMaterial(transparent: Material, palette: Texture): Material {
    const m = transparent.clone()
    const pass = m.mainPass
    pass.baseTex = palette
    pass.twoSided = true
    pass.blendMode = BlendMode.Normal
    pass.depthWrite = false
    pass.baseColor = new vec4(1, 1, 1, 0)
    return m
  }

  private child(parent: SceneObject, name: string): SceneObject {
    const o = global.scene.createSceneObject(name)
    o.setParent(parent)
    o.layer = parent.layer
    return o
  }
}
