// LastCutCarveController: component on the CarveSurface SceneObject (child of BlockRig).
// Owns: InteractionKit Interactable subscriptions on the carving area, the ray-to-plane hit
// in block-frame cm, the lazy-mouse filter on the drag (the gouge tip trails the pointer on a
// short string, so a shaky drag becomes a smooth cut), stroke calls into the bound
// LastCutCarveState, the hover cursor ring (tinted cool while the edge snap holds the cut to
// the guide, warm when the tip has strayed far enough to cut for real), and feeding the
// gouge, shavings and scrape (LastCutCarveFX).
// Inputs: blockFrame (BlockRig: origin at the centre of the carving area, moves when the
// block is slid or turned), cursor (CarveCursor ring object, child of BlockRig), cursorVisual,
// fx (LastCutCarveFX), brushRadiusCm (gouge radius in cm), lazyRadiusCm, snapCm.
// Must not: render textures, fold the print, or set status. LastCutMain reacts to
// onStrokeStart and onCarveChanged. onAwake touches nothing outside this component.

import { Interactable } from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"
import { InteractorEvent, DragInteractorEvent } from "InteractionKit.lspkg/Core/Interactor/InteractorEvent"
import { Interactor } from "InteractionKit.lspkg/Core/Interactor/Interactor"
import Event, { PublicApi } from "InteractionKit.lspkg/Utils/Event"
import { SURFACE_HALF_W_CM, SURFACE_HALF_D_CM, SURFACE_Y_CM } from "./LastCutArtwork"
import { LastCutLayout, LastCutDefaults } from "./LastCutSceneContracts"
import { LastCutCarveState, LastCutStampResult } from "./LastCutCarveState"
import { LastCutCarveFX } from "./LastCutCarveFX"
import { buildRingXZ } from "./LastCutMeshes"

@component
export class LastCutCarveController extends BaseScriptComponent {
  @input
  @hint("BlockRig: the block frame (origin at the centre of the carving area)")
  blockFrame!: SceneObject

  @input
  @hint("CarveCursor ring object")
  cursor!: SceneObject

  @input
  @hint("RenderMeshVisual on CarveCursor")
  cursorVisual!: RenderMeshVisual

  @input
  @hint("LastCutCarveFX: gouge, shavings, scrape")
  fx!: LastCutCarveFX

  @input
  @widget(new SliderWidget(0.3, 2.0, 0.05))
  @hint("Gouge radius in cm")
  brushRadiusCm: number = 0.6

  @input
  @widget(new SliderWidget(0.0, 1.0, 0.05))
  @hint("Lazy-mouse string in cm: the gouge follows the pointer once it is pulled this far (0 = off)")
  lazyRadiusCm: number = 0.3

  @input
  @widget(new SliderWidget(0.0, 0.6, 0.05))
  @hint("Edge snap in cm: the cut stops at the guide line while the tip is within this distance (0 = off)")
  snapCm: number = 0.3

  private readonly strokeStartEvent: Event<void> = new Event<void>()
  public readonly onStrokeStart: PublicApi<void> = this.strokeStartEvent

  private readonly carveChangedEvent: Event<LastCutStampResult> = new Event<LastCutStampResult>()
  public readonly onCarveChanged: PublicApi<LastCutStampResult> = this.carveChangedEvent

  private state: LastCutCarveState | null = null
  private interactable: Interactable | null = null
  private wired: boolean = false
  private strokeActive: boolean = false
  private carvingEnabled: boolean = true
  // Smoothed gouge tip (block-frame cm) while a stroke is active.
  private brush: vec3 | null = null
  private cursorMat: Material | null = null
  private guidedShown: number = -1

  onAwake(): void {
    if (!this.blockFrame || !this.cursor || !this.cursorVisual) {
      print("LastCutCarveController: blockFrame, cursor or cursorVisual not wired")
      return
    }
    this.wired = true
    this.createEvent("OnStartEvent").bind(() => this.onStart())
  }

  // Stores the carve state. Called by LastCutMain from its OnStart.
  bind(state: LastCutCarveState): void {
    this.state = state
    state.setSnapCm(this.snapCm >= 0 ? this.snapCm : LastCutDefaults.snapCm)
  }

