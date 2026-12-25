"""Shapes the neuron as one smooth surface and writes it to public/neuron.bin.

The shape is an illustration: branches are grown from a fixed random seed, blended
into the cell body with a smooth union, and turned into triangles with marching cubes.
Layout of neuron.bin (little endian): positions int16 x3, phase int16, normals int8 x4,
indices uint32 x3; sizes and scale are in public/neuron.json. The fourth normal byte is the
thickness of the branch at that point, in steps of 0.02.

    python scripts/make_neuron.py          the neuron
    python scripts/make_neuron.py second   its neighbour, whose dendrites reach the axon's ends
"""
import json, sys
import numpy as np
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

SECOND = "second" in sys.argv; NAME = "neuron2" if SECOND else "neuron"
rng = np.random.default_rng(23 if SECOND else 11)
VOX = 0.08 if SECOND else 0.085
SOMA_R = 2.2
branches = []  # dict(points, radii, phase, blend)

def unit(v): return v / np.linalg.norm(v)

def grow(start, direction, length, r0, r1, phase0, sign, wander=0.16, pull=None, step=0.3, flare=0.0):
    n = max(3, int(length / step)); p = np.array(start, float); d = unit(np.array(direction, float))
    drift = rng.normal(size=3); P = [p.copy()]
    for _ in range(n):
        drift = 0.86 * drift + 0.5 * rng.normal(size=3)
        d = unit(d + wander * 0.34 * drift + (0.06 * pull if pull is not None else 0))
        p = p + d * step; P.append(p.copy())
    t = np.linspace(0, 1, n + 1)
    R = r1 + (r0 - r1) * (1 - t) ** 1.15 + flare * np.exp(-t * length / 0.75)
    ph = phase0 + sign * np.arange(n + 1) * step
    return np.array(P), R, ph, d

def dendrite(start, d, length, r, phase, depth, blend, flare=0.0):
    out = unit(np.array([d[0], d[1], d[2] * 0.5]))
    P, R, ph, dend = grow(start, d, length, r, max(r * 0.66, .115), phase, -1, pull=out, flare=flare)
    branches.append(dict(P=P, R=R, ph=ph, blend=blend))
    if depth == 0:
        return
    side = unit(np.cross(dend, unit(rng.normal(size=3) * [0.35, 0.35, 1.0])))
    for s in (1, -1):
        a = rng.uniform(0.34, 0.62)
        nd = unit(dend * np.cos(a) + side * s * np.sin(a)); nd[2] *= 0.8
        dendrite(P[-1], unit(nd), length * rng.uniform(0.72, 1.0), R[-1] * rng.uniform(0.76, 0.92), ph[-1], depth - 1, R[-1] * 1.0)

if SECOND:
    AT = np.array([39.6, 5.6, -4.2]); PH0 = 47.0; tips2 = []  # place of its cell body; the signal's distance there
    first = json.load(open("public/neuron.json")); raw = np.fromfile("public/neuron.bin", "<i2", first["vertices"] * 6).reshape(-1, 6)[:, :3] * first["scale"]
    stems, bulbs = [(128, .35), (84, -.45), (38, .4), (-28, .5), (-82, -.3)], []
    for ang, z in stems:
        a = np.radians(ang + rng.uniform(-4, 4)); d = unit(np.array([np.cos(a), np.sin(a), z])); dendrite(d * SOMA_R * 0.72, d, rng.uniform(2.8, 3.5), rng.uniform(.42, .5), 0, 2, 1.15, flare=0.62)
    def bend(p0, p1, p2, r0, r1, ph, blend, tip=0.0, flare=0.0):
        n = max(8, int(np.linalg.norm(p2 - p0) / .25)); t = np.linspace(0, 1, n + 1)[:, None]; P = (1 - t) ** 2 * p0 + 2 * t * (1 - t) * p1 + t ** 2 * p2
        P = P + np.sin(np.pi * t) * .16 * np.sin(t * 9 + rng.uniform(0, 6, 3)); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
        R = r1 + (r0 - r1) * (1 - t[:, 0]) + tip * np.exp(-((s[-1] - s) / .26) ** 2) + flare * np.exp(-s / .75); branches.append(dict(P=P, R=R, ph=ph - s, blend=blend)); return ph - s[-1]
    ends = []
    for b in first["bulbs"]:
        q = raw - b; m = np.linalg.norm(q, axis=1); out = -unit(q[(m > .95) & (m < 1.15)].mean(0)); rb = np.median(m[m < .62]); ends.append((np.array(b) + out * (rb + .13 + .2) - AT, out, rb))
    ends.sort(key=lambda e: -e[0][1])
    for grp in (ends[:3], ends[3:]):
        mid = np.mean([e[0] for e in grp], 0); hub = mid + unit(-mid) * 3.3; d = unit(hub)
        ph = bend(d * SOMA_R * .72, hub * .55 + [0, .5, .3], hub, .5, .3, 0, 1.15, flare=.6)
        for e, out, rb in grp: ph2 = bend(hub, e + out * 1.5, e, .22, .12, ph, .3, tip=.12); tips2.append((e.round(3).tolist(), round(PH0 + ph2, 2)))
    t = np.linspace(0, 1, 180); A = np.stack([1.4 + 42 * t, 1.6 * np.sin(t * 4.4), -10 * t], 1); AR = 0.27 + 0.75 * np.exp(-(A[:, 0] - 1.4) / 0.9)
    Aph = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(A, axis=0), axis=1))]); branches.append(dict(P=A, R=AR, ph=Aph, blend=1.1))
    for b in branches: b["ph"] = b["ph"] + PH0
    print("contacts", tips2, "bulb radii", [round(float(e[2]), 2) for e in ends])
