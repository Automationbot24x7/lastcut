/**
 * LastCutMain (on LastCutWorkbench)
 *
 * Owns: the orchestration of the carve, test print, print colour loop. Creates
 * the LastCutCarveState and LastCutTextures, binds the CarveSurface and
 * BlockStrayMarks quads and textures, reacts to stroke start and carve changes,
 * runs Test print, Print this colour (ink flash, layer advance, final print) and
 * Show finished, keeps the status line, the colour swatches and the chime count,
 * rebuilds textures at most once per frame, and exposes the read-only API that
 * LEAF tests use.
 *
 * Inputs: carveController, printSheet, audio, controls (sibling components);
 * carveSurfaceVisual, blockStrayVisual (RenderMeshVisual); swatchOrange,
 * swatchViolet (SceneObject); orangeInk, violetInk, paperColour, guideColour
 * (colour knobs); inkFlashSeconds; debugColliders.
 *
 * Must not: duplicate state that LastCutCarveState owns, or re-derive the
 * block-to-print mirror (LastCutArtwork owns it).
 *
 * Size reason: deliberately large, 17 read-only API getters for the LEAF tests
 * sit next to the flow table so the public surface stays in one place.
 *
 * Lifecycle: onAwake builds own fields only. Every call into a sibling component
 * or the UI module happens in the OnStartEvent handler or later.
 */
import { LastCutControlsUI } from "./LastCutControlsUI";
import { LastCutCarveController } from "./LastCutCarveController";
import { LastCutPrintSheet } from "./LastCutPrintSheet";
import { LastCutAudio } from "./LastCutAudio";
import { LastCutCarveState, LastCutStampResult } from "./LastCutCarveState";
import { LastCutTextures, LastCutPalette, defaultLastCutPalette } from "./LastCutTextures";
import { GRID_W, GRID_H, buildArtClassGrid, buildGuideMask, cellCentreLocal } from "./LastCutArtwork";
import { LastCutDefaults } from "./LastCutSceneContracts";

