// LastCutBlockGrab: component on BlockRig (the movable lino block).
// Owns: grabbing the block by its bevelled rim with a pinch (the rim's Interactable on
// BlockRig) and moving it on the mat. Pinching the rim along an edge slides the block;
// pinching it near a corner turns it about its centre. The block stays flat on the mat, inside
// the mat, and turns at most maxTurnDeg either way. Everything welded to the block (carve
// guide, carved areas, stray pulse, gouge, the print beside it) is a child of BlockRig and
// moves with it. Also owns the rim highlight shown while the rim is hovered or held.
// Inputs: matFrame (LastCutWorkbench, the mat top at y = 0), rimHighlight, audio.
// Must not: carve, or react to pinches aimed at the carving area (those bubble up from
// CarveSurface and are ignored here).

import { Interactable } from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"
import { InteractorEvent } from "InteractionKit.lspkg/Core/Interactor/InteractorEvent"
import { Interactor } from "InteractionKit.lspkg/Core/Interactor/Interactor"
import { LastCutAudio } from "./LastCutAudio"
import { LastCutLayout } from "./LastCutSceneContracts"
import { buildFrameXZ } from "./LastCutMeshes"

type GrabMode = "none" | "slide" | "turn"

@component
export class LastCutBlockGrab extends BaseScriptComponent {
  @input @hint("LastCutWorkbench: the mat frame") matFrame!: SceneObject
  @input @hint("RimHighlight RenderMeshVisual (child of BlockRig)") rimHighlight!: RenderMeshVisual
  @input @allowUndefined audio: LastCutAudio

  private interactable: Interactable | null = null
  private mode: GrabMode = "none"
  private hovered = false
  private glow = 0

  private startHit: vec3 = vec3.zero()
  private startPos: vec3 = vec3.zero()
  private startYaw = 0
  private startAngle = 0

