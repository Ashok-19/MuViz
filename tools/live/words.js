// Finds the timed lyrics of a song by the name of its file, at lrclib.net. Only the name goes there, never the sound.
/** What may be the title in a file name, the likeliest first. */
export function guesses(file) {
  const clean = file.replace(/\.\w+$/, '').replace(/_/g, ' ').replace(/[([{][^)\]}]*[)\]}]/g, ' ').replace(/\b(full|official|lyrics?|lyrical|video|audio|songs?|hd|4k|mp3|\d+k(bps)?)\b/gi, ' ').replace(/^\s*\d+[.\s]+/, '').replace(/\s+/g, ' ').trim();
  const parts = clean.split(/\s+[-–|]\s+/).map((p) => p.trim()).filter((p) => p.length > 2); return [...new Set([clean, ...(parts.length > 1 ? [`${parts[0].split(' ').slice(0, 2).join(' ')} ${parts[1]}`, ...parts.slice(1), parts[0]] : [])])].filter(Boolean).slice(0, 5);
}
/** The timed text, or '' when nobody has one of the same length. ask: like fetch. */
export async function findWords(file, seconds, ask = fetch) {
  for (const q of guesses(file)) {
    try {
      const r = await ask(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(6000) }); if (!r.ok) continue;
      const best = (await r.json()).filter((x) => x.syncedLyrics && Math.abs(x.duration - seconds) <= 4).sort((a, b) => Math.abs(a.duration - seconds) - Math.abs(b.duration - seconds))[0]; if (best) return best.syncedLyrics;
    } catch { return ''; } // no network: the film does without
  }
  return '';
}
