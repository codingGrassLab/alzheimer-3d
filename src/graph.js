/** The small graph of CA1 neurons in 40 donated brains, as the inside of an SVG of 320 x 150. Data: scripts/make_ca1.py */
export function drawCounts({ points }) {
  const X = (v) => 26 + v * 286, Y = (v) => 124 - v * 17, n = points.length, r = (v) => v.toFixed(1), median = (a) => { const s = [...a].sort((p, q) => p - q), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
  const cuts = [0, Math.ceil(n / 3), Math.ceil(n / 3) + Math.floor(n / 3), n], thirds = [0, 1, 2].map((k) => points.slice(cuts[k], cuts[k + 1])); // points come sorted by progression
  return `<text x="0" y="10">CA1 neurons for each inhibitory neuron</text>
    <line class="axis" x1="26" y1="124" x2="312" y2="124"/>${[0, 2, 4, 6].map((v) => `<text x="18" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join("")}
    ${points.map(([x, y]) => `<circle class="dot" cx="${r(X(x))}" cy="${r(Y(y))}" r="4"/>`).join("")}
    ${thirds.map((t) => { const y = r(Y(median(t.map((p) => p[1])))); return `<line class="mid" x1="${r(X(t[0][0]))}" x2="${r(X(t.at(-1)[0]))}" y1="${y}" y2="${y}"/>`; }).join("")}
    <text x="26" y="142">earlier</text><text x="169" y="142" text-anchor="middle">progress of the disease</text><text x="312" y="142" text-anchor="end">later</text>`;
}
