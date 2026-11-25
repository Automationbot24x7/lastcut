// LastCutMeshes: plain module (not a component).
// Owns: every runtime-built mesh: flat layer quads, the bevelled lino block body, the cursor
// ring, the progress ring and swatch discs, the V-gouge, the lino shaving curls, and the
// proof sheet grid (whose vertices LastCutPrintSheet moves each frame).
// Coloured parts sample the 8 x 1 palette texture from LastCutTextures (u = slot centre).
// Every triangle is wound counter-clockwise seen from its outward normal (checked in code).
// @inputs: none.
// Must not: hold scene state, timers or textures.

import { PaletteSlot, PALETTE_SLOTS } from "./LastCutTextures";

type V3 = [number, number, number];

const LAYOUT = [
    { name: "position", components: 3 },
    { name: "normal", components: 3, normalized: true },
    { name: "texture0", components: 2 },
];

class Builder {
    readonly v: number[] = [];
    readonly i: number[] = [];
    private count = 0;

    vertex(p: V3, n: V3, u: number, w: number): number {
        this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], u, w);
        return this.count++;
    }

    /** Quad p0..p3 around its edge; flips the order if it does not face `out`. */
    quad(p: V3[], out: V3, uv: number[][]): void {
        const a = sub(p[1], p[0]);
        const b = sub(p[2], p[0]);
        const n = cross(a, b);
        let order = [0, 1, 2, 3];
        if (dot(n, out) < 0) order = [0, 3, 2, 1];
        const nn = normalize(out);
        const base = this.count;
        for (let k = 0; k < 4; k++) {
            const o = order[k];
            this.vertex(p[o], nn, uv[o][0], uv[o][1]);
        }
        this.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }

    build(): RenderMesh {
        const mb = new MeshBuilder(LAYOUT);
        mb.topology = MeshTopology.Triangles;
        mb.indexType = MeshIndexType.UInt16;
        mb.appendVerticesInterleaved(this.v);
        mb.appendIndices(this.i);
        mb.updateMesh();
        return mb.getMesh();
    }
}

