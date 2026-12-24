// The sheet: one self-contained page for a person judging quality. It takes plain data and returns a string.
//
// data = {
//   title, subtitle, verdict: 'PASS' | 'FAIL' | 'NOT JUDGED',
//   rules: [{ name, status, failures: [text], note }], problems: [text],
//   traits: [name], stats: [{ name, min, max, spread, high, low }],
//   songs: [{ file, title, artist, use, duration, traits: {}, parts: [{ start, end, label, traits: {} }],
//             words: {} | null, measures: {} | null, images: [{ src, label }] }],
//   pairs: [{ a, b, d }], expectations: [{ trait, more, less, by, got, group, status, note }], limits: {}
// }
// Every field but `songs` may be left out. An image src is a data: URI or a path relative to the sheet.

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = v => String(v ?? '').replace(/[&<>"']/g, c => ESCAPES[c]);
const h = escapeHtml;

const isNumber = v => typeof v === 'number' && Number.isFinite(v);
const num = (v, digits = 2) => isNumber(v) ? v.toFixed(digits) : '-';
const clamp01 = v => Math.min(1, Math.max(0, v));
const clock = s => isNumber(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '-';
const statusClass = s => s === 'PASS' ? 'ok' : s === 'FAIL' ? 'bad' : s === 'WARNING' ? 'warn' : 'dim';

/** The page may not fetch anything, so only data URIs and plain relative paths are shown. */
export const localImage = src => typeof src === 'string' && (/^data:image\//i.test(src) || !/^\s*([a-z][a-z0-9+.-]*:|[\\/]{2})/i.test(src));

const CSS = `
:root { color-scheme: light dark; --bg: #fff; --fg: #16181c; --dim: #6b7078; --line: #d9dce1; --bar: #3567b0;
  --bad: #b3261e; --ok: #25713a; --warn: #8a5a00; }
@media (prefers-color-scheme: dark) {
  :root { --bg: #14161a; --fg: #e6e8eb; --dim: #969ca5; --line: #30343b; --bar: #7aa8ea; --bad: #ff8a80; --ok: #7fd18f; --warn: #e8b860; }
}
body { background: var(--bg); color: var(--fg); font: 13px/1.4 system-ui, sans-serif; margin: 16px; }
h1 { font-size: 18px; margin: 0 0 4px; } h2 { font-size: 14px; margin: 22px 0 6px; }
.ok { color: var(--ok); } .bad { color: var(--bad); } .warn { color: var(--warn); } .dim { color: var(--dim); }
.scroll { overflow: auto; max-width: 100%; max-height: 90vh; }
table { border-collapse: collapse; font-variant-numeric: tabular-nums; }
th, td { border: 1px solid var(--line); padding: 3px 6px; text-align: left; vertical-align: top; }
th { font-weight: 600; background: var(--bg); position: sticky; top: 0; z-index: 2; }
td.name { position: sticky; left: 0; background: var(--bg); z-index: 1; min-width: 150px; max-width: 240px; overflow-wrap: anywhere; }
.val { min-width: 46px; } .track { height: 6px; background: var(--line); margin-top: 2px; } .fill { height: 6px; background: var(--bar); }
.cell { text-align: right; position: relative; min-width: 34px; }
.cell i { position: absolute; inset: 0; background: var(--bar); } .cell span { position: relative; }
.cell.bad { outline: 2px solid var(--bad); outline-offset: -2px; font-weight: 700; }
svg { display: block; } svg rect.v { fill: var(--bar); } svg line { stroke: var(--line); } svg text { fill: var(--dim); font-size: 9px; }
img { max-width: 240px; max-height: 135px; display: block; }
.shots { display: flex; gap: 6px; } figure { margin: 0; } figcaption { color: var(--dim); font-size: 11px; }
ul { margin: 4px 0; padding-left: 20px; }
`;

const table = (head, rows) => `<div class="scroll"><table><thead><tr>${head.map(c => `<th>${c}</th>`).join('')}</tr></thead>`
  + `<tbody>${rows.join('')}</tbody></table></div>`;

const songName = s => s?.title || s?.file || '?';

function rulesBlock(rules) {
  // Failures first: that is what the reader came for.
  const order = { FAIL: 0, WARNING: 1, 'n/a': 2, PASS: 3 };
  return [...rules].sort((a, b) => order[a.status] - order[b.status]).map(r =>
    `<div><b class="${statusClass(r.status)}">${h(r.status)}</b> ${h(r.name)}${r.note ? ` <span class="dim">(${h(r.note)})</span>` : ''}`
    + (r.failures?.length ? `<ul>${r.failures.map(f => `<li>${h(f)}</li>`).join('')}</ul>` : '') + '</div>').join('');
}

function expectationsBlock(list, songs) {
  if (!list.length) return '';
  const name = f => h(songName(songs.find(s => s.file === f) || { file: f }));
  const rank = e => e.status === 'FAIL' ? 0 : 1;
  const ran = list.filter(e => e.status !== 'skipped'), skipped = list.length - ran.length;
  const rows = ran.sort((a, b) => String(a.group).localeCompare(String(b.group)) || rank(a) - rank(b)).map(e =>
    `<tr><td class="${statusClass(e.status)}">${h(e.status)}</td><td>${h(e.group || '-')}</td><td>${h(e.trait)}</td>`
    + `<td>${name(e.more)}</td><td>${name(e.less)}</td><td>${h(e.by)}</td><td>${num(e.got)}</td><td>${h(e.note)}</td></tr>`);
  return `<h2>Expectations</h2>${ran.length ? table(['', 'songs', 'trait', 'more in', 'than in', 'by at least', 'got', ''], rows) : ''}`
    + (skipped ? `<div class="dim">${skipped} skipped: not in this run, or no traits to judge.</div>` : '');
}

/** One strip per trait across the song's length; the darker a block, the higher the value in that part. */
function partsStrip(song, traits) {
  const parts = (song.parts || []).filter(p => isNumber(p.start) && isNumber(p.end) && p.end > p.start);
  if (!parts.length) return '<span class="dim">no parts</span>';
  const width = 360, row = 5, top = 11, end = Math.max(isNumber(song.duration) ? song.duration : 0, ...parts.map(p => p.end));
  const height = top + Math.max(1, traits.length) * row;
  const blocks = parts.map(p => {
    const x = p.start / end * width, w = (p.end - p.start) / end * width;
    const values = traits.filter(t => isNumber(p.traits?.[t]));
    const tip = [`${clock(p.start)}-${clock(p.end)} ${p.label ?? ''}`, ...values.map(t => `${t} ${num(p.traits[t])}`)].join('\n');
    const rects = traits.map((t, i) => isNumber(p.traits?.[t])
      ? `<rect class="v" x="${x.toFixed(1)}" y="${top + i * row}" width="${w.toFixed(1)}" height="${row - 1}" `
        + `fill-opacity="${clamp01(p.traits[t]).toFixed(2)}"/>` : '').join('');
    const label = w > 24 ? `<text x="${(x + 2).toFixed(1)}" y="8">${h(String(p.label ?? '').slice(0, Math.floor(w / 5)))}</text>` : '';
    return `<g><title>${h(tip)}</title><rect x="${x.toFixed(1)}" y="0" width="${w.toFixed(1)}" height="${height}" fill="transparent"/>`
      + `${rects}<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="0" y2="${height}"/>${label}</g>`;
  }).join('');
  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="parts over time">${blocks}</svg>`;
}

const bar = v => isNumber(v)
  ? `${num(v)}<div class="track"><div class="fill" style="width:${(clamp01(v) * 100).toFixed(0)}%"></div></div>`
  : '<span class="bad">-</span>';

function images(list) {
  return `<div class="shots">${(list || []).filter(i => localImage(i?.src)).map(i =>
    `<figure><img src="${h(i.src)}" alt="${h(i.label)}" loading="lazy"><figcaption>${h(i.label)}</figcaption></figure>`).join('')}</div>`;
}

function songsBlock(songs, traits) {
  const shots = songs.some(s => s.images?.length);
  const rows = songs.map((s, i) =>
    `<tr><td class="name"><b>${i + 1}. ${h(songName(s))}</b><br><span class="dim">${h(s.artist)}<br>${h(s.use)}, ${clock(s.duration)}</span></td>`
    + traits.map(t => `<td class="val">${bar(s.traits?.[t])}</td>`).join('')
    + `<td>${partsStrip(s, traits)}</td>${shots ? `<td>${images(s.images)}</td>` : ''}</tr>`);
  const head = ['song', ...traits.map(h), 'parts over time', ...(shots ? ['pictures'] : [])];
  return `<h2>Songs</h2>${table(head, rows)}`
    + '<div class="dim">In "parts over time" each line is one trait, in the order of the columns. Darker is higher. Hover a part for its values.</div>';
}

function distanceBlock(songs, pairs, limits) {
  if (!pairs.length) return '';
  const d = new Map(pairs.flatMap(p => [[`${p.a},${p.b}`, p.d], [`${p.b},${p.a}`, p.d]]));
  const top = Math.max(...pairs.map(p => p.d), 1e-6);
  const rows = songs.map((s, i) => `<tr><td class="name">${i + 1}. ${h(songName(s))}</td>` + songs.map((_, j) => {
    const v = d.get(`${i},${j}`);
    if (v === undefined) return '<td class="cell dim">-</td>';
    const close = v < (limits?.apart ?? 0.15) - 1e-9;
    return `<td class="cell${close ? ' bad' : ''}"><i style="opacity:${(v / top * 0.55).toFixed(2)}"></i><span>${num(v)}</span></td>`;
  }).join('') + '</tr>');
  return `<h2>Distances</h2><div class="dim">Root mean square difference of the traits. Darker is further apart; outlined pairs are too close.</div>`
    + table(['', ...songs.map((_, i) => i + 1)], rows);
}

function spreadBlock(stats, limits) {
  if (!stats.length) return '';
  const rows = stats.map(t => `<tr><td>${h(t.name)}</td><td>${num(t.min)}</td><td>${num(t.max)}</td>`
    + `<td class="${t.spread < (limits?.spread ?? 0.35) - 1e-9 ? 'bad' : ''}">${num(t.spread)}</td>`
    + `<td>${num(t.high * 100, 0)}%</td><td>${num(t.low * 100, 0)}%</td></tr>`);
  return `<h2>Spread per trait</h2>${table(['trait', 'lowest', 'highest', 'spread', 'songs high', 'songs low'], rows)}`;
}

/** Raw readings (measures, words), folded away: they explain a trait that looks wrong. */
function rawBlock(songs, key, title) {
  const names = [...new Set(songs.flatMap(s => Object.keys(s[key] || {})))];
  if (!names.length) return '';
  const show = v => isNumber(v) ? String(+v.toPrecision(3))
    : v && typeof v === 'object' ? Object.entries(v).filter(([, x]) => x).map(([k, x]) => `${k} ${show(x)}`).join(', ') : String(v ?? '-');
  const rows = songs.map((s, i) => `<tr><td class="name">${i + 1}. ${h(songName(s))}</td>`
    + names.map(n => `<td>${h(show(s[key]?.[n]))}</td>`).join('') + '</tr>');
  return `<details><summary>${h(title)}</summary>${table(['song', ...names.map(h)], rows)}</details>`;
}

export function renderSheet(data) {
  const songs = data.songs || [], traits = data.traits || [...new Set(songs.flatMap(s => Object.keys(s.traits || {})))];
  const verdict = data.verdict || 'NOT JUDGED', problems = data.problems || [], title = data.title || 'Exam';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: 'self' file:; style-src 'unsafe-inline'">
<title>${h(title)}</title><style>${CSS}</style></head><body>
<h1>${h(title)}: <span class="${statusClass(verdict)}">${h(verdict)}</span></h1>
<div class="dim">${h(data.subtitle)}</div>
${problems.length ? `<h2 class="bad">Problems</h2><ul>${problems.map(p => `<li>${h(p)}</li>`).join('')}</ul>` : ''}
<h2>Rules</h2>${rulesBlock(data.rules || [])}
${expectationsBlock(data.expectations || [], songs)}
${songsBlock(songs, traits)}
${distanceBlock(songs, data.pairs || [], data.limits)}
${spreadBlock(data.stats || [], data.limits)}
<h2>Raw readings</h2>
${rawBlock(songs, 'words', 'What the words say')}
${rawBlock(songs, 'measures', 'Measures of the whole song')}
</body></html>
`;
}