/** Status line text. No em dashes. */
const STATUS = {
    progress: (layer: number, pct: number): string =>
        layer === 0
            ? "Colour 1 of 2: orange. Carve the glowing areas. " + pct + "% cleared"
            : "Colour 2 of 2: violet. Carve the glowing areas. " + pct + "% cleared",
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
            ? "Orange printed. Colour 2 of 2: violet. Carve the glowing areas."
            : "Orange printed with " + strayWord(spots) + ". Colour 2 of 2: violet. Carve the glowing areas.",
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
    @input
    @hint("LastCutCarveController on CarveSurface")
    carveController!: LastCutCarveController;

    @input
    @hint("LastCutPrintSheet on LastCutWorkbench")
    printSheet!: LastCutPrintSheet;

    @input
    @hint("LastCutAudio on LastCutAudio")
    audio!: LastCutAudio;

    @input
    @hint("LastCutControlsUI on LastCutControls")
    controls!: LastCutControlsUI;

    @input
    @hint("RenderMeshVisual on CarveSurface")
    carveSurfaceVisual!: RenderMeshVisual;

    @input
    @hint("RenderMeshVisual on BlockStrayMarks")
    blockStrayVisual!: RenderMeshVisual;

    @input
    @hint("SwatchOrange marker")
    swatchOrange!: SceneObject;

    @input
    @hint("SwatchViolet marker")
    swatchViolet!: SceneObject;

    @input
    @widget(new ColorWidget())
    orangeInk: vec3 = new vec3(1.0, 0.55, 0.12);

    @input
    @widget(new ColorWidget())
    violetInk: vec3 = new vec3(0.62, 0.38, 1.0);

    @input
    @widget(new ColorWidget())
    paperColour: vec3 = new vec3(0.1, 0.1, 0.14);

    @input
    @widget(new ColorWidget())
    guideColour: vec3 = new vec3(0.35, 1.0, 0.95);

    @input
    @widget(new SliderWidget(0.2, 2.0, 0.05))
    @hint("Seconds the block shows the ink colour after Print this colour")
    inkFlashSeconds: number = 0.8;

    @input
    @hint("Wireframe every collider for hit-zone checks (preview restart)")
    debugColliders: boolean = false;

    private art: Uint8Array | null = null;
    private guides: Uint8Array[] = [];
    private state: LastCutCarveState | null = null;
    private textures: LastCutTextures | null = null;
    private wired = false;
    private started = false;

    private blockDirty = true;
    private blockStrayDirty = false;
    private statusText = "";
    private statusDirty = false;
    private printEnabled = true;
    private printEnabledDirty = true;

    private flashColour: vec3 | null = null;
    private flashRemaining = 0;
    private chimeCount = 0;
    private time = 0;

    private swatchOrangeMat: Material | null = null;
    private swatchVioletMat: Material | null = null;
    private swatchOrangeScale: vec3 | null = null;
    private swatchVioletScale: vec3 | null = null;
    private swatchLayerShown = -1;

    onAwake(): void {
        // Own fields only: the domain state and the procedural textures.
        this.art = buildArtClassGrid();
        this.guides = [buildGuideMask(0, this.art), buildGuideMask(1, this.art)];
        this.state = new LastCutCarveState(this.art);
        const palette: LastCutPalette = defaultLastCutPalette();
        palette.orange = this.orangeInk;
        palette.violet = this.violetInk;
        palette.paper = this.paperColour;
        palette.guide = this.guideColour;
        this.textures = new LastCutTextures(palette);

        const missing: string[] = [];
        if (isNull(this.carveController)) missing.push("carveController");
        if (isNull(this.printSheet)) missing.push("printSheet");
        if (isNull(this.audio)) missing.push("audio");
        if (isNull(this.controls)) missing.push("controls");
        if (isNull(this.carveSurfaceVisual)) missing.push("carveSurfaceVisual");
        if (isNull(this.blockStrayVisual)) missing.push("blockStrayVisual");
        if (isNull(this.swatchOrange)) missing.push("swatchOrange");
        if (isNull(this.swatchViolet)) missing.push("swatchViolet");
        if (missing.length > 0) {
            print("LastCutMain: required @input not wired: " + missing.join(", ") + ". Check the scene bootstrap.");
            return;
        }
        this.wired = true;

        this.createEvent("OnStartEvent").bind(() => this.onStart());
        this.createEvent("UpdateEvent").bind(() => this.onUpdate());
        if (this.debugColliders) {
            this.setColliderDebugAll(this.getSceneObject(), true);
        }
    }

    // -----------------------------------------------------------------------
    // Start: every cross-component call lives here or later.

    private onStart(): void {
        if (!this.wired || this.state === null || this.textures === null || this.art === null) return;
        const quad = LastCutTextures.buildSheetQuad();

        this.carveSurfaceVisual.mesh = quad;
        const surfaceMat = this.carveSurfaceVisual.mainMaterial;
        if (!isNull(surfaceMat)) {
            surfaceMat.mainPass.baseTex = this.textures.blockTexture;
            surfaceMat.mainPass.twoSided = true;
        }
        this.blockStrayVisual.mesh = quad;
        const strayMat = this.blockStrayVisual.mainMaterial;
        if (!isNull(strayMat)) {
            strayMat.mainPass.baseTex = this.textures.blockStrayTexture;
            strayMat.mainPass.twoSided = true;
            strayMat.mainPass.blendMode = BlendMode.Normal;
            strayMat.mainPass.depthWrite = false;
        }

        this.carveController.bind(this.state);
        this.printSheet.setup(this.textures);
        this.printSheet.setBlockStrayActive(false);
        this.printSheet.setPrintStrayActive(false);
        this.textures.renderGhost(this.art);
        this.textures.renderBlockStray(new Uint8Array(GRID_W * GRID_H));

        this.carveController.onStrokeStart.add(() => this.handleStrokeStart());
        this.carveController.onCarveChanged.add((r: LastCutStampResult) => this.handleCarveChanged(r));
        this.controls.onTestPrint.add(() => this.handleTestPrint());
        this.controls.onPrintColour.add(() => this.handlePrintColour());
        this.controls.onShowFinished.add(() => this.handleShowFinished());

        this.initSwatches();
        this.carveController.setCarvingEnabled(true);
        this.setPrintEnabled(true);
        this.setStatus(this.progressStatus());
        this.renderBlockNow();
        this.started = true;
    }

    // -----------------------------------------------------------------------
    // Per frame: timers, swatches, at most one texture rebuild each, UI push.

    private onUpdate(): void {
        if (!this.started || this.state === null || this.textures === null) return;
        const dt = getDeltaTime();
        this.time += dt;

        if (this.flashRemaining > 0) {
            this.flashRemaining -= dt;
            if (this.flashRemaining <= 0) {
                this.flashRemaining = 0;
                this.flashColour = null;
                this.blockDirty = true;
            }
        }
        if (this.blockDirty) this.renderBlockNow();
        if (this.blockStrayDirty) {
            this.blockStrayDirty = false;
            this.textures.renderBlockStray(this.state.getBlockStrayMask());
        }
        this.updateSwatches();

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
        this.blockDirty = true;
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
        this.textures.renderPrint(classes);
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
        this.textures.renderBlockStray(new Uint8Array(GRID_W * GRID_H));
        this.blockStrayDirty = false;

        // Ink flash: the uncarved cells show the ink, then the guide moves on.
        this.flashColour = inkColour;
        this.flashRemaining = Math.max(0.05, this.inkFlashSeconds);
        this.blockDirty = true;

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
            this.textures.renderPrint(final);
        }
        this.printSheet.setPrintStrayActive(false);
        this.printSheet.showPrint("final");
        this.audio.playPaperPeel();
        if (straySpots >= 0) this.setStatus(STATUS.finished(straySpots));
        else this.setStatus(STATUS.finished(0));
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
        return STATUS.progress(layer, this.state.getClearedPercent());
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

    private renderBlockNow(): void {
        this.blockDirty = false;
        if (this.state === null || this.textures === null) return;
        const layer = this.state.getLayer();
        const flash = this.flashRemaining > 0 ? this.flashColour : null;
        const guide = flash === null && layer < 2 ? this.guides[layer] : null;
        this.textures.renderBlock(this.state, guide, flash);
    }

    private initSwatches(): void {
        const ov = this.swatchOrange.getComponent("Component.RenderMeshVisual") as RenderMeshVisual;
        const vv = this.swatchViolet.getComponent("Component.RenderMeshVisual") as RenderMeshVisual;
        this.swatchOrangeMat = !isNull(ov) && !isNull(ov.mainMaterial) ? ov.mainMaterial : null;
        this.swatchVioletMat = !isNull(vv) && !isNull(vv.mainMaterial) ? vv.mainMaterial : null;
        this.swatchOrangeScale = this.swatchOrange.getTransform().getLocalScale();
        this.swatchVioletScale = this.swatchViolet.getTransform().getLocalScale();
        this.swatchLayerShown = -1;
    }

    private updateSwatches(): void {
        if (this.state === null || this.swatchOrangeScale === null || this.swatchVioletScale === null) return;
        const layer = this.state.getLayer();
        if (layer !== this.swatchLayerShown) {
            this.swatchLayerShown = layer;
            // Orange is active at layer 0 and stays full once printed; violet is dim until active.
            const violetLevel = layer >= 1 ? 1 : LastCutDefaults.inactiveSwatchBrightness;
            this.setSwatchColour(this.swatchOrangeMat, this.orangeInk, 1);
            this.setSwatchColour(this.swatchVioletMat, this.violetInk, violetLevel);
            this.swatchOrange.getTransform().setLocalScale(this.swatchOrangeScale);
            this.swatchViolet.getTransform().setLocalScale(this.swatchVioletScale);
        }
        if (layer >= 2) return;
        const pulse = 1 + LastCutDefaults.swatchPulseAmount *
            Math.sin(2 * Math.PI * LastCutDefaults.swatchPulseHz * this.time);
        const active = layer === 0 ? this.swatchOrange : this.swatchViolet;
        const base = layer === 0 ? this.swatchOrangeScale : this.swatchVioletScale;
        active.getTransform().setLocalScale(new vec3(base.x * pulse, base.y, base.z * pulse));
    }

    private setSwatchColour(mat: Material | null, ink: vec3, level: number): void {
        if (mat === null || isNull(mat)) return;
        mat.mainPass.baseColor = new vec4(ink.x * level, ink.y * level, ink.z * level, 1);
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

    getCarvedCount(): number {
        return this.state === null ? 0 : this.state.getCarvedCount();
    }

    getRemainingTargetCount(): number {
        return this.state === null ? 0 : this.state.getRemainingTargetCount();
    }

    /** Cell centre on the carving surface, world space. */
    cellToWorld(i: number, j: number): vec3 {
        return this.getSceneObject().getTransform().getWorldTransform().multiplyPoint(cellCentreLocal(i, j));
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

    /** Class in the print texture last shown (test or final); -1 before any. */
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
}
