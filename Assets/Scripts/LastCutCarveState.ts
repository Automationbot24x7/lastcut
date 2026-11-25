// LastCutCarveState: plain module (not a component) that is the single owner of the
// carve domain state. Owns the carved grid (permanent, no undo), the current layer
// (0, 1, 2), per-layer target and remaining counts, stroke stamping, the region carved
// since the last render (dirty rect), the once-per-layer cleared flag, the test-print
// stray set, the block stray count, the uncarved snapshots taken when each colour is
// printed, the final print and the last shown print. Also owns the edge snap: a distance
// field from every cell to the current layer's guide line. While the gouge tip is on the
// guide or within snapCm of it, a stamp only removes guide cells and closes any sliver it
// leaves against the line, so mouse carving stays inside the lines. A tip that strays
// further out cuts for real, and an area that is never carved is never touched.
// @inputs: none.
// Must not touch the scene, textures, audio or time. Never re-derives the mirror: every
// block/print index conversion goes through getMirrorTable().
// Size reason: deliberately large, it is the single owner of all carve state, so the
// stamping, stray set, spot counting and print composition stay together.

import {
    GRID_W,
    GRID_H,
    GRID_CELLS,
    CELL_CM,
    SURFACE_HALF_W_CM,
    SURFACE_HALF_D_CM,
    ArtClass,
    getMirrorTable,
    isTargetClass,
    inGrid,
    cellCentreXCm,
    cellCentreZCm,
} from "./LastCutArtwork";
import { LastCutDefaults } from "./LastCutSceneContracts";

export interface LastCutStampResult {
    carved: number;
    strayCarved: number;
    layerJustCleared: boolean;
}

export interface LastCutPrintColourResult {
    printedLayer: number;
    strayCells: number;
    straySpots: number;
    finalPrint: Uint8Array | null;
}

const DEFAULT_STAMP_SPACING_CM = 0.12;
/** Cells searched around each guide-line cell when building the edge distance field. */
const EDGE_SEARCH = 6;

export class LastCutCarveState {
    // Art classes in PRINT space (index py*GRID_W+px).
    private readonly art: Uint8Array;
    // Mirror table: block index <-> print index (self-inverse).
    private readonly mirror: Uint16Array;
    // Art classes in BLOCK space: artBlock[b] = art[mirror[b]].
    private readonly artBlock: Uint8Array;

    // Carved cells in BLOCK space (b = j*GRID_W + i). Permanent.
    private readonly carved: Uint8Array;
    private carvedCount = 0;

    private layer = 0;
    // 1 where the block cell is a target of the current layer.
    private readonly targetMask: Uint8Array;
    // Distance in cells from each cell to the nearest cell on the other side of the current
    // layer's guide line (target cells: to the nearest non-target; others: to the nearest
    // target). Capped at EDGE_SEARCH + 1.
    private readonly edgeDist: Float32Array;
    private snapCm = LastCutDefaults.snapCm;
    private targetCount = 0;
    private remaining = 0;
    private readonly clearedFlag: boolean[] = [false, false];

    // Stray set of the last test print, BLOCK indexed.
    private readonly strayAtPrint: Uint8Array;
    private blockStrayCount = 0;
    private lastStrayCount = -1;
    private lastStraySpots = -1;

    // Print-space snapshots taken when each layer is printed: 1 where the cell was uncarved.
    private snapshot0Uncarved: Uint8Array | null = null;
    private snapshot1Uncarved: Uint8Array | null = null;

    // Cells carved since the last takeDirtyRect() (block cells, inclusive), or none.
    private dirtyI0 = GRID_W;
    private dirtyI1 = -1;
    private dirtyJ0 = GRID_H;
    private dirtyJ1 = -1;
    private finalPrint: Uint8Array | null = null;
    private lastShown: Uint8Array | null = null;

    // Stroke state.
    private hasLast = false;
    private lastX = 0;
    private lastZ = 0;

    // Flood fill scratch (allocated once).
    private readonly scratchMask: Uint8Array;
    private readonly scratchVisited: Uint8Array;
    private readonly scratchStack: Int32Array;

