// Reads a song's own labels (title, artist, cover) and, for MP4 files, lifts out the sound if the browser can't open them itself.
const txt = (u8, enc = 'utf-8') => new TextDecoder(enc).decode(u8).replace(/\0+$/g, '').split('\0')[0].trim();
const u32 = (b, i) => (b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3]) >>> 0;
const str = (b, i, n) => String.fromCharCode(...b.subarray(i, i + n));

export function fromName(name) {
  let s = name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').replace(/[\[(][^\])]*(official|lyric|audio|video|visuali[sz]er|4k|hd|kbps|remaster)[^\])]*[\])]/gi, '').replace(/\b(official (music )?(video|audio)|lyrical( video)?|full video song|video song|\d{2,3} ?kbps)\b/gi, '').replace(/^\s*(\d{1,2}\s*[.)-]\s*|0\d\s+)(?=\D)/, '').replace(/[\s|｜-]+$/, '').replace(/\s+/g, ' ').trim();
  const m = s.match(/^(.{2,60}?)\s[-–—]\s(.+)$/); return m ? { artist: m[1].trim(), title: m[2].trim() } : { title: s || name, artist: '' };
}

function id3(b) {
  if (str(b, 0, 3) !== 'ID3') return null; const v = b[3], size = (b[6] & 127) << 21 | (b[7] & 127) << 14 | (b[8] & 127) << 7 | b[9] & 127, out = {}; let i = 10;
  if (b[5] & 64) i += v === 4 ? (b[10] & 127) << 21 | (b[11] & 127) << 14 | (b[12] & 127) << 7 | b[13] & 127 : u32(b, 10) + 4;
  const end = Math.min(b.length, size + 10), H = v === 2 ? 6 : 10;
  while (i + H < end) {
    const id = str(b, i, v === 2 ? 3 : 4); if (!/^[A-Z0-9]{3,4}$/.test(id)) break;
    const n = v === 2 ? b[i + 3] << 16 | b[i + 4] << 8 | b[i + 5] : v === 4 ? (b[i + 4] & 127) << 21 | (b[i + 5] & 127) << 14 | (b[i + 6] & 127) << 7 | b[i + 7] & 127 : u32(b, i + 4); const d = b.subarray(i + H, Math.min(end, i + H + n)); i += H + n; if (!n) continue;
    const enc = ['latin1', 'utf-16', 'utf-16be', 'utf-8'][d[0]] || 'utf-8';
    if (/^T(IT2|T2)$/.test(id)) out.title = txt(d.subarray(1), enc); else if (/^T(PE1|P1)$/.test(id)) out.artist = txt(d.subarray(1), enc); else if (/^T(CON|CO)$/.test(id)) out.genre = txt(d.subarray(1), enc).replace(/^\((\d+)\)$/, '');
    else if ((id === 'APIC' || id === 'PIC') && !out.cover) {
      let j = 1, mime = 'image/jpeg'; if (id === 'PIC') { mime = str(d, 1, 3) === 'PNG' ? 'image/png' : mime; j = 4; } else { while (j < d.length && d[j]) j++; mime = str(d, 1, j - 1) || mime; j++; } j++;
      if (d[0] === 1 || d[0] === 2) { while (j + 1 < d.length && (d[j] || d[j + 1])) j += 2; j += 2; } else { while (j < d.length && d[j]) j++; j++; } if (d.length - j > 100) out.cover = new Blob([d.slice(j)], { type: mime });
    }
  }
  return out;
}

function flac(b) {
  if (str(b, 0, 4) !== 'fLaC') return null; const out = {}; let i = 4, last = false; const le = k => b[k] | b[k + 1] << 8 | b[k + 2] << 16 | b[k + 3] << 24;
  while (!last && i + 4 < b.length) {
    last = !!(b[i] & 128); const type = b[i] & 127, n = b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3], s = i + 4; i = s + n; if (i > b.length) break;
    if (type === 4) { let j = s + 4 + le(s), c = le(j); j += 4; while (c-- > 0 && j < i) { const l = le(j), t = txt(b.subarray(j + 4, j + 4 + l)); j += 4 + l; const m = t.match(/^(title|artist|genre)=(.*)$/i); if (m) out[m[1].toLowerCase()] ??= m[2]; } }
    if (type === 6 && !out.cover) { let j = s + 4; const ml = u32(b, j), mime = str(b, j + 4, ml); j += 4 + ml; j += 4 + u32(b, j) + 16; const l = u32(b, j); out.cover = new Blob([b.slice(j + 4, j + 4 + l)], { type: mime }); }
  }
  return out;
}