  // false: ends any active stroke and hides the cursor and gouge.
  setCarvingEnabled(enabled: boolean): void {
    this.carvingEnabled = enabled
    if (!enabled) {
      if (this.strokeActive) {
        if (this.state) this.state.endStroke()
        this.strokeActive = false
        this.brush = null
      }
      if (this.cursor) this.cursor.enabled = false
      if (this.fx) this.fx.setEnabled(false)
    }
  }

  getBrushRadiusCm(): number {
    return this.brushRadiusCm
  }

  private onStart(): void {
    if (!this.wired) return
    this.cursorVisual.mesh = buildRingXZ(this.brushRadiusCm, LastCutLayout.cursorRingWidthCm)
    if (this.cursorVisual.mainMaterial) {
      this.cursorMat = this.cursorVisual.mainMaterial.clone()
      this.cursorVisual.mainMaterial = this.cursorMat
    }
    this.cursor.enabled = false

    this.interactable = this.getSceneObject().getComponent(Interactable.getTypeName())
    if (!this.interactable) {
      print("LastCutCarveController: ERROR no Interactable on " + this.getSceneObject().name + ", carving disabled")
      return
    }
    const it = this.interactable
    it.onHoverEnter.add((e: InteractorEvent) => this.handleHover(e))
    it.onHoverUpdate.add((e: InteractorEvent) => this.handleHover(e))
    it.onHoverExit.add((e: InteractorEvent) => this.isMine(e) && this.hideCursor())
    it.onTriggerStart.add((e: InteractorEvent) => this.handleTriggerStart(e))
    it.onTriggerUpdate.add((e: InteractorEvent) => this.handleTriggerUpdate(e))
    it.onDragUpdate.add((e: DragInteractorEvent) => this.handleTriggerUpdate(e))
    it.onTriggerEnd.add((e: InteractorEvent) => this.handleTriggerEnd(e))
    it.onTriggerEndOutside.add((e: InteractorEvent) => this.handleTriggerEnd(e))
    it.onTriggerCanceled.add((e: InteractorEvent) => this.isMine(e) && this.handleTriggerCanceled())
  }

  // Only events aimed at the carving area itself (not ones bubbling through it).
  private isMine(e: InteractorEvent): boolean {
    return !!e && (!e.target || e.target === this.interactable)
  }

  // Hit point on the carving plane in block-frame cm, or null when off the carving area.
  private computeHit(interactor: Interactor | null | undefined): vec3 | null {
    if (!interactor) return null
    const inv = this.blockFrame.getTransform().getInvertedWorldTransform()

    // 1. Ray from the interactor intersected with the surface plane (works for the
    //    LEAF test interactor, which keeps targetHitInfo null).
    const startPoint = interactor.startPoint
    const direction = interactor.direction
    if (startPoint && direction) {
      const o = inv.multiplyPoint(startPoint)
      const d = inv.multiplyDirection(direction)
      if (Math.abs(d.y) > 1e-6) {
        const t = (SURFACE_Y_CM - o.y) / d.y
        if (t >= 0) {
          const x = o.x + d.x * t
          const z = o.z + d.z * t
          if (Math.abs(x) <= SURFACE_HALF_W_CM && Math.abs(z) <= SURFACE_HALF_D_CM) {
            return new vec3(x, SURFACE_Y_CM, z)
          }
        }
      }
    }

    // 2. Fallback: the collider hit reported by the interactor.
    const hitInfo = interactor.targetHitInfo
    const p = hitInfo && hitInfo.hit ? hitInfo.hit.position : null
    if (p) {
      const l = inv.multiplyPoint(p)
      if (Math.abs(l.x) <= SURFACE_HALF_W_CM && Math.abs(l.z) <= SURFACE_HALF_D_CM) {
        return new vec3(l.x, SURFACE_Y_CM, l.z)
      }
    }
    return null
  }

  private emit(result: LastCutStampResult): void {
    if (result && result.carved > 0) this.carveChangedEvent.invoke(result)
  }

