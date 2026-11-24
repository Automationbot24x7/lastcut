// LastCutCarveFX: component on the CarveFX SceneObject (child of BlockRig).
// Owns the carving feel: the small V-gouge that sits on the hover point and follows the
// pinch-drag (tilted along the stroke, trembling a little while it cuts), the lino shavings
// that curl off the blade and settle on the mat beside the block, and the scrape level.
// Inputs: blockFrame (BlockRig), matFrame (LastCutWorkbench, the mat), gouge (GougeTool
// object with a RenderMeshVisual), shavingsRoot (child of the mat), audio, gougeScale.
// Must not: carve, read the carve grid, or change game state. LastCutCarveController calls
// hover / strokeStart / strokeMove / strokeEnd; LastCutMain calls setup once.

import { LastCutAudio } from "./LastCutAudio"
import { LastCutTextures } from "./LastCutTextures"
import { LastCutLayout } from "./LastCutSceneContracts"
import { buildGouge, buildShaving } from "./LastCutMeshes"

const POOL = 42
const SPAWN_EVERY_CM = 0.5
const TILT_DEG = 32

type Shaving = {
  obj: SceneObject
  t: number
  dur: number
  from: vec3
  to: vec3
  height: number
  spinAxis: vec3
  spinTurns: number
  restRot: quat
  scale: number
  state: "idle" | "flying" | "resting" | "leaving"
  born: number
}

@component
export class LastCutCarveFX extends BaseScriptComponent {
  @input @hint("BlockRig: block frame") blockFrame!: SceneObject
  @input @hint("LastCutWorkbench: the mat frame (mat top at y = 0)") matFrame!: SceneObject
  @input @hint("GougeTool object (RenderMeshVisual)") gouge!: SceneObject
  @input @hint("Parent for shavings, child of the mat") shavingsRoot!: SceneObject
  @input audio!: LastCutAudio
  @input @widget(new SliderWidget(0.4, 1.5, 0.05)) gougeScale: number = 0.8

  private ready = false
  private gougeVisual: RenderMeshVisual | null = null
  private shavingMesh: RenderMesh | null = null
  private shavingMat: Material | null = null
  private pool: Shaving[] = []
  private clock = 0

  private visible = false
  private cutting = false
  private tip: vec3 = vec3.zero()
  private tipTarget: vec3 = vec3.zero()
  private back: vec3 = new vec3(0, 0, 1)
  private lastPos: vec3 | null = null
  private travel = 0
  private speed = 0
  private recentCut = 0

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

