// The words on the page. Each line follows the source it links to: a Gene Ontology definition (go),
// or for `ad`, the text shown for Alzheimer's disease, [text, source]. sick: only exists in the disease.
const NIA = { name: "US National Institute on Aging", url: "https://www.nia.nih.gov/health/alzheimers-causes-and-risk-factors/what-happens-brain-alzheimers-disease" };
const FACT = { name: "US National Institute on Aging", url: "https://www.nia.nih.gov/health/alzheimers-and-dementia/alzheimers-disease-fact-sheet" };
const CASH = { name: "Cash et al., 2003", url: "https://doi.org/10.1016/s0002-9440(10)64296-4" };
const TAU = { name: "Protein Data Bank, 5O3L", url: "https://www.rcsb.org/structure/5O3L" };
const ABETA = { name: "Protein Data Bank, 7Q4B", url: "https://www.rcsb.org/structure/7Q4B" };
const GO_T = { name: "Gene Ontology, GO:0097418", url: "https://www.ebi.ac.uk/QuickGO/term/GO:0097418" };
const NINDS = { name: "US National Institute of Neurological Disorders and Stroke", url: "https://www.ninds.nih.gov/health-information/public-education/brain-basics/brain-basics-know-your-brain" };
const YUAN = { name: "Yuan et al., 2022", url: "https://doi.org/10.1038/s41586-022-05491-6" };
const KELLOGG = { name: "Kellogg et al., 2018", url: "https://doi.org/10.1126/science.aat1780" };
const YILDIZ = { name: "Yildiz et al., 2004", url: "https://doi.org/10.1126/science.1093753" };
const DIXIT = { name: "Dixit et al., 2008", url: "https://doi.org/10.1126/science.1152993" };
const ITTNER = { name: "Ittner et al., 2009", url: "https://doi.org/10.1074/jbc.M109.014472" };
const MAWU = { name: "Mawuenyega et al., 2010", url: "https://doi.org/10.1126/science.1197623" };
const UAPP = { name: "UniProt, P05067", url: "https://www.uniprot.org/uniprotkb/P05067/entry" };
const UTAU = { name: "UniProt, P10636", url: "https://www.uniprot.org/uniprotkb/P10636/entry" };
const WEST = { name: "West et al., 1994", url: "https://doi.org/10.1016/s0140-6736(94)92338-8" };
const BENA = { name: "Benavides-Piccione et al., 2020", url: "https://doi.org/10.1093/cercor/bhz122" };
const BRAAK = { name: "Braak et al., 2006", url: "https://doi.org/10.1007/s00401-006-0127-z" };
const PDB = { name: "Protein Data Bank", url: "https://www.rcsb.org/" };
// well: only exists in the healthy state. mol: the molecular view this part leads to.
export const PARTS = {
  dendrites: { view: "outside", name: "Dendrites", text: "Short, tapering branches. They receive signals from other neurons and carry them towards the cell body.", go: "GO:0030425", ad: ["They still reach for other neurons, but some of their connections have been lost.", NIA] },
  soma: { view: "outside", name: "Cell body", text: "The part of the neuron that holds the nucleus.", go: "GO:0043025", ad: ["Threads of the protein tau collect here and join into tangles.", NIA] },
  axon: { view: "outside", name: "Axon", text: "The long fibre that carries signals, usually away from the cell body.", go: "GO:0030424", ad: ["Tau tangles block the transport of supplies from the cell body.", NIA] },
  myelin: { view: "outside", name: "Myelin sheath", text: "A fatty layer that insulates the axons of many neurons. It is made by neighbouring glial cells.", go: "GO:0043209" },
  terminals: { view: "outside", name: "Axon terminals", text: "The swollen ends of the axon. They release neurotransmitters.", go: "GO:0043679", ad: ["Tangles block the neuron’s transport, and that harms the way its terminals pass signals on.", NIA] },
  synapse: { view: "outside", name: "Synapse", text: "The tiny gap where a signal passes on. Neurotransmitters cross it to reach the next neuron.", go: "GO:0045202", ad: ["Losing synapses early is one of the main signs of the decline in thinking and memory.", NIA] },
  other: { view: "outside", name: "The next neuron", text: "Its dendrites receive the signal that the first neuron sends.", go: "GO:0030425", ad: ["Neurons lose their connections to each other. Here, three of the six are gone.", NIA] },
  neighbours: { view: "outside", name: "Nearby neurons", text: "Pyramidal neurons of CA1, a part of the hippocampus. Their shapes were traced from real human neurons.", src: BENA, ad: ["One study counted about 14.1 million neurons in CA1 in normal ageing and 4.4 million in Alzheimer’s disease, 69% fewer. Here, 12 of the 17 fade away.", WEST] },
  plaque: { view: "outside", sick: true, name: "Amyloid plaque", ad: ["Pieces of the protein beta-amyloid clump together between neurons and disturb how cells work.", NIA] },
  hippocampus: { view: "brain", name: "Hippocampus", text: "A part of the brain needed for forming memories. It lies deep in each side of the brain.", src: FACT, ad: ["The damage appears to begin here and in the nearby entorhinal cortex, which are needed for memory.", FACT] },
  cortex: { view: "brain", name: "Cerebral cortex", text: "The folded outer layer. Most of the brain’s information processing takes place here.", src: NINDS, ad: ["Damage reaches here later, in areas for language, reasoning and social behaviour. The brain shrinks.", NIA] },

  nucleus: { view: "inside", name: "Nucleus", text: "Holds the cell’s chromosomes. RNA is made here.", go: "GO:0005634" },
  nucleolus: { view: "inside", name: "Nucleolus", text: "A small, dense body inside the nucleus, where the two parts of ribosomes begin to form.", go: "GO:0005730" },
  er: { view: "inside", name: "Rough endoplasmic reticulum", text: "Folded membrane covered with ribosomes, the dots that build proteins.", go: "GO:0005791" },
  golgi: { view: "inside", name: "Golgi apparatus", text: "Finishes proteins that come from the endoplasmic reticulum and packs them into vesicles.", go: "GO:0005794" },
  mitochondria: { view: "inside", name: "Mitochondria", text: "The place where the cell’s respiration happens.", go: "GO:0005739" },
  lysosomes: { view: "inside", name: "Lysosomes", text: "Small sacs of enzymes that break material down.", go: "GO:0005764" },
  microtubules: { view: "inside", name: "Microtubules", text: "Long, hollow tubes. Cargo travels along them into the axon.", go: "GO:0098930", ad: ["A biopsy study found fewer microtubules in these neurons, and a shorter total length of them.", CASH] },
  tau: { view: "inside", well: true, name: "Tau", text: "A protein on the microtubules. It promotes their assembly and keeps them stable.", src: UTAU },
  motors: { view: "inside", name: "Motor proteins", text: "Kinesin and dynein carry cargo along the microtubules, towards opposite ends.", src: DIXIT, ad: ["Tangles block the neuron’s transport system, and that harms the communication between neurons.", NIA] },
  tangle: { view: "inside", sick: true, name: "Tau tangle", ad: ["Tau comes off the microtubules and sticks to other tau. The threads it forms join into tangles inside the neuron.", NIA] },

  ax_microtubules: { view: "axon", name: "Microtubules", text: "Long, hollow tubes. Organelles and molecules move along them through the axon.", go: "GO:0098930", ad: ["A biopsy study found fewer microtubules in these neurons, and a shorter total length of them.", CASH] },
  ax_mitochondria: { view: "axon", name: "Mitochondria", text: "They can travel along the microtubules, away from the cell body and towards the end of the axon.", go: "GO:0098957" },
  ax_myelin: { view: "axon", name: "Myelin sheath", text: "An insulating, fatty layer around the axon. It is made by neighbouring glial cells.", go: "GO:0043209" },
  ax_node: { view: "axon", name: "Node of Ranvier", text: "A gap in the myelin, where sodium channels cluster.", go: "GO:0033268" },
  ax_tangle: { view: "axon", sick: true, name: "Tau tangle", ad: ["Threads of tau gather inside the axon and get in the way of its transport.", NIA] },

  de_microtubules: { view: "dendrite", name: "Microtubules", text: "Long, hollow tubes. Organelles and molecules move along them inside the dendrite.", go: "GO:0098935", ad: ["A biopsy study found fewer microtubules in these neurons, and a shorter total length of them.", CASH] },
  de_mitochondria: { view: "dendrite", name: "Mitochondria", text: "They move along the microtubules in the dendrite.", go: "GO:0098939" },
  de_tangle: { view: "dendrite", sick: true, name: "Tau tangle", ad: ["Threads of tau gather inside dendrites too, not only in the cell body.", GO_T] },

  te_vesicles: { view: "terminal", name: "Synaptic vesicles", text: "Tiny sacs packed with neurotransmitter. They release it by fusing with the cell’s outer membrane.", go: "GO:0008021" },
  te_mitochondria: { view: "terminal", name: "Mitochondria", text: "The place where the cell’s respiration happens.", go: "GO:0005739" },
  te_synapse: { view: "terminal", name: "Synapse", text: "Neurotransmitters cross this tiny gap to a dendrite of the next neuron.", go: "GO:0045202", ad: ["Tangles block the neuron’s transport, and that harms the signal across this gap.", NIA] },

  pl_thread: { view: "plaque", sick: true, name: "Beta-amyloid thread", ad: ["Threads of beta-amyloid 42. In each of them, copies of it are stacked in layers.", ABETA] },
  pl_axon: { view: "plaque", sick: true, name: "Swollen axon", ad: ["Axons swell where they pass a plaque. In mice, these swellings blocked the signals in the axon.", YUAN] },
  pl_glia: { view: "plaque", sick: true, name: "Microglia", ad: ["The brain’s clean-up cells. When they fail to clear plaques and other waste, the disease can develop.", NIA] },

  mt_tubulin: { view: "mol_track", name: "Microtubule", text: "A long, hollow tube about 24 nanometres across, usually built of 13 rows of the protein tubulin.", go: "GO:0005874", ad: ["A biopsy study found fewer microtubules in these neurons, and a shorter total length of them.", CASH] },
  mt_tau: { view: "mol_track", name: "Tau", text: "Its repeats stretch along the ridge of a row and bridge neighbouring pairs of tubulin, which holds the tube together.", src: KELLOGG, ad: ["With too many phosphate groups (orange), tau is thought to let go of the microtubule and then gather into filaments.", KELLOGG] },
  mt_kinesin: { view: "mol_track", name: "Kinesin", text: "A motor with two heads that walks hand over hand. Each head steps about 17 nanometres, which moves the motor on by about 8.", src: YILDIZ, ad: ["Phosphorylated tau binds JIP1, a protein of the kinesin motor complex. In mice this kept JIP1 out of the axon, and the same binding was found in Alzheimer’s brain.", ITTNER] },
  mt_cargo: { view: "mol_track", name: "Cargo", text: "A vesicle, drawn in a simplified way. Motor proteins carry the cell’s cargo along the microtubule.", src: DIXIT, ad: ["Tangles block the neuron’s transport system, and that harms the communication between neurons.", NIA] },
  mt_phf: { view: "mol_track", sick: true, name: "Tau filament", ad: ["A paired helical filament: two stacks of tau, wound around each other. Its shape was measured in a patient’s brain.", TAU] },

  mm_membrane: { view: "mol_membrane", name: "Membrane", text: "A double layer of lipids, with the proteins that are embedded in it.", go: "GO:0016020" },
  mm_app: { view: "mol_membrane", name: "Amyloid precursor protein", text: "A protein that crosses the membrane once. It is cut up under normal conditions. Its outer part is drawn in a simplified way.", src: UAPP },
  mm_bace: { view: "mol_membrane", name: "Beta-secretase", text: "Makes the first cut. The outer part of the protein is released, and a stub stays in the membrane.", src: UAPP },
  mm_gamma: { view: "mol_membrane", name: "Gamma-secretase", text: "Cuts the stub inside the membrane. This releases beta-amyloid 40 and beta-amyloid 42.", src: UAPP },
  mm_abeta: { view: "mol_membrane", name: "Beta-amyloid", text: "The piece that is cut free (gold). The brain makes it and clears it away again.", src: MAWU, ad: ["In the common, late form of the disease it was made at the usual rate, but cleared more slowly.", MAWU] },
  mm_fibril: { view: "mol_membrane", sick: true, name: "Beta-amyloid filament", ad: ["Copies of beta-amyloid 42 stacked in layers. Its shape was measured in human brain.", ABETA] },
};
/** The first words of each molecular view: [healthy, Alzheimer's disease], each [title, text, source]. */
export const MOL = {
  track: [["The transport track", "A microtubule with tau on it, and a kinesin motor that carries cargo. The proteins are drawn from measured structures, at one scale.", PDB], ["The track in Alzheimer’s disease", "Tau lets go of the microtubule and sticks to other tau, forming threads. Transport along the track is harmed.", NIA]],
  membrane: [["Where beta-amyloid comes from", "Two enzymes cut it out of a larger protein in the membrane. Above the membrane is the outside of the cell.", UAPP], ["Where plaques begin", "Beta-amyloid is cut out of a larger protein. In the disease it is cleared too slowly, and copies of it stack into filaments.", MAWU]],
};
/** Where abnormal tau is found at each of the six stages of Braak, as [title, text, source]. */
export const STAGES = [["I", "Abnormal tau is found almost only in the transentorhinal region, a small strip on the inner side of the temporal lobe."],
  ["II", "It reaches the entorhinal region beside that strip, and the first cells of the hippocampus."],
  ["III", "It spreads along the underside of the brain, to the fusiform and lingual gyri. The regions reached before are affected more."],
  ["IV", "It climbs the temporal lobe as far as the middle temporal gyrus, and takes in much of the insula."],
  ["V", "It fans out over the frontal, parietal and occipital lobes. The primary visual area is still almost free of it."],
  ["VI", "It reaches most of the cortex, even the primary areas, such as the one for vision."]].map(([n, text]) => [`Tau stage ${n}`, text, BRAAK]);
export const goLink = (id) => `https://www.ebi.ac.uk/QuickGO/term/${id}`;
/** What to show for a part in the current state: [text, source]. */
export const words = (p, sick) => (sick && p.ad) || [p.text, p.src ?? { name: `Gene Ontology, ${p.go}`, url: goLink(p.go) }];
export { NIA, FACT };
