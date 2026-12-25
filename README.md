# Alzheimer's Disease in 3D: From Brain to Protein

An interactive 3D page that travels through four scales of the human brain and shows, at each one, what differs between a healthy state and Alzheimer's disease. Every sentence on the page follows a source that is linked beside it.

**Open the page:** https://codinggrasslab.github.io/alzheimer-3d/

[![Moving preview: into the hippocampus, plaques between the neurons, the tau tangle, tau leaving a microtubule, and beta-amyloid at the membrane](docs/tour.webp)](https://codinggrasslab.github.io/alzheimer-3d/tour.mp4)

Select the preview to watch the full tour (58 seconds, with music).

![The six main views: whole brain, hippocampal tissue, the cell body in both states, the transport track, and the membrane where beta-amyloid is made](docs/overview.jpg)

## The four scales

| Scale | What is shown | Switch to Alzheimer's disease |
| --- | --- | --- |
| Brain | Cerebral cortex and hippocampus | Where the damage appears to begin; a slider follows abnormal tau through the six Braak stages |
| Tissue | Two connected neurons among real neuron shapes; a signal passing between them | Plaques between the neurons, tangles inside them; most of the neighbouring neurons fade, with a graph from 40 donated brains |
| Inside a neuron | Cell body, axon, myelin, dendrite, axon terminal, synapse, plaque | Tau leaves the microtubules and gathers into a tangle; fewer and shorter microtubules |
| Molecules | A microtubule with tau and a walking kinesin; the membrane where two enzymes cut beta-amyloid out of its precursor | Tau filaments form and transport stalls; beta-amyloid stacks into filaments |

A path bar shows the current depth, a scale bar gives the real size, and "About and sources" on the page lists every data source and every simplification.

## Run

```bash
npm install
npm run dev      # development server
npm run build    # static site in dist/
```

Requires Node.js 20.19 or later (22.12 or later on version 22) and a browser with WebGL 2.

## Data

All shapes that are not drawn by hand come from public resources. The processed files are in `public/`; the scripts that make them are in `scripts/`.

| Part | Source | Licence |
| --- | --- | --- |
| Brain surface | [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html), © The Database Center for Life Science | CC BY 4.0 |
| Background neurons | Four human CA1 pyramidal cells, [NeuroMorpho.Org](https://neuromorpho.org/), [Benavides-Piccione et al., 2020](https://doi.org/10.1093/cercor/bhz122) | CC BY 4.0 |
| Stages of tau | [Braak et al., 2006](https://doi.org/10.1007/s00401-006-0127-z) | Description cited |
| Loss of neurons | [West et al., 1994](https://doi.org/10.1016/s0140-6736%2894%2992338-8) | Numbers cited |
| Graph of CA1 neurons | [Seattle Alzheimer's Disease Brain Cell Atlas](https://registry.opendata.aws/allen-sea-ad-atlas/), Allen Institute, [Travaglini et al., 2026](https://doi.org/10.64898/2026.07.01.734821) (preprint); ratio calculated from the released cell counts | [Allen Institute terms](https://alleninstitute.org/terms-of-use/): non-commercial use, with citation |
| Microtubule | PDB [6DPV](https://www.rcsb.org/structure/6DPV), [Zhang et al., 2018](https://doi.org/10.1073/pnas.1802637115) | CC0 1.0 |
| Kinesin motor domain | PDB [3J8Y](https://www.rcsb.org/structure/3J8Y), [Shang et al., 2014](https://doi.org/10.7554/eLife.04686) | CC0 1.0 |
| Tau on the microtubule | PDB [6CVN](https://www.rcsb.org/structure/6CVN), [Kellogg et al., 2018](https://doi.org/10.1126/science.aat1780) | CC0 1.0 |
| Tau filament | PDB [5O3L](https://www.rcsb.org/structure/5O3L), [Fitzpatrick et al., 2017](https://doi.org/10.1038/nature23002) | CC0 1.0 |
| Beta-amyloid filament | PDB [7Q4B](https://www.rcsb.org/structure/7Q4B), [Yang et al., 2022](https://doi.org/10.1126/science.abm7285) | CC0 1.0 |
| Gamma-secretase with its substrate | PDB [6IYC](https://www.rcsb.org/structure/6IYC), [Zhou et al., 2019](https://doi.org/10.1126/science.aaw0930) | CC0 1.0 |
| Beta-secretase | PDB [1W50](https://www.rcsb.org/structure/1W50), [Patel et al., 2004](https://doi.org/10.1016/j.jmb.2004.08.018) | CC0 1.0 |

Text follows the [Gene Ontology](https://geneontology.org/), [UniProt](https://www.uniprot.org/), the [US National Institute on Aging](https://www.nia.nih.gov/health/alzheimers-causes-and-risk-factors/what-happens-brain-alzheimers-disease) and the studies linked on the page.

To rebuild the data (Python 3.10 with `numpy`, `scipy`, `scikit-image` and `h5py`):

```bash
python scripts/make_fibrils.py      # downloads the PDB entries it needs
python scripts/make_molecules.py    # downloads the PDB entries it needs
python scripts/make_ca1.py          # downloads the cell counts it needs
python scripts/make_brain.py        # needs the BodyParts3D files; see the header of the script
python scripts/make_neighbours.py   # needs the NeuroMorpho files; see the header of the script
```

## What is simplified

- The two neurons in front and everything inside them are drawn by hand. Cells and plaques are close to their true sizes; small parts inside the cell are drawn larger so that they can be seen.
- In the molecular views the proteins keep their true sizes relative to each other. Drawn freely: the loose ends of tau, the stalk of kinesin, the vesicle, the lipids, the outer part of the amyloid precursor protein, and the faint proteins in the background.
- The stages of tau are applied to whole regions of the brain model. The entorhinal region, the lingual gyrus and the primary visual area were marked by hand, and regions the study does not name are coloured at stage VI. The stages describe tau in the cortex, not plaques and not symptoms. The brain is drawn smaller in the later stages; by how much is chosen freely.
- In Alzheimer's disease 12 of the 17 neurons in the background fade (71%), to match the 69% loss in the study. How many there are, where they stand and which ones fade is chosen freely.
- The microtubule has 13 protofilaments, as in most cells. The structure it is built from (6DPV) has 14, so the measured spacing was kept and the ring closed with 13.
- Movement is slowed down greatly, and the colours are chosen freely.

This page is an illustration for learning. It is not medical advice.

## Acknowledgements

Claude was used for coding assistance.

## Licence

Code: MIT (see `LICENSE`). The data in `public/` keep the terms listed under Data; `public/ca1.json` is for non-commercial use only.
