/**
 * LastCutMain (on LastCutWorkbench, the cutting mat frame)
 *
 * Owns: the orchestration of the carve, test print, print colour loop. Creates the
 * LastCutCarveState and LastCutTextures, builds and binds the block layers (bevelled body,
 * lino top, glowing guide, carved recesses, stray outline), reacts to strokes and carve
 * changes, runs Test print, Print orange / Print violet (ink flash, layer advance, final
 * print) and View reference, keeps the status line, the layer marker and progress ring, dismisses the
 * first-use hint after the first cut, pins the controls tray to the block's near edge (it
 * follows when the block is slid or turned, leaning on the mat in front of it), docks the
 * colour marker into the tray, sizes the block's hit areas, runs Glasses view (the stand-in
 * block and mat fade almost away and the stand-in gouge and shavings hide, so only the
 * guide, the carved areas and the marks show, as over a real block on real glasses),
 * redraws the carved texture once per frame (only the changed region), tells the tray which
 * button to press next (Test print once the colour is cleared, Print orange / Print violet
 * after a clean test print), names the print button after the current colour, hides View
 * reference and shows the finished look once both colours are printed, drives LastCutGrounding (the proof stand and the
 * Glasses view corner ticks), and exposes the read-only API that LEAF tests use.
 *
 * Inputs: carveController, printSheet, audio, controls, fx, hud (sibling components);
 * blockRig and controlsRoot (scene objects); blockBodyVisual, linoTopVisual, guideVisual,
 * carveSurfaceVisual, blockStrayVisual (RenderMeshVisual); linoTexture, guideTexture1,
 * guideTexture2; orangeInk, violetInk, paperColour (colour knobs); inkFlashSeconds;
 * debugColliders.
 *
 * Must not: duplicate state that LastCutCarveState owns, or re-derive the block-to-print
 * mirror (LastCutArtwork owns it).
 *
 * Size reason: deliberately large, the read-only API getters for the LEAF tests sit next to
 * the flow table so the public surface stays in one place.
 *
 * Lifecycle: onAwake builds own fields only. Every call into a sibling component happens in
 * the OnStartEvent handler or later.
 */
import { LastCutControlsUI, LastCutNextAction } from "./LastCutControlsUI";
import { LastCutCarveController } from "./LastCutCarveController";
import { LastCutPrintSheet } from "./LastCutPrintSheet";
import { LastCutAudio } from "./LastCutAudio";
import { LastCutCarveFX } from "./LastCutCarveFX";
import { LastCutHud } from "./LastCutHud";
import { LastCutBlockGrab } from "./LastCutBlockGrab";
import { LastCutCarveState, LastCutStampResult } from "./LastCutCarveState";
import { LastCutTextures, LastCutPalette, defaultLastCutPalette } from "./LastCutTextures";
import { GRID_W, GRID_H, GRID_CELLS, SURFACE_HALF_W_CM, SURFACE_HALF_D_CM, buildArtClassGrid, cellCentreLocal, blockToPrint } from "./LastCutArtwork";
import { LastCutLayout, LastCutDefaults } from "./LastCutSceneContracts";
import { buildBlockBody, buildQuadXZ } from "./LastCutMeshes";
import { LastCutGrounding } from "./LastCutGrounding";

/** Status line text: six words or fewer each, so it reads at a glance. No em dashes. */
const STATUS = {
    progress: (layer: number): string => (layer === 0 ? "Colour 1 of 2: carve the glow" : "Colour 2 of 2: carve the glow"),
    cleared: "All carved. Pinch Test print",
    testStrays: (spots: number): string => (spots === 1 ? "1 stray mark: carve the pulse" : spots + " stray marks: carve the pulses"),
    testClean: (layer: number): string => (layer === 0 ? "Clean. Print orange" : "Clean. Print violet"),
    orangePrinted: (spots: number): string =>
        spots <= 0 ? "Orange printed. Now carve violet" : "Orange printed with " + strayWord(spots),
    finished: (spots: number): string =>
        spots <= 0 ? "Finished: your two-colour print" : spots === 1 ? "Finished, with 1 stray mark" : "Finished, with " + spots + " stray marks",
};

function strayWord(n: number): string {
    return n === 1 ? "1 stray" : n + " strays";
}

