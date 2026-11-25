/**
 * LastCutArtwork
 *
 * Owns: the carve grid constants, the ArtClass enum, the print artwork (decoded from
 * LastCutArtData, which tools/art_to_masks.py builds from the paper, orange and violet
 * masks), the ONE block-to-print mirror helper, cell and local-cm conversions and the
 * per-layer target rule.
 *
 * Spaces:
 *  - Block cell (i, j): i from the block's left (-x) edge, j from its far (-z) edge, in the
 *    block frame (origin at the centre of the carving area, +x right, +z toward the user).
 *    Block index = j * GRID_W + i.
 *  - Print pixel (px, py): x right, y down, py 0 = top row as the print is read.
 *    Print index = py * GRID_W + px.
 *  - Mirror: the paper is laid face down on the block, hinged along the block's far edge,
 *    and turned up over that edge to stand behind the block facing the user. Turning a
 *    sheet over the far edge flips it top to bottom, so the block carries the picture
 *    upside down and mirrored, and the print reads the right way round:
 *    block (i, j) prints at (px = i, py = GRID_H - 1 - j). Left stays left.
 *
 * Inputs: none (plain module, pure logic).
 *
 * Must not: touch the scene, textures or time. No other file re-derives the mirror: use
 * blockToPrint, printToBlock or getMirrorTable from here.
 */
import { ART_DATA_W, ART_DATA_H, ART_DATA_RLE } from "./LastCutArtData";

export const GRID_W = 160;
export const GRID_H = 120;
export const GRID_CELLS = GRID_W * GRID_H;
/** Cell size in cm (1 mm). */
export const CELL_CM = 0.1;

/** Half extents of the carving area in block-frame cm. */
export const SURFACE_HALF_W_CM = 8;
export const SURFACE_HALF_D_CM = 6;
/** Block-frame y of the carving plane (the carved overlay sits just above the lino top). */
export const SURFACE_Y_CM = 0.02;

export enum ArtClass {
    Paper = 0,
    Orange = 1,
    Violet = 2,
}

// ---------------------------------------------------------------------------
// Artwork

/** Art classes for every print pixel, print space (index py * GRID_W + px). */
export function buildArtClassGrid(): Uint8Array {
    const art = new Uint8Array(GRID_CELLS);
    art.fill(ArtClass.Violet);
    if (ART_DATA_W !== GRID_W || ART_DATA_H !== GRID_H) {
        print("[LastCutArtwork] art data is " + ART_DATA_W + " x " + ART_DATA_H + ", expected " + GRID_W + " x " + GRID_H);
        return art;
    }
    const runs = ART_DATA_RLE.split(",");
    let p = 0;
    for (let k = 0; k < runs.length && p < GRID_CELLS; k++) {
        const run = runs[k];
        const cls = run.charCodeAt(0) - 48;
        const n = parseInt(run.substring(1), 10);
        const end = Math.min(GRID_CELLS, p + n);
        for (; p < end; p++) art[p] = cls;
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

// ---------------------------------------------------------------------------
// Cells and local cm

export function inGrid(i: number, j: number): boolean {
    return i >= 0 && i < GRID_W && j >= 0 && j < GRID_H && Math.floor(i) === i && Math.floor(j) === j;
}

/** Cell centre x in block-frame cm. */
export function cellCentreXCm(i: number): number {
    return -SURFACE_HALF_W_CM + CELL_CM * 0.5 + CELL_CM * i;
}

/** Cell centre z in block-frame cm. */
export function cellCentreZCm(j: number): number {
    return -SURFACE_HALF_D_CM + CELL_CM * 0.5 + CELL_CM * j;
}

/** Cell centre on the carving surface, block-frame cm. */
export function cellCentreLocal(i: number, j: number): vec3 {
    return new vec3(cellCentreXCm(i), SURFACE_Y_CM, cellCentreZCm(j));
}

/** Block-frame (x, z) cm to the containing cell, or null outside the carving area. */
export function localToCell(x: number, z: number): { i: number; j: number } | null {
    if (Math.abs(x) > SURFACE_HALF_W_CM || Math.abs(z) > SURFACE_HALF_D_CM) return null;
    const i = Math.min(GRID_W - 1, Math.max(0, Math.floor((x + SURFACE_HALF_W_CM) / CELL_CM)));
    const j = Math.min(GRID_H - 1, Math.max(0, Math.floor((z + SURFACE_HALF_D_CM) / CELL_CM)));
    return { i: i, j: j };
}

// ---------------------------------------------------------------------------
// Layers

/**
 * Target rule (reduction printing): layer 0 clears PAPER, layer 1 clears PAPER
 * or ORANGE, layer 2 (done) has no targets.
 */
export function isTargetClass(layer: number, cls: number): boolean {
    if (layer === 0) return cls === ArtClass.Paper;
    if (layer === 1) return cls === ArtClass.Paper || cls === ArtClass.Orange;
    return false;
}
