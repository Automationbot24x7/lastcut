// LastCutTextures: plain module (not a component).
// Owns: the colour palette, the five 100 x 75 RGBA procedural textures in print space
// (block, blockStray, print, printStray, ghost), the single print texel helper,
// deterministic per-cell carve noise and ink speckle, stray dilation, and the two
// MeshBuilder meshes (shared sheet quad, ring annulus).
// @inputs: none.
// Must not: decide game state, hold timers, find scene objects, or re-derive the mirror
// (block cells are always looked up through getMirrorTable()).
// Size reason: deliberately large, five texture renderers and two mesh builders share
// one palette, one texel helper and one noise function.

import {
    GRID_W,
    GRID_H,
    GRID_CELLS,
    SURFACE_HALF_W_CM,
    SURFACE_HALF_D_CM,
    ArtClass,
    getMirrorTable,
    GUIDE_EDGE,
    GUIDE_OUTSIDE,
} from "./LastCutArtwork";
import { LastCutDefaults } from "./LastCutSceneContracts";
import type { LastCutCarveState } from "./LastCutCarveState";

export interface LastCutPalette {
    paper: vec3;
    orange: vec3;
    violet: vec3;
    guide: vec3;
    lino: vec3;
    cutLino: vec3;
    stray: vec3;
}

export function defaultLastCutPalette(): LastCutPalette {
    return {
        paper: new vec3(0.10, 0.10, 0.14),
        orange: new vec3(1.0, 0.55, 0.12),
        violet: new vec3(0.62, 0.38, 1.0),
        guide: new vec3(0.35, 1.0, 0.95),
        lino: new vec3(0.50, 0.44, 0.40),
        cutLino: new vec3(0.80, 0.70, 0.55),
        stray: new vec3(1.0, 0.95, 0.85),
    };
}

// THE texel helper. setPixels row 0 is the bottom (v = 0), so print row py (0 = top)
// lands in data row GRID_H - 1 - py. Returns the byte offset of the RGBA texel.
export function printTexelOffset(px: number, py: number): number {
    return ((GRID_H - 1 - py) * GRID_W + px) * 4;
}

// Noise salts: one table per purpose so carve grain and ink speckle never correlate.
const SALT_CARVE = 101;
const SALT_INK = 211;
const SALT_SPECKLE = 307;

const STRAY_CORE_ALPHA = 255;
const STRAY_RING_ALPHA = 170;
const RING_SEGMENTS = 48;