@component
export class LastCutMain extends BaseScriptComponent {
    @input @hint("LastCutCarveController on CarveSurface") carveController!: LastCutCarveController;
    @input @hint("LastCutPrintSheet on LastCutWorkbench") printSheet!: LastCutPrintSheet;
    @input @hint("LastCutAudio on LastCutAudio") audio!: LastCutAudio;
    @input @hint("LastCutControlsUI on LastCutControls") controls!: LastCutControlsUI;
    @input @hint("LastCutCarveFX on CarveFX") fx!: LastCutCarveFX;
    @input @hint("LastCutHud on BlockHud") hud!: LastCutHud;
    @input @hint("BlockRig: the movable block (everything welded to it is a child)") blockRig!: SceneObject;
    @input @hint("LastCutControls: follows the block when it is slid") controlsRoot!: SceneObject;

    @input @hint("RenderMeshVisual on LinoBlock (bevelled body)") blockBodyVisual!: RenderMeshVisual;
    @input @hint("RenderMeshVisual on LinoTop") linoTopVisual!: RenderMeshVisual;
    @input @hint("RenderMeshVisual on CarveGuide") guideVisual!: RenderMeshVisual;
    @input @hint("RenderMeshVisual on CarveSurface") carveSurfaceVisual!: RenderMeshVisual;
    @input @hint("RenderMeshVisual on BlockStrayMarks") blockStrayVisual!: RenderMeshVisual;

    @input linoTexture!: Texture;
    @input @hint("Glowing carve guide for colour 1 (block space)") guideTexture1!: Texture;
    @input @hint("Glowing carve guide for colour 2 (block space)") guideTexture2!: Texture;

    @input @widget(new ColorWidget()) orangeInk: vec3 = new vec3(1.0, 0.56, 0.12);
    @input @widget(new ColorWidget()) violetInk: vec3 = new vec3(0.63, 0.4, 1.0);
    @input @widget(new ColorWidget()) paperColour: vec3 = new vec3(0.105, 0.105, 0.15);

    @input
    @widget(new SliderWidget(0.2, 2.0, 0.05))
    @hint("Seconds the block shows the ink colour after Print orange / Print violet")
    inkFlashSeconds: number = 0.8;

    @input
    @hint("Wireframe every collider for hit-zone checks (preview restart)")
    debugColliders: boolean = false;

    private art: Uint8Array | null = null;
    private state: LastCutCarveState | null = null;
    private textures: LastCutTextures | null = null;
    private wired = false;
    private started = false;

    private carveDirty = true;
    private carveFullDirty = true;
    private blockStrayDirty = false;
    private statusText = "";
    private statusDirty = false;
    private printEnabled = true;
    private printEnabledDirty = true;
    private testCleanSinceCarve = false;
    private grounding: LastCutGrounding | null = null;
    private finalStraySpots = 0;

    private flashColour: vec3 | null = null;
    private flashRemaining = 0;
    private chimeCount = 0;
    private time = 0;
    private guideLayerShown = -1;
    private firstCutDone = false;

    private guideMat: Material | null = null;
    private blockGrab: LastCutBlockGrab | null = null;

    // Glasses view: 0 = normal, 1 = stand-ins faded away.
    private glassesOn = false;
    private glassesMix = 0;
    private glassesMixShown = -1;
    private blockMat: Material | null = null;
    private linoMat: Material | null = null;
    private matMat: Material | null = null;
    private blockBlend: BlendMode = BlendMode.Disabled;
    private linoBlend: BlendMode = BlendMode.Disabled;
    private matBlend: BlendMode = BlendMode.Disabled;

    onAwake(): void {
        this.art = buildArtClassGrid();
        this.state = new LastCutCarveState(this.art);
        const palette: LastCutPalette = defaultLastCutPalette();
        palette.orange = this.orangeInk;
        palette.violet = this.violetInk;
        palette.paper = this.paperColour;
        this.textures = new LastCutTextures(palette);

        const missing: string[] = [];
        const need: [string, any][] = [
            ["carveController", this.carveController], ["printSheet", this.printSheet], ["audio", this.audio],
            ["controls", this.controls], ["fx", this.fx], ["hud", this.hud], ["blockRig", this.blockRig],
            ["controlsRoot", this.controlsRoot], ["blockBodyVisual", this.blockBodyVisual],
            ["linoTopVisual", this.linoTopVisual], ["guideVisual", this.guideVisual],
            ["carveSurfaceVisual", this.carveSurfaceVisual], ["blockStrayVisual", this.blockStrayVisual],
            ["guideTexture1", this.guideTexture1], ["guideTexture2", this.guideTexture2], ["linoTexture", this.linoTexture],
        ];
        for (const [name, v] of need) if (isNull(v)) missing.push(name);
        if (missing.length > 0) {
            print("LastCutMain: required @input not wired: " + missing.join(", ") + ". Check the scene bootstrap.");
            return;
        }
        this.wired = true;
        this.createEvent("OnStartEvent").bind(() => this.onStart());
        this.createEvent("UpdateEvent").bind(() => this.onUpdate());
        if (this.debugColliders) this.setColliderDebugAll(this.getSceneObject(), true);
    }

