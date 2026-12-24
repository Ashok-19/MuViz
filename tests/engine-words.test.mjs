// Every sentence here was made up for the test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readWords } from '../static/muviz/engine/words.js';
import { ENTRIES } from '../static/muviz/engine/lexicon.js';

const read = (...texts) => readWords({ lines: texts.map((w, i) => ({ t: i * 4, w })) });
const neutral = r => r.feel === 0 && r.heat === 0 && r.near === .5 && Object.values(r.images).every(v => v === 0);

// Per language: sentences of four kinds, and the picture each set must call up.
const SETS = {
  en: {
    sad: ['I cried alone and the tears would not stop', 'nothing but sorrow since you said goodbye', 'my broken heart is so lonely'],
    happy: ['we are smiling and laughing in the sunshine', 'what a wonderful happy day for us', 'so much joy, we are glad and free'],
    calm: ['softly and slowly the quiet lake is sleeping', 'a gentle whisper in the still silence', 'rest your head, peaceful and calm'],
    wild: ['jump and shout, the crowd is going crazy', 'bombs explode and the thunder screams', 'fight with rage, run fast into the fire'],
    close: ['whisper to me, my darling, hold me', 'your lips, your kiss, you in my arms'],
    crowd: ['everybody in the club put your hands up', 'we are the kings and the crowd knows our name'],
    images: [['the river runs down to the ocean', 'water'], ['neon on the city streets at midnight', 'city']],
  },
  ta: {
    sad: ['நான் தனிமையில் அழுதேன் கண்ணீர் விட்டு', 'naan thaniya azhuthen, ennoda nenju valikkudhu', 'en manasu sogam, nee pirinju pona'],
    happy: ['என் சந்தோஷம் உன் சிரிப்பு', 'enakku romba santhosham, un siripu azhagu', 'magizhchi thaan, engal aanandham'],
    calm: ['மெல்ல தூங்கு தாலாட்டு', 'amaidhi amaidhi, mella thoongu en chellame', 'mounam pesum iravil urakkam'],
    wild: ['ஆட்டம் போடு குத்து கொண்டாட்டம்', 'vaada machan kuthu aattam, thalaivan mass da', 'sandai porkalam, veeran neruppu da'],
    close: ['kanne en uyire unakku oru mutham', 'உன் இதழ் எனக்கு மட்டும்'],
    crowd: ['namma ooru thiruvizha kondattam da', 'engal thalaivan vetri, visil adi'],
    images: [['கடலில் அலைகள் மழையில் நனைந்து', 'water'], ['vaanathil parakkum paravai pola', 'sky']],
  },
  hi: {
    sad: ['मैं अकेला रोया, आंसू रुके नहीं', 'mera dil toota, main tanha reh gaya', 'teri judai ka dard aur gham'],
    happy: ['आज खुशी है, तेरी मुस्कान सुंदर', 'main bahut khush hoon, yeh khushi hai', 'hansi aur muskaan se jeevan sundar'],
    calm: ['धीरे धीरे नींद में सुकून', 'khamoshi mein dheere so ja, sukoon hai', 'lori sunke neend aaye'],
    wild: ['नाचो झूमो धमाल जश्न', 'naacho sab, party mein dhamaka, shor machao', 'jung hai, aag laga do, hum ladenge'],
    close: ['teri saansein meri baahon mein, sanam', 'तेरे होंठ, तेरी आँखें, मेरी जान'],
    crowd: ['hum sab ka jashn, party mein dhamaal', 'हम जीत का जश्न मनाएं, धूम'],
    images: [['समंदर की लहरें और बारिश', 'water'], ['aasmaan mein baadal, panchhi udaan bhare', 'sky']],
  },
  es: {
    sad: ['estoy triste y lloro en mi soledad', 'el dolor de tu adiós me hace llorar', 'mis lágrimas caen, perdí el amor'],
    happy: ['qué feliz estoy con tu sonrisa', 'la alegría llena mi casa, somos felices', 'tu risa hermosa me da felicidad'],
    calm: ['duerme despacio en silencio y paz', 'un susurro suave y tranquilo', 'calma, mi niña, a dormir'],
    wild: ['baila en la fiesta, grita con la gente', 'fuego y guerra, la rabia grita fuerte', 'loco por la rumba, todos bailando'],
    close: ['abrázame y bésame despacio, cariño', 'tus labios y tus ojos para mí'],
    crowd: ['toda la gente en la fiesta grita', 'somos los reyes, la multitud baila con nosotros'],
    images: [['la lluvia cae sobre el mar', 'water'], ['las calles de la ciudad y mi barrio', 'city']],
  },
  pt: {
    sad: ['estou triste e choro na solidão', 'a dor do adeus me faz chorar', 'minhas lágrimas, perdi o meu amor'],
    happy: ['que feliz eu estou com o teu sorriso', 'a alegria é linda, somos felizes', 'seu riso bonito me dá felicidade'],
    calm: ['dorme devagar no silêncio e na paz', 'um sussurro suave e tranquilo', 'calma, meu bem, vai dormir'],
    wild: ['dança na balada, grita com a galera', 'fogo e guerra, a raiva grita forte', 'doido no carnaval, todo mundo dançando'],
    close: ['me abraça e me beija devagarinho, carinho', 'os teus lábios e os teus olhos para mim'],
    crowd: ['toda a galera na festa grita', 'somos os reis, a multidão dança com nós'],
    images: [['a chuva cai sobre o mar', 'water'], ['as ruas da cidade e o meu bairro', 'city']],
  },
};

