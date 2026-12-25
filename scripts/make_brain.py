"""Human brain surface for the background, from BodyParts3D (files in work/src/bp3d,
from https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html).

BodyParts3D, (c) The Database Center for Life Science, licensed under CC Attribution 4.0 International.
Changes made here: parts chosen, faces that can never be seen removed, turned, scaled, and an
"openness" value added to every point (how much of the outside it can see) for shading.
public/brain.bin has the same layout as neuron.bin; the openness is stored in place of the phase, and in place of
the thickness the moment at which tau reaches the point (see onset below). After the surface come the triangles of
the hippocampus, then those of three deep regions that are shown through the surface.
"""
import collections, json, zipfile
import numpy as np
S = "work/src/bp3d/"
E = collections.defaultdict(set)
for l in open(S + "partof_element_parts.txt", encoding="utf-8").read().splitlines()[1:]:
    _, n, f = l.split("\t"); E[n].add(f)
name = {}
for n in E:
    for f in E[n] & E["brain"]:
        if f not in name or len(E[n]) < len(E[name[f]]): name[f] = n
Z = zipfile.ZipFile(S + "partof_BP3D_4.0_obj_99.zip")
# superior temporal and orbital gyri are only in the other (IS-A) archive; these six files come from there
EXTRA = ["FJ1837", "FJ1838", "FJ1839", "FJ1840", "FJ1793", "FJ1794"]
name.update({f: "extra gyrus" for f in EXTRA})
def obj(f):
    V, F = [], []
    text = open(S + f"extra/{f}.obj", encoding="utf-8").read() if f in EXTRA else Z.read(f"partof_BP3D_4.0_obj_99/{f}.obj").decode()
    for l in text.splitlines():
        t = l.split()
        if t and t[0] == "v": V.append([float(x) for x in t[1:4]])
        elif t and t[0] == "f": I = [int(x.split("/")[0]) - 1 for x in t[1:]]; F += [[I[0], I[k], I[k + 1]] for k in range(1, len(I) - 1)]
    V, F = np.array(V), np.array(F); u, inv = np.unique(V.round(3), axis=0, return_inverse=True); F = inv.reshape(-1)[F]
    F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
    if np.einsum("ij,ij->i", u[F[:, 0]], np.cross(u[F[:, 1]], u[F[:, 2]])).sum() < 0: F = F[:, ::-1]
    return u, F
skip = ("ventricle", "capsule", "aqueduct", "habenula", "pineal", "colliculus", "hypothalam")
# tau in the cortex, stage I to VI: Braak et al. 2006, doi 10.1007/s00401-006-0127-z. Regions that paper does not name wait for
# stage VI, when "most areas of the neocortex" are affected. Cerebellum, brainstem and white matter are left out (stage 0).
STAGE = {"hippocampus": 2, "parahippocampal gyrus": 3, "fusiform gyrus": 3, "inferior temporal gyrus": 4, "middle temporal gyrus": 4, "insula": 4, "extra gyrus": 5,
         "superior frontal gyrus": 5, "middle frontal gyrus": 5, "inferior frontal gyrus": 5, "superior parietal lobule": 5, "supramarginal gyrus": 5, "angular gyrus": 5,
         "occipital lobe": 5, "precentral gyrus": 6, "postcentral gyrus": 6, "cingulate gyrus": 6}
DEEP = ("parahippocampal gyrus", "fusiform gyrus", "insula")
bare = lambda f: name[f].replace("left ", "").replace("right ", "")
Vs, Ts, inner, deep, stage, n = [], [], [], [], [], 0
for f in sorted(name):
    if any(s in name[f] for s in skip): continue
    v, t = obj(f); Vs.append(v); Ts.append(t + n); inner.append(np.full(len(t), bare(f) == "hippocampus")); deep.append(np.full(len(t), bare(f) in DEEP)); stage.append(np.full(len(v), STAGE.get(bare(f), 0))); n += len(v)
V, T, inner, deep, stage = (np.concatenate(a) for a in (Vs, Ts, inner, deep, stage)); part = np.repeat(np.arange(len(Vs)), [len(v) for v in Vs]); parts = [bare(f) for f in sorted(name) if not any(s in name[f] for s in skip)]
V = V[:, [1, 2, 0]]; lo, hi = V.min(0), V.max(0); V = (V - (lo + hi) / 2) / ((hi - lo)[0] / 2)  # face to the left, half length = 1
# two regions are one piece in the model and several in the paper; they are divided here by hand
side = np.abs(V[:, 2])
for k, p in enumerate(parts):
    on = part == k
    if p == "parahippocampal gyrus":  # its front part holds the entorhinal region (II), with the transentorhinal strip on the outer side (I)
        front = on & (V[:, 0] < .03); fit = np.polyfit(V[front, 0], side[front], 1); stage[front] = 2; stage[front & (side > np.polyval(fit, V[:, 0]) + .012)] = 1
    if p == "occipital lobe":  # lingual gyrus: inner underside (III); primary visual area: inner face and pole (VI); the rest V
        stage[on & (side < .10) & (V[:, 1] > -.14) & (V[:, 1] < .10)] = 6; stage[on & (V[:, 0] > .95)] = 6; stage[on & (side < .20) & (V[:, 1] <= -.14) & (V[:, 0] < .85)] = 3