    // -----------------------------------------------------------------------
    // Start: every cross-component call lives here or later.

    private onStart(): void {
        if (!this.wired || this.state === null || this.textures === null || this.art === null) return;
        const tex = this.textures;
        const L = LastCutLayout;

        // Block layers, bottom to top. Transparent layers draw in this order.
        this.blockBodyVisual.mesh = buildBlockBody(SURFACE_HALF_W_CM, SURFACE_HALF_D_CM, L.blockHalfW, L.blockHalfD, L.bevelDrop, L.blockThick);
        this.blockMat = this.ownPass(this.blockBodyVisual, (p) => {
            p.baseTex = tex.paletteTexture;
            p.twoSided = false;
        });
        this.linoTopVisual.mesh = buildQuadXZ(SURFACE_HALF_W_CM, SURFACE_HALF_D_CM, 0);
        this.linoMat = this.ownPass(this.linoTopVisual, (p) => {
            p.baseTex = this.linoTexture;
        });
        if (this.blockMat !== null) this.blockBlend = this.blockMat.mainPass.blendMode;
        if (this.linoMat !== null) this.linoBlend = this.linoMat.mainPass.blendMode;
        const matVisual = this.findMatVisual();
        if (matVisual !== null) {
            this.matMat = this.ownPass(matVisual, () => {});
            if (this.matMat !== null) this.matBlend = this.matMat.mainPass.blendMode;
        }
        this.sizeHitAreas();
        this.guideVisual.mesh = buildQuadXZ(SURFACE_HALF_W_CM, SURFACE_HALF_D_CM, 0);
        this.guideVisual.getSceneObject().getTransform().setLocalPosition(new vec3(0, L.guideY, 0));
        this.guideMat = this.ownPass(this.guideVisual, (p) => {
            p.baseTex = this.guideTexture1;
            this.makeTransparent(p);
        });
        this.guideVisual.setRenderOrder(10);
        this.carveSurfaceVisual.mesh = buildQuadXZ(SURFACE_HALF_W_CM, SURFACE_HALF_D_CM, 0);
        this.carveSurfaceVisual.getSceneObject().getTransform().setLocalPosition(new vec3(0, L.carveY, 0));
        this.ownPass(this.carveSurfaceVisual, (p) => {
            p.baseTex = tex.carveTexture;
            this.makeTransparent(p);
        });
        this.carveSurfaceVisual.setRenderOrder(11);
        this.blockStrayVisual.mesh = buildQuadXZ(SURFACE_HALF_W_CM, SURFACE_HALF_D_CM, 0);
        this.blockStrayVisual.getSceneObject().getTransform().setLocalPosition(new vec3(0, L.blockStrayY, 0));
        this.ownPass(this.blockStrayVisual, (p) => {
            p.baseTex = tex.blockStrayTexture;
            this.makeTransparent(p);
        });
        this.blockStrayVisual.setRenderOrder(12);

        this.carveController.bind(this.state);
        this.fx.setup(tex);
        this.printSheet.setup(tex);
        this.printSheet.setBlockStrayActive(false);
        this.printSheet.setPrintStrayActive(false);
        tex.renderGhost(this.art);
        tex.renderBlockStray(new Uint8Array(GRID_CELLS));
        this.hud.setup(this.orangeInk, this.violetInk);
        this.hud.setLabelVisible(false); // the status line says "Colour 1 of 2" now
        this.blockGrab = this.blockRig.getComponent(LastCutBlockGrab.getTypeName()) as LastCutBlockGrab;
        if (this.blockMat !== null && this.guideMat !== null) {
            this.grounding = new LastCutGrounding(this.blockRig, this.blockMat, this.guideMat, tex.paletteTexture, {
                centre: this.printSheet.getRestCentreLocal(),
                up: this.printSheet.getRestUpLocal(),
                normal: this.printSheet.getRestNormalLocal(),
            });
        }

        this.carveController.onStrokeStart.add(() => this.handleStrokeStart());
        this.carveController.onCarveChanged.add((r: LastCutStampResult) => this.handleCarveChanged(r));
        this.controls.onTestPrint.add(() => this.handleTestPrint());
        this.controls.onPrintColour.add(() => this.handlePrintColour());
        this.controls.onShowFinished.add(() => this.handleShowFinished());
        this.controls.onGlassesView.add((on: boolean) => this.setGlassesView(on));

        // The colour marker lives in the tray; the hint floats just above the far edge.
        const anchor = this.controls.getMarkerAnchor();
        if (anchor !== null) this.hud.dock(anchor);
        const hint = this.findChild(this.blockRig, "FirstUseHint");
        if (hint !== null) {
            hint.getTransform().setLocalPosition(new vec3(0, L.hintHeightCm, -L.blockHalfD - L.hintBackCm));
        }
        this.placeTray(1);

        this.carveController.setCarvingEnabled(true);
        this.setPrintEnabled(true);
        this.setStatus(this.progressStatus());
        this.renderCarveNow();
        this.updateLayerViews();
        this.started = true;
    }

