// LastCutCarveFX: component on the CarveFX SceneObject (child of BlockRig).
// Owns the carving feel: the small V-gouge that sits on the hover point and follows the
// pinch-drag (tilted along the stroke, trembling a little while it cuts), a faint warm
// contact glow on the lino under its tip (light, never a dark shadow: the glasses can only
// add light), the lino shavings that curl up out of the blade, pop off near the tip and fall
// onto the block or the mat, and the scrape level.
// Shavings come in many shapes (see buildShaving), rest a while near the cut, then shrink away.
// Inputs: blockFrame (BlockRig), matFrame (LastCutWorkbench, the mat), gouge (GougeTool
// object with a RenderMeshVisual), shavingsRoot (unused parent kept for the scene; shavings
// live in the block frame so they move with the block), audio, gougeScale.
// Must not: carve, read the carve grid, or change game state. LastCutCarveController calls
// hover / strokeStart / strokeMove / strokeEnd; LastCutMain calls setup and setStandInVisible.

import { LastCutAudio } from "./LastCutAudio"
import { LastCutTextures } from "./LastCutTextures"
import { LastCutLayout } from "./LastCutSceneContracts"
import { buildGouge, buildShaving, buildQuadXZ } from "./LastCutMeshes"

const POOL = 36
const SHAPES = 7
const SPAWN_EVERY_CM = 0.35
const TILT_DEG = 32
const GRAVITY = 160 // cm/s^2, softened so the hop reads at a glance
const REST_SECONDS = 12.0
const SHRINK_SECONDS = 0.6
const GLOW_RADIUS_CM = 0.85

type Shaving = {
  obj: SceneObject
  state: "idle" | "growing" | "flying" | "resting" | "leaving"
  t: number
  pos: vec3
  vel: vec3
  spinAxis: vec3
  spinRate: number
  rot: quat
  scale: number
  floorY: number
  born: number
}

@component
export class LastCutCarveFX extends BaseScriptComponent {
  @input @hint("BlockRig: block frame") blockFrame!: SceneObject
  @input @hint("LastCutWorkbench: the mat frame (mat top at y = 0)") matFrame!: SceneObject
  @input @hint("GougeTool object (RenderMeshVisual)") gouge!: SceneObject
  @input @hint("Shavings parent kept for the scene (shavings now live under the block)") shavingsRoot!: SceneObject
  @input audio!: LastCutAudio
  @input @widget(new SliderWidget(0.4, 1.5, 0.05)) gougeScale: number = 0.8

  private ready = false
  private gougeVisual: RenderMeshVisual | null = null
  private shavingMeshes: RenderMesh[] = []
  private shavingMat: Material | null = null
  private pool: Shaving[] = []
  private clock = 0
  private glowObj: SceneObject | null = null
  private glowMat: Material | null = null
  private glowLevel = 0

  private standIns = true
  private visible = false
  private cutting = false
  private tip: vec3 = vec3.zero()
  private tipTarget: vec3 = vec3.zero()
  private back: vec3 = new vec3(0, 0, 1)
  private lastPos: vec3 | null = null
  private travel = 0
  private speed = 0
  private recentCut = 0
  private growing: Shaving | null = null

  onAwake(): void {
    if (!this.blockFrame || !this.matFrame || !this.gouge || !this.shavingsRoot) {
      print("LastCutCarveFX: inputs not wired, carving feel disabled")
      return
    }
    this.createEvent("UpdateEvent").bind(() => this.onUpdate())
  }

