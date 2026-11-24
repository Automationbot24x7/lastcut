/**
 * LastCutMain (on LastCutWorkbench, the cutting mat frame)
 *
 * Owns: the orchestration of the carve, test print, print colour loop. Creates the
 * LastCutCarveState and LastCutTextures, builds and binds the block layers (bevelled body,
 * lino top, glowing guide, carved recesses, stray outline), reacts to strokes and carve
 * changes, runs Test print, Print this colour (ink flash, layer advance, final print) and
 * Show finished, keeps the status line, the layer marker and progress ring, dismisses the
 * first-use hint after the first cut, keeps the controls panel in front of the block when
 * the block is slid, redraws the carved texture once per frame (only the changed region),
 * and exposes the read-only API that LEAF tests use.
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
import { LastCutControlsUI } from "./LastCutControlsUI";
import { LastCutCarveController } from "./LastCutCarveController";
import { LastCutPrintSheet } from "./LastCutPrintSheet";
import { LastCutAudio } from "./LastCutAudio";
import { LastCutCarveFX } from "./LastCutCarveFX";
import { LastCutHud } from "./LastCutHud";
import { LastCutBlockGrab } from "./LastCutBlockGrab";
import { LastCutCarveState, LastCutStampResult } from "./LastCutCarveState";
import { LastCutTextures, LastCutPalette, defaultLastCutPalette } from "./LastCutTextures";
import { GRID_W, GRID_H, GRID_CELLS, SURFACE_HALF_W_CM, SURFACE_HALF_D_CM, buildArtClassGrid, cellCentreLocal, blockToPrint } from "./LastCutArtwork";
import { LastCutLayout } from "./LastCutSceneContracts";
import { buildBlockBody, buildQuadXZ } from "./LastCutMeshes";

/** Status line text. No em dashes. */
const STATUS = {
    progress: (layer: number): string =>
        layer === 0
            ? "Orange first: carve away the glowing areas. They stay paper."
            : "Now violet: carve away the glowing areas. They keep the orange.",
    cleared: (layer: number): string =>
        layer === 0
            ? "Orange areas cleared. Pinch Test print to check."
            : "Violet areas cleared. Pinch Test print to check.",
    testStrays: (spots: number): string =>
        spots === 1
            ? "Test print: 1 stray mark. Carve the pulsing spot."
            : "Test print: " + spots + " stray marks. Carve the pulsing spots.",
    testClean: "Test print is clean. Pinch Print this colour.",
    orangePrinted: (spots: number): string =>
        spots <= 0
            ? "Orange printed. Now violet: carve the glowing areas."
            : "Orange printed with " + strayWord(spots) + ". Now violet: carve the glowing areas.",
    finished: (spots: number): string =>
        spots <= 0
            ? "Finished: your two-colour print."
            : "Finished: your two-colour print, with " + strayWord(spots) + ".",
};

function strayWord(n: number): string {
    return n === 1 ? "1 stray mark" : n + " stray marks";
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
    @hint("Seconds the block shows the ink colour after Print this colour")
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

    private flashColour: vec3 | null = null;
    private flashRemaining = 0;
    private chimeCount = 0;
    private time = 0;
    private guideLayerShown = -1;
    private firstCutDone = false;

    private controlsOffset: vec3 = vec3.zero();
    private guideMat: Material | null = null;
    private blockGrab: LastCutBlockGrab | null = null;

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
        this.ownPass(this.blockBodyVisual, (p) => {
            p.baseTex = tex.paletteTexture;
            p.twoSided = false;
        });
        this.linoTopVisual.mesh = buildQuadXZ(SURFACE_HALF_W_CM, SURFACE_HALF_D_CM, 0);
        this.ownPass(this.linoTopVisual, (p) => {
            p.baseTex = this.linoTexture;
        });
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
        this.blockGrab = this.blockRig.getComponent(LastCutBlockGrab.getTypeName()) as LastCutBlockGrab;

        this.carveController.onStrokeStart.add(() => this.handleStrokeStart());
        this.carveController.onCarveChanged.add((r: LastCutStampResult) => this.handleCarveChanged(r));
        this.controls.onTestPrint.add(() => this.handleTestPrint());
        this.controls.onPrintColour.add(() => this.handlePrintColour());
        this.controls.onShowFinished.add(() => this.handleShowFinished());

        const rigPos = this.blockRig.getTransform().getLocalPosition();
        this.controlsOffset = this.controlsRoot.getTransform().getLocalPosition().sub(rigPos);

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

        // The controls panel stays in front of the block (position only, never turned).
        const ctr = this.controlsRoot.getTransform();
        const want = this.blockRig.getTransform().getLocalPosition().add(this.controlsOffset);
        const cur = ctr.getLocalPosition();
        ctr.setLocalPosition(cur.add(want.sub(cur).uniformScale(Math.min(1, dt * 8))));

        if (this.statusDirty) {
            this.statusDirty = false;
            this.controls.setStatus(this.statusText);
        }
        if (this.printEnabledDirty) {
            this.printEnabledDirty = false;
            this.controls.setPrintColourEnabled(this.printEnabled);
        }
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
        } else {
            this.printSheet.setPrintStrayActive(false);
            this.printSheet.setBlockStrayActive(false);
            this.setStatus(STATUS.testClean);
        }
        this.printSheet.showPrint("test");
        this.audio.playPaperPeel();
    }

    private handlePrintColour(): void {
        if (!this.started || this.state === null || this.textures === null) return;
        if (this.flashRemaining > 0 || this.state.getLayer() >= 2) return;
        const inkColour = this.state.getLayer() === 0 ? this.orangeInk : this.violetInk;
        const res = this.state.printCurrentColour();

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
                this.setStatus(STATUS.cleared(1));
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
        this.setStatus(STATUS.finished(straySpots >= 0 ? straySpots : 0));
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
        if (layer >= 2) return STATUS.finished(0);
        if (this.state.getRemainingTargetCount() === 0) return STATUS.cleared(layer);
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

    /** Centre of the landed print, world space. */
    getPrintRestWorld(): vec3 {
        return this.blockLocalToWorld(this.printSheet.getRestCentreLocal());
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
}