for (const [lang, set] of Object.entries(SETS)) {
  test(`${lang}: language, feeling, energy, closeness, pictures`, () => {
    const sad = read(...set.sad), happy = read(...set.happy), calm = read(...set.calm), wild = read(...set.wild);
    for (const r of [sad, happy, calm, wild]) assert.equal(r.language, lang);
    assert.ok(sad.feel < -.4, `sad ${sad.feel}`);
    assert.ok(happy.feel > .4, `happy ${happy.feel}`);
    assert.ok(calm.heat < -.35, `calm ${calm.heat}`);
    assert.ok(wild.heat > .35, `wild ${wild.heat}`);
    const close = read(...set.close), crowd = read(...set.crowd);
    assert.ok(close.near > .7, `close ${close.near}`);
    assert.ok(crowd.near < .35, `crowd ${crowd.near}`);
    for (const [text, image] of set.images) {
      const r = read(text);
      assert.ok(r.images[image] > .4, `${image} from "${text}": ${r.images[image]}`);
    }
    assert.ok(sad.trust > .4, `trust ${sad.trust}`);
  });
}

test('every single test sentence is read in its own language', () => {
  const wrong = [];
  for (const [lang, set] of Object.entries(SETS)) {
    const sentences = [...set.sad, ...set.happy, ...set.calm, ...set.wild, ...set.close, ...set.crowd, ...set.images.map(i => i[0])];
    assert.ok(sentences.length >= 12, lang);
    for (const s of sentences) if (read(s).language !== lang) wrong.push(`${lang}: ${s} -> ${read(s).language}`);
  }
  assert.deepEqual(wrong, []);
});

test('negation turns the feeling round or damps it', () => {
  const pairs = [
    ['I am happy', "I'm not happy anymore"],
    ['main khush hoon', 'main khush nahi hoon'],
    ['எனக்கு சந்தோஷம்', 'எனக்கு சந்தோஷம் இல்லை'],
    ['enakku santhosham irukku', 'enakku santhosham illa'],
    ['estoy feliz', 'no estoy feliz'],
    ['estou feliz', 'não estou feliz'],
  ];
  for (const [yes, no] of pairs) {
    assert.ok(read(yes).feel > .4, `${yes} ${read(yes).feel}`);
    assert.ok(read(no).feel < 0, `${no} ${read(no).feel}`);
  }
  assert.ok(read("don't cry").feel > read('cry').feel + .5);
  assert.ok(read("don't cry").images.water < read('cry').images.water);
  assert.ok(read('not tonight, I am happy').feel > .4, 'a comma ends the reach of "not"');
});

test('idioms and everyday words call up no false pictures', () => {
  const love = read('I fall in love with you');
  assert.ok(love.feel > .3 && love.images.heart > .3);
  for (const name of ['earth', 'break', 'sky', 'time']) assert.equal(love.images[name], 0, name);
  const plain = read('see you down there, come up any time');
  assert.ok(Object.values(plain.images).every(v => v < .2), JSON.stringify(plain.images));
});

