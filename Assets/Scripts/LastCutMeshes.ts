// LastCutMeshes: plain module (not a component).
// Owns: every runtime-built mesh: flat layer quads, the bevelled lino block body, the cursor
// ring, the progress ring and swatch discs, the V-gouge (smooth shaded), the lino shaving
// curls, the proof stand bars, the corner ticks, and the proof sheet grid (whose vertices
// LastCutPrintSheet moves each frame).
// Coloured parts sample the 12 x 1 palette texture from LastCutTextures (u = slot centre).
// Every triangle is wound counter-clockwise seen from its outward normal (checked in code).
// @inputs: none.
// Must not: hold scene state, timers or textures.

import { PaletteSlot, PALETTE_SLOTS } from "./LastCutTextures";

export type V3 = [number, number, number];

const LAYOUT = [
    { name: "position", components: 3 },
    { name: "normal", components: 3, normalized: true },
    { name: "texture0", components: 2 },
];

class Builder {
    readonly v: number[] = [];
    readonly i: number[] = [];
    private count = 0;

    vertexCount(): number {
        return this.count;
    }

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

// Smooth lathe around +Y. profile: [y, radius] from the bottom up; slots: palette slot per
// segment. Each profile point gets one shared ring of vertices with per-vertex normals, so the
// surface shades smoothly around and along it (no facets). A kink sharper than creaseDeg (the
// step up to the ferrule) keeps a hard edge.
function latheSmooth(b: Builder, profile: number[][], slots: number[], segments: number, creaseDeg: number = 35): void {
    const n = profile.length;
    // Outward normal of each segment in the (radial, y) plane.
    const segN: number[][] = [];
    for (let s = 0; s < n - 1; s++) {
        const dy = profile[s + 1][0] - profile[s][0];
        const dr = profile[s + 1][1] - profile[s][1];
        const l = Math.hypot(dy, dr) || 1;
        segN.push([dy / l, -dr / l]);
    }
    const cosCrease = Math.cos((creaseDeg * Math.PI) / 180);
    const endNormal = (s: number, other: number): number[] => {
        const a = segN[s];
        if (other < 0 || other >= n - 1) return a;
        const o = segN[other];
        if (a[0] * o[0] + a[1] * o[1] < cosCrease) return a;
        const m = [a[0] + o[0], a[1] + o[1]];
        const l = Math.hypot(m[0], m[1]) || 1;
        return [m[0] / l, m[1] / l];
    };
    for (let s = 0; s < n - 1; s++) {
        const u = slotU(slots[s]);
        const ends: [number[], number[]][] = [
            [profile[s], endNormal(s, s - 1)],
            [profile[s + 1], endNormal(s, s + 1)],
        ];
        const base = b.vertexCount();
        for (const [pt, nn] of ends) {
            for (let k = 0; k <= segments; k++) {
                const a = (k / segments) * Math.PI * 2;
                const c = Math.cos(a);
                const si = Math.sin(a);
                b.vertex([pt[1] * c, pt[0], pt[1] * si], [nn[0] * c, nn[1], nn[0] * si], u, 0.5);
            }
        }
        const row = segments + 1;
        for (let k = 0; k < segments; k++) {
            const A = base + k;
            const B = base + k + 1;
            const C = base + row + k + 1;
            const D = base + row + k;
            // Counter-clockwise seen from outside.
            b.i.push(A, D, C, A, C, B);
        }
    }
}

/**
 * Small V-gouge: steel tip at the origin, shaft and brass ferrule, a warm beech mushroom
 * handle, all along +Y (about 9.6 cm), smooth shaded. The carving script tilts it along the
 * stroke.
 */
export function buildGouge(): RenderMesh {
    const b = new Builder();
    const steel = PaletteSlot.steel;
    const brass = PaletteSlot.brass;
    const wood = PaletteSlot.wood;
    const profile = [
        [0.0, 0.02], [0.35, 0.13], [3.4, 0.13],
        [3.45, 0.36], [4.1, 0.36],
        [4.16, 0.41], [4.6, 0.455], [5.1, 0.5], [5.7, 0.56], [6.4, 0.63], [7.1, 0.71], [7.7, 0.78],
        [8.15, 0.85], [8.5, 0.895], [8.8, 0.915], [9.05, 0.895], [9.25, 0.83], [9.4, 0.71],
        [9.51, 0.53], [9.57, 0.3], [9.6, 0.0],
    ];
    const slots: number[] = [steel, steel, brass, brass];
    while (slots.length < profile.length - 1) slots.push(wood);
    slots[slots.length - 1] = PaletteSlot.woodDark;
    latheSmooth(b, profile, slots, 32);
    return b.build();
}

/**
 * A lino shaving: a wide, thin strip that leaves the blade lying flat along the cut, then
 * rolls into a low, flattened curl (under one and a half turns), like a real lino curl rather
 * than a spring. Its top is the lino surface, its inside the pale fresh-cut lino. `variant`
 * picks one of many shapes, so no two look alike. About 0.5 to 0.8 cm long, 0.2 cm high.
 */
export function buildShaving(variant: number): RenderMesh {
    let seed = (Math.imul(variant + 1, 0x9e3779b1) >>> 0) || 1;
    const rnd = (): number => {
        seed ^= seed << 13;
        seed ^= seed >>> 17;
        seed ^= seed << 5;
        return ((seed >>> 0) % 10000) / 10000;
    };
    const turns = 0.7 + rnd() * 0.65;
    const r0 = 0.17 + rnd() * 0.07;
    const r1 = 0.07 + rnd() * 0.04;
    const w0 = 0.24 + rnd() * 0.1;
    const w1 = 0.13 + rnd() * 0.06;
    const drift = 0.01 + rnd() * 0.04; // barely any sideways drift: a curl, not a corkscrew
    const lead = 0.12 + rnd() * 0.28; // flat tail still lying along the cut
    const flat = 0.5 + rnd() * 0.15; // squashes the curl's height
    const b = new Builder();
    const steps = Math.ceil(16 + turns * 18);
    let prevA: V3 | null = null;
    let prevB: V3 | null = null;
    for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const ang = t * turns * Math.PI * 2;
        const rad = r0 + (r1 - r0) * Math.pow(t, 0.8);
        const leadIn = lead * (1 - t) * (1 - t);
        const cx = rad * Math.sin(ang) - leadIn;
        const cy = (r0 - rad * Math.cos(ang)) * flat;
        const cz = drift * (ang / (Math.PI * 2));
        const half = (w0 + (w1 - w0) * t) / 2;
        const p: V3 = [cx, cy, cz - half];
        const q: V3 = [cx, cy, cz + half];
        if (prevA !== null && prevB !== null) {
            const out: V3 = [Math.sin(ang) * flat, -Math.cos(ang), 0];
            b.quad([prevA, p, q, prevB], out, flatUV(PaletteSlot.bevel));
            b.quad([prevA, prevB, q, p], [-out[0], -out[1], 0], flatUV(PaletteSlot.shavingUnder));
        }
        prevA = p;
        prevB = q;
    }
    return b.build();
}

