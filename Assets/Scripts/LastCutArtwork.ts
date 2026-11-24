/**
 * LastCutArtwork
 *
 * Owns: the carve grid constants, the ArtClass enum, the built-in "bird on a
 * branch" artwork (simple analytic shapes in art cm, priority paper over orange
 * over violet, sampled at pixel centres), the ONE block-to-print mirror helper,
 * cell and local-cm conversions, the per-layer target rule and the guide mask.
 *
 * Spaces:
 *  - Block cell (i, j): i from the block's left (-x) edge, j from its far (-z)
 *    edge. Block index = j * GRID_W + i.
 *  - Print pixel (px, py): x right, y down, py 0 = top row as the print is read.
 *    Print index = py * GRID_W + px.
 *  - Mirror (far-edge peel): block (i, j) prints at (px = i, py = 74 - j).
 *
 * Inputs: none (plain module, pure logic).
 *
 * Must not: touch the scene, textures or time. No other file re-derives the
 * mirror: use blockToPrint, printToBlock or mirrorIndex from here.
 */

export const GRID_W = 100;
export const GRID_H = 75;
export const GRID_CELLS = GRID_W * GRID_H;
export const CELL_CM = 0.2;

/** Half extents of the carving surface in workbench local cm. */
export const SURFACE_HALF_W_CM = 10;
export const SURFACE_HALF_D_CM = 7.5;
/** Local y of the carving plane (CarveSurface sits 0.02 cm above the block top). */
export const SURFACE_Y_CM = 0.02;

export enum ArtClass {
    Paper = 0,
    Orange = 1,
    Violet = 2,
}

// ---------------------------------------------------------------------------
// Artwork shapes (art cm: x right, y down, origin top left, 20 x 15)

function inCircle(x: number, y: number, cx: number, cy: number, r: number): boolean {
    const dx = x - cx;
    const dy = y - cy;
    return dx * dx + dy * dy <= r * r;
}

function inCapsule(
    x: number,
    y: number,
    ax: number,
    ay: number,
    bx: number,
    by: number,
    r: number
): boolean {
    const abx = bx - ax;
    const aby = by - ay;
    const len2 = abx * abx + aby * aby;
    let t = len2 > 0 ? ((x - ax) * abx + (y - ay) * aby) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const qx = ax + abx * t;
    const qy = ay + aby * t;
    return inCircle(x, y, qx, qy, r);
}

function inEllipse(
    x: number,
    y: number,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    rotDeg: number
): boolean {
    const a = (rotDeg * Math.PI) / 180;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const dx = x - cx;
    const dy = y - cy;
    const ex = dx * c + dy * s;
    const ey = -dx * s + dy * c;
    return (ex * ex) / (rx * rx) + (ey * ey) / (ry * ry) <= 1;
}

function edgeSign(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
    return (px - bx) * (ay - by) - (ax - bx) * (py - by);
}

function inTriangle(
    x: number,
    y: number,
    ax: number,
    ay: number,
    bx: number,
    by: number,
    cx: number,
    cy: number
): boolean {
    const d1 = edgeSign(x, y, ax, ay, bx, by);
    const d2 = edgeSign(x, y, bx, by, cx, cy);
    const d3 = edgeSign(x, y, cx, cy, ax, ay);
    const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
    const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
    return !(hasNeg && hasPos);
}

/** Art class at a point in art cm (x right, y down). */
export function artClassAtPrintCm(x: number, y: number): ArtClass {
    // PAPER: branch and eye (carved in colour 1).
    if (inCapsule(x, y, 6.6, 11.9, 20.6, 10.6, 0.85)) return ArtClass.Paper;
    if (inCircle(x, y, 15.55, 6.35, 0.5)) return ArtClass.Paper;
    // ORANGE: sun, bird body, head, beak, tail (kept for colour 1, carved in colour 2).
    if (inCircle(x, y, 4.2, 4.4, 3.0)) return ArtClass.Orange;
    if (inEllipse(x, y, 12.6, 8.6, 3.0, 2.1, -12)) return ArtClass.Orange;
    if (inCircle(x, y, 15.2, 6.7, 1.45)) return ArtClass.Orange;
    if (inTriangle(x, y, 16.45, 6.3, 18.1, 6.85, 16.45, 7.3)) return ArtClass.Orange;
    if (inTriangle(x, y, 10.0, 8.9, 7.6, 7.6, 8.1, 9.6)) return ArtClass.Orange;
    // VIOLET: the sky, never carved.
    return ArtClass.Violet;
}

/** Art classes for every print pixel, print space (index py * GRID_W + px). */
export function buildArtClassGrid(): Uint8Array {
    const art = new Uint8Array(GRID_CELLS);
    for (let py = 0; py < GRID_H; py++) {
        const y = py * CELL_CM + CELL_CM * 0.5;
        for (let px = 0; px < GRID_W; px++) {
            const x = px * CELL_CM + CELL_CM * 0.5;
            art[py * GRID_W + px] = artClassAtPrintCm(x, y);
        }
    }
    return art;
}