test('empty input, filler and names say nothing', () => {
  const inputs = [
    readWords(),
    readWords({ lines: [] }),
    read(''),
    read('la la la oh oh', 'oooh yeah yeah na na na', 'hey hey mm hmm'),
    read('Zorvan Quillex', 'Brimwell and Dastorin', 'oh Velmira, Tobrek'),
  ];
  for (const r of inputs) {
    assert.equal(r.trust, 0);
    assert.equal(r.language, null);
    assert.ok(neutral(r), JSON.stringify(r));
  }
  assert.equal(inputs[0].script, null);
  assert.equal(inputs[0].perSecond, 0);
});

test('one word repeated 60 times counts little', () => {
  const chant = read(Array(60).fill('fire').join(' '));
  const verse = read('fire on the mountain', 'the flames are burning over the river', 'smoke in the sky and ashes on the ground');
  assert.ok(chant.trust < .2, `trust ${chant.trust}`);
  assert.ok(verse.trust > .6, `trust ${verse.trust}`);
  assert.ok(chant.images.fire < .9, `fire ${chant.images.fire}`);
  assert.ok(chant.repeats > .9 && verse.repeats < .2, `${chant.repeats} ${verse.repeats}`);
  const drowned = read('I am sad and lonely', ...Array(30).fill('dance'));
  assert.ok(drowned.feel < 0, `a hook must not drown the verse: ${drowned.feel}`);
});

test('mixed languages and scripts', () => {
  const inside = read('baby you know en kadhal nee dhaan', 'my heart says unna paakanum enakku');
  assert.equal(inside.language, 'mixed');
  assert.equal(inside.script, 'latin');
  assert.ok(inside.images.heart > .5 && inside.feel > .2);
  const lines = read('I walk alone tonight and I miss you', 'मेरा दिल रोया, तेरी याद में');
  assert.equal(lines.language, 'mixed');
  assert.equal(lines.script, 'mixed');
  assert.ok(lines.feel < -.3);
  assert.equal(read('the kadhal in my heart').language !== null, true);
  assert.ok(read('the kadhal is all I have').images.heart > .3);
});

test('loose romanised spelling reads the same', () => {
  for (const [a, b] of [['nee en kaadhal', 'ni en kathal'], ['mazhai varudhu', 'malai varuthu'], ['mujhe pyaar hai', 'muje pyar he']]) {
    const x = read(a), y = read(b);
    assert.ok(x.images.heart + x.images.water > .3, a);
    assert.ok(y.images.heart + y.images.water + y.images.earth > .3, b);
  }
  assert.ok(read('en kadhal nee').images.heart > read('en kadhal nee').images.water);
  assert.ok(read('andha kadal pola').images.water > read('andha kadal pola').images.heart);
});

test('English words are not taken for Tamil or Hindi ones', () => {
  assert.ok(neutral(read('a deep chain on the mast')), JSON.stringify(read('a deep chain on the mast')));
  const tanglish = read('enakku panic aagum, nee dhaan');
  assert.equal(tanglish.images.ice, 0);
});

test('timing, title and size of the lists', () => {
  const r = readWords({ title: 'Rain', lines: [{ t: 0, w: 'one two three four' }, { t: 2, w: 'five six' }], duration: 3 });
  assert.equal(r.perSecond, 2);
  assert.ok(r.images.water > .3, 'the title counts');
  for (const [lang, least] of [['en', 250], ['ta', 120], ['hi', 120], ['es', 80], ['pt', 80]]) {
    assert.ok(ENTRIES[lang].length >= least, `${lang} has ${ENTRIES[lang].length}`);
  }
});

test('2000 words are read in under 30 ms', () => {
  const pool = 'the night is cold and my heart burns nenju kadhal dil pyaar corazón saudade running dancing over rivers'.split(' ');
  const sentence = i => Array.from({ length: 8 }, (_, k) => pool[(i * 7 + k * 3) % pool.length]).join(' ');
  const lines = Array.from({ length: 250 }, (_, i) => ({ t: i, w: sentence(i) }));
  readWords({ lines });
  const times = [];
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    readWords({ lines });
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  console.log(`2000 words: median ${times[2].toFixed(1)} ms`);
  assert.ok(times[2] < 30, `${times[2]} ms`);
});