    // -----------------------------------------------------------------------
    // Per frame: timers, at most one texture rebuild each, UI push, follow.

    private onUpdate(): void {
        if (!this.started || this.state === null || this.textures === null) return;
        const dt = getDeltaTime();
        this.time += dt;

        if (this.flashRemaining > 0) {
            this.flashRemaining -= dt;
            if (this.flashRemaining <= 0) {
                this.flashRemaining = 0;
                this.flashColour = null;
                this.carveDirty = true;
                this.carveFullDirty = true;
            }
        }
        if (this.carveDirty) this.renderCarveNow();
        if (this.blockStrayDirty) {
            this.blockStrayDirty = false;
            this.textures.renderBlockStray(this.state.getBlockStrayMask());
        }
        this.updateLayerViews();

        if (this.guideMat !== null) {
            const a = 0.84 + 0.16 * Math.sin(this.time * 2.0);
            this.guideMat.mainPass.baseColor = new vec4(1, 1, 1, a);
        }

        this.placeTray(Math.min(1, dt * 8));
        this.updateGlassesView(dt);
        this.hud.setHintSuppressed(
            this.printSheet.isGhostShowing() || this.printSheet.isTestPrintShowing() || this.printSheet.isFinalPrintShowing()
        );

        if (this.statusDirty) {
            this.statusDirty = false;
            this.controls.setStatus(this.statusText);
        }
        if (this.printEnabledDirty) {
            this.printEnabledDirty = false;
            this.controls.setPrintColourEnabled(this.printEnabled);
        }
        const done = this.state.getLayer() >= 2;
        this.controls.setTestPrintEnabled(!done);
        this.controls.setFinished(done);
        this.controls.setPrintLabel(this.state.getLayer() === 0 ? "Print orange" : "Print violet");
        this.controls.setReferenceVisible(!done);
        this.controls.setNextAction(this.computeNextAction());
    }

    // The button to press next: Test print once this colour is all carved, Print orange /
    // Print violet after a clean test print; none while there is carving to do, during the ink flash, or
    // once both colours are printed.
    private computeNextAction(): LastCutNextAction {
        if (this.state === null) return "none";
        if (this.state.getLayer() >= 2 || this.flashRemaining > 0) return "none";
        if (this.testCleanSinceCarve) return "print";
        if (this.state.getRemainingTargetCount() === 0) return "test";
        return "none";
    }

    // -----------------------------------------------------------------------
    // Carving reactions

    private handleStrokeStart(): void {
        if (!this.started || this.state === null) return;
        if (this.printSheet.isTestPrintShowing()) this.printSheet.foldAway();
        this.printSheet.setPrintStrayActive(false);
        this.setStatus(this.progressStatus());
    }

    private handleCarveChanged(r: LastCutStampResult): void {
        if (!this.started || this.state === null) return;
        this.carveDirty = true;
        if (r.carved > 0) this.testCleanSinceCarve = false;
        if (!this.firstCutDone && r.carved > 0) {
            this.firstCutDone = true;
            this.hud.dismissHint();
        }
        if (r.strayCarved > 0) {
            this.blockStrayDirty = true;
            if (this.state.getBlockStrayCount() === 0) this.printSheet.setBlockStrayActive(false);
        }
        if (r.layerJustCleared) this.playClearedChime();
        this.setStatus(this.progressStatus());
    }

    // -----------------------------------------------------------------------
    // Buttons

