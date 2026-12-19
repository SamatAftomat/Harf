const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const CONTENT = path.join(ROOT, 'content');
const SOURCE = path.join(CONTENT, 'source', 'themes-v3');

const FILES = ['greetings.json', 'politeness.json', 'numbers.json'];
const REPLACED_TOPICS = new Set(['greetings', 'polite', 'numbers']);

function stripDiacritics(s) {
  return s
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const wordsPath = path.join(CONTENT, 'words-a1.json');
const sentencesPath = path.join(CONTENT, 'sentences-a1.json');
const helpersPath = path.join(CONTENT, 'helpers-a1.json');

const oldWords = JSON.parse(fs.readFileSync(wordsPath, 'utf8'));
const oldSentences = JSON.parse(fs.readFileSync(sentencesPath, 'utf8'));
const helpers = JSON.parse(fs.readFileSync(helpersPath, 'utf8'));

const newWords = [];
const newSentences = [];

for (const file of FILES) {
  const data = JSON.parse(fs.readFileSync(path.join(SOURCE, file), 'utf8'));
  for (const w of data.words) {
    newWords.push({
      ar: w.ar,
      ar_plain: stripDiacritics(w.ar),
      ru: w.ru,
      transcription: w.transcription,
      level: 'A1',
      topic: data.topic,
      pos: w.pos,
      source: 'manual',
      lesson: w.lesson
    });
  }
  for (const s of data.sentences) {
    newSentences.push({
      arWithGap: s.arWithGap,
      ru: s.ru,
      answer: s.answer,
      blocks: s.blocks,
      level: 'A1',
      topic: data.topic,
      lesson: s.lesson,
      exercise: s.exercise
    });
  }
}

const seen = new Set();
for (const w of newWords) {
  if (seen.has(w.ar)) throw new Error(`Дубликат слова: ${w.ar}`);
  seen.add(w.ar);
}

const otherWords = oldWords.filter(w => !REPLACED_TOPICS.has(w.topic));
const otherSentences = oldSentences.filter(s => !REPLACED_TOPICS.has(s.topic));
const allWords = [...newWords, ...otherWords];

const allSeen = new Set();
for (const w of allWords) {
  if (allSeen.has(w.ar)) throw new Error(`Дубликат слова во всём словаре: ${w.ar}`);
  allSeen.add(w.ar);
}

if (!helpers.some(h => h.ar_plain === 'لا')) {
  helpers.push({
    key: 'la',
    ar: 'لَا',
    ar_plain: 'لا',
    ru: 'нет; не',
    role: 'particle'
  });
}

fs.writeFileSync(wordsPath, JSON.stringify(allWords, null, 2) + '\n');
fs.writeFileSync(sentencesPath, JSON.stringify([...newSentences, ...otherSentences], null, 2) + '\n');
fs.writeFileSync(helpersPath, JSON.stringify(helpers, null, 2) + '\n');

console.log(`Слов: ${allWords.length} (новых: ${newWords.length})`);
console.log(`Предложений: ${newSentences.length + otherSentences.length} (новых: ${newSentences.length})`);
console.log(`Помощников: ${helpers.length}`);
