// What kind of song is this? Its temper is read from the sound, and then from its words when there are any.
// Everything that is built later (space, light, colour, pace, cuts) follows from the few numbers worked out here.
import { clamp, mix } from './tools.js';

// What words do to a world. `does` moves it, `is` puts a thing in it, `feel` makes it lighter or darker in heart, `heat` calmer or wilder.
const W = (re, does, is, feel = 0, heat = 0) => ({ re, does, is, feel, heat }), b = s => new RegExp(`(?<![\\p{L}\\p{M}])(?:${s})(?![\\p{L}\\p{M}])`, 'giu');
export const WORDS = [
  W(b('falls?|falling|fell|down|sink\\w*|low|heavy|autumn'), 'fall', null, -.4),
  W(b('drown\\w*|sea|ocean|waves?|water|river|rain\\w*|tears?|cry\\w*|cried|flood\\w*|mar|agua|lluvia|mazhai|baarish|kadal|samundar|aansu') , 'flood', null, -.35),
  W(/மழை|கடல்|அலை|கண்ணீர்|बारिश|समंदर|आँसू|आंसू/gu, 'flood', null, -.3),
  W(b('fly\\w*|flew|high|higher|rise|rising|up|wings?|birds?|sky|heaven\\w*|vuelo|cielo|vaanam|parava\\w*|aasma+n'), 'rise', 'bird', .35, .1), W(/வானம்|பறவை|आसमान|उड़/gu, 'rise', 'bird', .3),
  W(b('burn\\w*|fires?|flames?|hot|heat|blaze|ashes|smoke|fuego|thee|aag|neruppu'), 'burn', 'flame', -.05, .4), W(/தீ(?![\u0B80-\u0BFF])|நெருப்பு|आग/gu, 'burn', 'flame', 0, .4),
  W(b('break\\w*|broke\\w*|torn|tear|apart|shatter\\w*|crash\\w*|fight\\w*|war|kill\\w*|gun|shoot|hit|smash'), 'shatter', 'bolt', -.35, .45),
  W(b('grow\\w*|flowers?|rose|roses|garden|bloom\\w*|spring|petals?|gabriela|flor|phool|malar|poo'), 'bloom', 'flower', .35), W(/பூ(?![\u0B80-\u0BFF])|மலர்|फूल/gu, 'bloom', 'flower', .35),
  W(b('hearts?|love\\w*|lover|kiss\\w*|touch|together|darling|baby|hold me|kadhal|kaadhal|dil|pyaa?r|ishq|mohabbat|amor|corazon'), 'meet', 'heart', .22), W(/காதல்|முத்த|இதய|दिल|प्यार|इश्क/gu, 'meet', 'heart', .22),
  W(b('alone|lonely|without|gone|miss|anymore|goodbye|leave|leaving|left|used to|never|lost|empty|nobody|tanha|akela'), 'part', 'figure', -.75, -.15), W(/தனிமை|பிரிவு|तन्हा|अकेल/gu, 'part', 'figure', -.6),
  W(b('danc\\w*|party|move|groove|shake|baila\\w*|naach\\w*|nach|celebrat\\w*|fiesta|monica|kuthu|aattam'), 'dance', null, .5, .35), W(/ஆட்ட|கூத்து|नाच/gu, 'dance', null, .5, .35),
  W(b('run\\w*|drive|driving|road|car|cars|fast|speed|ride|highway|chase\\w*|race|train'), 'run', null, .05, .3),
  W(b('shine\\w*|shining|lights?|sun|sunshine|bright\\w*|gold\\w*|day|morning|dawn|summer|sol|sona|suraj'), 'dawn', 'sun', .45), W(/சூரிய|தங்க|सूरज|सोना/gu, 'dawn', 'sun', .4),
  W(b('night|nights|dark\\w*|shadows?|midnight|black|blinding|blind\\w*|noche|raat|iravu'), 'dusk', null, -.12), W(/இரவு|ராத்திரி|रात/gu, 'dusk', null, -.1),
  W(b('dreams?|dreaming|sleep\\w*|float\\w*|cloud\\w*|space|stars?|kanavu|sapna|sapne|sueño'), 'float', 'star', .15, -.3), W(/கனவு|நட்சத்திர|सपन|तार/gu, 'float', 'star', .15, -.3),
  W(b('moon|moonlight|nila|nilave|chaand|chand|luna|pogathe\\w*'), 'float', 'moon', 0, -.2), W(/நிலவ|நிலா|चाँद|चांद/gu, 'float', 'moon', 0, -.2),
  W(b('eyes?|see|look\\w*|watch\\w*|stare|ojos|kann?gal|kan|aankh\\w*'), null, 'eye'), W(/கண்(?!ணீர்)|आँख|आंख|नज़र/gu, null, 'eye'),
  W(b('king|queen|crown|throne|god|gods|legend|boss|rap god|raja|rani'), 'rise', 'crown', .1, .3),
  W(b('devil|monster|demon|beast|hell|evil|slave|master|sin\\w*|blood|mask|puppet|villain'), 'shatter', 'head', -.3, .4),
  W(b('face|girl|boy|woman|man|she|he|mona|beaut\\w*|doll|body|skin|hair|ponnu|ladki'), null, 'head', .05),
  W(b('home|house|door|room|window|wall|walls|street|casa|ghar|veedu'), null, 'door', .05, -.1),
  W(b('city|cities|town|downtown|towers?|building|paulo|york|tokyo|paris|london|mumbai|chennai'), 'run', 'tower', 0, .15),
  W(b('mountains?|hill|stone|rock|desert|sand|earth|ground'), null, 'peak'), W(b('trees?|forest|jungle|woods|leaves|roots?|kaadu'), 'bloom', 'tree', .1), W(/காடு|மரம்|जंगल|पेड़/gu, 'bloom', 'tree', .1),
  W(b('snow|ice|cold|winter|frozen|freez\\w*|christmas'), 'freeze', null, -.3, -.2), W(b('time|clock|hours?|minutes?|forever|always|wait\\w*|remember|memor\\w*|yesterday|yaad'), 'turn', 'rings', -.12, -.1),
  W(b('machine\\w*|robot\\w*|computer|digital|code|electric\\w*|system|laptop|phone|rap'), 'glitch', 'engine', 0, .3), W(b('diamond\\w*|money|rich|jewel\\w*|pearl\\w*|glass|crystal\\w*|mirror\\w*'), null, 'gem', .1, .1),
  W(b('sad|sorrow|pain\\w*|hurt\\w*|sorry|die|dying|dead|death|grave|funeral|lonely|broken heart|requiem|elegy|dard|gham|sogam'), 'fall', null, -.9, -.25), W(/வலி|சோக|दर्द|ग़म|गम/gu, 'fall', null, -.8, -.2),
  W(b('happy|smile\\w*|laugh\\w*|joy|fun|good|great|beautiful|wonderful|lullaby|sweet|khushi|magizh\\w*'), 'bloom', null, .7, .05)
];
// A genre written in the file nudges the reading; it never decides alone.
const GENRES = [[/metal|hardcore|punk|grunge/i, { power: .3, grit: .35, joy: -.2 }], [/rock/i, { power: .1, grit: .15 }], [/classical|orchestr|opera|soundtrack|score/i, { power: -.15, machine: -.4, grit: -.2 }], [/ambient|new age|chill|sleep|meditat/i, { power: -.3, machine: .05 }], [/folk|acoustic|country|singer/i, { machine: -.4, power: -.1 }], [/blues|sad|ballad/i, { joy: -.25, power: -.1 }], [/hip.?hop|rap|trap|drill/i, { machine: .15, power: .05 }], [/techno|house|trance|edm|dance|electro|dubstep|bass/i, { machine: .35, power: .1 }], [/jazz|swing|lounge/i, { machine: -.3 }], [/latin|reggae|afro|salsa|bhangra|kuthu/i, { joy: .2 }], [/devotional|gospel|bhajan|carnatic/i, { machine: -.3, joy: .1 }]];