// Deterministic integer hash per (x, y, salt) returning [0, 1). Never Math.random,
// so rebuilding a texture does not shimmer.
function hashNoise(x: number, y: number, salt: number): number {
    let h = Math.imul((x | 0) + 1, 0x27d4eb2d) ^ Math.imul((y | 0) + 1, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
}

function buildNoiseTable(salt: number): Float32Array {
    const table = new Float32Array(GRID_CELLS);
    for (let py = 0; py < GRID_H; py++) {
        for (let px = 0; px < GRID_W; px++) {
            table[py * GRID_W + px] = hashNoise(px, py, salt);
        }
    }
    return table;
}

function toByte(c: number): number {
    const v = Math.round(c * 255);
    return v < 0 ? 0 : v > 255 ? 255 : v;
}

// Writes colour c scaled by s.
function putScaled(data: Uint8Array, off: number, c: vec3, s: number, a: number): void {
    data[off] = toByte(c.x * s);
    data[off + 1] = toByte(c.y * s);
    data[off + 2] = toByte(c.z * s);
    data[off + 3] = a;
}

// Writes mix(a, b, t) = a + (b - a) * t.
function putMix(data: Uint8Array, off: number, a: vec3, b: vec3, t: number, alpha: number): void {
    data[off] = toByte(a.x + (b.x - a.x) * t);
    data[off + 1] = toByte(a.y + (b.y - a.y) * t);
    data[off + 2] = toByte(a.z + (b.z - a.z) * t);
    data[off + 3] = alpha;
}

function fillSolid(data: Uint8Array, c: vec3 | null, a: number): void {
    if (c === null) {
        data.fill(0);
        return;
    }
    const r = toByte(c.x);
    const g = toByte(c.y);
    const b = toByte(c.z);
    for (let off = 0; off < data.length; off += 4) {
        data[off] = r;
        data[off + 1] = g;
        data[off + 2] = b;
        data[off + 3] = a;
    }
}

function hasCells(arr: Uint8Array | null | undefined, what: string): boolean {
    if (!arr || arr.length < GRID_CELLS) {
        print("[LastCutTextures] " + what + " needs " + GRID_CELLS + " print-space entries, got " + (arr ? arr.length : "none") + ". Skipped.");
        return false;
    }
    return true;
}

function newSheetBuilder(): MeshBuilder {
    const builder = new MeshBuilder([
        { name: "position", components: 3 },
        { name: "normal", components: 3, normalized: true },
        { name: "texture0", components: 2 },
    ]);
    builder.topology = MeshTopology.Triangles;
    builder.indexType = MeshIndexType.UInt16;
    return builder;
}

export class LastCutTextures {
    readonly blockTexture: Texture;
    readonly blockStrayTexture: Texture;
    readonly printTexture: Texture;
    readonly printStrayTexture: Texture;
    readonly ghostTexture: Texture;

    private static sheetQuadMesh: RenderMesh | null = null;

    private readonly palette: LastCutPalette;

    private readonly blockProvider: ProceduralTextureProvider;
    private readonly blockStrayProvider: ProceduralTextureProvider;
    private readonly printProvider: ProceduralTextureProvider;
    private readonly printStrayProvider: ProceduralTextureProvider;
    private readonly ghostProvider: ProceduralTextureProvider;

    private readonly blockData: Uint8Array;
    private readonly blockStrayData: Uint8Array;
    private readonly printData: Uint8Array;
    private readonly printStrayData: Uint8Array;
    private readonly ghostData: Uint8Array;

    // Scratch for stray dilation: 0 none, 1 dilated ring, 2 core.
    private readonly strayLevel: Uint8Array;

    private readonly noiseCarve: Float32Array;
    private readonly noiseInk: Float32Array;
    private readonly noiseSpeckle: Float32Array;

    constructor(palette: LastCutPalette) {
        this.palette = palette;

        this.noiseCarve = buildNoiseTable(SALT_CARVE);
        this.noiseInk = buildNoiseTable(SALT_INK);
        this.noiseSpeckle = buildNoiseTable(SALT_SPECKLE);
        this.strayLevel = new Uint8Array(GRID_CELLS);

        this.blockTexture = ProceduralTextureProvider.createWithFormat(GRID_W, GRID_H, TextureFormat.RGBA8Unorm);
        this.blockStrayTexture = ProceduralTextureProvider.createWithFormat(GRID_W, GRID_H, TextureFormat.RGBA8Unorm);
        this.printTexture = ProceduralTextureProvider.createWithFormat(GRID_W, GRID_H, TextureFormat.RGBA8Unorm);
        this.printStrayTexture = ProceduralTextureProvider.createWithFormat(GRID_W, GRID_H, TextureFormat.RGBA8Unorm);
        this.ghostTexture = ProceduralTextureProvider.createWithFormat(GRID_W, GRID_H, TextureFormat.RGBA8Unorm);

        this.blockProvider = this.blockTexture.control as ProceduralTextureProvider;
        this.blockStrayProvider = this.blockStrayTexture.control as ProceduralTextureProvider;
        this.printProvider = this.printTexture.control as ProceduralTextureProvider;
        this.printStrayProvider = this.printStrayTexture.control as ProceduralTextureProvider;
        this.ghostProvider = this.ghostTexture.control as ProceduralTextureProvider;

        this.blockData = new Uint8Array(GRID_CELLS * 4);
        this.blockStrayData = new Uint8Array(GRID_CELLS * 4);
        this.printData = new Uint8Array(GRID_CELLS * 4);
        this.printStrayData = new Uint8Array(GRID_CELLS * 4);
        this.ghostData = new Uint8Array(GRID_CELLS * 4);

        fillSolid(this.blockData, palette.lino, 255);
        fillSolid(this.blockStrayData, null, 0);
        fillSolid(this.printData, palette.paper, 255);
        fillSolid(this.printStrayData, null, 0);
        fillSolid(this.ghostData, palette.paper, 255);

        this.blockProvider.setPixels(0, 0, GRID_W, GRID_H, this.blockData);
        this.blockStrayProvider.setPixels(0, 0, GRID_W, GRID_H, this.blockStrayData);
        this.printProvider.setPixels(0, 0, GRID_W, GRID_H, this.printData);
        this.printStrayProvider.setPixels(0, 0, GRID_W, GRID_H, this.printStrayData);
        this.ghostProvider.setPixels(0, 0, GRID_W, GRID_H, this.ghostData);
    }

    // Block surface in print space. Each print pixel looks up its block cell through the
    // mirror table. inkFlash != null shows the "print this colour" flash and ignores the guide.
    renderBlock(state: LastCutCarveState, guide: Uint8Array | null, inkFlash: vec3 | null): void {
        if (!state) {
            print("[LastCutTextures] renderBlock needs a carve state. Skipped.");
            return;
        }
        if (guide !== null && !hasCells(guide, "renderBlock guide")) {
            return;
        }
        const table = getMirrorTable();
        const pal = this.palette;
        const data = this.blockData;
        const noise = this.noiseCarve;

        for (let py = 0; py < GRID_H; py++) {
            for (let px = 0; px < GRID_W; px++) {
                const p = py * GRID_W + px;
                const b = table[p];
                const i = b % GRID_W;
                const j = Math.floor(b / GRID_W);
                const carved = state.isCarved(i, j);
                const n = noise[p];
                const off = printTexelOffset(px, py);

                if (inkFlash !== null) {
                    if (carved) {
                        putScaled(data, off, pal.cutLino, 0.9 + 0.2 * n, 255);
                    } else {
                        putScaled(data, off, inkFlash, 0.85 + 0.15 * n, 255);
                    }
                    continue;
                }

                if (guide !== null) {
                    const g = guide[p];
                    if (g === GUIDE_EDGE) {
                        if (!carved) {
                            putScaled(data, off, pal.guide, 1, 255);
                            continue;
                        }
                    } else if (g === GUIDE_OUTSIDE) {
                        if (!carved) {
                            putScaled(data, off, pal.guide, 1, 255);
                        } else {
                            putMix(data, off, pal.cutLino, pal.guide, 0.5, 255);
                        }
                        continue;
                    } else if (g === 0 && !carved && state.isTarget(i, j)) {
                        const t = (px + py) % 4 === 0 ? 0.45 : 0.18;
                        putMix(data, off, pal.lino, pal.guide, t, 255);
                        continue;
                    }
                }

                if (carved) {
                    putScaled(data, off, pal.cutLino, 0.9 + 0.2 * n, 255);
                } else {
                    putScaled(data, off, pal.lino, 0.95 + 0.1 * n, 255);
                }
            }
        }
        this.blockProvider.setPixels(0, 0, GRID_W, GRID_H, data);
    }

    renderBlockStray(mask: Uint8Array): void {
        if (!hasCells(mask, "renderBlockStray mask")) {
            return;
        }
        this.writeStray(mask, this.blockStrayData);
        this.blockStrayProvider.setPixels(0, 0, GRID_W, GRID_H, this.blockStrayData);
    }

    renderPrint(classes: Uint8Array): void {
        if (!hasCells(classes, "renderPrint classes")) {
            return;
        }
        this.writeClasses(classes, this.printData, true);
        this.printProvider.setPixels(0, 0, GRID_W, GRID_H, this.printData);
    }

    renderPrintStray(mask: Uint8Array): void {
        if (!hasCells(mask, "renderPrintStray mask")) {
            return;
        }
        this.writeStray(mask, this.printStrayData);
        this.printStrayProvider.setPixels(0, 0, GRID_W, GRID_H, this.printStrayData);
    }

    // Clean ideal picture: same class colouring as the print, no speckle.
    renderGhost(art: Uint8Array): void {
        if (!hasCells(art, "renderGhost art")) {
            return;
        }
        this.writeClasses(art, this.ghostData, false);
        this.ghostProvider.setPixels(0, 0, GRID_W, GRID_H, this.ghostData);
    }

    // One flat quad in the XZ plane, normal +Y, uv spanning the 20 x 15 cm surface.
    // Cached: every sheet shares the same quad.
    static buildSheetQuad(): RenderMesh {
        if (LastCutTextures.sheetQuadMesh !== null) {
            return LastCutTextures.sheetQuadMesh;
        }
        const hw = SURFACE_HALF_W_CM;
        const hd = SURFACE_HALF_D_CM;
        const corners: number[][] = [
            [-hw, -hd],
            [hw, -hd],
            [hw, hd],
            [-hw, hd],
        ];
        const verts: number[] = [];
        for (let k = 0; k < corners.length; k++) {
            const x = corners[k][0];
            const z = corners[k][1];
            const u = (x + hw) / (2 * hw);
            const v = (z + hd) / (2 * hd);
            verts.push(x, 0, z, 0, 1, 0, u, v);
        }
        const builder = newSheetBuilder();
        builder.appendVerticesInterleaved(verts);
        builder.appendIndices([0, 3, 2, 0, 2, 1]);
        builder.updateMesh();
        const mesh = builder.getMesh();
        LastCutTextures.sheetQuadMesh = mesh;
        return mesh;
    }

    // Flat annulus in the XZ plane at y = 0, normal +Y. Not cached (radius varies).
    static buildRing(radiusCm: number, widthCm: number): RenderMesh {
        const outer = radiusCm;
        const inner = Math.max(0.01, radiusCm - widthCm);
        const verts: number[] = [];
        for (let k = 0; k <= RING_SEGMENTS; k++) {
            const u = k / RING_SEGMENTS;
            const a = u * Math.PI * 2;
            const c = Math.cos(a);
            const s = Math.sin(a);
            // Vertex 2k: inner, vertex 2k + 1: outer.
            verts.push(inner * c, 0, inner * s, 0, 1, 0, u, 0);
            verts.push(outer * c, 0, outer * s, 0, 1, 0, u, 1);
        }
        const indices: number[] = [];
        for (let k = 0; k < RING_SEGMENTS; k++) {
            const i0 = 2 * k;
            const o0 = 2 * k + 1;
            const i1 = 2 * k + 2;
            const o1 = 2 * k + 3;
            indices.push(i0, o1, o0, i0, i1, o1);
        }
        const builder = newSheetBuilder();
        builder.appendVerticesInterleaved(verts);
        builder.appendIndices(indices);
        builder.updateMesh();
        return builder.getMesh();
    }

    // Shared class colouring for print and ghost.
    private writeClasses(classes: Uint8Array, data: Uint8Array, speckle: boolean): void {
        const pal = this.palette;
        const noise = this.noiseInk;
        const speck = this.noiseSpeckle;
        for (let py = 0; py < GRID_H; py++) {
            for (let px = 0; px < GRID_W; px++) {
                const p = py * GRID_W + px;
                const off = printTexelOffset(px, py);
                const cls = classes[p];
                const n = noise[p];
                let ink: vec3 | null = null;
                if (cls === ArtClass.Orange) {
                    ink = pal.orange;
                } else if (cls === ArtClass.Violet) {
                    ink = pal.violet;
                }
                if (ink === null) {
                    putScaled(data, off, pal.paper, 0.95 + 0.1 * n, 255);
                } else if (speckle && speck[p] > 0.93) {
                    putMix(data, off, ink, pal.paper, 0.45, 255);
                } else {
                    putScaled(data, off, ink, 0.88 + 0.12 * n, 255);
                }
            }
        }
    }

    // Dilates the 0/1 mask by LastCutDefaults.strayDilateCells with a disc
    // (dx*dx + dy*dy <= r*r + 1, which is 5 at r = 2), visiting only neighbours of set pixels.
    private writeStray(mask: Uint8Array, data: Uint8Array): void {
        const level = this.strayLevel;
        level.fill(0);
        const r = Math.max(0, Math.floor(LastCutDefaults.strayDilateCells));
        const limit = r * r + 1;

        for (let py = 0; py < GRID_H; py++) {
            for (let px = 0; px < GRID_W; px++) {
                const p = py * GRID_W + px;
                if (mask[p] === 0) {
                    continue;
                }
                level[p] = 2;
                for (let dy = -r; dy <= r; dy++) {
                    const ny = py + dy;
                    if (ny < 0 || ny >= GRID_H) {
                        continue;
                    }
                    for (let dx = -r; dx <= r; dx++) {
                        if (dx * dx + dy * dy > limit) {
                            continue;
                        }
                        const nx = px + dx;
                        if (nx < 0 || nx >= GRID_W) {
                            continue;
                        }
                        const q = ny * GRID_W + nx;
                        if (level[q] === 0) {
                            level[q] = 1;
                        }
                    }
                }
            }
        }

        const stray = this.palette.stray;
        const sr = toByte(stray.x);
        const sg = toByte(stray.y);
        const sb = toByte(stray.z);
        for (let py = 0; py < GRID_H; py++) {
            for (let px = 0; px < GRID_W; px++) {
                const lv = level[py * GRID_W + px];
                const off = printTexelOffset(px, py);
                if (lv === 0) {
                    data[off] = 0;
                    data[off + 1] = 0;
                    data[off + 2] = 0;
                    data[off + 3] = 0;
                } else {
                    data[off] = sr;
                    data[off + 1] = sg;
                    data[off + 2] = sb;
                    data[off + 3] = lv === 2 ? STRAY_CORE_ALPHA : STRAY_RING_ALPHA;
                }
            }
        }
    }
}