    constructor(art: Uint8Array) {
        this.art = new Uint8Array(GRID_CELLS);
        if (art) {
            const n = Math.min(art.length, GRID_CELLS);
            for (let p = 0; p < n; p++) {
                this.art[p] = art[p];
            }
        }
        this.mirror = getMirrorTable();
        this.artBlock = new Uint8Array(GRID_CELLS);
        for (let b = 0; b < GRID_CELLS; b++) {
            this.artBlock[b] = this.art[this.mirror[b]];
        }
        this.carved = new Uint8Array(GRID_CELLS);
        this.targetMask = new Uint8Array(GRID_CELLS);
        this.edgeDist = new Float32Array(GRID_CELLS);
        this.strayAtPrint = new Uint8Array(GRID_CELLS);
        this.scratchMask = new Uint8Array(GRID_CELLS);
        this.scratchVisited = new Uint8Array(GRID_CELLS);
        this.scratchStack = new Int32Array(GRID_CELLS);
        this.recomputeTargets();
    }

    // ---- Queries ----

    getLayer(): number {
        return this.layer;
    }

    isCarved(i: number, j: number): boolean {
        if (!inGrid(i, j)) {
            return false;
        }
        return this.carved[j * GRID_W + i] === 1;
    }

    isTarget(i: number, j: number): boolean {
        if (this.layer >= 2 || !inGrid(i, j)) {
            return false;
        }
        return this.targetMask[j * GRID_W + i] === 1;
    }

    getCarvedCount(): number {
        return this.carvedCount;
    }

    getTargetCount(): number {
        return this.targetCount;
    }

    getRemainingTargetCount(): number {
        return this.remaining;
    }

    /** Edge snap distance in cm (0 turns the snap off). */
    setSnapCm(cm: number): void {
        this.snapCm = cm > 0 ? cm : 0;
    }

    getSnapCm(): number {
        return this.snapCm;
    }

    /**
     * True when a gouge tip at block-frame (x, z) cm is on the current guide or within the
     * snap distance of it, so its cut stops at the guide line.
     */
    isGuidedAt(x: number, z: number): boolean {
        if (this.layer >= 2 || this.snapCm <= 0) return false;
        const i = Math.floor((x + SURFACE_HALF_W_CM) / CELL_CM);
        const j = Math.floor((z + SURFACE_HALF_D_CM) / CELL_CM);
        if (i < 0 || j < 0 || i >= GRID_W || j >= GRID_H) return false;
        const b = j * GRID_W + i;
        if (this.targetMask[b] === 1) return true;
        return (this.edgeDist[b] - 0.5) * CELL_CM <= this.snapCm;
    }

    getClearedPercent(): number {
        if (this.targetCount === 0) {
            return 100;
        }
        return Math.floor((100 * (this.targetCount - this.remaining)) / this.targetCount);
    }

    // ---- Strokes ----

    beginStroke(x: number, z: number, radiusCm: number): LastCutStampResult {
        const result = LastCutCarveState.emptyResult();
        if (this.layer >= 2) {
            return result;
        }
        if (!isFinite(x) || !isFinite(z)) {
            return result;
        }
        this.stampDisc(x, z, radiusCm, result);
        this.lastX = x;
        this.lastZ = z;
        this.hasLast = true;
        this.checkCleared(result);
        return result;
    }

    continueStroke(x: number, z: number, radiusCm: number): LastCutStampResult {
        if (this.layer >= 2) {
            return LastCutCarveState.emptyResult();
        }
        if (!this.hasLast) {
            return this.beginStroke(x, z, radiusCm);
        }
        const result = LastCutCarveState.emptyResult();
        if (!isFinite(x) || !isFinite(z)) {
            return result;
        }
        const spacing =
            LastCutDefaults.stampSpacingCm > 0 ? LastCutDefaults.stampSpacingCm : DEFAULT_STAMP_SPACING_CM;
        const ddx = x - this.lastX;
        const ddz = z - this.lastZ;
        const d = Math.sqrt(ddx * ddx + ddz * ddz);
        const steps = Math.max(1, Math.ceil(d / spacing));
        for (let k = 1; k <= steps; k++) {
            const t = k / steps;
            this.stampDisc(this.lastX + ddx * t, this.lastZ + ddz * t, radiusCm, result);
        }
        this.lastX = x;
        this.lastZ = z;
        this.checkCleared(result);
        return result;
    }

    endStroke(): void {
        this.hasLast = false;
    }

    // ---- Test print and strays ----