    private handleTestPrint(): void {
        if (!this.started || this.state === null || this.textures === null) return;
        if (this.state.getLayer() >= 2) {
            this.showFinalPrint(-1);
            return;
        }
        const classes = this.state.makeTestPrint();
        this.state.setLastShownPrint(classes);
        this.textures.renderPrint(this.state.getPrintInkLayers("test"));
        this.textures.renderPrintStray(this.state.getTestPrintStrayMask());
        const strayCells = this.state.getLastTestPrintStrayCount();
        if (strayCells > 0) {
            this.textures.renderBlockStray(this.state.getBlockStrayMask());
            this.blockStrayDirty = false;
            this.printSheet.setPrintStrayActive(true);
            this.printSheet.setBlockStrayActive(true);
            this.setStatus(STATUS.testStrays(Math.max(1, this.state.getLastTestPrintStraySpots())));
            this.testCleanSinceCarve = false;
        } else {
            this.printSheet.setPrintStrayActive(false);
            this.printSheet.setBlockStrayActive(false);
            this.setStatus(STATUS.testClean(this.state.getLayer()));
            this.testCleanSinceCarve = true;
        }
        this.printSheet.showPrint("test");
        this.audio.playPaperPeel();
    }

    private handlePrintColour(): void {
        if (!this.started || this.state === null || this.textures === null) return;
        if (this.flashRemaining > 0 || this.state.getLayer() >= 2) return;
        const inkColour = this.state.getLayer() === 0 ? this.orangeInk : this.violetInk;
        const res = this.state.printCurrentColour();
        this.testCleanSinceCarve = false;

        // The stray set is now part of the print: hide every stray overlay.
        if (this.printSheet.isTestPrintShowing()) this.printSheet.foldAway();
        this.printSheet.setPrintStrayActive(false);
        this.printSheet.setBlockStrayActive(false);
        this.textures.renderBlockStray(new Uint8Array(GRID_CELLS));
        this.blockStrayDirty = false;

        // Ink flash: the uncarved lino shows the ink, then the guide moves on.
        this.flashColour = inkColour;
        this.flashRemaining = Math.max(0.05, this.inkFlashSeconds);
        this.carveDirty = true;
        this.carveFullDirty = true;

        if (res.printedLayer === 0) {
            this.setStatus(STATUS.orangePrinted(res.straySpots));
            if (this.state.getLayer() === 1 && this.state.getRemainingTargetCount() === 0) {
                this.playClearedChime();
                this.setStatus(STATUS.cleared);
            }
        } else if (res.printedLayer === 1) {
            this.carveController.setCarvingEnabled(false);
            this.setPrintEnabled(false);
            this.showFinalPrint(res.straySpots);
            this.audio.playFinalChime();
            this.chimeCount++;
        }
    }

    private handleShowFinished(): void {
        if (!this.started) return;
        this.printSheet.showGhost();
    }

    private showFinalPrint(straySpots: number): void {
        if (this.state === null || this.textures === null) return;
        const final = this.state.getFinalPrint();
        if (final !== null) {
            this.state.setLastShownPrint(final);
            this.textures.renderPrint(this.state.getPrintInkLayers("final"));
        }
        this.printSheet.setPrintStrayActive(false);
        this.printSheet.showPrint("final");
        this.audio.playPaperPeel();
        if (straySpots >= 0) this.finalStraySpots = straySpots;
        this.setStatus(STATUS.finished(this.finalStraySpots));
    }

    private playClearedChime(): void {
        this.audio.playColourCleared();
        this.chimeCount++;
    }

    // -----------------------------------------------------------------------
    // Helpers

    private progressStatus(): string {
        if (this.state === null) return "";
        const layer = this.state.getLayer();
        if (layer >= 2) return STATUS.finished(this.finalStraySpots);
        if (this.state.getRemainingTargetCount() === 0) return STATUS.cleared;
        return STATUS.progress(layer);
    }

    private setStatus(text: string): void {
        if (text === this.statusText && !this.statusDirty) return;
        this.statusText = text;
        this.statusDirty = true;
    }

    private setPrintEnabled(enabled: boolean): void {
        this.printEnabled = enabled;
        this.printEnabledDirty = true;
    }

    private renderCarveNow(): void {
        this.carveDirty = false;
        if (this.state === null || this.textures === null) return;
        const flash = this.flashRemaining > 0 ? this.flashColour : null;
        const rect = this.state.takeDirtyRect();
        if (this.carveFullDirty || flash !== null) {
            this.carveFullDirty = false;
            this.textures.renderCarve(this.state.getCarvedGrid(), null, flash);
        } else if (rect !== null) {
            this.textures.renderCarve(this.state.getCarvedGrid(), rect, null);
        }
    }

