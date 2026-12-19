const fs = require('fs');
const path = require('path');
const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'source', 'msa_common_words.json'), 'utf8'));
const strip = (s) => s.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '').replace(/\u0640/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[ؤئ]/g, 'ء').trim();
const map = new Map();
for (const e of data) { const k = strip(e.word_unvocalized); if (!map.has(k)) map.set(k, []); map.get(k).push(e); }
const service = ['في','من','على','إلى','أن','التي','هذا','هذه','ما','لا','هو','هي','كان','كانت','قد','لقد','أو','ثم','بل','لكن','حتى','إذا','لو','لم','لن','إن','كي','لكي','الذي','الذين','كما','عندما','حيث','بين','تحت','فوق','أمام','خلف','عند','مع','عن','بعد','قبل','خلال','دون','ضد','نحو','حول','لدى','سوى','غير','مثل','منذ'];
for (const w of [...new Set(service)]) {
  const hits = map.get(strip(w));
  console.log((hits ? 'OK ' : '-- ') + w + (hits ? ' -> ' + hits.map(h => `#${h.rank} ${h.word} [${h.pos_major}/${h.pos_minor}]`).join(' | ') : ''));
}
