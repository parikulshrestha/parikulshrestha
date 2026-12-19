// Render daily public GitHub contributions without external dependencies.
const fs = require('node:fs');
const path = require('node:path');

function attributes(tag) {
  return Object.fromEntries([...tag.matchAll(/([\w:-]+)="([^"]*)"/g)]
    .map(([, key, value]) => [key, value]));
}

function dailyCounts(html, today = new Date(), days = 30) {
  const cells = new Map();
  const tips = new Map();
  for (const [tag] of html.matchAll(/<td\b[^>]*>/g)) {
    const a = attributes(tag);
    if (a['data-date'] && a.id) cells.set(a['data-date'], a.id);
  }
  for (const [, tag, content] of html.matchAll(/(<tool-tip\b[^>]*>)([\s\S]*?)<\/tool-tip>/g)) {
    const a = attributes(tag);
    if (a.for) tips.set(a.for, content.replace(/<[^>]*>/g, '').trim());
  }
  return Array.from({ length: days }, (_, i) => {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() - (days - 1 - i));
    const iso = date.toISOString().slice(0, 10);
    const tip = tips.get(cells.get(iso)) || '';
    const match = tip.match(/^(\d+) contributions? on\b/i);
    if (match) return { date: iso, count: Number(match[1]) };
    if (/^No contributions on\b/i.test(tip)) return { date: iso, count: 0 };
    throw new Error(`Missing or unrecognized contribution count for ${iso}`);
  });
}

function render(points) {
  const ceiling = Math.max(4, Math.ceil(Math.max(...points.map(p => p.count)) / 4) * 4);
  const left = 90, right = 1150, top = 112, bottom = 288;
  const coords = points.map((p, i) => [
    left + i * (right - left) / (points.length - 1),
    bottom - p.count * (bottom - top) / ceiling
  ]);
  const line = coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const grid = Array.from({ length: 5 }, (_, i) => {
    const y = bottom - i * (bottom - top) / 4;
    return `<path d="M${left} ${y} H${right}" stroke="#563044" stroke-opacity=".65"/><text x="72" y="${y + 4}" text-anchor="end">${ceiling * i / 4}</text>`;
  }).join('');
  const labels = [0, 7, 14, 21, points.length - 1].map(i => {
    const label = new Date(points[i].date + 'T00:00:00Z')
      .toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    return `<text x="${coords[i][0].toFixed(1)}" y="313" text-anchor="middle">${label}</text>`;
  }).join('');
  const dots = coords.map(([x, y], i) => points[i].count
    ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="#E5B5C7" stroke="#451126" stroke-width="2"/>` : '').join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="360" viewBox="0 0 1200 360" role="img" aria-label="Progress Over Time: daily public GitHub contributions">
<defs>
<linearGradient id="bg" x2="1" y2="1"><stop stop-color="#10070C"/><stop offset="1" stop-color="#451126"/></linearGradient>
<linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#C77B9B" stop-opacity=".45"/><stop offset="1" stop-color="#C77B9B" stop-opacity=".02"/></linearGradient>
</defs>
<rect width="1200" height="360" rx="18" fill="url(#bg)"/>
<text x="40" y="49" font-family="Georgia,serif" font-size="34" fill="#F8F0F3">Progress Over Time</text>
<text x="41" y="76" font-family="Arial,sans-serif" font-size="15" fill="#E5B5C7">Daily public GitHub contributions · Last 30 days</text>
<g font-family="Arial,sans-serif" font-size="13" fill="#B6A3AC">${grid}${labels}</g>
<polygon points="${left},${bottom} ${line} ${right},${bottom}" fill="url(#area)"/>
<polyline points="${line}" fill="none" stroke="#E5B5C7" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
${dots}
<text x="40" y="343" font-family="Arial,sans-serif" font-size="12" fill="#B6A3AC">Source: public GitHub contribution calendar · UTC</text>
</svg>`;
}

async function main() {
  const output = process.argv[2];
  if (!output) throw new Error('Provide an output SVG path');
  const response = await fetch('https://github.com/users/parikulshrestha/contributions', {
    headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'en-US' },
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) throw new Error(`GitHub calendar returned HTTP ${response.status}`);
  const points = dailyCounts(await response.text());
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, render(points), 'utf8');
}

module.exports = { dailyCounts, render };
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