    makeTestPrint(): Uint8Array {
        const out = new Uint8Array(GRID_CELLS);
        const mirror = this.mirror;
        const carved = this.carved;
        if (this.layer === 0) {
            for (let p = 0; p < GRID_CELLS; p++) {
                out[p] = carved[mirror[p]] === 1 ? ArtClass.Paper : ArtClass.Orange;
            }
        } else if (this.layer === 1) {
            const snap = this.snapshot0Uncarved;
            for (let p = 0; p < GRID_CELLS; p++) {
                const b = mirror[p];
                if (carved[b] === 0) {
                    out[p] = ArtClass.Violet;
                } else {
                    out[p] = snap !== null && snap[p] === 1 ? ArtClass.Orange : ArtClass.Paper;
                }
            }
        } else {
            if (this.finalPrint !== null) {
                out.set(this.finalPrint);
            } else {
                out.fill(ArtClass.Paper);
            }
        }

        if (this.layer < 2) {
            this.strayAtPrint.fill(0);
            let count = 0;
            for (let b = 0; b < GRID_CELLS; b++) {
                if (this.targetMask[b] === 1 && carved[b] === 0) {
                    this.strayAtPrint[b] = 1;
                    count++;
                }
            }
            this.lastStrayCount = count;
            this.lastStraySpots = this.countComponents(this.strayAtPrint);
            this.blockStrayCount = count;
        } else {
            this.strayAtPrint.fill(0);
            this.lastStrayCount = 0;
            this.lastStraySpots = 0;
            this.blockStrayCount = 0;
        }
        return out;
    }

    getTestPrintStrayMask(): Uint8Array {
        const mask = new Uint8Array(GRID_CELLS);
        for (let b = 0; b < GRID_CELLS; b++) {
            if (this.strayAtPrint[b] === 1) {
                mask[this.mirror[b]] = 1;
            }
        }
        return mask;
    }

    /** Stray cells still uncarved on the block, BLOCK indexed. */
    getBlockStrayMask(): Uint8Array {
        const mask = new Uint8Array(GRID_CELLS);
        for (let b = 0; b < GRID_CELLS; b++) {
            if (this.strayAtPrint[b] === 1 && this.carved[b] === 0) {
                mask[b] = 1;
            }
        }
        return mask;
    }

    /** True for a carved block cell, BLOCK indexed (for renderers). */
    getCarvedGrid(): Uint8Array {
        return this.carved;
    }

    /**
     * The block region carved since the last call (inclusive cell bounds), or null.
     * Renderers use it to redraw only what changed.
     */
    takeDirtyRect(): { i0: number; i1: number; j0: number; j1: number } | null {
        if (this.dirtyI1 < 0) return null;
        const r = { i0: this.dirtyI0, i1: this.dirtyI1, j0: this.dirtyJ0, j1: this.dirtyJ1 };
        this.dirtyI0 = GRID_W;
        this.dirtyI1 = -1;
        this.dirtyJ0 = GRID_H;
        this.dirtyJ1 = -1;
        return r;
    }

    /**
     * Ink layers of a print, PRINT indexed (1 = ink): orange is printed first, violet on top.
     * kind "test" is what the block would print now; "final" is the finished edition print.
     */
    getPrintInkLayers(kind: "test" | "final"): { orange: Uint8Array | null; violet: Uint8Array | null } {
        if (kind === "final" || this.layer >= 2) {
            return { orange: this.snapshot0Uncarved, violet: this.snapshot1Uncarved };
        }
        const now = new Uint8Array(GRID_CELLS);
        for (let p = 0; p < GRID_CELLS; p++) {
            now[p] = this.carved[this.mirror[p]] === 1 ? 0 : 1;
        }
        if (this.layer === 0) return { orange: now, violet: null };
        return { orange: this.snapshot0Uncarved, violet: now };
    }

    getLastTestPrintStrayCount(): number {
        return this.lastStrayCount;
    }

    getLastTestPrintStraySpots(): number {
        return this.lastStraySpots;
    }

    getBlockStrayCount(): number {
        return this.blockStrayCount;
    }

    // ---- Colour prints ----