  setup(textures: LastCutTextures): void {
    if (!this.gouge) return
    const v = this.gouge.getComponent("Component.RenderMeshVisual") as RenderMeshVisual
    if (!v) {
      print("LastCutCarveFX: GougeTool has no RenderMeshVisual")
      return
    }
    v.mesh = buildGouge()
    if (v.mainMaterial) {
      v.mainMaterial = v.mainMaterial.clone()
      const pass = v.mainMaterial.mainPass
      pass.baseTex = textures.paletteTexture
      pass.twoSided = false
    }
    this.gougeVisual = v
    this.gouge.getTransform().setLocalScale(vec3.one().uniformScale(this.gougeScale))
    this.gouge.enabled = false

    // Contact glow: a soft warm light on the lino under the tip.
    if (v.mainMaterial) {
      const g = global.scene.createSceneObject("GougeContactGlow")
      g.setParent(this.blockFrame)
      g.layer = this.blockFrame.layer
      const gv = g.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
      gv.mesh = buildQuadXZ(GLOW_RADIUS_CM, GLOW_RADIUS_CM, 0)
      this.glowMat = v.mainMaterial.clone()
      const gp = this.glowMat.mainPass
      gp.baseTex = textures.glowTexture
      gp.twoSided = true
      gp.blendMode = BlendMode.Normal
      gp.depthWrite = false
      gp.baseColor = new vec4(1, 1, 1, 0)
      gv.mainMaterial = this.glowMat
      gv.setRenderOrder(13)
      g.enabled = false
      this.glowObj = g
    }

    for (let k = 0; k < SHAPES; k++) this.shavingMeshes.push(buildShaving(k))
    if (v.mainMaterial) {
      this.shavingMat = v.mainMaterial.clone()
      this.shavingMat.mainPass.twoSided = true
    }
    for (let k = 0; k < POOL; k++) {
      const obj = global.scene.createSceneObject("Shaving" + k)
      obj.setParent(this.blockFrame)
      obj.layer = this.blockFrame.layer
      const rmv = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
      rmv.mesh = this.shavingMeshes[k % SHAPES]
      if (this.shavingMat) rmv.mainMaterial = this.shavingMat
      obj.enabled = false
      this.pool.push({
        obj: obj, state: "idle", t: 0, pos: vec3.zero(), vel: vec3.zero(), spinAxis: vec3.up(), spinRate: 0,
        rot: quat.quatIdentity(), scale: 1, floorY: 0, born: 0,
      })
    }
    this.ready = true
  }

  /**
   * Stand-in props on or off. Glasses view turns them off: on real glasses the real gouge
   * and real shavings are in your hand and on the block, so only the guide layers show.
   */
  setStandInVisible(on: boolean): void {
    this.standIns = on
    if (!on) {
      for (let k = 0; k < this.pool.length; k++) {
        this.pool[k].obj.enabled = false
        this.pool[k].state = "idle"
      }
      this.growing = null
    }
  }

  /** Hover point in block-frame cm, or null when the pointer is off the carving area. */
  hover(local: vec3 | null): void {
    if (!this.ready) return
    if (local === null) {
      if (!this.cutting) this.visible = false
      return
    }
    this.tipTarget = local
    if (!this.visible) this.tip = local
    this.visible = true
  }

  strokeStart(local: vec3 | null): void {
    if (!this.ready) return
    this.cutting = true
    this.lastPos = local
    this.travel = 0
    if (local) {
      this.tipTarget = local
      this.tip = local
      this.visible = true
    }
    if (this.audio) this.audio.startScrape()
  }

  /** A stroke point; carvedCells is how many new cells this step removed. */
  strokeMove(local: vec3, carvedCells: number): void {
    if (!this.ready) return
    this.tipTarget = local
    this.visible = true
    if (this.lastPos !== null) {
      const d = local.sub(this.lastPos)
      const flat = new vec3(d.x, 0, d.z)
      const len = flat.length
      if (len > 0.02) {
        // The handle trails the cut.
        const dir = flat.uniformScale(-1 / len)
        this.back = this.back.add(dir.sub(this.back).uniformScale(0.35)).normalize()
      }
      this.travel += len
    }
    this.lastPos = local
    if (carvedCells > 0) {
      this.recentCut = Math.min(1, this.recentCut + carvedCells / 40)
      if (this.growing === null && this.standIns) this.startShaving(local)
      while (this.travel >= SPAWN_EVERY_CM) {
        this.travel -= SPAWN_EVERY_CM
        this.releaseShaving(local)
      }
    } else {
      this.travel = 0
    }
  }

  strokeEnd(): void {
    this.cutting = false
    this.lastPos = null
    if (this.growing !== null) this.releaseShaving(this.tip)
    if (this.audio) this.audio.stopScrape()
  }