function sub(a: V3, b: V3): V3 {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function cross(a: V3, b: V3): V3 {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function dot(a: V3, b: V3): number {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function normalize(a: V3): V3 {
    const l = Math.sqrt(dot(a, a)) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
}

function slotU(slot: number): number {
    return (slot + 0.5) / PALETTE_SLOTS;
}

function flatUV(slot: number): number[][] {
    const u = slotU(slot);
    return [[u, 0.5], [u, 0.5], [u, 0.5], [u, 0.5]];
}

/**
 * Flat quad in the XZ plane at height y, normal +y. UV: u from left (-x) to right,
 * v = 1 at the far edge (-z) and 0 at the near edge, so a picture's top lies away from the user.
 */
export function buildQuadXZ(halfW: number, halfD: number, y: number): RenderMesh {
    const b = new Builder();
    b.quad(
        [[-halfW, y, -halfD], [-halfW, y, halfD], [halfW, y, halfD], [halfW, y, -halfD]],
        [0, 1, 0],
        [[0, 1], [0, 0], [1, 0], [1, 1]]
    );
    return b.build();
}

/** Flat annulus in the XZ plane, normal +y (hover cursor). */
export function buildRingXZ(radius: number, width: number, segments: number = 48): RenderMesh {
    const b = new Builder();
    const inner = Math.max(0.01, radius - width);
    for (let k = 0; k < segments; k++) {
        const a0 = (k / segments) * Math.PI * 2;
        const a1 = ((k + 1) / segments) * Math.PI * 2;
        b.quad(
            [
                [inner * Math.cos(a0), 0, inner * Math.sin(a0)],
                [radius * Math.cos(a0), 0, radius * Math.sin(a0)],
                [radius * Math.cos(a1), 0, radius * Math.sin(a1)],
                [inner * Math.cos(a1), 0, inner * Math.sin(a1)],
            ],
            [0, 1, 0],
            [[0.5, 0.5], [0.5, 0.5], [0.5, 0.5], [0.5, 0.5]]
        );
    }
    return b.build();
}

/**
 * Arc of an annulus in the XY plane facing +z, starting at 12 o'clock and running clockwise
 * (as seen from +z) for `fraction` of a turn. fraction <= 0 gives an empty-looking sliver.
 */
export function buildArcXY(rInner: number, rOuter: number, fraction: number, segments: number = 64): RenderMesh {
    const b = new Builder();
    const f = Math.max(0.002, Math.min(1, fraction));
    const n = Math.max(2, Math.ceil(segments * f));
    for (let k = 0; k < n; k++) {
        const a0 = Math.PI / 2 - (k / n) * f * Math.PI * 2;
        const a1 = Math.PI / 2 - ((k + 1) / n) * f * Math.PI * 2;
        b.quad(
            [
                [rInner * Math.cos(a0), rInner * Math.sin(a0), 0],
                [rOuter * Math.cos(a0), rOuter * Math.sin(a0), 0],
                [rOuter * Math.cos(a1), rOuter * Math.sin(a1), 0],
                [rInner * Math.cos(a1), rInner * Math.sin(a1), 0],
            ],
            [0, 0, 1],
            [[0.5, 0.5], [0.5, 0.5], [0.5, 0.5], [0.5, 0.5]]
        );
    }
    return b.build();
}

/** Filled disc in the XY plane facing +z (colour swatch). */
export function buildDiscXY(radius: number, segments: number = 40): RenderMesh {
    const b = new Builder();
    for (let k = 0; k < segments; k++) {
        const a0 = (k / segments) * Math.PI * 2;
        const a1 = ((k + 1) / segments) * Math.PI * 2;
        b.quad(
            [
                [0, 0, 0],
                [radius * Math.cos(a0), radius * Math.sin(a0), 0],
                [radius * Math.cos(a1), radius * Math.sin(a1), 0],
                [0, 0, 0],
            ],
            [0, 0, 1],
            [[0.5, 0.5], [0.5, 0.5], [0.5, 0.5], [0.5, 0.5]]
        );
    }
    return b.build();
}

/**
 * Lino block body below the carving area: a bevelled rim from the carving area edge
 * (y = 0) down to the block outline, then straight sides to the base. The flat top
 * (the carving area itself) is a separate textured quad.
 */
export function buildBlockBody(innerHW: number, innerHD: number, outerHW: number, outerHD: number, bevelDrop: number, thick: number): RenderMesh {
    const b = new Builder();
    const yb = -bevelDrop;
    const y0 = -thick;
    // Bevel: four trapezoids.
    b.quad([[-innerHW, 0, -innerHD], [innerHW, 0, -innerHD], [outerHW, yb, -outerHD], [-outerHW, yb, -outerHD]], [0, 1, -1], flatUV(PaletteSlot.bevel));
    b.quad([[-innerHW, 0, innerHD], [innerHW, 0, innerHD], [outerHW, yb, outerHD], [-outerHW, yb, outerHD]], [0, 1, 1], flatUV(PaletteSlot.bevel));
    b.quad([[-innerHW, 0, -innerHD], [-innerHW, 0, innerHD], [-outerHW, yb, outerHD], [-outerHW, yb, -outerHD]], [-1, 1, 0], flatUV(PaletteSlot.bevel));
    b.quad([[innerHW, 0, -innerHD], [innerHW, 0, innerHD], [outerHW, yb, outerHD], [outerHW, yb, -outerHD]], [1, 1, 0], flatUV(PaletteSlot.bevel));
    // Sides.
    b.quad([[-outerHW, yb, outerHD], [outerHW, yb, outerHD], [outerHW, y0, outerHD], [-outerHW, y0, outerHD]], [0, 0, 1], flatUV(PaletteSlot.side));
    b.quad([[-outerHW, yb, -outerHD], [outerHW, yb, -outerHD], [outerHW, y0, -outerHD], [-outerHW, y0, -outerHD]], [0, 0, -1], flatUV(PaletteSlot.sideDark));
    b.quad([[-outerHW, yb, -outerHD], [-outerHW, yb, outerHD], [-outerHW, y0, outerHD], [-outerHW, y0, -outerHD]], [-1, 0, 0], flatUV(PaletteSlot.side));
    b.quad([[outerHW, yb, -outerHD], [outerHW, yb, outerHD], [outerHW, y0, outerHD], [outerHW, y0, -outerHD]], [1, 0, 0], flatUV(PaletteSlot.sideDark));
    return b.build();
}

/** Thin outline rectangle in the XZ plane (rim highlight). */
export function buildFrameXZ(halfW: number, halfD: number, width: number, y: number): RenderMesh {
    const b = new Builder();
    const o = [halfW, halfD];
    const i = [halfW - width, halfD - width];
    const uv = [[0.5, 0.5], [0.5, 0.5], [0.5, 0.5], [0.5, 0.5]];
    b.quad([[-o[0], y, -o[1]], [o[0], y, -o[1]], [i[0], y, -i[1]], [-i[0], y, -i[1]]], [0, 1, 0], uv);
    b.quad([[-o[0], y, o[1]], [o[0], y, o[1]], [i[0], y, i[1]], [-i[0], y, i[1]]], [0, 1, 0], uv);
    b.quad([[-o[0], y, -o[1]], [-i[0], y, -i[1]], [-i[0], y, i[1]], [-o[0], y, o[1]]], [0, 1, 0], uv);
    b.quad([[o[0], y, -o[1]], [i[0], y, -i[1]], [i[0], y, i[1]], [o[0], y, o[1]]], [0, 1, 0], uv);
    return b.build();
}

// Lathe around +Y. profile: [y, radius] from the bottom up; slots: palette slot per segment.
function lathe(b: Builder, profile: number[][], slots: number[], segments: number, squashX: number = 1): void {
    for (let s = 0; s < profile.length - 1; s++) {
        const [ya, ra] = profile[s];
        const [yb, rb] = profile[s + 1];
        const uv = flatUV(slots[s]);
        for (let k = 0; k < segments; k++) {
            const a0 = (k / segments) * Math.PI * 2;
            const a1 = ((k + 1) / segments) * Math.PI * 2;
            const am = (a0 + a1) / 2;
            const p: V3[] = [
                [ra * Math.cos(a0) * squashX, ya, ra * Math.sin(a0)],
                [ra * Math.cos(a1) * squashX, ya, ra * Math.sin(a1)],
                [rb * Math.cos(a1) * squashX, yb, rb * Math.sin(a1)],
                [rb * Math.cos(a0) * squashX, yb, rb * Math.sin(a0)],
            ];
            const slope = (ra - rb) / Math.max(1e-4, Math.abs(yb - ya) + Math.abs(ra - rb));
            const out: V3 = [Math.cos(am), slope, Math.sin(am)];
            b.quad(p, out, uv);
        }
    }
}

/**
 * Small V-gouge: steel tip at the origin, shaft and brass ferrule, a beech mushroom
 * handle, all along +Y (about 9.6 cm). The carving script tilts it along the stroke.
 */
export function buildGouge(): RenderMesh {
    const b = new Builder();
    const steel = PaletteSlot.steel;
    lathe(
        b,
        [
            [0.0, 0.02],
            [0.35, 0.13],
            [3.4, 0.13],
            [3.45, 0.36],
            [4.1, 0.36],
            [4.15, 0.42],
            [5.2, 0.55],
            [6.8, 0.68],
            [8.2, 0.86],
            [8.9, 0.92],
            [9.3, 0.8],
            [9.6, 0.0],
        ],
        [steel, steel, PaletteSlot.brass, PaletteSlot.brass, PaletteSlot.woodDark, PaletteSlot.wood, PaletteSlot.wood, PaletteSlot.wood, PaletteSlot.wood, PaletteSlot.woodDark, PaletteSlot.woodDark],
        14,
        1.0
    );
    return b.build();
}

/**
 * A curled lino shaving: a thin strip that leaves the blade straight, then rolls into a
 * tightening corkscrew. `variant` picks one of many shapes (turns, curl radius, width, how
 * far the curl drifts sideways), so no two shavings look alike. About 0.5 to 0.9 cm long.
 */
export function buildShaving(variant: number): RenderMesh {
    let seed = (Math.imul(variant + 1, 0x9e3779b1) >>> 0) || 1;
    const rnd = (): number => {
        seed ^= seed << 13;
        seed ^= seed >>> 17;
        seed ^= seed << 5;
        return ((seed >>> 0) % 10000) / 10000;
    };
    const turns = 1.1 + rnd() * 1.4;
    const r0 = 0.3 + rnd() * 0.14;
    const r1 = 0.07 + rnd() * 0.07;
    const w0 = 0.15 + rnd() * 0.08;
    const w1 = 0.05 + rnd() * 0.05;
    const drift = 0.06 + rnd() * 0.26; // sideways drift per turn (corkscrew)
    const lead = rnd() * 0.3; // straight part still lying along the cut
    const b = new Builder();
    const steps = Math.ceil(18 + turns * 16);
    let prevA: V3 | null = null;
    let prevB: V3 | null = null;
    for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const ang = t * turns * Math.PI * 2;
        const rad = r0 + (r1 - r0) * Math.pow(t, 0.8);
        const leadIn = lead * (1 - t);
        const cx = rad * Math.sin(ang) - leadIn;
        const cy = r0 - rad * Math.cos(ang);
        const cz = drift * (ang / (Math.PI * 2));
        const half = (w0 + (w1 - w0) * t) / 2;
        const p: V3 = [cx, cy, cz - half];
        const q: V3 = [cx, cy, cz + half];
        if (prevA !== null && prevB !== null) {
            const out: V3 = [Math.sin(ang), -Math.cos(ang), 0];
            b.quad([prevA, p, q, prevB], out, flatUV(PaletteSlot.bevel));
            b.quad([prevA, prevB, q, p], [-out[0], -out[1], 0], flatUV(PaletteSlot.shavingUnder));
        }
        prevA = p;
        prevB = q;
    }
    return b.build();
}

/**
 * The proof sheet: an (nx + 1) x (nz + 1) vertex grid that LastCutPrintSheet moves each
 * frame. Vertex (a, c) has index c * (nx + 1) + a; a runs left to right across the sheet,
 * c from the hinge (the bottom of the print) to the free edge (the top of the print).
 * UV: u = a / nx, v = c / nz, so the print reads upright once the sheet stands behind the
 * block. Front faces are the printed side (the side that lay on the inked block); the
 * materials' cull modes pick which side each draws.
 */
export class SheetGrid {
    readonly nx: number;
    readonly nz: number;
    private readonly mb: MeshBuilder;
    readonly mesh: RenderMesh;
    private readonly vert: number[] = [0, 0, 0, 0, 1, 0, 0, 0];

    constructor(nx: number, nz: number) {
        this.nx = nx;
        this.nz = nz;
        this.mb = new MeshBuilder(LAYOUT);
        this.mb.topology = MeshTopology.Triangles;
        this.mb.indexType = MeshIndexType.UInt16;
        const v: number[] = [];
        for (let c = 0; c <= nz; c++) {
            for (let a = 0; a <= nx; a++) {
                v.push(0, 0, 0, 0, -1, 0, a / nx, c / nz);
            }
        }
        // With the sheet lying face down on the block (x right, c toward the user) these
        // triangles face down, onto the ink: the printed side is the front face.
        const idx: number[] = [];
        const row = nx + 1;
        for (let c = 0; c < nz; c++) {
            for (let a = 0; a < nx; a++) {
                const i0 = c * row + a;
                const i1 = i0 + 1;
                const i2 = i0 + row;
                const i3 = i2 + 1;
                idx.push(i0, i1, i2, i1, i3, i2);
            }
        }
        this.mb.appendVerticesInterleaved(v);
        this.mb.appendIndices(idx);
        this.mb.updateMesh();
        this.mesh = this.mb.getMesh();
    }

    setVertex(a: number, c: number, x: number, y: number, z: number, nx: number, ny: number, nz: number): void {
        const v = this.vert;
        v[0] = x;
        v[1] = y;
        v[2] = z;
        v[3] = nx;
        v[4] = ny;
        v[5] = nz;
        v[6] = a / this.nx;
        v[7] = c / this.nz;
        this.mb.setVertexInterleaved(c * (this.nx + 1) + a, v);
    }

    commit(): void {
        this.mb.updateMesh();
    }
}