    // Guide texture for the current layer (hidden during the flash and when done), the
    // layer marker and the progress ring.
    private updateLayerViews(): void {
        if (this.state === null) return;
        const layer = this.state.getLayer();
        const guideOn = layer < 2 && this.flashRemaining <= 0;
        const guideObj = this.guideVisual.getSceneObject();
        if (guideObj.enabled !== guideOn) guideObj.enabled = guideOn;
        if (guideOn && layer !== this.guideLayerShown && this.guideMat !== null) {
            this.guideLayerShown = layer;
            this.guideMat.mainPass.baseTex = layer === 0 ? this.guideTexture1 : this.guideTexture2;
        }
        this.hud.setLayer(layer);
        this.hud.setProgress(layer >= 2 ? 1 : this.state.getClearedPercent() / 100);
    }

    // The tray leans on the mat in front of the block, its top edge just past the block's
    // near edge (wherever the block has been slid or turned), tilted back to face a seated
    // viewer. k: how far to move toward that pose this frame (1 = snap).
    private placeTray(k: number): void {
        const L = LastCutLayout;
        const rig = this.blockRig.getTransform().getLocalPosition();
        const yaw = this.getBlockYawDeg() * MathUtils.DegToRad;
        const nearExtent = L.blockHalfD * Math.abs(Math.cos(yaw)) + L.blockHalfW * Math.abs(Math.sin(yaw));
        const size = this.controls.getPanelSize();
        const t = L.trayTiltDeg * MathUtils.DegToRad;
        const matTop = rig.y - L.blockThick;
        const want = new vec3(
            rig.x,
            matTop + L.trayLiftCm + (size.y / 2) * Math.cos(t),
            rig.z + nearExtent + L.trayGapCm + (size.y / 2) * Math.sin(t)
        );
        const ctr = this.controlsRoot.getTransform();
        const cur = ctr.getLocalPosition();
        ctr.setLocalPosition(k >= 1 ? want : cur.add(want.sub(cur).uniformScale(k)));
        ctr.setLocalRotation(quat.angleAxis(-t, vec3.right()));
    }

    // Hit areas sized from the layout: the carving area and the bevelled rim around it.
    private sizeHitAreas(): void {
        const L = LastCutLayout;
        const surf = this.carveSurfaceVisual.getSceneObject().getComponent("Physics.ColliderComponent") as ColliderComponent;
        if (surf) {
            const box = Shape.createBoxShape();
            box.size = new vec3(2 * SURFACE_HALF_W_CM, 0.4, 2 * SURFACE_HALF_D_CM);
            surf.shape = box;
        }
        const rim = this.blockRig.getComponent("Physics.ColliderComponent") as ColliderComponent;
        if (rim) {
            const box = Shape.createBoxShape();
            box.size = new vec3(2 * L.blockHalfW, 0.04, 2 * L.blockHalfD);
            rim.shape = box;
        }
    }

    // ---- Glasses view ----

    private setGlassesView(on: boolean): void {
        if (!this.started) return;
        this.glassesOn = on;
        this.fx.setStandInVisible(!on);
        if (on) {
            this.makeFadeable(this.blockMat);
            this.makeFadeable(this.linoMat);
            this.makeFadeable(this.matMat);
        }
    }

    private updateGlassesView(dt: number): void {
        const want = this.glassesOn ? 1 : 0;
        const step = dt / Math.max(0.05, LastCutDefaults.glassesFadeSeconds);
        this.glassesMix = want > this.glassesMix ? Math.min(want, this.glassesMix + step) : Math.max(want, this.glassesMix - step);
        const m = this.glassesMix * this.glassesMix * (3 - 2 * this.glassesMix);
        if (this.grounding !== null) this.grounding.update(dt, m, this.printSheet.isProofPresent(), this.printSheet.getStandingAlpha());
        if (this.glassesMix === this.glassesMixShown) return;
        this.glassesMixShown = this.glassesMix;
        this.controls.setGlassesLook(m);
        const blockA = 1 + (LastCutDefaults.glassesBlockAlpha - 1) * m;
        const matA = 1 + (LastCutDefaults.glassesMatAlpha - 1) * m;
        this.writeAlpha(this.blockMat, blockA);
        this.writeAlpha(this.linoMat, blockA);
        this.writeAlpha(this.matMat, matA);
        const matObj = this.findChild(this.getSceneObject(), "CuttingMat");
        if (matObj !== null) matObj.enabled = matA > 0.01;
        if (this.glassesMix <= 0) {
            this.restoreOpaque(this.blockMat, this.blockBlend);
            this.restoreOpaque(this.linoMat, this.linoBlend);
            this.restoreOpaque(this.matMat, this.matBlend);
        }
    }

