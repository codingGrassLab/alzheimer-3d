"""Molecular surfaces for the closest view, for public/molecules.bin and molecules.json.

Everything is taken from Protein Data Bank entries and kept at one scale (nanometres):
6DPV  undecorated GDP microtubule: tubulin alpha and beta, and how they repeat   (doi 10.1073/pnas.1802637115)
3J8Y  kinesin-1 motor domain on the microtubule                                  (doi 10.7554/eLife.04686)
6CVN  a tau repeat along the protofilament                                       (doi 10.1126/science.aat1780)
6IYC  human gamma-secretase holding a piece of the amyloid precursor protein     (doi 10.1126/science.aaw0930)
1W50  beta-secretase (BACE1), protease domain                                    (doi 10.1016/j.jmb.2004.08.018)
A surface is the level set of a smoothed atom density. Its fourth normal byte holds how deep a point
lies in a groove, with the neighbours of the full assembly counted in.
"""
import json, os, sys, urllib.request
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from skimage.measure import marching_cubes

def cif(pid):
    f = f"work/src/{pid}.cif"
    if not os.path.exists(f):
        os.makedirs("work/src", exist_ok=True)
        open(f, "wb").write(urllib.request.urlopen(f"https://files.rcsb.org/download/{pid}.cif", timeout=120).read())
    return open(f, encoding="utf-8").read().splitlines()

def atoms(pid):
    """chain -> {'xyz': heavy atoms, 'ca': {residue number: xyz}}, and the ligands as (name, chain, xyz)."""
    L = cif(pid); cols = [l.strip().split(".")[1] for l in L if l.startswith("_atom_site.")]; c = {k: i for i, k in enumerate(cols)}; ch, het = {}, {}
    for l in L:
        if l.startswith(("ATOM", "HETATM")):
            t = l.split()
            if t[c["type_symbol"]] == "H" or t[c.get("pdbx_PDB_model_num", 0)] not in ("1", t[0]): continue
            p = [float(t[c[f"Cartn_{a}"]]) for a in "xyz"]; k = t[c["auth_asym_id"]]
            if t[0] == "ATOM":
                d = ch.setdefault(k, {"xyz": [], "ca": {}}); d["xyz"].append(p)
                if t[c["label_atom_id"]] == "CA": d["ca"][int(t[c["auth_seq_id"]])] = p
            elif t[c["label_comp_id"]] != "HOH": het.setdefault((t[c["label_comp_id"]], k), []).append(p)
    for d in ch.values(): d["xyz"] = np.array(d["xyz"]); d["c"] = d["xyz"].mean(0)
    return ch, {k: np.array(v) for k, v in het.items()}

def fit(A, B):  # rotation and shift taking A onto B
    a, b = A.mean(0), B.mean(0); U, _, Vt = np.linalg.svd((A - a).T @ (B - b)); D = np.diag([1, 1, np.sign(np.linalg.det(Vt.T @ U.T))]); R = Vt.T @ D @ U.T
    return R, b - R @ a
def fit_ca(a, b):
    k = sorted(set(a["ca"]) & set(b["ca"])); A, B = np.array([a["ca"][i] for i in k]), np.array([b["ca"][i] for i in k]); R, t = fit(A, B)
    return R, t, float(np.sqrt((((R @ A.T).T + t - B) ** 2).sum(1).mean()))

def field(xyz, lo, shape, g):
    H = np.zeros(shape, np.float32); q = (xyz - lo) / g; i0 = np.floor(q).astype(int); f = q - i0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = np.abs(1 - dx - f[:, 0]) * np.abs(1 - dy - f[:, 1]) * np.abs(1 - dz - f[:, 2]); np.add.at(H, (i0[:, 0] + dx, i0[:, 1] + dy, i0[:, 2] + dz), w)
    return H

