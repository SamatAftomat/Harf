// Собирает уроки из частотного списка Zenodo (Al-Said, 2023).
// Слова берутся строго из датасета: ранг и огласовка не выдумываются.
const fs = require('fs');
const path = require('path');

const sourcePath = path.join(__dirname, '..', 'content', 'source', 'msa_common_words.json');
const outPath = path.join(__dirname, '..', 'content', 'zenodo-lessons.json');
const data = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));

// Порядок тем соответствует ТЗ. В урок попадают только слова, реально найденные в датасете.
const themeOrder = [
  'greetings', 'politeness', 'numbers', 'family', 'home',
  'food', 'colors', 'shop', 'clothes', 'weekdays',
];

const specs = [
  // greetings
  { rank: 72,  ru: 'как',                        en: 'how',                    tr: 'кайфа',    topic: 'greetings', pos: 'particle' },
  { rank: 127, ru: 'привет; добро пожаловать',    en: 'hello; welcome',         tr: 'мархабан', topic: 'greetings', pos: 'phrase' },
  { rank: 137, ru: 'состояние; положение',        en: 'state; condition',       tr: 'халь',     topic: 'greetings', pos: 'noun' },
  { rank: 276, ru: 'утро',                        en: 'morning',                tr: 'сабах',    topic: 'greetings', pos: 'noun' },
  { rank: 479, ru: 'мир',                         en: 'peace',                  tr: 'салям',    topic: 'greetings', pos: 'noun' },
  { rank: 489, ru: 'вечер',                       en: 'evening',                tr: 'масаа',    topic: 'greetings', pos: 'noun' },
  { rank: 724, ru: 'привет; добро пожаловать',    en: 'hello; welcome',         tr: 'ахлян',    topic: 'greetings', pos: 'phrase' },

  // politeness
  { rank: 32,  ru: 'хорошо; ладно',               en: 'okay; well',             tr: 'хасанан',  topic: 'politeness', pos: 'phrase' },
  { rank: 45,  ru: 'да',                          en: 'yes',                    tr: 'наам',     topic: 'politeness', pos: 'particle' },
  { rank: 112, ru: 'спасибо',                     en: 'thank you',              tr: 'шукран',   topic: 'politeness', pos: 'phrase' },
  { rank: 148, ru: 'извините; сожалею',           en: 'sorry',                  tr: 'асиф',     topic: 'politeness', pos: 'adj' },

  // numbers
  { rank: 79,  ru: 'один',                        en: 'one',                    tr: 'вахид',    topic: 'numbers', pos: 'noun' },
  { rank: 250, ru: 'тысяча',                      en: 'thousand',               tr: 'альф',     topic: 'numbers', pos: 'noun' },
  { rank: 658, ru: 'сто',                         en: 'hundred',                tr: 'миа',      topic: 'numbers', pos: 'noun' },
  { rank: 679, ru: 'десять',                      en: 'ten',                    tr: 'ашра',     topic: 'numbers', pos: 'noun' },

  // family (12 слов: 6 + 6)
  { rank: 70,  ru: 'мужчина',                     en: 'man',                    tr: 'раджуль',  topic: 'family', pos: 'noun' },
  { rank: 93,  ru: 'мать',                        en: 'mother',                 tr: 'умм',      topic: 'family', pos: 'noun' },
  { rank: 114, ru: 'сын',                         en: 'son',                    tr: 'ибн',      topic: 'family', pos: 'noun' },
  { rank: 122, ru: 'отец',                        en: 'father',                 tr: 'аб',       topic: 'family', pos: 'noun' },
  { rank: 344, ru: 'ребёнок',                     en: 'child',                  tr: 'тыфль',    topic: 'family', pos: 'noun' },
  { rank: 400, ru: 'жена',                        en: 'wife',                   tr: 'зауджа',   topic: 'family', pos: 'noun' },
  { rank: 414, ru: 'семья',                       en: 'family',                 tr: 'аиля',     topic: 'family', pos: 'noun' },
  { rank: 513, ru: 'муж',                         en: 'husband',                tr: 'заудж',    topic: 'family', pos: 'noun' },
  { rank: 562, ru: 'мальчик; сын',                en: 'boy; son',               tr: 'валяд',    topic: 'family', pos: 'noun' },
  { rank: 579, ru: 'брат',                        en: 'brother',                tr: 'ах',       topic: 'family', pos: 'noun' },
  { rank: 695, ru: 'женщина',                     en: 'woman',                  tr: 'имраа',    topic: 'family', pos: 'noun' },
  { rank: 959, ru: 'сестра',                      en: 'sister',                 tr: 'ухт',      topic: 'family', pos: 'noun' },

  // home (5 слов, < 6: разрешено оставить группу от 4)
  { rank: 183, ru: 'дом; жилище',                 en: 'house; dwelling',        tr: 'манзиль',  topic: 'home', pos: 'noun' },
  { rank: 220, ru: 'дом',                         en: 'house',                  tr: 'байт',     topic: 'home', pos: 'noun' },
  { rank: 227, ru: 'земля; пол',                  en: 'ground; floor',          tr: 'ард',      topic: 'home', pos: 'noun' },
  { rank: 301, ru: 'комната',                     en: 'room',                   tr: 'гурфа',    topic: 'home', pos: 'noun' },
  { rank: 419, ru: 'дверь',                       en: 'door',                   tr: 'баб',      topic: 'home', pos: 'noun' },

  // shop (8 слов)
  { rank: 231, ru: 'сколько',                     en: 'how much',               tr: 'кам',      topic: 'shop', pos: 'particle' },
  { rank: 302, ru: 'деньги',                      en: 'money',                  tr: 'маль',     topic: 'shop', pos: 'noun' },
  { rank: 369, ru: 'рынок',                       en: 'market',                 tr: 'сук',      topic: 'shop', pos: 'noun' },
  { rank: 600, ru: 'продажа',                     en: 'sale',                   tr: 'бай',      topic: 'shop', pos: 'noun' },
  { rank: 613, ru: 'цена',                        en: 'price',                  tr: 'сиър',     topic: 'shop', pos: 'noun' },
  { rank: 689, ru: 'покупка',                     en: 'purchase',               tr: 'шираа',    topic: 'shop', pos: 'noun' },
  { rank: 857, ru: 'торговля',                    en: 'trade',                  tr: 'тиджара',  topic: 'shop', pos: 'noun' },
  { rank: 939, ru: 'цена; стоимость',             en: 'price; cost',            tr: 'саман',    topic: 'shop', pos: 'noun' },

  // weekdays (5 слов)
  { rank: 49,  ru: 'день',                        en: 'day',                    tr: 'яум',      topic: 'weekdays', pos: 'noun' },
  { rank: 60,  ru: 'воскресенье; один',           en: 'Sunday; one',            tr: 'ахад',     topic: 'weekdays', pos: 'noun' },
  { rank: 101, ru: 'вчера',                       en: 'yesterday',              tr: 'амс',      topic: 'weekdays', pos: 'particle' },
  { rank: 252, ru: 'неделя',                      en: 'week',                   tr: 'усбу',     topic: 'weekdays', pos: 'noun' },
  { rank: 521, ru: 'завтра',                      en: 'tomorrow',               tr: 'гадан',    topic: 'weekdays', pos: 'particle' },
];