    private makeFadeable(mat: Material | null): void {
        if (mat === null) return;
        mat.mainPass.blendMode = BlendMode.Normal;
        mat.mainPass.depthWrite = false;
    }

    private restoreOpaque(mat: Material | null, blend: BlendMode): void {
        if (mat === null) return;
        mat.mainPass.blendMode = blend;
        mat.mainPass.depthWrite = true;
    }

    private writeAlpha(mat: Material | null, a: number): void {
        if (mat === null) return;
        const c = mat.mainPass.baseColor;
        mat.mainPass.baseColor = new vec4(c.x, c.y, c.z, a);
    }

    private findMatVisual(): RenderMeshVisual | null {
        const o = this.findChild(this.getSceneObject(), "CuttingMat");
        if (o === null) return null;
        const v = o.getComponent("Component.RenderMeshVisual") as RenderMeshVisual;
        return v ? v : null;
    }

    private findChild(parent: SceneObject, name: string): SceneObject | null {
        for (let i = 0; i < parent.getChildrenCount(); i++) {
            const c = parent.getChild(i);
            if (c.name === name) return c;
        }
        return null;
    }

    private ownPass(visual: RenderMeshVisual, configure: (p: Pass) => void): Material | null {
        const mat = visual.mainMaterial;
        if (!mat) return null;
        const own = mat.clone();
        visual.mainMaterial = own;
        configure(own.mainPass);
        return own;
    }

    private makeTransparent(pass: Pass): void {
        pass.twoSided = true;
        pass.blendMode = BlendMode.Normal;
        pass.depthWrite = false;
    }

    // Walks the tree and toggles debugDrawEnabled on every collider and body.
    private setColliderDebugAll(obj: SceneObject, enable: boolean): void {
        const c = obj.getComponent("Physics.ColliderComponent") as ColliderComponent;
        if (c) c.debugDrawEnabled = enable;
        const b = obj.getComponent("Physics.BodyComponent") as BodyComponent;
        if (b) b.debugDrawEnabled = enable;
        for (let i = 0; i < obj.getChildrenCount(); i++) {
            this.setColliderDebugAll(obj.getChild(i), enable);
        }
    }

    // -----------------------------------------------------------------------
    // Public read-only API (LEAF tests). Pure reads, no side effects.

    getLayer(): number {
        return this.state === null ? 0 : this.state.getLayer();
    }

    getGridWidth(): number {
        return GRID_W;
    }

    getGridHeight(): number {
        return GRID_H;
    }

    isCellCarved(i: number, j: number): boolean {
        return this.state !== null && this.state.isCarved(i, j);
    }

    /** Target of the CURRENT layer (layer 0: paper; layer 1: paper or orange). */
    isCellTarget(i: number, j: number): boolean {
        return this.state !== null && this.state.isTarget(i, j);
    }

    getArtClassAtPrint(px: number, py: number): number {
        return this.state === null ? -1 : this.state.getArtClassAtPrint(px, py);
    }

    /** The print pixel that block cell (i, j) prints to (the mirror). */
    printPixelOf(i: number, j: number): { px: number; py: number } {
        return blockToPrint(i, j);
    }

    getCarvedCount(): number {
        return this.state === null ? 0 : this.state.getCarvedCount();
    }

    getRemainingTargetCount(): number {
        return this.state === null ? 0 : this.state.getRemainingTargetCount();
    }

    /** Cell centre on the carving surface, world space (follows the block when it moves). */
    cellToWorld(i: number, j: number): vec3 {
        return this.blockRig.getTransform().getWorldTransform().multiplyPoint(cellCentreLocal(i, j));
    }

    /** A point in the block frame (cm), world space. */
    blockLocalToWorld(p: vec3): vec3 {
        return this.blockRig.getTransform().getWorldTransform().multiplyPoint(p);
    }

    /** Centre of the standing print, world space. */
    getPrintRestWorld(): vec3 {
        return this.blockLocalToWorld(this.printSheet.getRestCentreLocal());
    }

    /** Unit normal of the standing print's printed side, world space (faces the user). */
    getPrintRestNormalWorld(): vec3 {
        const n = this.printSheet.getRestNormalLocal();
        return this.blockRig.getTransform().getWorldTransform().multiplyDirection(n).normalize();
    }

    /** Unit direction up the standing print (toward the top of the picture), world space. */
    getPrintRestUpWorld(): vec3 {
        const u = this.printSheet.getRestUpLocal();
        return this.blockRig.getTransform().getWorldTransform().multiplyDirection(u).normalize();
    }