def surface(xyz, around=None, g=2.0, step=1, sigma=2.1, level=0.16, wide=7.0):
    """Vertices (same units as xyz), outward normals, groove depth 0..1, triangles."""
    pad = 3 * wide + 2 * g; lo = xyz.min(0) - pad; shape = tuple(np.ceil((xyz.max(0) + pad - lo) / g).astype(int) + 2)
    H = field(xyz, lo, shape, g); D = gaussian_filter(H, sigma / g) / g ** 3 * 16          # about 1 inside a protein
    v, f, _, _ = marching_cubes(D, level, step_size=step); G = np.gradient(gaussian_filter(H, 1.5 * sigma / g))
    n = -np.stack([map_coordinates(q, v.T, order=1) for q in G], 1); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    e = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    if (e * n[f[:, 0]]).sum() < 0: f = f[:, ::-1]
    allx = xyz if around is None else np.vstack([xyz, around]); keep = np.all((allx > lo + g) & (allx < lo + g * (np.array(shape) - 2)), 1)
    W = gaussian_filter(field(allx[keep], lo, shape, g), wide / g); w = map_coordinates(W, (v + n * (2.5 / g)).T, order=1); a, b = np.percentile(w, [8, 97])
    return v * g + lo, n, np.clip((w - a) / (b - a), 0, 1), f.astype(np.uint32)

blob, meta = bytearray(), {"meshes": {}}
def add(name, v, n, ao, f):
    v = v / 10; lo = v.min(0); sc = float((v.max(0) - lo).max() / 65000); q = np.round((v - lo) / sc).astype(np.uint16)
    while len(blob) % 4: blob.append(0)
    off = len(blob); blob.extend(q.tobytes()); blob.extend(bytes(len(blob) % 4 and 4 - len(blob) % 4))
    blob.extend(np.hstack([np.round(n * 127), np.round(ao * 127)[:, None]]).astype(np.int8).tobytes())
    small = len(v) < 65536; blob.extend(bytes(len(blob) % 4 and 4 - len(blob) % 4)); io = len(blob); blob.extend(f.astype(np.uint16 if small else np.uint32).tobytes())
    meta["meshes"][name] = dict(v=len(v), t=len(f), off=off, idx=io, small=small, scale=round(sc, 8), min=[round(float(x), 4) for x in lo])
    print(f"  {name:10s} {len(v):6d} vertices {len(f):6d} triangles  size {np.round(np.ptp(v, axis=0), 1)} nm")

# ---------- the microtubule lattice, from 6DPV
ch, het = atoms("6DPV"); al = [k for k in ch if len(ch[k]["ca"]) == 428]; be = [k for k in ch if k not in al]
best = None
for a0 in al:
    lat = lon = None
    for k in al:
        if k == a0: continue
        R, t, rms = fit_ca(ch[a0], ch[k]); ang = np.degrees(np.arccos(np.clip((np.trace(R) - 1) / 2, -1, 1))); d = np.linalg.norm(ch[k]["c"] - ch[a0]["c"])
        if ang > 15 and d < 60: lat = (k, R, t, rms)
        if ang < 5 and 75 < d < 90: lon = (k, R, t, rms)
    if lat and lon: best = (a0, lat, lon); break