// ---------------------------------------------------------------------------
// Mirror (the one place it is defined)

/** Block cell (i, j) to print pixel. Self-inverse. */
export function blockToPrint(i: number, j: number): { px: number; py: number } {
    return { px: i, py: GRID_H - 1 - j };
}

/** Print pixel (px, py) to block cell. Same mirror, applied through blockToPrint. */
export function printToBlock(px: number, py: number): { i: number; j: number } {
    const p = blockToPrint(px, py);
    return { i: p.px, j: p.py };
}

let mirrorTable: Uint16Array | null = null;

/**
 * Index form of the mirror: block index (j * GRID_W + i) to print index
 * (py * GRID_W + px), and print index back to block index (self-inverse).
 * Built once from blockToPrint.
 */
export function getMirrorTable(): Uint16Array {
    if (mirrorTable === null) {
        const t = new Uint16Array(GRID_CELLS);
        for (let j = 0; j < GRID_H; j++) {
            for (let i = 0; i < GRID_W; i++) {
                const p = blockToPrint(i, j);
                t[j * GRID_W + i] = p.py * GRID_W + p.px;
            }
        }
        mirrorTable = t;
    }
    return mirrorTable;
}

/** Block index to print index, or print index to block index. */
export function mirrorIndex(index: number): number {
    return getMirrorTable()[index];
}

// ---------------------------------------------------------------------------
// Cells and local cm

export function inGrid(i: number, j: number): boolean {
    return i >= 0 && i < GRID_W && j >= 0 && j < GRID_H && Math.floor(i) === i && Math.floor(j) === j;
}

/** Cell centre x in workbench local cm. */
export function cellCentreXCm(i: number): number {
    return -SURFACE_HALF_W_CM + CELL_CM * 0.5 + CELL_CM * i;
}

/** Cell centre z in workbench local cm. */
export function cellCentreZCm(j: number): number {
    return -SURFACE_HALF_D_CM + CELL_CM * 0.5 + CELL_CM * j;
}

/** Cell centre on the carving surface, workbench local cm. */
export function cellCentreLocal(i: number, j: number): vec3 {
    return new vec3(cellCentreXCm(i), SURFACE_Y_CM, cellCentreZCm(j));
}

/** Workbench local (x, z) cm to the containing cell, or null outside the surface. */
export function localToCell(x: number, z: number): { i: number; j: number } | null {
    if (Math.abs(x) > SURFACE_HALF_W_CM || Math.abs(z) > SURFACE_HALF_D_CM) return null;
    const i = Math.min(GRID_W - 1, Math.max(0, Math.floor((x + SURFACE_HALF_W_CM) / CELL_CM)));
    const j = Math.min(GRID_H - 1, Math.max(0, Math.floor((z + SURFACE_HALF_D_CM) / CELL_CM)));
    return { i: i, j: j };
}

// ---------------------------------------------------------------------------
// Layers and guide

/**
 * Target rule (reduction printing): layer 0 clears PAPER, layer 1 clears PAPER
 * or ORANGE, layer 2 (done) has no targets.
 */
export function isTargetClass(layer: number, cls: number): boolean {
    if (layer === 0) return cls === ArtClass.Paper;
    if (layer === 1) return cls === ArtClass.Paper || cls === ArtClass.Orange;
    return false;
}

/** Guide mask value for a target pixel on the region boundary. */
export const GUIDE_EDGE = 1;
/** Guide mask value for a non-target pixel just outside the region. */
export const GUIDE_OUTSIDE = 2;

/**
 * Guide outline for a layer, print space (index py * GRID_W + px).
 * GUIDE_EDGE: target pixel with a 4-neighbour that is non-target or off the grid.
 * GUIDE_OUTSIDE: non-target pixel with any 8-neighbour that is a target.
 * 0 elsewhere. Layer 2 returns all zeros.
 */
export function buildGuideMask(layer: number, art: Uint8Array): Uint8Array {
    const mask = new Uint8Array(GRID_CELLS);
    if (layer < 0 || layer > 1) return mask;
    const isT = (px: number, py: number): boolean => {
        if (px < 0 || px >= GRID_W || py < 0 || py >= GRID_H) return false;
        return isTargetClass(layer, art[py * GRID_W + px]);
    };
    for (let py = 0; py < GRID_H; py++) {
        for (let px = 0; px < GRID_W; px++) {
            const idx = py * GRID_W + px;
            if (isT(px, py)) {
                if (!isT(px - 1, py) || !isT(px + 1, py) || !isT(px, py - 1) || !isT(px, py + 1)) {
                    mask[idx] = GUIDE_EDGE;
                }
            } else {
                let near = false;
                for (let dy = -1; dy <= 1 && !near; dy++) {
                    for (let dx = -1; dx <= 1; dx++) {
                        if ((dx !== 0 || dy !== 0) && isT(px + dx, py + dy)) {
                            near = true;
                            break;
                        }
                    }
                }
                if (near) mask[idx] = GUIDE_OUTSIDE;
            }
        }
    }
    return mask;
}
