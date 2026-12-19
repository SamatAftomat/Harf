const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'content', 'source');
const THEMES_DIR = path.join(SRC, 'themes-v2');

const THEME_FILES = [
  ['greetings', 'greetings.json'],
  ['politeness', 'politeness.json'],
  ['numbers', 'numbers.json'],
  ['family', 'family.json'],
  ['home', 'home.json'],
  ['food', 'food.json'],
  ['colors', 'colors.json'],
  ['shop', 'shop.json'],
  ['clothes', 'clothes.json'],
  ['weekdays', 'weekdays.json'],
];

const LESSON_SIZE = 6;
const LESSONS_PER_THEME = 4;

function stripDiacritics(s) {
  return s
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function main() {
  const zenodo = JSON.parse(fs.readFileSync(path.join(SRC, 'msa_common_words.json'), 'utf8'));
  const rankByPlain = new Map();
  for (const w of zenodo) {
    const plain = stripDiacritics(w.word_unvocalized || w.word);
    if (!rankByPlain.has(plain) || w.rank < rankByPlain.get(plain)) {
      rankByPlain.set(plain, w.rank);
    }
  }

  const medinsky = new Set(
    JSON.parse(fs.readFileSync(path.join(SRC, 'medinsky-vol1-words.json'), 'utf8')).map((w) => w.plain)
  );

  const service = new Set(
    JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'zenodo-service-words.json'), 'utf8')).map((w) => w.ar_plain)
  );

  const out = [];
  const stats = {};
  const seen = new Set();
  const routledgeTopics = new Set(['food', 'colors', 'clothes', 'family']);
  let introducedAt = 1;

  for (const [topic, file] of THEME_FILES) {
    const words = JSON.parse(fs.readFileSync(path.join(THEMES_DIR, file), 'utf8'));
    if (words.length !== LESSON_SIZE * LESSONS_PER_THEME) {
      throw new Error(`${topic}: ожидалось ${LESSON_SIZE * LESSONS_PER_THEME} слов, получено ${words.length}`);
    }

    const rows = words.map((w) => {
      const arPlain = stripDiacritics(w.ar);
      if (seen.has(w.ar)) throw new Error(`Дубликат слова: ${w.ar}`);
      seen.add(w.ar);
      if (service.has(arPlain)) throw new Error(`Служебное слово в уроке (${topic}): ${w.ar}`);

      const rank = rankByPlain.get(arPlain) || 0;
      let source;
      if (rank > 0) {
        source = w.src === 'zm' ? 'zenodo-misc' : 'zenodo';
      } else if (medinsky.has(arPlain)) {
        source = 'medinsky';
      } else if (routledgeTopics.has(topic)) {
        source = 'routledge';
      } else {
        source = 'manual';
      }

      return {
        ar: w.ar,
        ar_plain: arPlain,
        transcription: w.tr,
        ru: w.ru,
        en: w.en,
        topic,
        pos: w.pos,
        rank,
        introduced_at: 0,
        is_service: false,
        source,
      };
    });

    rows.sort((a, b) => {
      if (a.rank === 0 && b.rank === 0) return 0;
      if (a.rank === 0) return 1;
      if (b.rank === 0) return -1;
      return a.rank - b.rank;
    });

    for (let i = 0; i < rows.length; i++) {
      rows[i].introduced_at = introducedAt++;
    }

    out.push(...rows);

    const sourceCount = {};
    for (const r of rows) sourceCount[r.source] = (sourceCount[r.source] || 0) + 1;
    stats[topic] = {
      words: rows.length,
      lessons: rows.length / LESSON_SIZE,
      ranked: rows.filter((r) => r.rank > 0).length,
      sourceCount,
    };
  }

  fs.writeFileSync(path.join(ROOT, 'content', 'zenodo-lessons.json'), JSON.stringify(out, null, 2) + '\n');

  console.log(`Всего слов: ${out.length}`);
  console.log(`Всего уроков: ${out.length / LESSON_SIZE}`);
  for (const [topic, s] of Object.entries(stats)) {
    console.log(
      `${topic}: ${s.lessons} ур. / ${s.words} сл. / в топ-1000: ${s.ranked} / ${JSON.stringify(s.sourceCount)}`
    );
  }
}

main();
