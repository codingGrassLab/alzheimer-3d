"""Backbone shape of two filaments taken from human brain tissue, for public/fibrils.json.

5O3L  tau paired helical filament, Alzheimer's disease brain   (doi 10.1038/nature23002)
7Q4B  amyloid-beta 42 type I filament, human brain             (doi 10.1126/science.abm7285)
Only C-alpha positions are kept. Each entry: the chains of one rung, in nanometres, centred on
the filament axis with the axis along z, plus the rise and turn from one rung to the next.
"""
import json, os, sys, urllib.request
import numpy as np

def cif(pid):
    f = f"work/src/{pid}.cif"
    if not os.path.exists(f):
        os.makedirs("work/src", exist_ok=True)
        open(f, "wb").write(urllib.request.urlopen(f"https://files.rcsb.org/download/{pid}.cif", timeout=60).read())
    return open(f, encoding="utf-8").read().splitlines()

def calpha(pid):
    L = cif(pid); cols = [l.strip().split(".")[1] for l in L if l.startswith("_atom_site.")]; c = {k: i for i, k in enumerate(cols)}; ch = {}
    for l in L:
        if l.startswith("ATOM"):
            t = l.split()
            if t[c["label_atom_id"]] == "CA" and t[c["pdbx_PDB_model_num"]] == "1":
                ch.setdefault(t[c["auth_asym_id"]], []).append((int(t[c["auth_seq_id"]]), t[c["label_comp_id"]], *[float(t[c[f"Cartn_{a}"]]) for a in "xyz"]))
    return ch

def fit(A, B):  # rotation and shift taking A onto B
    a, b = A.mean(0), B.mean(0); U, _, Vt = np.linalg.svd((A - a).T @ (B - b)); D = np.diag([1, 1, np.sign(np.linalg.det(Vt.T @ U.T))]); R = Vt.T @ D @ U.T
    return R, b - R @ a

out = {}
for name, pid in (("tau", "5O3L"), ("amyloid", "7Q4B")):
    ch = calpha(pid); X = {k: np.array([r[2:] for r in v]) for k, v in ch.items()}
    names = list(X); zs = {k: X[k][:, 2].mean() for k in names}
    k0 = sorted(names, key=lambda k: abs(zs[k] - np.median(list(zs.values()))))[0]
    # neighbours of k0: the next rung of the same protofilament, and its partner across the axis
    same = [k for k in names if k != k0 and np.linalg.norm(X[k].mean(0)[:2] - X[k0].mean(0)[:2]) < 3 and zs[k] > zs[k0]]
    k1 = min(same, key=lambda k: zs[k]); other = [k for k in names if np.linalg.norm(X[k].mean(0)[:2] - X[k0].mean(0)[:2]) >= 3]
    k2 = min(other, key=lambda k: abs(zs[k] - zs[k0]))
    R, t = fit(X[k0], X[k1])
    # the filament axis u is the direction the turn leaves unchanged; the turn is tiny, so use the half-turn to the partner
    R2, t2 = fit(X[k0], X[k2]); w, v = np.linalg.eig(R2); u = np.real(v[:, np.argmin(abs(w - 1))]); u /= np.linalg.norm(u); u *= np.sign(u[2])
    rise, rise2 = float(u @ t), float(u @ t2); turn = lambda M: float(np.degrees(np.arctan2(0.5 * u @ [M[2, 1] - M[1, 2], M[0, 2] - M[2, 0], M[1, 0] - M[0, 1]], (np.trace(M) - 1) / 2)))
    ang, a2 = turn(R), turn(R2)
    c = np.linalg.lstsq(np.eye(3) - R2, t2 - rise2 * u, rcond=None)[0]  # a point on the axis
    e1 = np.cross([0, 1, 0], u); e1 /= np.linalg.norm(e1); B = np.stack([e1, np.cross(u, e1), u]); z0 = u @ (X[k0].mean(0) - c)
    chains = [(((X[k] - c) @ B.T - [0, 0, z0]) / 10).round(3).tolist() for k in (k0, k2)]
    P = np.array(chains[0] + chains[1])
    print(pid, "chains", len(names), "residues", ch[k0][0][:2], "-", ch[k0][-1][:2], len(ch[k0]), "| rung: rise %.2f A, turn %.2f deg | partner turn %.1f deg, rise %.2f A | rmsd %.3f | width %.1f x %.1f nm" % (rise, ang, a2, rise2, np.sqrt((((R @ X[k0].T).T + t - X[k1]) ** 2).sum(1).mean()), *np.ptp(P[:, :2], axis=0)))
    out[name] = dict(pdb=pid, first=ch[k0][0][0], last=ch[k0][-1][0], rise=round(rise / 10, 4), turn=round(ang, 3), chains=chains)
json.dump(out, open("public/fibrils.json", "w"), separators=(",", ":"))