  // Lazy-mouse filter: the tip moves only once the pointer pulls the string taut, then
  // follows at string length. Small shakes are absorbed and corners come out round.
  private pullBrush(hit: vec3): vec3 {
    if (this.brush === null) {
      this.brush = hit
      return hit
    }
    const L = Math.max(0, this.lazyRadiusCm)
    const dx = hit.x - this.brush.x
    const dz = hit.z - this.brush.z
    const d = Math.sqrt(dx * dx + dz * dz)
    if (d > L && d > 1e-6) {
      const k = (d - L) / d
      this.brush = new vec3(this.brush.x + dx * k, hit.y, this.brush.z + dz * k)
    }
    return this.brush
  }

  private handleTriggerStart(e: InteractorEvent): void {
    if (!this.isMine(e) || !this.state || !this.carvingEnabled) return
    this.strokeStartEvent.invoke()
    this.strokeActive = true
    this.brush = null
    const hit = this.computeHit(e.interactor)
    if (this.fx) this.fx.strokeStart(hit)
    if (hit) {
      const tip = this.pullBrush(hit)
      const r = this.state.beginStroke(tip.x, tip.z, this.brushRadiusCm)
      if (this.fx) this.fx.strokeMove(tip, r.carved)
      this.emit(r)
      this.placeCursor(tip)
    }
  }

  private handleTriggerUpdate(e: InteractorEvent): void {
    if (!this.isMine(e) || !this.state || !this.carvingEnabled || !this.strokeActive) return
    const hit = this.computeHit(e.interactor)
    if (hit) {
      const fresh = this.brush === null
      const tip = this.pullBrush(hit)
      const r = fresh
        ? this.state.beginStroke(tip.x, tip.z, this.brushRadiusCm)
        : this.state.continueStroke(tip.x, tip.z, this.brushRadiusCm)
      if (this.fx) this.fx.strokeMove(tip, r.carved)
      this.emit(r)
      this.placeCursor(tip)
    } else {
      // Ray left the surface: break the segment. The next valid point stamps a fresh disc.
      this.state.endStroke()
      this.brush = null
    }
  }

  private handleTriggerEnd(e: InteractorEvent): void {
    if (!this.isMine(e) || !this.state || !this.carvingEnabled || !this.strokeActive) return
    const hit = this.computeHit(e.interactor)
    if (hit) {
      const fresh = this.brush === null
      const tip = this.pullBrush(hit)
      const r = fresh
        ? this.state.beginStroke(tip.x, tip.z, this.brushRadiusCm)
        : this.state.continueStroke(tip.x, tip.z, this.brushRadiusCm)
      if (this.fx) this.fx.strokeMove(tip, r.carved)
      this.emit(r)
    }
    this.state.endStroke()
    this.strokeActive = false
    this.brush = null
    if (this.fx) this.fx.strokeEnd()
  }

  private handleTriggerCanceled(): void {
    if (!this.state || !this.carvingEnabled || !this.strokeActive) return
    this.state.endStroke()
    this.strokeActive = false
    this.brush = null
    if (this.fx) this.fx.strokeEnd()
  }

  private handleHover(e: InteractorEvent): void {
    if (!this.isMine(e)) return
    if (!this.carvingEnabled) {
      this.hideCursor()
      return
    }
    const hit = this.computeHit(e.interactor)
    if (hit) {
      this.placeCursor(hit)
      if (this.fx && !this.strokeActive) this.fx.hover(hit)
    } else {
      this.hideCursor()
    }
  }

  private placeCursor(hit: vec3): void {
    this.cursor.enabled = true
    this.cursor.getTransform().setLocalPosition(new vec3(hit.x, LastCutLayout.cursorY, hit.z))
    // Cool white while the snap keeps the cut on the guide, warm amber when it would cut for real.
    const guided = this.state && this.state.isGuidedAt(hit.x, hit.z) ? 1 : 0
    if (this.cursorMat && guided !== this.guidedShown) {
      this.guidedShown = guided
      this.cursorMat.mainPass.baseColor = guided === 1 ? new vec4(0.85, 1.0, 1.0, 0.95) : new vec4(1.0, 0.72, 0.3, 0.95)
    }
  }

  /** True while the cursor shows that the cut is held to the guide (read-only, for tests). */
  isCursorGuided(): boolean {
    return this.guidedShown === 1
  }

  private hideCursor(): boolean {
    if (this.cursor) this.cursor.enabled = false
    if (this.fx && !this.strokeActive) this.fx.hover(null)
    return true
  }
}
