// LastCutTextures: plain module (not a component).
// Owns: the colour palette and the procedural textures:
//   carve       block space, 320 x 240, the carved recesses (alpha) or the ink flash (opaque)
//   blockStray  block space, 320 x 240, pulsing white outline with a dark halo around missed areas (alpha)
//   print       paper, 352 x 272 (16 x 12 cm picture plus the 0.8 cm paper margin), opaque
//   printStray  picture area, 320 x 240, the same outline around stray ink (alpha)
//   ghost       paper, 352 x 272, the finished picture as planned
//   glow        64 x 64 soft round light (the gouge's contact glow)
//   palette     12 x 1 flat colours for the block body, gouge, shavings, proof stand and ticks
//               (nearest filtering)
// Carved recesses are drawn light (freshly cut lino with its pale hessian backing showing),
// never dark: the glasses add light, so a dark mark would read as a hole or a shadow.
// Every texel is 0.5 mm: two per 1 mm carve cell. Edges are drawn from a softened copy of the
// cell grid (3 x 3 box blur, bilinear sampled, then a narrow smoothstep), so cuts and ink
// read as smooth curves instead of square cells.
// @inputs: none.
// Must not: decide game state, hold timers, find scene objects, or re-derive the mirror
// (callers pass grids already in the space each texture uses).
// Size reason: deliberately large, six renderers share one palette, one sampler and one
// set of noise tables.

import { GRID_W, GRID_H, GRID_CELLS, ArtClass } from "./LastCutArtwork";

export interface LastCutPalette {
    paper: vec3;
    orange: vec3;
    violet: vec3;
    cut: vec3;
    stray: vec3;
}

export function defaultLastCutPalette(): LastCutPalette {
    return {
        paper: new vec3(0.105, 0.105, 0.15),
        orange: new vec3(1.0, 0.56, 0.12),
        violet: new vec3(0.63, 0.4, 1.0),
        cut: new vec3(0.95, 0.86, 0.68),
        stray: new vec3(1.0, 1.0, 1.0),
    };
}

/** Carve-area textures: 2 texels per cell. */
export const TEX_W = GRID_W * 2;
export const TEX_H = GRID_H * 2;
/** Paper textures: the picture plus a 16 texel (0.8 cm) margin each side. */
export const PRINT_MARGIN_TX = 16;
export const PRINT_TEX_W = TEX_W + 2 * PRINT_MARGIN_TX;
export const PRINT_TEX_H = TEX_H + 2 * PRINT_MARGIN_TX;

/** Palette texture slots (u = (slot + 0.5) / PALETTE_SLOTS). */
export const PaletteSlot = {
    bevel: 0,
    side: 1,
    sideDark: 2,
    wood: 3,
    woodDark: 4,
    steel: 5,
    brass: 6,
    shavingUnder: 7,
    white: 8,
    standLight: 9,
    standShade: 10,
    standDark: 11,
};
export const PALETTE_SLOTS = 12;

const PALETTE_RGB: number[][] = [
    [0.80, 0.85, 0.78], // bevel, lit
    [0.62, 0.67, 0.60], // block side
    [0.50, 0.55, 0.49], // block side away from the light
    [0.76, 0.53, 0.33], // warm beech handle (smooth shaded, the light does the rest)
    [0.62, 0.38, 0.21], // handle end grain
    [0.86, 0.88, 0.92], // steel blade
    [0.95, 0.78, 0.40], // brass ferrule
    [0.95, 0.89, 0.76], // fresh-cut inside of a shaving, pale like the carved groove
    [1.00, 1.00, 1.00], // white: corner ticks
    [0.93, 0.84, 0.66], // proof stand, lit face (pale ash)
    [0.78, 0.68, 0.51], // proof stand, side
    [0.64, 0.55, 0.41], // proof stand, side away from the light
];