else:
    stems = [(158, .15), (112, .3), (68, -.35), (-60, .4), (-104, -.2), (-146, .35), (186, -.55)]
    for ang, z in stems:
        a = np.radians(ang + rng.uniform(-4, 4)); d = unit(np.array([np.cos(a), np.sin(a), z]))
        dendrite(d * SOMA_R * 0.72, d, rng.uniform(3.1, 3.9), rng.uniform(.42, .52), 0, 3, 1.15, flare=0.62)

    # axon: a cone out of the cell body, then a long even fibre in a gentle curve
    t = np.linspace(0, 1, 130)
    A = np.stack([1.4 + 26 * t, 1.5 * np.sin(t * 5.2) - 1.0 * t, 1.1 * np.sin(t * 3.4)], 1)
    AR = 0.27 + 0.75 * np.exp(-(A[:, 0] - 1.4) / 0.9)
    Aph = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(A, axis=0), axis=1))])
    branches.append(dict(P=A, R=AR, ph=Aph, blend=1.1))
    end_d = unit(A[-1] - A[-4]); bulbs = []
    def twig(start, d, length, r, ph, depth):
        P, R, phs, dend = grow(start, d, length, r, r * .8, ph, 1, wander=.13)
        if depth == 0:
            k = np.exp(-((np.arange(len(P)) - (len(P) - 1)) * .3) ** 2 / .11)
            R = R + .30 * k; bulbs.append(P[-1].tolist())
        branches.append(dict(P=P, R=R, ph=phs, blend=.22))
        if depth:
            side = unit(np.cross(dend, unit(rng.normal(size=3) * [.4, .4, 1])))
            for s in (1, -1):
                a = rng.uniform(.35, .6)
                twig(P[-1], unit(dend * np.cos(a) + s * side * np.sin(a)), length * rng.uniform(.8, 1.05), r * .85, phs[-1], depth - 1)
    for ang in (.62, .02, -.6):
        c, s = np.cos(ang), np.sin(ang)
        twig(A[-1], unit(np.array([end_d[0] * c - end_d[1] * s, end_d[0] * s + end_d[1] * c, rng.uniform(-.35, .35)])), rng.uniform(2.0, 2.6), .2, Aph[-1], 1)


allP = np.concatenate([b["P"] for b in branches]); lo = allP.min(0) - 1.0; hi = allP.max(0) + 1.0
shape = np.ceil((hi - lo) / VOX).astype(int) + 1
print("grid", shape, "cells %.0fM" % (shape.prod() / 1e6), "branches", len(branches), "extent", np.round(hi - lo, 1))
F = np.full(shape, 1.0, np.float32)

def box(a, b):
    i0 = np.maximum(((a - lo) / VOX).astype(int), 0); i1 = np.minimum(((b - lo) / VOX).astype(int) + 2, shape)
    return i0, i1
def grid(i0, i1): return [((np.arange(i0[k], i1[k]) * VOX + lo[k]).astype(np.float32)) for k in range(3)]
def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * .25

