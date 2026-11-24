// LastCutCarveController: component on the CarveSurface SceneObject.
// Owns: InteractionKit Interactable subscriptions, the ray-to-plane hit in workbench
// local cm, stroke calls into the bound LastCutCarveState, and the hover cursor ring.
// Inputs: workbench (block frame, origin at the centre of the block top), cursor
// (CarveCursor ring object, a direct child of the workbench), cursorVisual
// (RenderMeshVisual on CarveCursor), brushRadiusCm (gouge radius in cm).
// Must not: render textures, fold the print, play audio or set status. LastCutMain
// reacts to onStrokeStart and onCarveChanged. onAwake touches nothing outside this
// component: all cross-component work happens in the OnStart handler.

import { Interactable } from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"
import { InteractorEvent, DragInteractorEvent } from "InteractionKit.lspkg/Core/Interactor/InteractorEvent"
import { Interactor } from "InteractionKit.lspkg/Core/Interactor/Interactor"
import Event, { PublicApi } from "InteractionKit.lspkg/Utils/Event"
import { SURFACE_HALF_W_CM, SURFACE_HALF_D_CM, SURFACE_Y_CM } from "./LastCutArtwork"
import { LastCutLayout } from "./LastCutSceneContracts"
import { LastCutCarveState, LastCutStampResult } from "./LastCutCarveState"
import { LastCutTextures } from "./LastCutTextures"

@component
export class LastCutCarveController extends BaseScriptComponent {
  @input
  @hint("LastCutWorkbench: the block frame (its origin is the centre of the block top)")
  workbench!: SceneObject

  @input
  @hint("CarveCursor ring object")
  cursor!: SceneObject

  @input
  @hint("RenderMeshVisual on CarveCursor")
  cursorVisual!: RenderMeshVisual

  @input
  @widget(new SliderWidget(0.3, 2.0, 0.05))
  @hint("Gouge radius in cm")
  brushRadiusCm: number = 0.8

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
    if (!this.workbench) {
      print("LastCutCarveController: workbench not wired")
      return
    }
    if (!this.cursor) {
      print("LastCutCarveController: cursor not wired")
      return
    }
    if (!this.cursorVisual) {
      print("LastCutCarveController: cursorVisual not wired")
      return
    }
    this.wired = true
    this.createEvent("OnStartEvent").bind(() => this.onStart())
  }

  // Stores the carve state. Called by LastCutMain from its OnStart.
  bind(state: LastCutCarveState): void {
    this.state = state
  }

  // false: ends any active stroke and hides the cursor.
  setCarvingEnabled(enabled: boolean): void {
    this.carvingEnabled = enabled
    if (!enabled) {
      if (this.strokeActive) {
        if (this.state) {
          this.state.endStroke()
        }
        this.strokeActive = false
      }
      if (this.cursor) {
        this.cursor.enabled = false
      }
    }
  }

  getBrushRadiusCm(): number {
    return this.brushRadiusCm
  }

  private onStart(): void {
    if (!this.wired) {
      return
    }

    this.cursorVisual.mesh = LastCutTextures.buildRing(this.brushRadiusCm, LastCutLayout.cursorRingWidthCm)
    this.cursor.enabled = false

    this.interactable = this.getSceneObject().getComponent(Interactable.getTypeName())
    if (!this.interactable) {
      print("LastCutCarveController: ERROR no Interactable on " + this.getSceneObject().name + ", carving disabled")
      return
    }

    const it = this.interactable
    it.onHoverEnter.add((e: InteractorEvent) => this.handleHover(e))
    it.onHoverUpdate.add((e: InteractorEvent) => this.handleHover(e))
    it.onHoverExit.add((_e: InteractorEvent) => this.hideCursor())
    it.onTriggerStart.add((e: InteractorEvent) => this.handleTriggerStart(e))
    it.onTriggerUpdate.add((e: InteractorEvent) => this.handleTriggerUpdate(e))
    it.onDragUpdate.add((e: DragInteractorEvent) => this.handleTriggerUpdate(e))
    it.onTriggerEnd.add((e: InteractorEvent) => this.handleTriggerEnd(e))
    it.onTriggerEndOutside.add((e: InteractorEvent) => this.handleTriggerEnd(e))
    it.onTriggerCanceled.add((_e: InteractorEvent) => this.handleTriggerCanceled())
  }

  // Hit point on the carve surface in workbench local cm, or null when off the block.
  private computeHit(interactor: Interactor | null | undefined): vec3 | null {
    if (!interactor) {
      return null
    }
    const inv = this.workbench.getTransform().getInvertedWorldTransform()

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

    // 3. Off the surface.
    return null
  }

  private emit(result: LastCutStampResult): void {
    if (result && result.carved > 0) {
      this.carveChangedEvent.invoke(result)
    }
  }

  private handleTriggerStart(e: InteractorEvent): void {
    if (!this.state || !this.carvingEnabled) {
      return
    }
    this.strokeStartEvent.invoke()
    this.strokeActive = true
    const hit = this.computeHit(e.interactor)
    if (hit) {
      this.emit(this.state.beginStroke(hit.x, hit.z, this.brushRadiusCm))
    }
  }

  private handleTriggerUpdate(e: InteractorEvent): void {
    if (!this.state || !this.carvingEnabled || !this.strokeActive) {
      return
    }
    const hit = this.computeHit(e.interactor)
    if (hit) {
      this.emit(this.state.continueStroke(hit.x, hit.z, this.brushRadiusCm))
    } else {
      // Ray left the surface: break the segment. The next valid point stamps a fresh disc.
      this.state.endStroke()
    }
  }

  private handleTriggerEnd(e: InteractorEvent): void {
    if (!this.state || !this.carvingEnabled || !this.strokeActive) {
      return
    }
    const hit = this.computeHit(e.interactor)
    if (hit) {
      this.emit(this.state.continueStroke(hit.x, hit.z, this.brushRadiusCm))
    }
    this.state.endStroke()
    this.strokeActive = false
  }

  private handleTriggerCanceled(): void {
    if (!this.state || !this.carvingEnabled || !this.strokeActive) {
      return
    }
    this.state.endStroke()
    this.strokeActive = false
  }

  private handleHover(e: InteractorEvent): void {
    if (!this.carvingEnabled) {
      this.hideCursor()
      return
    }
    const hit = this.computeHit(e.interactor)
    if (hit) {
      this.cursor.enabled = true
      this.cursor.getTransform().setLocalPosition(new vec3(hit.x, LastCutLayout.cursorYCm, hit.z))
    } else {
      this.hideCursor()
    }
  }

  private hideCursor(): void {
    if (this.cursor) {
      this.cursor.enabled = false
    }
  }
}