    printCurrentColour(): LastCutPrintColourResult {
        const mirror = this.mirror;
        const carved = this.carved;

        if (this.layer === 0) {
            const snap = new Uint8Array(GRID_CELLS);
            for (let p = 0; p < GRID_CELLS; p++) {
                snap[p] = carved[mirror[p]] === 1 ? 0 : 1;
            }
            this.snapshot0Uncarved = snap;
            const strayCells = this.remaining;
            const straySpots = this.countUncarvedTargetSpots();
            this.clearStraySet();
            this.layer = 1;
            this.recomputeTargets();
            if (this.remaining === 0) {
                this.clearedFlag[1] = true;
            }
            return { printedLayer: 0, strayCells: strayCells, straySpots: straySpots, finalPrint: null };
        }

        if (this.layer === 1) {
            const strayCells = this.remaining;
            const straySpots = this.countUncarvedTargetSpots();
            const snap = this.snapshot0Uncarved;
            const final = new Uint8Array(GRID_CELLS);
            const snap1 = new Uint8Array(GRID_CELLS);
            for (let p = 0; p < GRID_CELLS; p++) {
                snap1[p] = carved[mirror[p]] === 1 ? 0 : 1;
            }
            this.snapshot1Uncarved = snap1;
            for (let p = 0; p < GRID_CELLS; p++) {
                const b = mirror[p];
                if (carved[b] === 0) {
                    final[p] = ArtClass.Violet;
                } else {
                    final[p] = snap !== null && snap[p] === 1 ? ArtClass.Orange : ArtClass.Paper;
                }
            }
            this.finalPrint = final;
            this.clearStraySet();
            this.layer = 2;
            this.recomputeTargets();
            return {
                printedLayer: 1,
                strayCells: strayCells,
                straySpots: straySpots,
                finalPrint: new Uint8Array(final),
            };
        }

        return {
            printedLayer: 2,
            strayCells: 0,
            straySpots: 0,
            finalPrint: this.getFinalPrint(),
        };
    }

    getFinalPrint(): Uint8Array | null {
        return this.finalPrint !== null ? new Uint8Array(this.finalPrint) : null;
    }

    setLastShownPrint(classes: Uint8Array): void {
        this.lastShown = new Uint8Array(classes);
    }

    getPrintPixelClass(px: number, py: number): number {
        if (this.lastShown === null || !inGrid(px, py)) {
            return -1;
        }
        const v = this.lastShown[py * GRID_W + px];
        return v === undefined ? -1 : v;
    }

    getArtClassAtPrint(px: number, py: number): number {
        if (!inGrid(px, py)) {
            return -1;
        }
        return this.art[py * GRID_W + px];
    }

    // ---- Internals ----

    private static emptyResult(): LastCutStampResult {
        return { carved: 0, strayCarved: 0, layerJustCleared: false };
    }

    private recomputeTargets(): void {
        let count = 0;
        let rem = 0;
        const layer = this.layer;
        for (let b = 0; b < GRID_CELLS; b++) {
            const t = layer < 2 && isTargetClass(layer, this.artBlock[b]);
            if (t) {
                this.targetMask[b] = 1;
                count++;
                if (this.carved[b] === 0) {
                    rem++;
                }
            } else {
                this.targetMask[b] = 0;
            }
        }
        this.targetCount = count;
        this.remaining = rem;
        this.recomputeEdgeDistances();
    }

    // Bounded distance field to the guide line: every cell on one side of the line spreads
    // its distance to the cells of the other side within EDGE_SEARCH.
    private recomputeEdgeDistances(): void {
        const dist = this.edgeDist;
        const mask = this.targetMask;
        const cap = EDGE_SEARCH + 1;
        dist.fill(cap);
        if (this.layer >= 2) return;
        const R = EDGE_SEARCH;
        for (let j = 0; j < GRID_H; j++) {
            for (let i = 0; i < GRID_W; i++) {
                const b = j * GRID_W + i;
                const m = mask[b];
                const boundary =
                    (i > 0 && mask[b - 1] !== m) || (i < GRID_W - 1 && mask[b + 1] !== m) ||
                    (j > 0 && mask[b - GRID_W] !== m) || (j < GRID_H - 1 && mask[b + GRID_W] !== m);
                if (!boundary) continue;
                for (let dj = -R; dj <= R; dj++) {
                    const y = j + dj;
                    if (y < 0 || y >= GRID_H) continue;
                    for (let di = -R; di <= R; di++) {
                        const x = i + di;
                        if (x < 0 || x >= GRID_W) continue;
                        const q = y * GRID_W + x;
                        if (mask[q] === m) continue;
                        const d = Math.sqrt(di * di + dj * dj);
                        if (d < dist[q]) dist[q] = d;
                    }
                }
            }
        }
    }

    private checkCleared(result: LastCutStampResult): void {
        const layer = this.layer;
        if (layer < 2 && !this.clearedFlag[layer] && this.targetCount > 0 && this.remaining === 0) {
            this.clearedFlag[layer] = true;
            result.layerJustCleared = true;
        }
    }

    private clearStraySet(): void {
        this.strayAtPrint.fill(0);
        this.blockStrayCount = 0;
    }