a0, (ka, R, t, rms1), (kl, Rl, tl, rms2) = best
w, vec = np.linalg.eig(R); u = np.real(vec[:, np.argmin(abs(w - 1))]); u /= np.linalg.norm(u)
gtp = [v for (name, k), v in het.items() if name == "GTP" and k == a0][0].mean(0)
if u @ (gtp - ch[a0]["c"]) < 0: u = -u                                   # GTP sits on the plus-end face of alpha-tubulin
turn = float(np.degrees(np.arctan2(0.5 * u @ [R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]], (np.trace(R) - 1) / 2))); rise = float(u @ t)
c = np.linalg.lstsq(np.eye(3) - R, t - rise * u, rcond=None)[0]; r = ch[a0]["c"] - c; r -= u * (u @ r); e1 = r / np.linalg.norm(r); B = np.stack([e1, np.cross(u, e1), u]); z0 = u @ (ch[a0]["c"] - c)
frame = lambda x: ((np.asarray(x) - c) @ B.T - [0, 0, z0]) / 10          # to nanometres: x out from the axis, z to the plus end
repeat = float(u @ tl) / 10
kb = min(be, key=lambda k: np.linalg.norm(frame(ch[k]["c"]) - [np.linalg.norm(r) / 10, 0, abs(repeat) / 2]))
print("6DPV alpha", a0, "beta", kb, "| per protofilament: turn %.2f deg (360/13 = %.2f), rise %.3f nm | dimer repeat %.3f nm | radius of centres %.2f nm | fits %.2f %.2f A | beta at" % (turn, 360 / 13, rise / 10, repeat, np.linalg.norm(r) / 10, rms1, rms2), np.round(frame(ch[kb]["c"]), 2))
# Most cells have microtubules of 13 protofilaments, which run straight along the tube (doi 10.1016/j.cub.2012.03.066,
# 10.1016/0022-2836(90)90236-F). 6DPV has 14, so the measured spacing between neighbours is kept and the ring closed with 13.
n_here = round(360 / abs(turn)); start = round(n_here * abs(rise) / 10 / (abs(repeat) / 2)); r_here = float(np.linalg.norm(r)) / 10
N = 13; radius = r_here * np.sin(np.pi / n_here) / np.sin(np.pi / N); turn13 = np.sign(turn) * 360 / N; rise13 = np.sign(rise) * start * abs(repeat) / 2 / N
print("       measured: %d protofilaments, %d-start helix | drawn: %d protofilaments, turn %.3f deg, rise %.4f nm, radius %.2f nm" % (n_here, start, N, turn13, rise13, radius))
measured = frame; frame = lambda x: measured(x) + [radius - r_here, 0, 0]
A, Bt = frame(ch[a0]["xyz"]), frame(ch[kb]["xyz"])
def lattice(X, i, j):
    a = np.radians(turn13 * i); Rz = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]]); return X @ Rz.T + [0, 0, i * rise13 + j * abs(repeat)]
near = np.vstack([lattice(X, i, j) for X in (A, Bt) for i in (-1, 0, 1) for j in (-1, 0, 1)])
for name, X in (("alpha", A), ("beta", Bt)): add(name, *surface(X * 10, near * 10, g=2.3, step=2, sigma=2.6, level=0.2))
meta["lattice"] = dict(turn=round(float(turn13), 5), rise=round(float(rise13), 5), repeat=round(abs(repeat), 4), radius=round(float(radius), 3), count=N, measured=n_here)
ref = {"ca": {k: v for k, v in ch[a0]["ca"].items()}}; to_ref = lambda X: frame(X)

def onto(pid, alpha_len_pick):
    """The atoms of another entry, moved so that its alpha-tubulin lies on ours."""
    c2, h2 = atoms(pid); k = alpha_len_pick(c2); R, t, rms = fit_ca(c2[k], ref); mv = lambda X: frame((R @ np.asarray(X).T).T + t)
    return c2, mv, rms, k

# ---------- kinesin on the track, from 3J8Y
c2, mv, rms, k = onto("3J8Y", lambda c: "A"); K = mv(c2["K"]["xyz"]); last = max(c2["K"]["ca"])
print("3J8Y alpha fit %.2f A | beta at" % rms, np.round(mv(c2["B"]["c"]), 2), "| kinesin centre", np.round(K.mean(0), 2), "| last residue", last, np.round(mv(c2["K"]["ca"][last]), 2))
add("kinesin", *surface(K * 10, np.vstack([A, Bt]) * 10, g=1.9, step=1, sigma=2.3, level=0.2))
meta["kinesin"] = dict(centre=np.round(K.mean(0), 3).tolist(), neck=np.round(mv(c2["K"]["ca"][last]), 3).tolist(), top=round(float(K[:, 0].max()), 3))