// ── MP4 ──
function* boxes(b, i, end) { while (i + 8 <= end) { let n = u32(b, i), h = 8; if (n === 1) { n = u32(b, i + 8) * 4294967296 + u32(b, i + 12); h = 16; } else if (n === 0) n = end - i; if (n < h || i + n > end + 8) return; yield { type: str(b, i + 4, 4), a: i + h, z: Math.min(end, i + n) }; i += n; } }
function find(b, from, ...path) { let r = from; for (const p of path) { let hit = null; for (const x of boxes(b, r.a, r.z)) if (x.type === p) { hit = x; break; } if (!hit) return null; r = p === 'meta' ? { a: hit.a + 4, z: hit.z } : hit; } return r; }
export const isMp4 = b => str(b, 4, 4) === 'ftyp';
function mp4(b) {
  if (!isMp4(b)) return null; const out = {}, l = find(b, { a: 0, z: b.length }, 'moov', 'udta', 'meta', 'ilst'); if (!l) return out;
  for (const x of boxes(b, l.a, l.z)) { const d = find(b, x, 'data'); if (!d) continue; const v = b.subarray(d.a + 8, d.z); if (x.type === '\xa9nam') out.title = txt(v); if (x.type === '\xa9ART') out.artist = txt(v); if (x.type === '\xa9gen') out.genre = txt(v); if (x.type === 'covr' && v.length > 100) out.cover = new Blob([v.slice()], { type: v[0] === 0x89 ? 'image/png' : 'image/jpeg' }); }
  return out;
}
/** Pull the AAC track out of an MP4, video or not, as a plain .aac stream that every browser can decode. */
export function aacFromMp4(b) {
  const moov = find(b, { a: 0, z: b.length }, 'moov'); if (!moov) return null;
  for (const trak of boxes(b, moov.a, moov.z)) {
    if (trak.type !== 'trak') continue; const h = find(b, trak, 'mdia', 'hdlr'); if (!h || str(b, h.a + 8, 4) !== 'soun') continue;
    const st = find(b, trak, 'mdia', 'minf', 'stbl'), sd = st && find(b, st, 'stsd'); if (!sd || str(b, sd.a + 12, 4) !== 'mp4a') continue;
    // AudioSpecificConfig: descriptor tag 5 inside esds
    let e = -1; for (let i = sd.a; i < sd.z - 4; i++) if (str(b, i, 4) === 'esds') { e = i + 8; break; } if (e < 0) continue; let c = null;
    for (let i = e; i < Math.min(sd.z, e + 80); i++) if (b[i] === 5) { let j = i + 1, n = 0; while (b[j] & 128) j++; n = b[j]; if (n >= 2 && n < 40) { c = b.subarray(j + 1, j + 1 + n); break; } } if (!c) continue;
    let type = c[0] >> 3, sf = (c[0] & 7) << 1 | c[1] >> 7, ch = c[1] >> 3 & 15; if (type === 5 || type === 29) type = 2; if (type < 1 || type > 4 || sf > 12) continue;
    const T = n => find(b, st, n), sz = T('stsz'), sc = T('stsc'), co = T('stco') || T('co64'), wide = !T('stco'); if (!sz || !sc || !co) continue;
    const fixed = u32(b, sz.a + 4), n = u32(b, sz.a + 8), size = i => fixed || u32(b, sz.a + 12 + i * 4), chunks = u32(b, co.a + 4), runs = u32(b, sc.a + 4); let total = 0; for (let i = 0; i < n; i++) total += size(i) + 7;
    const out = new Uint8Array(total); let o = 0, s = 0, r = 0;
    for (let k = 1; k <= chunks && s < n; k++) {
      while (r + 1 < runs && u32(b, sc.a + 8 + (r + 1) * 12) <= k) r++; const per = u32(b, sc.a + 12 + r * 12); let p = wide ? u32(b, co.a + 8 + (k - 1) * 8) * 4294967296 + u32(b, co.a + 12 + (k - 1) * 8) : u32(b, co.a + 8 + (k - 1) * 4);
      for (let q = 0; q < per && s < n; q++, s++) { const z = size(s), L = z + 7; out.set([0xff, 0xf1, (type - 1) << 6 | sf << 2 | ch >> 2, (ch & 3) << 6 | L >> 11, L >> 3 & 255, (L & 7) << 5 | 31, 0xfc], o); out.set(b.subarray(p, p + z), o + 7); p += z; o += L; }
    }
    return out;
  }
  return null;
}

export function readTags(buf, name) { const b = new Uint8Array(buf), guess = fromName(name); let t = null; try { t = id3(b) || flac(b) || mp4(b); } catch { t = null; } return { title: t?.title || guess.title, artist: t?.artist || (t?.title ? '' : guess.artist), cover: t?.cover || null, genre: t?.genre || '' }; }