// Находит запись по рангу + огласованной форме. Проверка защищает от подмены слова.
function findEntry(rank, plainWord) {
  const hits = data.filter((e) => e.rank === rank && e.word_unvocalized === plainWord);
  if (!hits.length) throw new Error('Не найдено: rank=' + rank + ' word=' + plainWord);
  return hits[0];
}

const plainByRank = {
  72: 'كيف', 127: 'مرحبا', 137: 'حال', 276: 'صباح', 479: 'سلام', 489: 'مساء', 724: 'أهلا',
  32: 'حسنا', 45: 'نعم', 112: 'شكرا', 148: 'آسف',
  79: 'واحد', 250: 'ألف', 658: 'مئة', 679: 'عشرة',
  70: 'رجل', 93: 'أم', 114: 'ابن', 122: 'أب', 344: 'طفل', 400: 'زوجة',
  414: 'عائلة', 513: 'زوج', 562: 'ولد', 579: 'أخ', 695: 'امرأة', 959: 'أخت',
  183: 'منزل', 220: 'بيت', 227: 'أرض', 301: 'غرفة', 419: 'باب',
  231: 'كم', 302: 'مال', 369: 'سوق', 600: 'بيع', 613: 'سعر', 689: 'شراء', 857: 'تجارة', 939: 'ثمن',
  49: 'يوم', 60: 'أحد', 101: 'أمس', 252: 'أسبوع', 521: 'غدا',
};

const records = specs.map((s) => {
  const entry = findEntry(s.rank, plainByRank[s.rank]);
  return {
    ar: entry.word,
    ar_plain: entry.word_unvocalized,
    transcription: s.tr,
    ru: s.ru,
    en: s.en,
    topic: s.topic,
    pos: s.pos,
    rank: entry.rank,
    introduced_at: 0,
    is_service: false,
    source: 'zenodo',
  };
});

// Группировка: 6–8 слов на урок. Для family (12) получается 6 + 6.
const lessons = [];
let lessonNo = 0;
for (const topic of themeOrder) {
  const words = records
    .filter((r) => r.topic === topic)
    .sort((a, b) => a.rank - b.rank);
  if (!words.length) continue;

  const groups = [];
  if (words.length <= 8) {
    groups.push(words);
  } else {
    for (let i = 0; i < words.length; i += 6) groups.push(words.slice(i, i + 6));
  }

  for (const group of groups) {
    lessonNo += 1;
    for (const w of group) w.introduced_at = lessonNo;
    lessons.push(...group);
  }
}

fs.writeFileSync(outPath, JSON.stringify(lessons, null, 2) + '\n', 'utf8');
console.log('Записано:', lessons.length, 'слов, уроков:', lessonNo, '->', outPath);
