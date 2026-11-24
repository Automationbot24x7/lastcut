// LastCutCarveController: component on the CarveSurface SceneObject (child of BlockRig).
// Owns: InteractionKit Interactable subscriptions on the carving area, the ray-to-plane hit
// in block-frame cm, stroke calls into the bound LastCutCarveState, the hover cursor ring,
// and feeding the gouge, shavings and scrape (LastCutCarveFX).
// Inputs: blockFrame (BlockRig: origin at the centre of the carving area, moves when the
// block is slid or turned), cursor (CarveCursor ring object, child of BlockRig), cursorVisual,
// fx (LastCutCarveFX), brushRadiusCm (gouge radius in cm).
// Must not: render textures, fold the print, or set status. LastCutMain reacts to
// onStrokeStart and onCarveChanged. onAwake touches nothing outside this component.

import { Interactable } from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"
import { InteractorEvent, DragInteractorEvent } from "InteractionKit.lspkg/Core/Interactor/InteractorEvent"
import { Interactor } from "InteractionKit.lspkg/Core/Interactor/Interactor"
import Event, { PublicApi } from "InteractionKit.lspkg/Utils/Event"
import { SURFACE_HALF_W_CM, SURFACE_HALF_D_CM, SURFACE_Y_CM } from "./LastCutArtwork"
import { LastCutLayout } from "./LastCutSceneContracts"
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

  private readonly strokeStartEvent: Event<void> = new Event<void>()
  public readonly onStrokeStart: PublicApi<void> = this.strokeStartEvent

  private readonly carveChangedEvent: Event<LastCutStampResult> = new Event<LastCutStampResult>()
  public readonly onCarveChanged: PublicApi<LastCutStampResult> = this.carveChangedEvent

  private state: LastCutCarveState | null = null
  private interactable: Interactable | null = null
  private wired: boolean = false
  private strokeActive: boolean = false
  private carvingEnabled: boolean = true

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
  }

  // false: ends any active stroke and hides the cursor and gouge.
  setCarvingEnabled(enabled: boolean): void {
    this.carvingEnabled = enabled
    if (!enabled) {
      if (this.strokeActive) {
        if (this.state) this.state.endStroke()
        this.strokeActive = false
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

  private handleTriggerStart(e: InteractorEvent): void {
    if (!this.isMine(e) || !this.state || !this.carvingEnabled) return
    this.strokeStartEvent.invoke()
    this.strokeActive = true
    const hit = this.computeHit(e.interactor)
    if (this.fx) this.fx.strokeStart(hit)
    if (hit) {
      const r = this.state.beginStroke(hit.x, hit.z, this.brushRadiusCm)
      if (this.fx) this.fx.strokeMove(hit, r.carved)
      this.emit(r)
      this.placeCursor(hit)
    }
  }

  private handleTriggerUpdate(e: InteractorEvent): void {
    if (!this.isMine(e) || !this.state || !this.carvingEnabled || !this.strokeActive) return
    const hit = this.computeHit(e.interactor)
    if (hit) {
      const r = this.state.continueStroke(hit.x, hit.z, this.brushRadiusCm)
      if (this.fx) this.fx.strokeMove(hit, r.carved)
      this.emit(r)
      this.placeCursor(hit)
    } else {
      // Ray left the surface: break the segment. The next valid point stamps a fresh disc.
      this.state.endStroke()
    }
  }

  private handleTriggerEnd(e: InteractorEvent): void {
    if (!this.isMine(e) || !this.state || !this.carvingEnabled || !this.strokeActive) return
    const hit = this.computeHit(e.interactor)
    if (hit) {
      const r = this.state.continueStroke(hit.x, hit.z, this.brushRadiusCm)
      if (this.fx) this.fx.strokeMove(hit, r.carved)
      this.emit(r)
    }
    this.state.endStroke()
    this.strokeActive = false
    if (this.fx) this.fx.strokeEnd()
  }

  private handleTriggerCanceled(): void {
    if (!this.state || !this.carvingEnabled || !this.strokeActive) return
    this.state.endStroke()
    this.strokeActive = false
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
  }

  private hideCursor(): boolean {
    if (this.cursor) this.cursor.enabled = false
    if (this.fx && !this.strokeActive) this.fx.hover(null)
    return true
  }
}