i0, i1 = box(np.full(3, -3.6), np.full(3, 3.6)); x, y, z = np.meshgrid(*grid(i0, i1), indexing="ij")
wob = .10 * np.sin(1.7 * x + .6) * np.sin(1.9 * y + 1.1) * np.cos(1.5 * z) + .05 * np.sin(3.3 * x) * np.sin(2.9 * z + 1) * np.cos(3.1 * y)
F[i0[0]:i1[0], i0[1]:i1[1], i0[2]:i1[2]] = np.minimum(np.sqrt((x / 1.06) ** 2 + y ** 2 + (z / .96) ** 2) - SOMA_R + wob, 1.0)
for b in branches:
    P, R, k = b["P"], b["R"], b["blend"]; m = k + .25
    bi0, bi1 = box((P - R[:, None]).min(0) - m, (P + R[:, None]).max(0) + m)
    D = np.full(bi1 - bi0, 1e3, np.float32)
    for p, q, r, s in zip(P[:-1], P[1:], R[:-1], R[1:]):
        rm = max(r, s) + m
        j0, j1 = box(np.minimum(p, q) - rm, np.maximum(p, q) + rm); j0 = np.maximum(j0, bi0); j1 = np.minimum(j1, bi1)
        gx, gy, gz = grid(j0, j1); e = q - p; L = float(e @ e)
        X = gx[:, None, None] - p[0]; Y = gy[None, :, None] - p[1]; Z = gz[None, None, :] - p[2]
        u = np.clip((X * e[0] + Y * e[1] + Z * e[2]) / L, 0, 1)
        d = np.sqrt((X - u * e[0]) ** 2 + (Y - u * e[1]) ** 2 + (Z - u * e[2]) ** 2) - (r + (s - r) * u)
        sl = tuple(slice(j0[c] - bi0[c], j1[c] - bi0[c]) for c in range(3)); D[sl] = np.minimum(D[sl], d)
    sl = tuple(slice(bi0[c], bi1[c]) for c in range(3)); F[sl] = smin(F[sl], D, k)

V, T, N, _ = marching_cubes(F, 0.0, spacing=(VOX,) * 3, gradient_direction="ascent"); V = V + lo
# keep the one connected body
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
nc, lab = connected_components(coo_matrix((np.ones(len(T) * 2), (np.r_[T[:, 0], T[:, 1]], np.r_[T[:, 1], T[:, 2]])), shape=(len(V),) * 2))
main = np.bincount(lab).argmax(); keep = lab == main; new = np.cumsum(keep) - 1
T = new[T[keep[T[:, 0]]]]; V = V[keep]; N = N[keep]
# outward normals and winding
e = V + N * .05; idx = ((e - lo) / VOX).round().astype(int); v0 = ((V - lo) / VOX).round().astype(int)
if np.mean(F[tuple(idx.T)] - F[tuple(v0.T)]) < 0: N = -N
fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
if np.mean(np.sum(fn * N[T[:, 0]], 1)) < 0: T = T[:, ::-1]
# phase: distance along the branch from the cell body, negative on dendrites, positive on the axon
S = np.concatenate([b["P"] for b in branches]); ph = np.concatenate([b["ph"] for b in branches]); rad = np.concatenate([b["R"] for b in branches])
dist, near = cKDTree(S).query(V, k=4, workers=4); w = 1 / (dist + .02); phase = (ph[near] * w).sum(1) / w.sum(1); thick = (rad[near] * w).sum(1) / w.sum(1)
if not SECOND: phase = np.where(np.linalg.norm(V, axis=1) < SOMA_R * 1.05, np.where(phase < 0, np.maximum(phase, -1), phase), phase)

scale = float(np.abs(V).max() / 32000); pscale = float(np.abs(phase).max() / 32000)
rec = np.zeros(len(V), dtype=[("p", "<i2", 3), ("h", "<i2"), ("n", "i1", 4)])
rec["p"] = np.round(V / scale); rec["h"] = np.round(phase / pscale); rec["n"][:, :3] = np.round(N * 127); rec["n"][:, 3] = np.clip(np.round(thick / .02), 0, 127)
with open(f"public/{NAME}.bin", "wb") as f: f.write(rec.tobytes()); f.write(T.astype("<u4").tobytes())
json.dump(dict(vertices=len(V), triangles=len(T), scale=scale, phaseScale=pscale, somaRadius=SOMA_R,
               min=V.min(0).round(3).tolist(), max=V.max(0).round(3).tolist(), phase=[float(phase.min()), float(phase.max())],
               **(dict(at=AT.tolist(), contacts=tips2) if SECOND else {}), axon=A.round(3).tolist(), axonRadius=AR.round(3).tolist(), bulbs=np.round(bulbs, 3).tolist(),
               stems=[b["P"][:14].round(3).tolist() for b in branches if b["blend"] == 1.15],
               tips=[b["P"][-1].round(3).tolist() for b in branches if b["ph"][-1] < -9]), open(f"public/{NAME}.json", "w"))
print("components", nc, "vertices", len(V), "triangles", len(T), "bulbs", len(bulbs))