# ---------- a tau repeat on the track, from 6CVN
c3, mv, rms, k = onto("6CVN", lambda c: "B"); T = mv(np.array([c3["D"]["ca"][i] for i in sorted(c3["D"]["ca"])]))
print("6CVN alpha fit %.2f A | betas at" % rms, np.round(mv(c3["A"]["c"]), 2), np.round(mv(c3["C"]["c"]), 2), "| tau residues", min(c3["D"]["ca"]), "-", max(c3["D"]["ca"]), "z %.2f to %.2f nm, out to %.2f nm" % (T[0, 2], T[-1, 2], np.hypot(T[:, 0], T[:, 1]).max()))
meta["tau"] = dict(first=min(c3["D"]["ca"]), last=max(c3["D"]["ca"]), ca=np.round(T, 3).tolist())

# ---------- gamma-secretase in its membrane, from 6IYC
c4, _ = atoms("6IYC"); dirs = []
for k in "BCD":
    ca = c4[k]["ca"]; dirs += [np.array(ca[i + 7]) - np.array(ca[i]) for i in ca if i + 7 in ca and all(j in ca for j in range(i, i + 8)) and 9.5 < np.linalg.norm(np.array(ca[i + 7]) - np.array(ca[i])) < 11.5]   # helical stretches
D = np.array(dirs); w, vec = np.linalg.eigh(D.T @ D); nrm = vec[:, -1]; tm = np.array(list(c4["C"]["ca"].values())); mid = tm.mean(0)
if nrm @ (c4["A"]["c"] - mid) < 0: nrm = -nrm                            # nicastrin's large domain lies outside the cell
e1 = np.cross(nrm, [0, 0, 1.0]); e1 /= np.linalg.norm(e1); Bm = np.stack([e1, np.cross(nrm, e1), nrm]); org = np.vstack([c4[k]["xyz"] for k in "BCD"]).mean(0); org = org + nrm * (nrm @ (mid - org))
mem = lambda X: (np.asarray(X) - org) @ Bm.T / 10
allg = np.vstack([mem(c4[k]["xyz"]) for k in "ABCDE"])
for k, name in zip("ABCD", ("nicastrin", "presenilin", "aph1", "pen2")): add(name, *surface(mem(c4[k]["xyz"]) * 10, allg * 10, g=2.1, step=1, sigma=2.4, level=0.2))
E = mem(np.array([c4["E"]["ca"][i] for i in sorted(c4["E"]["ca"])])); zs = allg[:, 2]
print("6IYC helices used %d, share along the normal %.2f | height %.1f to %.1f nm | APH-1 spans %.1f to %.1f | APP piece residues %d-%d, z %.1f to %.1f" % (len(D), w[-1] / w.sum(), zs.min(), zs.max(), mem(tm)[:, 2].min(), mem(tm)[:, 2].max(), min(c4["E"]["ca"]), max(c4["E"]["ca"]), E[0, 2], E[-1, 2]))
meta["secretase"] = dict(app=np.round(E, 3).tolist(), top=round(float(zs.max()), 2), bottom=round(float(zs.min()), 2))

# ---------- beta-secretase, from 1W50: centred, its longest direction along x
c5, _ = atoms("1W50"); X = c5["A"]["xyz"]; X = X - X.mean(0); w, vec = np.linalg.eigh(X.T @ X); X = X @ vec[:, ::-1]; X[:, 2] *= np.sign(np.linalg.det(vec[:, ::-1]))
add("bace", *surface(X, g=2.1, step=1, sigma=2.4, level=0.2))

open("public/molecules.bin", "wb").write(blob); json.dump(meta, open("public/molecules.json", "w"), separators=(",", ":"))
print("molecules.bin %.0f kB" % (len(blob) / 1024))