    // Stamps one gouge disc at block-frame (x, z) cm. No allocation inside the cell loop.
    // Guided (tip on the guide or within the snap distance of it): only guide cells inside
    // the disc are removed, plus guide cells just past the disc when the sliver between the
    // disc and the guide line is thinner than the snap distance. Not guided: the whole disc.
    private stampDisc(x: number, z: number, radiusCm: number, result: LastCutStampResult): void {
        const r = radiusCm > 0 ? radiusCm : 0;
        const guided = this.isGuidedAt(x, z);
        const snapCells = this.snapCm / CELL_CM;
        const reach = guided ? r + this.snapCm : r;
        const reach2 = reach * reach;
        const r2 = r * r;
        const halfCell = CELL_CM / 2;
        const iMin = Math.max(0, Math.ceil((x - reach + SURFACE_HALF_W_CM - halfCell) / CELL_CM));
        const iMax = Math.min(GRID_W - 1, Math.floor((x + reach + SURFACE_HALF_W_CM - halfCell) / CELL_CM));
        const jMin = Math.max(0, Math.ceil((z - reach + SURFACE_HALF_D_CM - halfCell) / CELL_CM));
        const jMax = Math.min(GRID_H - 1, Math.floor((z + reach + SURFACE_HALF_D_CM - halfCell) / CELL_CM));
        if (!(iMin <= iMax) || !(jMin <= jMax)) {
            return;
        }
        const carved = this.carved;
        const targetMask = this.targetMask;
        const edge = this.edgeDist;
        const stray = this.strayAtPrint;
        for (let j = jMin; j <= jMax; j++) {
            const dz = cellCentreZCm(j) - z;
            const dz2 = dz * dz;
            if (dz2 > reach2) {
                continue;
            }
            const row = j * GRID_W;
            for (let i = iMin; i <= iMax; i++) {
                const dx = cellCentreXCm(i) - x;
                const d2 = dx * dx + dz2;
                if (d2 > reach2) {
                    continue;
                }
                const b = row + i;
                if (carved[b] === 1) {
                    continue;
                }
                const isTarget = targetMask[b] === 1;
                if (d2 <= r2) {
                    if (guided && !isTarget) continue;
                } else {
                    // Just past the disc: close a thin sliver against the guide line.
                    if (!isTarget) continue;
                    const over = (Math.sqrt(d2) - r) / CELL_CM;
                    if (over + (edge[b] - 0.5) > snapCells) continue;
                }
                carved[b] = 1;
                this.carvedCount++;
                result.carved++;
                if (i < this.dirtyI0) this.dirtyI0 = i;
                if (i > this.dirtyI1) this.dirtyI1 = i;
                if (j < this.dirtyJ0) this.dirtyJ0 = j;
                if (j > this.dirtyJ1) this.dirtyJ1 = j;
                if (isTarget) {
                    this.remaining--;
                }
                if (stray[b] === 1) {
                    this.blockStrayCount--;
                    result.strayCarved++;
                }
            }
        }
    }

    // Spots formed by the current layer targets that are still uncarved.
    private countUncarvedTargetSpots(): number {
        const mask = this.scratchMask;
        for (let b = 0; b < GRID_CELLS; b++) {
            mask[b] = this.targetMask[b] === 1 && this.carved[b] === 0 ? 1 : 0;
        }
        return this.countComponents(mask);
    }

    // Number of 8-connected components of non-zero cells in a BLOCK-indexed mask.
    // Iterative flood fill with an Int32Array stack, no recursion.
    private countComponents(mask: Uint8Array): number {
        const visited = this.scratchVisited;
        const stack = this.scratchStack;
        visited.fill(0);
        let spots = 0;
        for (let s = 0; s < GRID_CELLS; s++) {
            if (mask[s] === 0 || visited[s] === 1) {
                continue;
            }
            spots++;
            let top = 0;
            visited[s] = 1;
            stack[top++] = s;
            while (top > 0) {
                const c = stack[--top];
                const ci = c % GRID_W;
                const cj = (c - ci) / GRID_W;
                for (let dj = -1; dj <= 1; dj++) {
                    const nj = cj + dj;
                    if (nj < 0 || nj >= GRID_H) {
                        continue;
                    }
                    for (let di = -1; di <= 1; di++) {
                        if (di === 0 && dj === 0) {
                            continue;
                        }
                        const ni = ci + di;
                        if (ni < 0 || ni >= GRID_W) {
                            continue;
                        }
                        const n = nj * GRID_W + ni;
                        if (mask[n] !== 0 && visited[n] === 0) {
                            visited[n] = 1;
                            stack[top++] = n;
                        }
                    }
                }
            }
        }
        return spots;
    }
}