/**
 * Square bars between point pairs, in one mesh (the proof stand). Each face takes a palette
 * slot by how much it faces the room light: lit, side or shade, so the unlit stand still reads
 * as solid wood.
 */
export function buildBars(bars: { a: V3; b: V3; thick: number }[], lit: number, side: number, shade: number): RenderMesh {
    const b = new Builder();
    const light = normalize([0.3, 1.0, 0.45]);
    const pick = (nrm: V3): number => {
        const d = dot(nrm, light);
        return d > 0.45 ? lit : d > -0.15 ? side : shade;
    };
    for (const bar of bars) {
        const axis = normalize(sub(bar.b, bar.a));
        const ref: V3 = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        const e1 = normalize(cross(axis, ref));
        const e2 = normalize(cross(axis, e1));
        const h = bar.thick / 2;
        const corner = (p: V3, s1: number, s2: number): V3 => [
            p[0] + (e1[0] * s1 + e2[0] * s2) * h,
            p[1] + (e1[1] * s1 + e2[1] * s2) * h,
            p[2] + (e1[2] * s1 + e2[2] * s2) * h,
        ];
        // Four long faces: +e1, -e1, +e2, -e2.
        const faces: [number[], V3][] = [
            [[1, -1, 1, 1], e1],
            [[-1, -1, -1, 1], [-e1[0], -e1[1], -e1[2]]],
            [[-1, 1, 1, 1], e2],
            [[-1, -1, 1, -1], [-e2[0], -e2[1], -e2[2]]],
        ];
        for (const [t, nrm] of faces) {
            const p0 = corner(bar.a, t[0], t[1]);
            const p1 = corner(bar.a, t[2], t[3]);
            const p2 = corner(bar.b, t[2], t[3]);
            const p3 = corner(bar.b, t[0], t[1]);
            b.quad([p0, p1, p2, p3], nrm, flatUV(pick(nrm)));
        }
        // End caps.
        const caps: [V3, number][] = [[bar.a, -1], [bar.b, 1]];
        for (const [p, sgn] of caps) {
            const nrm: V3 = [axis[0] * sgn, axis[1] * sgn, axis[2] * sgn];
            b.quad([corner(p, -1, -1), corner(p, 1, -1), corner(p, 1, 1), corner(p, -1, 1)], nrm, flatUV(pick(nrm)));
        }
    }
    return b.build();
}

/**
 * Thin L-shaped corner ticks at the four corners of a rectangle: centre, its two in-plane
 * unit axes, half sizes along each, the plane normal, arm length and line width. Each L sits
 * on the corner and points inward along both edges.
 */
export function buildCornerTicks(centre: V3, ax: V3, az: V3, normal: V3, halfA: number, halfB: number, arm: number, width: number, slot: number): RenderMesh {
    const b = new Builder();
    const uv = flatUV(slot);
    const at = (p: V3, dx: number, dz: number): V3 => [
        p[0] + ax[0] * dx + az[0] * dz,
        p[1] + ax[1] * dx + az[1] * dz,
        p[2] + ax[2] * dx + az[2] * dz,
    ];
    for (const sa of [-1, 1]) {
        for (const sb of [-1, 1]) {
            const c = at(centre, sa * halfA, sb * halfB);
            b.quad([c, at(c, -sa * arm, 0), at(c, -sa * arm, -sb * width), at(c, 0, -sb * width)], normal, uv);
            b.quad([at(c, 0, -sb * width), at(c, -sa * width, -sb * width), at(c, -sa * width, -sb * arm), at(c, 0, -sb * arm)], normal, uv);
        }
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