  setEnabled(on: boolean): void {
    if (!on) {
      this.visible = false
      this.cutting = false
      if (this.audio) this.audio.stopScrape()
    }
  }

  // ---- Update ----

  private onUpdate(): void {
    if (!this.ready) return
    const dt = getDeltaTime()
    this.clock += dt
    this.updateGouge(dt)
    this.updateGlow(dt)
    this.updateShavings(dt)
  }

  private updateGouge(dt: number): void {
    if (!this.gouge) return
    this.gouge.enabled = this.visible && this.standIns
    if (!this.visible) return
    const prev = this.tip
    this.tip = prev.add(this.tipTarget.sub(prev).uniformScale(Math.min(1, dt * 28)))
    const moved = this.tip.sub(prev).length
    this.speed += (moved / Math.max(dt, 1e-3) - this.speed) * Math.min(1, dt * 10)
    this.recentCut = Math.max(0, this.recentCut - dt * 2.5)
    if (this.cutting && this.audio) {
      const level = this.recentCut > 0.02 ? Math.min(1, 0.35 + this.speed / 18) * Math.min(1, this.recentCut * 3) : 0
      this.audio.setScrapeLevel(level)
    }

    // Hovering: handle leans back toward the user. Cutting: it trails the stroke.
    const backDir = this.cutting ? this.back : new vec3(0.25, 0, 1).normalize()
    if (!this.cutting) this.back = this.back.add(backDir.sub(this.back).uniformScale(Math.min(1, dt * 6))).normalize()
    const t = TILT_DEG * MathUtils.DegToRad
    const axis = this.back.uniformScale(Math.cos(t)).add(vec3.up().uniformScale(Math.sin(t))).normalize()
    let rot = quat.rotationFromTo(vec3.up(), axis)
    let pos = new vec3(this.tip.x, this.cutting ? 0.0 : 0.12, this.tip.z)
    if (this.cutting && this.recentCut > 0.05) {
      const j = 0.035 * this.recentCut
      pos = pos.add(new vec3(Math.sin(this.clock * 71) * j, 0, Math.cos(this.clock * 53) * j))
      rot = rot.multiply(quat.angleAxis(Math.sin(this.clock * 37) * 0.04, vec3.right()))
    }
    const tr = this.gouge.getTransform()
    tr.setLocalPosition(pos)
    tr.setLocalRotation(rot)
  }

  // Faint warm light where the blade meets the lino: brighter while it cuts.
  private updateGlow(dt: number): void {
    if (!this.glowObj || !this.glowMat) return
    const want = !this.visible ? 0 : this.cutting ? 0.3 + 0.25 * Math.min(1, this.recentCut * 2) : 0.16
    this.glowLevel += (want - this.glowLevel) * Math.min(1, dt * 12)
    const on = this.glowLevel > 0.01
    if (this.glowObj.enabled !== on) this.glowObj.enabled = on
    if (!on) return
    const flicker = this.cutting ? 1 + 0.08 * Math.sin(this.clock * 43) : 1
    this.glowMat.mainPass.baseColor = new vec4(1, 1, 1, this.glowLevel * flicker)
    this.glowObj.getTransform().setLocalPosition(new vec3(this.tip.x, LastCutLayout.glowY, this.tip.z))
    const s = this.cutting ? 1 + 0.15 * this.recentCut : 0.85
    this.glowObj.getTransform().setLocalScale(new vec3(s, 1, s))
  }

  // ---- Shavings ----

  private takeShaving(): Shaving | null {
    for (let k = 0; k < this.pool.length; k++) {
      if (this.pool[k].state === "idle") return this.pool[k]
    }
    // Recycle the oldest resting one.
    let oldest: Shaving | null = null
    for (let k = 0; k < this.pool.length; k++) {
      const c = this.pool[k]
      if ((c.state === "resting" || c.state === "leaving") && (oldest === null || c.born < oldest.born)) oldest = c
    }
    return oldest
  }

