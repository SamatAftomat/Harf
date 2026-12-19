const fs = require('fs');
const path = require('path');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'source', 'msa_common_words.json'), 'utf8'));

const strip = (s) => s
  .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
  .replace(/\u0640/g, '')
  .replace(/[أإآٱ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ة/g, 'ه')
  .replace(/[ؤئ]/g, 'ء')
  .trim();

const map = new Map();
for (const e of data) {
  const key = strip(e.word_unvocalized);
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(e);
}

const themes = {
  greetings: ['سلام','أهلاً','مرحباً','كيف','حال','صباح','مساء','بخير','وداعاً','مع السلامة'],
  politeness: ['شكراً','عفواً','من فضلك','آسف','نعم','لا','حسناً','تفضل'],
  numbers: ['واحد','اثنان','ثلاثة','أربعة','خمسة','ستة','سبعة','ثمانية','تسعة','عشرة','مئة','ألف'],
  family: ['أم','أب','أخ','أخت','ابن','بنت','زوج','زوجة','جد','جدة','عائلة','ولد'],
  home: ['بيت','غرفة','باب','نافذة','طاولة','كرسي','مفتاح','سرير','مطبخ','حمام','جدار','أرض'],
  food: ['خبز','ماء','شاي','قهوة','طعام','لحم','دجاج','سمك','أرز','حليب','سكر','ملح','فاكهة','خضار','تفاح','موز'],
  colors: ['أبيض','أسود','أحمر','أزرق','أخضر','أصفر','برتقالي','بني','رمادي','وردي'],
  shop: ['سوق','دكان','سعر','كم','يشتري','يبيع','نقود','دولار','رخيص','غالي','ثمن','بضاعة'],
  clothes: ['قميص','بنطال','ثوب','حذاء','جاكيت','فستان','تنورة','جوارب','قبعة','نظارة'],
  weekdays: ['يوم','أسبوع','سبت','أحد','اثنين','ثلاثاء','أربعاء','خميس','جمعة','اليوم','غداً','أمس'],
};

for (const [t, words] of Object.entries(themes)) {
  console.log('\n## ' + t);
  for (const w of words) {
    const k = strip(w);
    const hits = map.get(k);
    if (hits) {
      console.log('OK  ' + w + ' -> ' + hits.map(h => `#${h.rank} ${h.word} [${h.pos_major}/${h.pos_minor}]`).join(' | '));
    } else {
      console.log('--  ' + w);
    }
  }
}