export function read(map, info = {}) {
  const r = map.raw || { rms: -14, crest: 14, flat: .4, clear: 1.1, hits: 4, hats: 3 }, loud = clamp((r.rms + 26) / 16), noise = clamp(r.flat / .6), dense = clamp((21 - r.crest) / 10.5), pure = clamp((r.clear - .7) / 1.2);
  let bpm = map.bpm; while (bpm < 70) bpm *= 2; while (bpm > 150) bpm /= 2;
  let power = clamp(.42 * loud + .33 * noise + .25 * dense), grit = clamp((noise - .55) * 1.6 + (loud - .6) * .5), machine = clamp(.15 + .5 * dense + .35 * noise - .35 * pure + .15 * ((map.steady ?? .7) - .7)), air = clamp((map.mood?.air ?? .6) / 1.05), low = clamp((map.mood?.low ?? .5) * 1.7 - .35);
  const pace = clamp((bpm - 70) / 75), swing = clamp((map.mood?.swing ?? .4) / .7);
  let joy = .5 + ((map.key?.lean ?? .5) - .5) * .5 + (pace - .5) * .16 * power + (air - .6) * .12;
  // The words count for more than the chords: plenty of sad songs are in a major key.
  const title = `${info.title || ''}`, text = info.words || '', count = Math.max(1, text.split(/\s+/).length), does = {}, is = {}; let feel = 0, heat = 0, seen = 0;
  for (const w of WORDS) {
    const a = (title.match(w.re) || []).length, n = (text.match(w.re) || []).length / count * 100, k = a * 1.7 + Math.min(2.2, n * .75); if (!k) continue;
    if (w.does) does[w.does] = (does[w.does] || 0) + k; if (w.is) is[w.is] = (is[w.is] || 0) + (a * 2.4 + Math.min(1.6, n * .55)); feel += w.feel * k; heat += w.heat * k; seen += k;
  }
  if (seen) { const trust = clamp(seen / 3); joy += feel / Math.max(1.4, seen) * .62 * trust; power = clamp(power + heat / Math.max(2, seen) * .16 * trust); }
  for (const [re, d] of GENRES) if (re.test(info.genre || '')) { power = clamp(power + (d.power || 0)); grit = clamp(grit + (d.grit || 0)); machine = clamp(machine + (d.machine || 0)); joy += d.joy || 0; }
  joy = clamp(joy);
  // Without words the sound itself says what happens in the world.
  const m = { fall: (1 - joy) * (1 - power), float: (1 - power) * (1 - pace) * .9 + pure * .2, rise: joy * .5 + swing * .4, shatter: grit * .9 + power * .2, bloom: joy * (1 - grit) * .8, dance: joy * power * pace, run: pace * power * .8, turn: .35, glitch: machine * grit * .8, dusk: (1 - joy) * .4, dawn: joy * .5 * (1 - power), flood: (1 - joy) * (1 - grit) * .5 };
  for (const k in m) does[k] = (does[k] || 0) + m[k] * (seen ? .45 : 1.2);
  return { power, joy, grit, machine, air, low, pace, swing, pure, loud, bpm, voice: map.mood?.voice ?? .4, does, is, sad: clamp((.46 - joy) * 2.6) * clamp(1.25 - power * .75), tender: clamp((1 - power) * 1.5 - .25) * (1 - grit), wild: clamp(power * 1.6 - .75) * (.5 + .5 * grit) };
}
export const strongest = (o, n = 2) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
void mix;