// Stray outline, in cells (1 mm) from the stray edge: a bright white core ring with a dark
// navy halo on both sides, so it pops on orange, on violet and on the light lino alike. On the
// glasses the halo adds no light and only the white ring shows.
const RING_CORE_LO = 2.3;
const RING_CORE_HI = 4.1;
const RING_HALO_LO = 1.3;
const RING_HALO_HI = 5.3;
const RING_SOFT = 0.55;
const RING_SEARCH = 6;
const HALO_RGB = [0.04, 0.06, 0.16];
const HALO_ALPHA = 0.8;

function toByte(c: number): number {
    const v = Math.round(c * 255);
    return v < 0 ? 0 : v > 255 ? 255 : v;
}

function smoothstep(a: number, b: number, x: number): number {
    const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
    return t * t * (3 - 2 * t);
}

// Deterministic hash noise in [0, 1). Never Math.random, so rebuilding does not shimmer.
function hash2(x: number, y: number, salt: number): number {
    let h = Math.imul((x | 0) + 1, 0x27d4eb2d) ^ Math.imul((y | 0) + 1, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
}

// Smooth value noise (bilinear lattice) at a given cell size, summed over octaves, in [-0.5, 0.5].
function buildSmoothNoise(w: number, h: number, cells: number[], weights: number[], salt: number): Float32Array {
    const out = new Float32Array(w * h);
    for (let o = 0; o < cells.length; o++) {
        const c = cells[o];
        const wt = weights[o];
        for (let y = 0; y < h; y++) {
            const fy = y / c;
            const y0 = Math.floor(fy);
            const ty = fy - y0;
            const sy = ty * ty * (3 - 2 * ty);
            for (let x = 0; x < w; x++) {
                const fx = x / c;
                const x0 = Math.floor(fx);
                const tx = fx - x0;
                const sx = tx * tx * (3 - 2 * tx);
                const a = hash2(x0, y0, salt + o);
                const b = hash2(x0 + 1, y0, salt + o);
                const cc = hash2(x0, y0 + 1, salt + o);
                const d = hash2(x0 + 1, y0 + 1, salt + o);
                const v = a + (b - a) * sx + (cc - a) * sy + (a - b - cc + d) * sx * sy;
                out[y * w + x] += (v - 0.5) * wt;
            }
        }
    }
    return out;
}

/**
 * A softened copy of a 0/1 cell grid: each cell holds the 3 x 3 box sum (0..9).
 * Sampling it bilinearly and thresholding at half gives smooth contours.
 */
class SoftGrid {
    readonly sum: Uint8Array = new Uint8Array(GRID_CELLS);

    rebuild(src: Uint8Array | null, i0: number, i1: number, j0: number, j1: number): void {
        const a = Math.max(0, i0);
        const b = Math.min(GRID_W - 1, i1);
        const c = Math.max(0, j0);
        const d = Math.min(GRID_H - 1, j1);
        for (let j = c; j <= d; j++) {
            for (let i = a; i <= b; i++) {
                let s = 0;
                if (src !== null) {
                    for (let dj = -1; dj <= 1; dj++) {
                        const jj = j + dj < 0 ? 0 : j + dj >= GRID_H ? GRID_H - 1 : j + dj;
                        const row = jj * GRID_W;
                        for (let di = -1; di <= 1; di++) {
                            const ii = i + di < 0 ? 0 : i + di >= GRID_W ? GRID_W - 1 : i + di;
                            s += src[row + ii];
                        }
                    }
                }
                this.sum[j * GRID_W + i] = s;
            }
        }
    }

    rebuildAll(src: Uint8Array | null): void {
        this.rebuild(src, 0, GRID_W - 1, 0, GRID_H - 1);
    }

    /** Bilinear sample at continuous cell coords (cell centres on integers), 0..1. */
    sample(gx: number, gy: number): number {
        let x0 = Math.floor(gx);
        let y0 = Math.floor(gy);
        const tx = gx - x0;
        const ty = gy - y0;
        let x1 = x0 + 1;
        let y1 = y0 + 1;
        if (x0 < 0) x0 = 0;
        if (y0 < 0) y0 = 0;
        if (x1 > GRID_W - 1) x1 = GRID_W - 1;
        if (y1 > GRID_H - 1) y1 = GRID_H - 1;
        if (x0 > GRID_W - 1) x0 = GRID_W - 1;
        if (y0 > GRID_H - 1) y0 = GRID_H - 1;
        const s = this.sum;
        const a = s[y0 * GRID_W + x0];
        const b = s[y0 * GRID_W + x1];
        const c = s[y1 * GRID_W + x0];
        const d = s[y1 * GRID_W + x1];
        return (a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty) / 9;
    }
}

function hasCells(arr: Uint8Array | null | undefined, what: string): boolean {
    if (!arr || arr.length < GRID_CELLS) {
        print("[LastCutTextures] " + what + " needs " + GRID_CELLS + " cells, got " + (arr ? arr.length : "none") + ". Skipped.");
        return false;
    }
    return true;
}

function makeTexture(w: number, h: number): { tex: Texture; provider: ProceduralTextureProvider; data: Uint8Array } {
    const tex = ProceduralTextureProvider.createWithFormat(w, h, TextureFormat.RGBA8Unorm);
    const provider = tex.control as ProceduralTextureProvider;
    const data = new Uint8Array(w * h * 4);
    provider.setPixels(0, 0, w, h, data);
    return { tex: tex, provider: provider, data: data };
}

export class LastCutTextures {
    readonly carveTexture: Texture;
    readonly blockStrayTexture: Texture;
    readonly printTexture: Texture;
    readonly printStrayTexture: Texture;
    readonly ghostTexture: Texture;
    readonly paletteTexture: Texture;
    readonly glowTexture: Texture;

    private readonly palette: LastCutPalette;

    private readonly carveProvider: ProceduralTextureProvider;
    private readonly blockStrayProvider: ProceduralTextureProvider;
    private readonly printProvider: ProceduralTextureProvider;
    private readonly printStrayProvider: ProceduralTextureProvider;
    private readonly ghostProvider: ProceduralTextureProvider;

    private readonly carveData: Uint8Array;
    private readonly blockStrayData: Uint8Array;
    private readonly printData: Uint8Array;
    private readonly printStrayData: Uint8Array;
    private readonly ghostData: Uint8Array;
    private scratch: Uint8Array = new Uint8Array(64 * 64 * 4);

    private readonly carvedSoft = new SoftGrid();
    private readonly orangeSoft = new SoftGrid();
    private readonly violetSoft = new SoftGrid();
    private readonly ringScratch: Float32Array = new Float32Array(GRID_CELLS);

    private readonly cutNoise: Float32Array;
    private readonly paperNoise: Float32Array;
    private readonly inkNoise: Float32Array;

    constructor(palette: LastCutPalette) {
        this.palette = palette;
        this.cutNoise = buildSmoothNoise(TEX_W, TEX_H, [3, 11], [0.6, 0.4], 101);
        this.paperNoise = buildSmoothNoise(PRINT_TEX_W, PRINT_TEX_H, [1.5, 5, 40], [0.45, 0.35, 0.2], 211);
        this.inkNoise = buildSmoothNoise(PRINT_TEX_W, PRINT_TEX_H, [9, 60], [0.5, 0.5], 307);

        const carve = makeTexture(TEX_W, TEX_H);
        this.carveTexture = carve.tex;
        this.carveProvider = carve.provider;
        this.carveData = carve.data;

        const bs = makeTexture(TEX_W, TEX_H);
        this.blockStrayTexture = bs.tex;
        this.blockStrayProvider = bs.provider;
        this.blockStrayData = bs.data;

        const pr = makeTexture(PRINT_TEX_W, PRINT_TEX_H);
        this.printTexture = pr.tex;
        this.printProvider = pr.provider;
        this.printData = pr.data;

        const ps = makeTexture(TEX_W, TEX_H);
        this.printStrayTexture = ps.tex;
        this.printStrayProvider = ps.provider;
        this.printStrayData = ps.data;

        const gh = makeTexture(PRINT_TEX_W, PRINT_TEX_H);
        this.ghostTexture = gh.tex;
        this.ghostProvider = gh.provider;
        this.ghostData = gh.data;

        const pal = makeTexture(PALETTE_SLOTS, 1);
        this.paletteTexture = pal.tex;
        for (let k = 0; k < PALETTE_SLOTS; k++) {
            pal.data[k * 4] = toByte(PALETTE_RGB[k][0]);
            pal.data[k * 4 + 1] = toByte(PALETTE_RGB[k][1]);
            pal.data[k * 4 + 2] = toByte(PALETTE_RGB[k][2]);
            pal.data[k * 4 + 3] = 255;
        }
        pal.provider.setPixels(0, 0, PALETTE_SLOTS, 1, pal.data);

        // Soft round light: white, alpha falling off smoothly to the rim.
        const G = 64;
        const glow = makeTexture(G, G);
        this.glowTexture = glow.tex;
        for (let y = 0; y < G; y++) {
            for (let x = 0; x < G; x++) {
                const dx = (x + 0.5) / G * 2 - 1;
                const dy = (y + 0.5) / G * 2 - 1;
                const r = Math.sqrt(dx * dx + dy * dy);
                const a = r >= 1 ? 0 : Math.pow(1 - r, 1.8);
                const o = (y * G + x) * 4;
                glow.data[o] = 255;
                glow.data[o + 1] = 246;
                glow.data[o + 2] = 222;
                glow.data[o + 3] = toByte(a);
            }
        }
        glow.provider.setPixels(0, 0, G, G, glow.data);

        this.renderPrint({ orange: null, violet: null });
    }

    // ---- Carve overlay (block space) ----

    /**
     * Redraws the carved recesses. carved is BLOCK indexed (1 = carved). rect limits the
     * work to the cells carved since the last call (null redraws everything). inkFlash
     * paints every uncarved spot in that ink (the "Print this colour" moment).
     */
    renderCarve(
        carved: Uint8Array,
        rect: { i0: number; i1: number; j0: number; j1: number } | null,
        inkFlash: vec3 | null
    ): void {
        if (!hasCells(carved, "renderCarve")) return;
        let i0 = 0, i1 = GRID_W - 1, j0 = 0, j1 = GRID_H - 1;
        if (rect !== null && inkFlash === null) {
            i0 = Math.max(0, rect.i0 - 2);
            i1 = Math.min(GRID_W - 1, rect.i1 + 2);
            j0 = Math.max(0, rect.j0 - 2);
            j1 = Math.min(GRID_H - 1, rect.j1 + 2);
            this.carvedSoft.rebuild(carved, i0 - 1, i1 + 1, j0 - 1, j1 + 1);
        } else {
            this.carvedSoft.rebuildAll(carved);
        }
        // Texel bounds. Block texture rows: row 0 is the near edge (v = 0), so cell row j
        // (from the far edge) covers texture rows TEX_H - 2j - 2 and TEX_H - 2j - 1.
        const tx0 = i0 * 2;
        const tx1 = i1 * 2 + 1;
        const r0 = TEX_H - 2 * j1 - 2;
        const r1 = TEX_H - 2 * j0 - 1;
        const cut = this.palette.cut;
        const soft = this.carvedSoft;
        const data = this.carveData;
        const noise = this.cutNoise;
        const k = 0.7071;
        for (let row = r0; row <= r1; row++) {
            const gy = (TEX_H - 1 - row) * 0.5 - 0.25;
            for (let tx = tx0; tx <= tx1; tx++) {
                const gx = tx * 0.5 - 0.25;
                const f = soft.sample(gx, gy);
                const cov = smoothstep(0.36, 0.64, f);
                const off = (row * TEX_W + tx) * 4;
                if (inkFlash !== null) {
                    const n = 1 + 0.05 * noise[row * TEX_W + tx];
                    const cr = cut.x * n, cg = cut.y * n, cb = cut.z * n;
                    data[off] = toByte(inkFlash.x + (cr - inkFlash.x) * cov);
                    data[off + 1] = toByte(inkFlash.y + (cg - inkFlash.y) * cov);
                    data[off + 2] = toByte(inkFlash.z + (cb - inkFlash.z) * cov);
                    data[off + 3] = 255;
                    continue;
                }
                if (cov <= 0) {
                    data[off] = 0;
                    data[off + 1] = 0;
                    data[off + 2] = 0;
                    data[off + 3] = 0;
                    continue;
                }
                // Light from the far left: walls facing it catch a bright rim, walls facing
                // away dim a little, never toward black.
                const dx = soft.sample(gx + 0.75, gy) - soft.sample(gx - 0.75, gy);
                const dz = soft.sample(gx, gy + 0.75) - soft.sample(gx, gy - 0.75);
                const lit = -(dx + dz) * k;
                const shade = (0.9 + 0.08 * noise[row * TEX_W + tx]) * (lit > 0 ? 1 + 0.25 * lit : 1 + 0.12 * lit);
                data[off] = toByte(cut.x * shade);
                data[off + 1] = toByte(cut.y * shade);
                data[off + 2] = toByte(cut.z * shade);
                data[off + 3] = toByte(cov);
            }
        }
        this.uploadRect(this.carveProvider, data, TEX_W, tx0, r0, tx1 - tx0 + 1, r1 - r0 + 1);
    }

    // ---- Stray outlines ----

    /** Pulsing outline (and a faint fill) around missed spots on the block. mask is BLOCK indexed. */
    renderBlockStray(mask: Uint8Array): void {
        if (!hasCells(mask, "renderBlockStray")) return;
        this.writeStrayRing(mask, this.blockStrayData, false);
        this.blockStrayProvider.setPixels(0, 0, TEX_W, TEX_H, this.blockStrayData);
    }

    /** The same outline on the print, around the stray ink. mask is PRINT indexed. */
    renderPrintStray(mask: Uint8Array): void {
        if (!hasCells(mask, "renderPrintStray")) return;
        this.writeStrayRing(mask, this.printStrayData, true);
        this.printStrayProvider.setPixels(0, 0, TEX_W, TEX_H, this.printStrayData);
    }

    // ---- Prints ----

    /** Inks a print: orange first, violet on top, on dark paper. Layers are PRINT indexed. */
    renderPrint(layers: { orange: Uint8Array | null; violet: Uint8Array | null }): void {
        this.writePrint(layers.orange, layers.violet, this.printData);
        this.printProvider.setPixels(0, 0, PRINT_TEX_W, PRINT_TEX_H, this.printData);
    }

    /** The finished picture as planned, from the art classes (PRINT indexed). */
    renderGhost(art: Uint8Array): void {
        if (!hasCells(art, "renderGhost")) return;
        const orange = new Uint8Array(GRID_CELLS);
        const violet = new Uint8Array(GRID_CELLS);
        for (let p = 0; p < GRID_CELLS; p++) {
            orange[p] = art[p] !== ArtClass.Paper ? 1 : 0;
            violet[p] = art[p] === ArtClass.Violet ? 1 : 0;
        }
        this.writePrint(orange, violet, this.ghostData);
        this.ghostProvider.setPixels(0, 0, PRINT_TEX_W, PRINT_TEX_H, this.ghostData);
    }

    // ---- Internals ----

    private writePrint(orange: Uint8Array | null, violet: Uint8Array | null, data: Uint8Array): void {
        const pal = this.palette;
        this.orangeSoft.rebuildAll(orange);
        this.violetSoft.rebuildAll(violet);
        const hasO = orange !== null;
        const hasV = violet !== null;
        const pn = this.paperNoise;
        const inkN = this.inkNoise;
        for (let row = 0; row < PRINT_TEX_H; row++) {
            const rowTop = PRINT_TEX_H - 1 - row;
            const py = rowTop - PRINT_MARGIN_TX;
            const gy = py * 0.5 - 0.25;
            for (let tx = 0; tx < PRINT_TEX_W; tx++) {
                const idx = row * PRINT_TEX_W + tx;
                const off = idx * 4;
                // Paper with a soft fibre grain.
                const g = 1 + 0.34 * pn[idx];
                let r = pal.paper.x * g;
                let gg = pal.paper.y * g;
                let b = pal.paper.z * g;
                // The sheet's cut edge catches the light: a thin, slightly uneven pale line, so
                // the margin reads as paper and not as a dark frame.
                const edge = Math.min(tx, PRINT_TEX_W - 1 - tx, row, PRINT_TEX_H - 1 - row);
                if (edge < 2) {
                    const k = (1 - edge / 2) * (0.55 + 0.3 * pn[idx]);
                    r += (0.66 - r) * k;
                    gg += (0.64 - gg) * k;
                    b += (0.7 - b) * k;
                }
                const px = tx - PRINT_MARGIN_TX;
                if (px >= 0 && px < TEX_W && py >= 0 && py < TEX_H) {
                    const gx = px * 0.5 - 0.25;
                    const ink = 0.97 + 0.05 * inkN[idx] + 0.03 * pn[idx];
                    if (hasO) {
                        const o = smoothstep(0.36, 0.64, this.orangeSoft.sample(gx, gy));
                        if (o > 0) {
                            r += (pal.orange.x * ink - r) * o;
                            gg += (pal.orange.y * ink - gg) * o;
                            b += (pal.orange.z * ink - b) * o;
                        }
                    }
                    if (hasV) {
                        const v = smoothstep(0.36, 0.64, this.violetSoft.sample(gx, gy));
                        if (v > 0) {
                            r += (pal.violet.x * ink - r) * v;
                            gg += (pal.violet.y * ink - gg) * v;
                            b += (pal.violet.z * ink - b) * v;
                        }
                    }
                }
                data[off] = toByte(r);
                data[off + 1] = toByte(gg);
                data[off + 2] = toByte(b);
                data[off + 3] = 255;
            }
        }
    }

    // White core ring with a navy halo around the mask, rendered smooth, plus a faint fill on the block.
    // printSpace: texture row 0 is the bottom of the picture (py = GRID_H - 1); block space
    // uses the same row order (row 0 = near edge = j = GRID_H - 1), so both map alike.
    private writeStrayRing(mask: Uint8Array, data: Uint8Array, _printSpace: boolean): void {
        const ring = this.ringScratch;
        ring.fill(1e9);
        const R = RING_SEARCH;
        let any = false;
        for (let j = 0; j < GRID_H; j++) {
            for (let i = 0; i < GRID_W; i++) {
                if (mask[j * GRID_W + i] === 0) continue;
                // Only edge cells of the mask matter for distances outside it.
                const edge =
                    i === 0 || j === 0 || i === GRID_W - 1 || j === GRID_H - 1 ||
                    mask[j * GRID_W + i - 1] === 0 || mask[j * GRID_W + i + 1] === 0 ||
                    mask[(j - 1) * GRID_W + i] === 0 || mask[(j + 1) * GRID_W + i] === 0;
                ring[j * GRID_W + i] = 0;
                if (!edge) continue;
                any = true;
                for (let dj = -R; dj <= R; dj++) {
                    const y = j + dj;
                    if (y < 0 || y >= GRID_H) continue;
                    for (let di = -R; di <= R; di++) {
                        const x = i + di;
                        if (x < 0 || x >= GRID_W) continue;
                        const d = Math.sqrt(di * di + dj * dj);
                        const q = y * GRID_W + x;
                        if (d < ring[q]) ring[q] = d;
                    }
                }
            }
        }
        const s = this.palette.stray;
        if (!any) {
            data.fill(0);
            return;
        }
        // On the block a faint white fill marks the uncut spot; on the print the stray ink
        // itself must show, so there is no fill there.
        const fillAlpha = _printSpace ? 0 : 0.16;
        // Per texel: bilinear of the per-cell distance, then the halo, the core and the fill.
        for (let row = 0; row < TEX_H; row++) {
            const gy = (TEX_H - 1 - row) * 0.5 - 0.25;
            const y0 = Math.max(0, Math.min(GRID_H - 1, Math.floor(gy)));
            const y1 = Math.min(GRID_H - 1, y0 + 1);
            const ty = Math.max(0, Math.min(1, gy - y0));
            for (let tx = 0; tx < TEX_W; tx++) {
                const gx = tx * 0.5 - 0.25;
                const x0 = Math.max(0, Math.min(GRID_W - 1, Math.floor(gx)));
                const x1 = Math.min(GRID_W - 1, x0 + 1);
                const tt = Math.max(0, Math.min(1, gx - x0));
                const a = Math.min(ring[y0 * GRID_W + x0], 50);
                const b = Math.min(ring[y0 * GRID_W + x1], 50);
                const c = Math.min(ring[y1 * GRID_W + x0], 50);
                const d = Math.min(ring[y1 * GRID_W + x1], 50);
                const dist = a + (b - a) * tt + (c - a) * ty + (a - b - c + d) * tt * ty;
                const off = (row * TEX_W + tx) * 4;
                const core = smoothstep(RING_CORE_LO - RING_SOFT, RING_CORE_LO, dist) * (1 - smoothstep(RING_CORE_HI, RING_CORE_HI + RING_SOFT, dist));
                const halo = smoothstep(RING_HALO_LO - RING_SOFT, RING_HALO_LO, dist) * (1 - smoothstep(RING_HALO_HI, RING_HALO_HI + RING_SOFT, dist));
                const fill = (1 - smoothstep(0.2, 0.8, dist)) * fillAlpha;
                const haloA = halo * HALO_ALPHA;
                const alpha = Math.max(core, haloA, fill);
                if (alpha <= 0.002) {
                    data[off] = 0;
                    data[off + 1] = 0;
                    data[off + 2] = 0;
                    data[off + 3] = 0;
                } else {
                    // White where the core is, navy in the halo, white in the faint fill.
                    const w = fill > haloA ? 1 : core;
                    data[off] = toByte(HALO_RGB[0] + (s.x - HALO_RGB[0]) * w);
                    data[off + 1] = toByte(HALO_RGB[1] + (s.y - HALO_RGB[1]) * w);
                    data[off + 2] = toByte(HALO_RGB[2] + (s.z - HALO_RGB[2]) * w);
                    data[off + 3] = toByte(alpha);
                }
            }
        }
    }

    private uploadRect(
        provider: ProceduralTextureProvider,
        full: Uint8Array,
        fullW: number,
        x: number,
        y: number,
        w: number,
        h: number
    ): void {
        if (w <= 0 || h <= 0) return;
        if (x === 0 && y === 0 && w === fullW && h * fullW * 4 === full.length) {
            provider.setPixels(0, 0, w, h, full);
            return;
        }
        const need = w * h * 4;
        if (this.scratch.length < need) this.scratch = new Uint8Array(need);
        const sub = this.scratch.length === need ? this.scratch : this.scratch.subarray(0, need);
        for (let r = 0; r < h; r++) {
            const src = ((y + r) * fullW + x) * 4;
            sub.set(full.subarray(src, src + w * 4), r * w * 4);
        }
        provider.setPixels(x, y, w, h, sub);
    }
}