  // A new curl starts rolling up out of the blade, just behind the tip.
  private startShaving(local: vec3): void {
    const s = this.takeShaving()
    if (s === null) return
    s.state = "growing"
    s.t = 0
    s.scale = 0.95 + Math.random() * 0.35
    s.born = this.clock
    s.rot = quat.angleAxis(Math.atan2(this.back.x, this.back.z) + Math.PI / 2, vec3.up())
    s.pos = this.bladePoint(local)
    s.obj.enabled = this.standIns
    const tr = s.obj.getTransform()
    tr.setLocalPosition(s.pos)
    tr.setLocalRotation(s.rot)
    tr.setLocalScale(vec3.one().uniformScale(s.scale * 0.15))
    this.growing = s
  }

  // The curl breaks off and pops away from the tip: up, a little sideways, then falls.
  private releaseShaving(local: vec3): void {
    const s = this.growing
    this.growing = null
    if (s === null) {
      if (this.standIns) {
        this.startShaving(local)
        if (this.growing !== null) this.releaseShaving(local)
      }
      return
    }
    // A small hop: the curl lands within about a centimetre of the cut, tucked beside it.
    const side = new vec3(this.back.z, 0, -this.back.x).uniformScale((Math.random() < 0.5 ? -1 : 1) * (1 + Math.random() * 1.6))
    const behind = this.back.uniformScale(0.5 + Math.random() * 1.5)
    s.vel = side.add(behind).add(new vec3(0, 6 + Math.random() * 4, 0))
    s.spinAxis = new vec3(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5).normalize()
    s.spinRate = (3 + Math.random() * 5) * (Math.random() < 0.5 ? -1 : 1)
    s.state = "flying"
    s.t = 0
    s.pos = this.bladePoint(local)
  }

  private bladePoint(local: vec3): vec3 {
    return new vec3(local.x + this.back.x * 0.35, 0.18, local.z + this.back.z * 0.35)
  }

  // Lands on the block top inside the block outline, else on the mat beside it.
  private floorAt(x: number, z: number): number {
    const onBlock = Math.abs(x) <= LastCutLayout.blockHalfW && Math.abs(z) <= LastCutLayout.blockHalfD
    return onBlock ? 0.03 : -LastCutLayout.blockThick + 0.03
  }

  private updateShavings(dt: number): void {
    for (let k = 0; k < this.pool.length; k++) {
      const s = this.pool[k]
      if (s.state === "idle") continue
      const tr = s.obj.getTransform()
      s.t += dt
      if (s.state === "growing") {
        // Curls up out of the blade while the cut goes on.
        const g = Math.min(1, s.t / 0.35)
        s.pos = this.bladePoint(this.tip)
        tr.setLocalPosition(s.pos)
        tr.setLocalScale(vec3.one().uniformScale(s.scale * (0.15 + 0.85 * g)))
        if (s.t > 0.9) this.releaseShaving(this.tip)
      } else if (s.state === "flying") {
        s.vel = s.vel.add(new vec3(0, -GRAVITY * dt, 0))
        s.pos = s.pos.add(s.vel.uniformScale(dt))
        s.rot = quat.angleAxis(s.spinRate * dt, s.spinAxis).multiply(s.rot)
        const floor = this.floorAt(s.pos.x, s.pos.z)
        if (s.pos.y <= floor && s.vel.y < 0) {
          s.pos = new vec3(s.pos.x, floor, s.pos.z)
          // Settle on its flat side with the curl up, keeping the turn about the vertical and
          // only a slight lean, so it lies low on the surface.
          const fwd = s.rot.multiplyVec3(vec3.forward())
          s.rot = quat.angleAxis(Math.atan2(fwd.x, fwd.z), vec3.up()).multiply(quat.angleAxis((Math.random() - 0.5) * 0.3, vec3.forward()))
          s.state = "resting"
          s.t = 0
        }
        tr.setLocalPosition(s.pos)
        tr.setLocalRotation(s.rot)
        tr.setLocalScale(vec3.one().uniformScale(s.scale))
      } else if (s.state === "resting") {
        if (s.t > REST_SECONDS) {
          s.state = "leaving"
          s.t = 0
        }
      } else if (s.state === "leaving") {
        const u = Math.min(1, s.t / SHRINK_SECONDS)
        tr.setLocalScale(vec3.one().uniformScale(s.scale * (1 - u)))
        if (u >= 1) {
          s.state = "idle"
          s.obj.enabled = false
        }
      }
    }
  }
}