# within a stage the colour spreads outwards from the entorhinal region; at the whole number the stage is complete
start = V[(stage == 1) & (V[:, 2] > 0)].mean(0); far = np.linalg.norm(V * [1, 1, 0] + side[:, None] * [0, 0, 1] - start, axis=1); onset = np.full(len(V), 6.35)
for k in range(1, 7): on = stage == k; onset[on] = k - .85 + .5 * (far[on] - far[on].min()) / np.ptp(far[on])
fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); N = np.zeros_like(V)
for k in range(3): np.add.at(N, T[:, k], fn)
N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12
# what can be seen from outside: depth maps from many directions
rng = np.random.default_rng(0); area = np.linalg.norm(fn, axis=1) / 2; outer = ~inner; m = 1_600_000
pick = rng.choice(np.flatnonzero(outer), m, p=area[outer] / area[outer].sum()); w = rng.dirichlet([1, 1, 1], m); Q = np.einsum("ij,ijk->ik", w, V[T[pick]]); K = 72; G = 300
i = np.arange(K) + .5; d = np.stack([np.sqrt(1 - (1 - 2 * i / K) ** 2) * np.cos(i * 2.39996), 1 - 2 * i / K, np.sqrt(1 - (1 - 2 * i / K) ** 2) * np.sin(i * 2.39996)], 1)
seen, wt, vis = np.zeros(len(V)), np.zeros(len(V)), np.zeros(len(T), int)
for D in d:
    a = np.cross(D, [0, 1, 0] if abs(D[1]) < .9 else [1, 0, 0]); a /= np.linalg.norm(a); b = np.cross(D, a)
    px = lambda P: ((P @ a * .7 + 1) * G / 2).astype(int).clip(0, G - 1) * G + ((P @ b * .7 + 1) * G / 2).astype(int).clip(0, G - 1)
    h = np.full(G * G, -9.); np.maximum.at(h, px(Q), Q @ D); ok = V @ D > h[px(V + N * .004)] - .022; c = np.maximum(N @ D, 0); seen += ok * c; wt += c
    vis += (ok[T] & (c[T] > .15)).any(1)
vis = vis >= 3
op = np.where(wt > 0, seen / (wt + 1e-9), 0)
adj = [np.zeros(len(V)), np.zeros(len(V))]
for _ in range(2):
    s, q = op.copy(), np.ones(len(V))
    for x, y in ((0, 1), (1, 2), (2, 0)): np.add.at(s, T[:, x], op[T[:, y]]); np.add.at(q, T[:, x], 1)
    op = s / q
op = np.clip(op / np.percentile(op[np.unique(T[vis])], 97), 0, 1)
Ta, Tb, Tc = T[vis & outer], T[inner], T[deep]; use = np.unique(np.concatenate([Ta, Tb, Tc])); new = np.zeros(len(V), int); new[use] = np.arange(len(use)); V, N, op, onset, Ta, Tb, Tc = V[use], N[use], op[use], onset[use], new[Ta], new[Tb], new[Tc]
scale = float(np.abs(V).max() / 32000); rec = np.zeros(len(V), dtype=[("p", "<i2", 3), ("h", "<i2"), ("n", "i1", 4)])
rec["p"] = np.round(V / scale); rec["h"] = np.round(op * 32000); rec["n"][:, :3] = np.round(N * 127); rec["n"][:, 3] = np.round(onset * 20)
T = np.concatenate([Ta, Tb, Tc])
with open("public/brain.bin", "wb") as f: f.write(rec.tobytes()); f.write(T.astype("<u4").tobytes())
hip = V[np.unique(Tb)]; left = hip[hip[:, 2] > 0].mean(0)
json.dump(dict(vertices=len(V), triangles=len(T), scale=scale, phaseScale=1 / 32000, surface=len(Ta), inner=len(Tb), hippocampus=left.round(4).tolist(), min=V.min(0).round(3).tolist(), max=V.max(0).round(3).tolist()), open("public/brain.json", "w"))
print("vertices", len(V), "surface triangles", len(Ta), "of", int(outer.sum()), "hippocampus", len(Tb), "box", V.min(0).round(2), V.max(0).round(2), "openness", np.percentile(op, [5, 50, 95]).round(2))