    /** The block's eight outline corners (bevelled rim included), world space. */
    getBlockCornersWorld(): vec3[] {
        const L = LastCutLayout;
        const out: vec3[] = [];
        for (const x of [-L.blockHalfW, L.blockHalfW]) {
            for (const y of [0, -L.blockThick]) {
                for (const z of [-L.blockHalfD, L.blockHalfD]) out.push(this.blockLocalToWorld(new vec3(x, y, z)));
            }
        }
        return out;
    }

    /** The standing print's four paper corners, world space. */
    getPrintCornersWorld(): vec3[] {
        const L = LastCutLayout;
        const c = this.printSheet.getRestCentreLocal();
        const up = this.printSheet.getRestUpLocal().uniformScale(L.blockHalfD);
        const out: vec3[] = [];
        for (const sx of [-1, 1]) {
            for (const su of [-1, 1]) {
                out.push(this.blockLocalToWorld(c.add(new vec3(sx * L.blockHalfW, 0, 0)).add(up.uniformScale(su))));
            }
        }
        return out;
    }

    /** The controls tray's four corners, world space. */
    getTrayCornersWorld(): vec3[] {
        const size = this.controls.getPanelSize();
        const m = this.controlsRoot.getTransform().getWorldTransform();
        const out: vec3[] = [];
        for (const sx of [-0.5, 0.5]) {
            for (const sy of [-0.5, 0.5]) out.push(m.multiplyPoint(new vec3(sx * size.x, sy * size.y, 0)));
        }
        return out;
    }

    /** Whether Glasses view is on. */
    isGlassesView(): boolean {
        return this.glassesOn;
    }

    /** Current opacity of the stand-in lino block (1 normally, low in Glasses view). */
    getBlockAlpha(): number {
        return this.blockMat === null ? 1 : this.blockMat.mainPass.baseColor.a;
    }

    getBlockYawDeg(): number {
        return this.blockGrab === null ? 0 : this.blockGrab.getYawDeg();
    }

    isTestPrintShowing(): boolean {
        return this.started && this.printSheet.isTestPrintShowing();
    }

    isFinalPrintShowing(): boolean {
        return this.started && this.printSheet.isFinalPrintShowing();
    }

    getLastTestPrintStrayCount(): number {
        return this.state === null ? -1 : this.state.getLastTestPrintStrayCount();
    }

    getBlockStrayCount(): number {
        return this.state === null ? 0 : this.state.getBlockStrayCount();
    }

    /** Class in the print last shown (test or final); -1 before any. */
    getPrintPixelClass(px: number, py: number): number {
        return this.state === null ? -1 : this.state.getPrintPixelClass(px, py);
    }

    isGuideVisible(): boolean {
        return this.state !== null && this.state.getLayer() < 2 && this.flashRemaining <= 0;
    }

    getChimeCount(): number {
        return this.chimeCount;
    }

    isGhostShowing(): boolean {
        return this.started && this.printSheet.isGhostShowing();
    }

    isHintVisible(): boolean {
        return this.started && this.hud.isHintVisible();
    }

    getStepLabel(): string {
        return this.hud.getStepLabel();
    }

    getProgressFraction(): number {
        return this.hud.getProgress();
    }

    /** The status line as shown on the tray. */
    getStatusText(): string {
        return this.controls.getStatus();
    }

    /** The button glowing as the next step: "none", "test" or "print". */
    getNextAction(): string {
        return this.controls.getNextAction();
    }

    isTestPrintEnabled(): boolean {
        return this.controls.isTestPrintEnabled();
    }

    isPrintColourEnabled(): boolean {
        return this.controls.isPrintColourEnabled();
    }

    /** The print button's label: "Print orange" for colour 1, "Print violet" for colour 2. */
    getPrintLabel(): string {
        return this.controls.getPrintLabel();
    }

    /** Whether View reference is showing (hidden once both colours are printed). */
    isReferenceButtonVisible(): boolean {
        return this.controls.isReferenceVisible();
    }

    isFinishedLook(): boolean {
        return this.controls.isFinishedLook();
    }

    /** Tray plate colour (lighter in Glasses view). */
    getTrayPanelColour(): vec4 {
        return this.controls.getPanelColour();
    }

    isProofStandVisible(): boolean {
        return this.grounding !== null && this.grounding.isStandVisible();
    }

    areBlockCornerTicksVisible(): boolean {
        return this.grounding !== null && this.grounding.areBlockTicksVisible();
    }

    areProofCornerTicksVisible(): boolean {
        return this.grounding !== null && this.grounding.areProofTicksVisible();
    }
}
