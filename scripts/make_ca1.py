"""How many CA1 neurons are left as Alzheimer's disease advances: one point per donor, for the small graph on the page.

Source: SEA-AD multiregion release, Allen Institute (https://doi.org/10.64898/2026.07.01.734821), hippocampus.
x: the local disease progression score of the donor's hippocampus, from 0 to 1, as released.
y: CA1 pyramidal nuclei divided by inhibitory nuclei of the same sample. A sample holds only part of the tissue, so
   counts are compared with another cell group and not on their own. Samples of one donor are added together.
No sample is left out. Needs numpy, scipy and h5py. Writes public/ca1.json.
"""
import csv, io, json, urllib.parse, urllib.request
import h5py, numpy as np
from scipy.stats import spearmanr

BASE = "https://sea-ad-single-cell-profiling.s3.amazonaws.com/Multiregion_2026/model_outputs/"
COUNTS = "pertpy_compositional_modeling/CPS_Local/objects/Neuronal: Glutamatergic Neuronal: GABAergic_Supertype_abundances.h5ad"
SCORES = "continuous_pseudo-progression_score/Global_and_Local_CPS.20260105.csv"
INHIBITORY = ("Sst", "Pvalb", "Vip", "Lamp5", "Sncg", "Chandelier", "Pax6")
fetch = lambda path: io.BytesIO(urllib.request.urlopen(BASE + urllib.parse.quote(path), timeout=120).read())
text = lambda a: np.array([x.decode() if isinstance(x, bytes) else str(x) for x in a])


def column(group, key):
    item = group[key]
    if isinstance(item, h5py.Group): return text(item["categories"][:])[item["codes"][:]]
    return item[:] if item.dtype.kind not in "OS" else text(item[:])


with h5py.File(fetch(COUNTS)) as h:
    types, region, score, counts = column(h["var"], h["var"].attrs["_index"]), column(h["obs"], "Brain Region"), column(h["obs"], "CPS_Local").astype(float), h["X"][:]
here = region == "HIP"; score, counts = score[here], counts[here]
ca1 = counts[:, [t.startswith("CA1_") for t in types]].sum(1); inhibitory = counts[:, [t.startswith(INHIBITORY) for t in types]].sum(1)

# the count table has no donor column; the score is given once per donor and region, so it names the donor
donors = {r["Donor ID"]: float(r["CPS_Local"]) for r in csv.DictReader(io.TextIOWrapper(fetch(SCORES))) if r["Brain Region"] == "HIP" and r["CPS_Local"]}
names, values = np.array(list(donors)), np.array(list(donors.values()))
owner = []
for s in score:
    hit = np.flatnonzero(np.abs(values - s) < 1e-6); assert len(hit) == 1, (s, names[hit]); owner.append(names[hit[0]])
owner = np.array(owner)
points = sorted((float(score[owner == d][0]), float(ca1[owner == d].sum() / inhibitory[owner == d].sum())) for d in set(owner))
x, y = np.array(points).T; rho, p = spearmanr(x, y)
print(len(score), "samples,", len(points), f"donors, Spearman rho {rho:.2f}, p {p:.1g}; medians of the thirds", [round(float(np.median(q)), 2) for q in np.array_split(y, 3)])
json.dump({"samples": len(score), "rho": round(float(rho), 2), "points": [[round(a, 3), round(b, 2)] for a, b in points]}, open("public/ca1.json", "w"), separators=(",", ":"))