  private targetPos: vec3 = vec3.zero()
  private targetYaw = 0
  private yaw = 0
  private homePos: vec3 = vec3.zero()
  private homeYaw = 0
  private moves = 0

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.onStart())
    this.createEvent("UpdateEvent").bind(() => this.onUpdate())
  }

  /** Mode of the current grab: "none", "slide" or "turn". */
  getMode(): GrabMode {
    return this.mode
  }

  /** Block yaw on the mat in degrees, relative to where it started. */
  getYawDeg(): number {
    return (this.yaw - this.homeYaw) * MathUtils.RadToDeg
  }

  /** Number of completed grabs that moved or turned the block. */
  getMoveCount(): number {
    return this.moves
  }

  private onStart(): void {
    const tr = this.getSceneObject().getTransform()
    this.targetPos = tr.getLocalPosition()
    this.homePos = this.targetPos
    const fwd = tr.getLocalRotation().multiplyVec3(vec3.forward())
    this.yaw = Math.atan2(fwd.x, fwd.z)
    this.targetYaw = this.yaw
    this.homeYaw = this.yaw

    if (this.rimHighlight) {
      this.rimHighlight.mesh = buildFrameXZ(LastCutLayout.blockHalfW + 0.05, LastCutLayout.blockHalfD + 0.05, 0.8, 0.006)
      if (this.rimHighlight.mainMaterial) {
        this.rimHighlight.mainMaterial = this.rimHighlight.mainMaterial.clone()
        const pass = this.rimHighlight.mainMaterial.mainPass
        pass.blendMode = BlendMode.Normal
        pass.depthWrite = false
        pass.twoSided = true
        pass.baseColor = new vec4(1, 0.95, 0.82, 0)
      }
      this.rimHighlight.getSceneObject().enabled = false
    }

    this.interactable = this.getSceneObject().getComponent(Interactable.getTypeName())
    if (!this.interactable) {
      print("LastCutBlockGrab: no Interactable on BlockRig, the block cannot be moved")
      return
    }
    const it = this.interactable
    it.onHoverEnter.add((e: InteractorEvent) => {
      if (this.isRim(e)) this.hovered = true
    })
    it.onHoverUpdate.add((e: InteractorEvent) => {
      this.hovered = this.isRim(e)
    })
    it.onHoverExit.add((_e: InteractorEvent) => {
      this.hovered = false
    })
    it.onTriggerStart.add((e: InteractorEvent) => this.handleStart(e))
    it.onTriggerUpdate.add((e: InteractorEvent) => this.handleUpdate(e))
    it.onDragUpdate.add((e: InteractorEvent) => this.handleUpdate(e))
    it.onTriggerEnd.add((e: InteractorEvent) => this.handleEnd(e))
    it.onTriggerEndOutside.add((e: InteractorEvent) => this.handleEnd(e))
    it.onTriggerCanceled.add((e: InteractorEvent) => this.handleEnd(e))
  }

  // The rim itself is the target (not the carving area, whose events bubble up here).
  private isRim(e: InteractorEvent): boolean {
    return !!e && e.target === this.interactable
  }

  // Ray hit on the plane of the block top, in mat-frame cm.
  private planeHit(interactor: Interactor | null | undefined): vec3 | null {
    if (!interactor || !interactor.startPoint || !interactor.direction) return null
    const inv = this.matFrame.getTransform().getInvertedWorldTransform()
    const o = inv.multiplyPoint(interactor.startPoint)
    const d = inv.multiplyDirection(interactor.direction)
    const planeY = this.targetPos.y
    if (Math.abs(d.y) < 1e-5) return null
    const t = (planeY - o.y) / d.y
    if (t < 0) return null
    return new vec3(o.x + d.x * t, planeY, o.z + d.z * t)
  }

  private handleStart(e: InteractorEvent): void {
    if (!this.isRim(e)) return
    const hit = this.planeHit(e.interactor)
    if (!hit) return
    // Grab point in the block frame decides slide (edge) or turn (corner).
    const local = this.toBlockLocal(hit)
    const c = LastCutLayout.turnCornerCm
    const nearCornerX = Math.abs(local.x) > LastCutLayout.blockHalfW - c
    const nearCornerZ = Math.abs(local.z) > LastCutLayout.blockHalfD - c
    this.mode = nearCornerX && nearCornerZ ? "turn" : "slide"
    this.startHit = hit
    this.startPos = this.targetPos
    this.startYaw = this.targetYaw
    this.startAngle = Math.atan2(hit.x - this.targetPos.x, hit.z - this.targetPos.z)
    if (this.audio) this.audio.playPickUp()
  }

  private handleUpdate(e: InteractorEvent): void {
    if (this.mode === "none" || !this.isRim(e)) return
    const hit = this.planeHit(e.interactor)
    if (!hit) return
    if (this.mode === "slide") {
      const p = this.startPos.add(new vec3(hit.x - this.startHit.x, 0, hit.z - this.startHit.z))
      this.targetPos = this.clampOnMat(p)
    } else {
      const a = Math.atan2(hit.x - this.startPos.x, hit.z - this.startPos.z)
      let d = a - this.startAngle
      while (d > Math.PI) d -= Math.PI * 2
      while (d < -Math.PI) d += Math.PI * 2
      const lim = LastCutLayout.maxTurnDeg * MathUtils.DegToRad
      this.targetYaw = Math.max(this.homeYaw - lim, Math.min(this.homeYaw + lim, this.startYaw + d))
    }
  }

  private handleEnd(e: InteractorEvent): void {
    if (this.mode === "none" || !this.isRim(e)) return
    const moved = this.targetPos.distance(this.startPos) > 0.2 || Math.abs(this.targetYaw - this.startYaw) > 0.01
    if (moved) this.moves++
    this.mode = "none"
  }

  private clampOnMat(p: vec3): vec3 {
    const mx = LastCutLayout.matW / 2 - LastCutLayout.blockHalfW - 0.5
    const mz = LastCutLayout.matD / 2 - LastCutLayout.blockHalfD - 0.5
    return new vec3(Math.max(-mx, Math.min(mx, p.x)), p.y, Math.max(-mz, Math.min(mz, p.z)))
  }

  private toBlockLocal(matPoint: vec3): vec3 {
    const dx = matPoint.x - this.targetPos.x
    const dz = matPoint.z - this.targetPos.z
    const c = Math.cos(-this.targetYaw)
    const s = Math.sin(-this.targetYaw)
    return new vec3(dx * c + dz * s, 0, -dx * s + dz * c)
  }

  private onUpdate(): void {
    const dt = getDeltaTime()
    const tr = this.getSceneObject().getTransform()
    const k = Math.min(1, dt * 22)
    const cur = tr.getLocalPosition()
    tr.setLocalPosition(cur.add(this.targetPos.sub(cur).uniformScale(k)))
    this.yaw += (this.targetYaw - this.yaw) * k
    tr.setLocalRotation(quat.angleAxis(this.yaw, vec3.up()))

    // Rim highlight: soft while hovered, brighter while held.
    const want = this.mode !== "none" ? 0.75 : this.hovered ? 0.45 : 0
    this.glow += (want - this.glow) * Math.min(1, dt * 10)
    if (this.rimHighlight) {
      const on = this.glow > 0.01
      this.rimHighlight.getSceneObject().enabled = on
      if (on && this.rimHighlight.mainMaterial) {
        this.rimHighlight.mainMaterial.mainPass.baseColor = new vec4(1, 0.95, 0.82, this.glow)
      }
    }
  }
}
