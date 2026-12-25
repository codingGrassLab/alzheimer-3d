"""Neurons for the background, from real ones: pyramidal cells of the human hippocampus (CA1).

Shapes: NeuroMorpho.Org (CC BY 4.0), ids 147055, 147114, 147129, 147077, DeFelipe archive;
Benavides-Piccione et al. 2020, doi 10.1093/cercor/bhz122. Files in work/src/ca1.
Changes: centred on the cell body, turned so the long dendrite points up, paths simplified,
drawn as tubes. One unit is 4.5 micrometres, so that a cell body matches the neuron in front.
public/neighbours.bin holds the four surfaces one after another, laid out like neuron.bin.
"""
import json
import numpy as np
UM, SIDES, IDS = 4.5, 5, [147055, 147114, 147129, 147077]

def rdp(P, eps):
    if len(P) < 3: return [0, len(P) - 1]
    d = P[-1, :3] - P[0, :3]; L = np.linalg.norm(d); q = P[:, :3] - P[0, :3]
    h = np.linalg.norm(q - np.outer(np.clip(q @ d / (L * L + 1e-9), 0, 1), d), axis=1); k = int(h.argmax())
    if h[k] < eps: return [0, len(P) - 1]
    return rdp(P[:k + 1], eps)[:-1] + [k + i for i in rdp(P[k:], eps)]

def build(nid):
    R = np.array([[float(v) for v in l.split()[:7]] for l in open(f"work/src/ca1/{nid}.swc") if l.strip() and l[0] != "#"])
    ix = {int(r[0]): i for i, r in enumerate(R)}; par = np.array([ix.get(int(r[6]), -1) for r in R]); typ = R[:, 1].astype(int)
    X = R[:, 2:5] - R[typ == 1, 2:5].mean(0); r = R[:, 5]; a = X[typ == 4].mean(0); t = np.arctan2(a[0], a[1]); c, s = np.cos(t), np.sin(t)
    X = np.stack([X[:, 0] * c - X[:, 1] * s, X[:, 0] * s + X[:, 1] * c, X[:, 2]], 1) / UM; r = r / UM; body = r[typ == 1][0]
    kids = [[] for _ in R]
    for i, p in enumerate(par):
        if p >= 0: kids[p].append(i)
    P, N, H, T = [], [], [], []; n = 0
    def tube(Q, rad, d0):
        nonlocal n
        k = len(Q); tan = np.gradient(Q, axis=0); tan /= np.linalg.norm(tan, axis=1, keepdims=True) + 1e-9; u = np.cross(tan[0], [0, 0, 1.] if abs(tan[0, 2]) < .9 else [1., 0, 0]); d = d0 + np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]
        for i in range(k):
            u = u - tan[i] * (u @ tan[i]); u /= np.linalg.norm(u) + 1e-9; v = np.cross(tan[i], u)
            for j in range(SIDES): a = j / SIDES * 2 * np.pi; m = np.cos(a) * u + np.sin(a) * v; P.append(Q[i] + m * rad[i]); N.append(m); H.append(d[i])
        for i in range(k - 1):
            for j in range(SIDES): a0 = n + i * SIDES + j; a1 = n + i * SIDES + (j + 1) % SIDES; T.extend([[a0, a1, a0 + SIDES], [a1, a1 + SIDES, a0 + SIDES]])
        n += k * SIDES
    todo = [(i, 0.) for i in range(len(R)) if typ[i] in (3, 4) and (par[i] < 0 or typ[par[i]] == 1)]
    while todo:
        i, d0 = todo.pop(); start = par[i]; first = typ[start] == 1; path = [start, i]
        while len(kids[path[-1]]) == 1: path.append(kids[path[-1]][0])
        Q = X[path].copy(); w = np.r_[r[path]]
        if first: Q[0] = X[i] * 0.25; w[0] = w[1]
        L = np.linalg.norm(np.diff(Q, axis=0), axis=1).sum(); end = path[-1]
        if not kids[end] and L < 3: continue
        keep = rdp(np.c_[Q, w], 0.22); Q, w = Q[keep], np.maximum(w[keep], 0.085)
        if first:  # a stem widens where it leaves the cell body
            z = np.linspace(0, 1, 6)[:, None]; k = min(len(Q) - 1, 1); Q = np.r_[Q[0] + (Q[k] - Q[0]) * z, Q[k + 1:]]; w = np.r_[np.linspace(w[0], w[k], 6), w[k + 1:]]
            w = w + body * .5 * np.exp(-(np.linalg.norm(Q, axis=1) / (body * .85)) ** 2)
        tube(Q, w, d0); todo += [(c, d0 + L) for c in kids[end]]
    # cell body: a rounded drop, taller towards the long dendrite
    m, q = 14, 18; th = np.linspace(0, np.pi, m); g0 = n
    for a in th:
        for j in range(q):
            f = j / q * 2 * np.pi; p = np.array([np.sin(a) * np.cos(f), np.cos(a), np.sin(a) * np.sin(f)]); st = 1 + .45 * max(p[1], 0); wd = 1 - .28 * max(p[1], 0); P.append(p * body * .98 * [wd, st, wd]); m2 = p / [wd, st, wd]; N.append(m2 / np.linalg.norm(m2)); H.append(0)
    for i in range(m - 1):
        for j in range(q): a0 = g0 + i * q + j; a1 = g0 + i * q + (j + 1) % q; T.extend([[a0, a1, a0 + q], [a1, a1 + q, a0 + q]])
    return np.array(P), np.array(N), np.array(H), np.array(T)

metas, blob, at = [], b"", 0
for nid in IDS:
    P, N, H, T = build(nid); sc = float(np.abs(P).max() / 32000); hs = float(max(H.max(), 1) / 32000)
    rec = np.zeros(len(P), dtype=[("p", "<i2", 3), ("h", "<i2"), ("n", "i1", 4)]); rec["p"] = np.round(P / sc); rec["h"] = np.round(H / hs); rec["n"][:, :3] = np.round(N * 127)
    b = rec.tobytes() + T.astype("<u4").tobytes(); metas.append(dict(id=nid, vertices=len(P), triangles=len(T), scale=sc, phaseScale=hs, offset=at, bytes=len(b), min=P.min(0).round(2).tolist(), max=P.max(0).round(2).tolist())); blob += b; at += len(b)
    print(nid, len(P), "points", len(T), "triangles", "box", metas[-1]["min"], metas[-1]["max"])
open("public/neighbours.bin", "wb").write(blob); json.dump(metas, open("public/neighbours.json", "w"), separators=(",", ":"))