    this.shavingMesh = buildShaving()
    if (v.mainMaterial) {
      this.shavingMat = v.mainMaterial.clone()
      this.shavingMat.mainPass.twoSided = true
    }
    for (let k = 0; k < POOL; k++) {
      const obj = global.scene.createSceneObject("Shaving" + k)
      obj.setParent(this.shavingsRoot)
      const rmv = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
      rmv.mesh = this.shavingMesh
      if (this.shavingMat) rmv.mainMaterial = this.shavingMat
      obj.enabled = false
      this.pool.push({
        obj: obj, t: 0, dur: 1, from: vec3.zero(), to: vec3.zero(), height: 0,
        spinAxis: vec3.up(), spinTurns: 0, restRot: quat.quatIdentity(), scale: 1, state: "idle", born: 0,
      })
    }
    this.ready = true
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
      while (this.travel >= SPAWN_EVERY_CM) {
        this.travel -= SPAWN_EVERY_CM
        this.spawnShaving(local)
      }
    } else {
      this.travel = 0
    }
  }

  strokeEnd(): void {
    this.cutting = false
    this.lastPos = null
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
    this.updateShavings(dt)
  }

  private updateGouge(dt: number): void {
    if (!this.gouge) return
    this.gouge.enabled = this.visible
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

  // ---- Shavings ----

  private spawnShaving(local: vec3): void {
    let s: Shaving | null = null
    for (let k = 0; k < this.pool.length; k++) {
      if (this.pool[k].state === "idle") {
        s = this.pool[k]
        break
      }
    }
    if (s === null) {
      // Recycle the oldest resting shaving.
      let oldest: Shaving | null = null
      for (let k = 0; k < this.pool.length; k++) {
        const c = this.pool[k]
        if (c.state === "resting" && (oldest === null || c.born < oldest.born)) oldest = c
      }
      if (oldest === null) return
      s = oldest
    }

    // Fly off the nearest way out of the block, along the stroke.
    const hw = LastCutLayout.blockHalfW + 0.4
    const hd = LastCutLayout.blockHalfD + 0.4
    const out = new vec3(local.x, 0, local.z)
    const outward = out.length > 1.5 ? out.normalize() : this.back.uniformScale(-1)
    const jitter = (Math.random() - 0.5) * 1.1
    let dir = outward.uniformScale(0.55).add(this.back.uniformScale(-0.45))
    dir = new vec3(dir.x * Math.cos(jitter) - dir.z * Math.sin(jitter), 0, dir.x * Math.sin(jitter) + dir.z * Math.cos(jitter))
    if (dir.length < 1e-3) dir = new vec3(1, 0, 0)
    dir = dir.normalize()
    const sx = dir.x > 1e-4 ? (hw - local.x) / dir.x : dir.x < -1e-4 ? (-hw - local.x) / dir.x : 1e9
    const sz = dir.z > 1e-4 ? (hd - local.z) / dir.z : dir.z < -1e-4 ? (-hd - local.z) / dir.z : 1e9
    const exit = Math.max(0, Math.min(sx, sz))
    const extra = 0.6 + Math.random() * 3.2
    const landLocal = new vec3(local.x + dir.x * (exit + extra), -LastCutLayout.blockThick, local.z + dir.z * (exit + extra))

    const blockW = this.blockFrame.getTransform().getWorldTransform()
    const matInv = this.matFrame.getTransform().getInvertedWorldTransform()
    const from = matInv.multiplyPoint(blockW.multiplyPoint(new vec3(local.x, 0.15, local.z)))
    let to = matInv.multiplyPoint(blockW.multiplyPoint(landLocal))
    const mhw = LastCutLayout.matW / 2 - 0.8
    const mhd = LastCutLayout.matD / 2 - 0.8
    to = new vec3(Math.max(-mhw, Math.min(mhw, to.x)), 0.02, Math.max(-mhd, Math.min(mhd, to.z)))

    const dist = to.sub(from).length
    s.from = from
    s.to = to
    s.t = 0
    s.dur = Math.min(0.95, 0.38 + dist * 0.04)
    s.height = 1.6 + dist * 0.22 + Math.random() * 1.2
    s.spinAxis = new vec3(Math.random() - 0.5, Math.random() * 0.4, Math.random() - 0.5).normalize()
    s.spinTurns = 1.2 + Math.random() * 1.8
    s.restRot = quat.angleAxis(Math.random() * Math.PI * 2, vec3.up())
    s.scale = 0.75 + Math.random() * 0.55
    s.state = "flying"
    s.born = this.clock
    s.obj.enabled = true
    const tr = s.obj.getTransform()
    tr.setLocalPosition(from)
    tr.setLocalScale(vec3.one().uniformScale(s.scale * 0.4))
  }

  private updateShavings(dt: number): void {
    for (let k = 0; k < this.pool.length; k++) {
      const s = this.pool[k]
      if (s.state !== "flying") continue
      s.t += dt
      const u = Math.min(1, s.t / s.dur)
      const p = s.from.add(s.to.sub(s.from).uniformScale(u)).add(new vec3(0, s.height * 4 * u * (1 - u), 0))
      const spin = quat.angleAxis((1 - u) * s.spinTurns * Math.PI * 2, s.spinAxis)
      const tr = s.obj.getTransform()
      tr.setLocalPosition(p)
      tr.setLocalRotation(spin.multiply(s.restRot))
      const grow = Math.min(1, 0.4 + u * 2)
      tr.setLocalScale(vec3.one().uniformScale(s.scale * grow))
      if (u >= 1) {
        s.state = "resting"
        tr.setLocalRotation(s.restRot)
      }
    }
  }
}
