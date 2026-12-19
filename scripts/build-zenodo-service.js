// Служебные слова из ТЗ: помечаются is_service=true и в уроки не попадают.
const fs = require('fs');
const path = require('path');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'source', 'msa_common_words.json'), 'utf8'));
const outPath = path.join(__dirname, '..', 'content', 'zenodo-service-words.json');

const specs = [
  { rank: 1, plain: 'في', ru: 'в', en: 'in', tr: 'фи' },
  { rank: 2, plain: 'أن', ru: 'что; чтобы', en: 'that; to', tr: 'анна' },
  { rank: 3, plain: 'من', ru: 'из; от', en: 'from', tr: 'мин' },
  { rank: 4, plain: 'على', ru: 'на', en: 'on', tr: 'аля' },
  { rank: 5, plain: 'لا', ru: 'нет; не', en: 'no; not', tr: 'ля' },
  { rank: 6, plain: 'إلى', ru: 'к; до', en: 'to', tr: 'иля' },
  { rank: 7, plain: 'هذا', ru: 'этот', en: 'this', tr: 'хаза' },
  { rank: 8, plain: 'كان', ru: 'был', en: 'was', tr: 'кана' },
  { rank: 9, plain: 'إن', ru: 'если; что', en: 'if; that', tr: 'инна' },
  { rank: 10, plain: 'ما', ru: 'что', en: 'what', tr: 'ма' },
  { rank: 15, plain: 'مع', ru: 'с', en: 'with', tr: 'маа' },
  { rank: 18, plain: 'لم', ru: 'не (прошедшее)', en: 'not (past)', tr: 'лям' },
  { rank: 21, plain: 'التي', ru: 'которая', en: 'which (f.)', tr: 'алляти' },
  { rank: 23, plain: 'لكن', ru: 'но', en: 'but', tr: 'лякин' },
  { rank: 25, plain: 'هذه', ru: 'эта', en: 'this (f.)', tr: 'хазихи' },
  { rank: 27, plain: 'الذي', ru: 'который', en: 'which', tr: 'аллязи' },
  { rank: 28, plain: 'هو', ru: 'он', en: 'he', tr: 'хува' },
  { rank: 29, plain: 'لقد', ru: 'уже (усиление)', en: 'indeed', tr: 'лакад' },
  { rank: 37, plain: 'بعد', ru: 'после', en: 'after', tr: 'баад' },
  { rank: 41, plain: 'لدى', ru: 'у; при', en: 'at', tr: 'ляда' },
  { rank: 43, plain: 'أو', ru: 'или', en: 'or', tr: 'ау' },
  { rank: 44, plain: 'إذا', ru: 'если', en: 'if', tr: 'иза' },
  { rank: 48, plain: 'هي', ru: 'она', en: 'she', tr: 'хия' },
  { rank: 51, plain: 'بين', ru: 'между', en: 'between', tr: 'байна' },
  { rank: 52, plain: 'قد', ru: 'уже', en: 'already', tr: 'кад' },
  { rank: 55, plain: 'لن', ru: 'не (будущее)', en: 'not (future)', tr: 'лян' },
  { rank: 56, plain: 'حتى', ru: 'до; даже', en: 'until; even', tr: 'хатта' },
  { rank: 63, plain: 'قبل', ru: 'до; перед', en: 'before', tr: 'кабль' },
  { rank: 64, plain: 'خلال', ru: 'в течение', en: 'during', tr: 'хиляль' },
  { rank: 69, plain: 'كما', ru: 'как', en: 'as', tr: 'кама' },
  { rank: 71, plain: 'عندما', ru: 'когда', en: 'when', tr: 'индама' },
  { rank: 78, plain: 'غير', ru: 'кроме; не', en: 'other than', tr: 'гайр' },
  { rank: 82, plain: 'مثل', ru: 'как; подобно', en: 'like', tr: 'мисль' },
  { rank: 102, plain: 'حيث', ru: 'где', en: 'where', tr: 'хайсу' },
  { rank: 104, plain: 'منذ', ru: 'с тех пор', en: 'since', tr: 'мунзу' },
  { rank: 110, plain: 'لو', ru: 'если бы', en: 'if', tr: 'ляу' },
  { rank: 115, plain: 'عند', ru: 'у; при', en: 'at', tr: 'инда' },
  { rank: 123, plain: 'دون', ru: 'без', en: 'without', tr: 'дун' },
  { rank: 131, plain: 'أمام', ru: 'перед', en: 'in front of', tr: 'амам' },
  { rank: 133, plain: 'حول', ru: 'вокруг', en: 'around', tr: 'хауль' },
  { rank: 140, plain: 'ثم', ru: 'затем', en: 'then', tr: 'сумма' },
  { rank: 160, plain: 'الذين', ru: 'которые', en: 'who', tr: 'аллязина' },
  { rank: 230, plain: 'كي', ru: 'чтобы', en: 'in order to', tr: 'кай' },
  { rank: 264, plain: 'تحت', ru: 'под', en: 'under', tr: 'тахт' },
  { rank: 267, plain: 'نحو', ru: 'к; по направлению', en: 'toward', tr: 'нахва' },
  { rank: 286, plain: 'بل', ru: 'но; даже', en: 'but', tr: 'баль' },
  { rank: 309, plain: 'ضد', ru: 'против', en: 'against', tr: 'дидд' },
  { rank: 527, plain: 'خلف', ru: 'за; позади', en: 'behind', tr: 'хальф' },
  { rank: 633, plain: 'فوق', ru: 'над', en: 'above', tr: 'фаук' },
  { rank: 634, plain: 'سوى', ru: 'кроме', en: 'except', tr: 'сива' },
];

const records = specs.map((s) => {
  const entry = data.find((e) => e.rank === s.rank && e.word_unvocalized === s.plain);
  if (!entry) throw new Error('Не найдено: rank=' + s.rank + ' word=' + s.plain);
  return {
    ar: entry.word,
    ar_plain: entry.word_unvocalized,
    transcription: s.tr,
    ru: s.ru,
    en: s.en,
    topic: 'misc',
    pos: 'particle',
    rank: entry.rank,
    introduced_at: null,
    is_service: true,
    source: 'zenodo',
  };
});

fs.writeFileSync(outPath, JSON.stringify(records, null, 2) + '\n', 'utf8');
console.log('Служебных слов:', records.length, '->', outPath);
