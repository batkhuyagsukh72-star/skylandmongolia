// Builds the Travel guide, Blog and FAQ pages as plain HTML (one page per language) so Google and AI search can read them.
// Content comes from Supabase (keys blog, guide, faq, edited in /admin); content/*.json is the fallback.
// Run: node tools/build-pages.mjs   (GitHub Action .github/workflows/pages.yml runs it every hour and on push)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://skylandmongolia.com';
const LANGS = ['en', 'mn', 'ru', 'zh', 'ko', 'ja', 'de', 'es'];
const HL = { zh: 'zh-Hans' };                       // hreflang / html lang
const LOC = { en: 'en-GB', mn: 'mn-MN', ru: 'ru-RU', zh: 'zh-CN', ko: 'ko-KR', ja: 'ja-JP', de: 'de-DE', es: 'es-ES' };
const OG_LOC = { en: 'en_US', mn: 'mn_MN', ru: 'ru_RU', zh: 'zh_CN', ko: 'ko_KR', ja: 'ja_JP', de: 'de_DE', es: 'es_ES' };
const V = '20261223a';                              // cache-buster for pages.css / pages.js
const OUT_DIRS = ['blog', 'guide', 'faq', ...LANGS.filter((l) => l !== 'en')];

/* ---------- site data (data.js + translation files) ---------- */
function loadSiteData() {
  const ctx = { window: {}, console, setTimeout, document: undefined, navigator: { languages: ['en'] } };
  ctx.window.SKY = undefined; ctx.self = ctx.window;
  vm.createContext(ctx);
  const run = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  run('data.js');
  run('i18n.js');
  for (const l of LANGS) if (l !== 'en' && l !== 'mn' && fs.existsSync(path.join(ROOT, 'i18n', l + '.js'))) run('i18n/' + l + '.js');
  return ctx.window.SKY;
}
const D = loadSiteData();

async function loadRemote() {
  const c = D.contact || {};
  const base = String(c.api || '').replace(/\/functions\/v1\/.*$/, '');
  if (!base || !c.apiKey) return {};
  try {
    const r = await fetch(base + '/rest/v1/content?select=key,data,updated_at&key=in.(blog,guide,faq,tours,site)', { headers: { apikey: c.apiKey } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const by = {}; for (const row of await r.json()) by[row.key] = row;
    return by;
  } catch (e) { console.warn('Supabase not reachable, using content/*.json:', e.message); return {}; }
}
const readJSON = (f) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch { return null; } };

/* ---------- helpers ---------- */
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pick = (o, l) => (o && typeof o === 'object' ? (o[l] || '') : (l === 'en' ? String(o || '') : ''));
const has = (o, l) => !!(o && typeof o === 'object' && String(o[l] || '').trim());
const url = (l, p = '') => (l === 'en' ? '/' : '/' + l + '/') + p;
const abs = (u) => (/^https?:\/\//.test(u) ? u : SITE + (u.startsWith('/') ? u : '/' + u));
const home = (l, hash = '') => '/?lang=' + l + hash;
const imgSrc = (x) => (!x ? '' : /^https?:\/\//.test(x) ? x : '/' + x.replace(/^\/+/, ''));
function ogImg(x) {
  if (!x) return SITE + '/img/og.jpg';
  if (/^https?:\/\//.test(x)) return x;
  const og = 'img/og/' + path.basename(x).replace(/\.[a-z0-9]+$/i, '') + '.jpg';
  return SITE + '/' + (fs.existsSync(path.join(ROOT, og)) ? og : x.replace(/^\/+/, ''));
}
function sizeOf(x) {           // width/height of a local webp/jpg, for layout stability
  try {
    const b = fs.readFileSync(path.join(ROOT, x.replace(/^\/+/, '')));
    if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
      const t = b.toString('ascii', 12, 16);
      if (t === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
      if (t === 'VP8L') { const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1]; }
      if (t === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    }
    if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2; while (i < b.length) { const m = b[i + 1], len = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + len; }
    }
  } catch { /* remote or missing */ }
  return null;
}
const plain = (md) => String(md || '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_#>`]/g, '').replace(/^\s*[-•]\s+/gm, '').replace(/\s+/g, ' ').trim();
function readMins(md, l) {
  const t = plain(md);
  const n = /^(zh|ja|ko)$/.test(l) ? t.replace(/\s/g, '').length / (l === 'ko' ? 350 : 400) : t.split(' ').length / (l === 'mn' || l === 'ru' ? 170 : 200);
  return Math.max(1, Math.round(n));
}
const fmtDate = (d, l) => { if (l === 'mn' && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d.replace(/-/g, '.'); try { return new Date(d + 'T12:00:00Z').toLocaleDateString(LOC[l], { year: 'numeric', month: 'long', day: 'numeric' }); } catch { return d; } };

/* ---------- interface text ---------- */
const UI = {
  en: { skip: 'Skip to content', home: 'Home', tours: 'Tours', dest: 'Destinations', guide: 'Travel guide', blog: 'Blog', faq: 'FAQ', plan: 'Plan my trip', lang: 'Language', theme: 'Light or dark', menu: 'Menu',
    mins: '{n} min read', by: 'Azure Skyland Mongolia', toursHere: 'Tours that go here', from: 'from {p} per person per day', days: '{n} days', seeTour: 'See the tour',
    ctaT: 'See it for yourself', ctaP: 'Tell us your dates and group size, and we will suggest a route and a price. Private trips with Mongolian drivers and guides.', wa: 'WhatsApp us',
    more: 'Keep reading', guideT: 'Mongolia travel guide', guideL: 'The regions, landscapes and nomadic culture of Mongolia, written by the people who drive and guide our trips.',
    blogT: 'Mongolia travel blog', blogL: 'Practical advice for planning a trip to Mongolia: when to go, how long to stay and what to know before you land.',
    faqT: 'Mongolia travel FAQ', faqL: 'Straight answers to the questions travellers ask us most, from visas and money to gers, food and packing.',
    faqMoreT: 'Still have a question?', faqMoreP: 'Write to us on WhatsApp or by email. A real person from our team answers.', read: 'Read', all: 'All', rights: 'All rights reserved', privacy: 'Privacy', terms: 'Booking terms', top: 'Back to top',
    siteDesc: 'Private journeys across Mongolia — the Gobi, the Altai, Lake Khuvsgul and the open steppe.' },
  mn: { skip: 'Агуулга руу шилжих', home: 'Нүүр', tours: 'Аяллууд', dest: 'Очих газрууд', guide: 'Аяллын гарын авлага', blog: 'Блог', faq: 'Түгээмэл асуулт', plan: 'Аялал төлөвлөх', lang: 'Хэл', theme: 'Цайвар эсвэл бараан', menu: 'Цэс',
    mins: '{n} минут унших', by: 'Azure Skyland Mongolia', toursHere: 'Энд очдог аяллууд', from: 'нэг хүнд өдөрт {p}-аас', days: '{n} өдөр', seeTour: 'Аяллыг үзэх',
    ctaT: 'Өөрийн нүдээр хараарай', ctaP: 'Аялах огноо, хүний тоогоо бичээрэй. Бид маршрут, үнийн санал илгээнэ. Монгол жолооч, хөтөчтэй хувийн аялал.', wa: 'WhatsApp-аар бичих',
    more: 'Цааш унших', guideT: 'Монголын аяллын гарын авлага', guideL: 'Монголын бүс нутаг, байгаль, нүүдэлчдийн соёлын тухай. Манай аяллыг жолоодож, хөтөлдөг хүмүүс бичсэн.',
    blogT: 'Монголын аяллын блог', blogL: 'Монгол руу аялал төлөвлөхөд хэрэгтэй зөвлөгөө: хэзээ ирэх, хэдэн хоног байх, ирэхээсээ өмнө юу мэдэх вэ.',
    faqT: 'Түгээмэл асуулт', faqL: 'Жуулчдын хамгийн их асуудаг асуултын товч хариулт: виз, мөнгө, гэр, хоол, юу авч явах.',
    faqMoreT: 'Өөр асуулт байна уу?', faqMoreP: 'WhatsApp эсвэл имэйлээр бичээрэй. Манай багийн ажилтан өөрөө хариулна.', read: 'Унших', all: 'Бүгд', rights: 'Бүх эрх хуулиар хамгаалагдсан', privacy: 'Нууцлал', terms: 'Захиалгын нөхцөл', top: 'Дээш буцах',
    siteDesc: 'Монгол орноор хувийн аялал — Говь, Алтай, Хөвсгөл нуур, уудам тал нутаг.' },
  ru: { skip: 'Перейти к содержанию', home: 'Главная', tours: 'Туры', dest: 'Направления', guide: 'Путеводитель', blog: 'Блог', faq: 'Вопросы и ответы', plan: 'Спланировать поездку', lang: 'Язык', theme: 'Светлая или тёмная тема', menu: 'Меню',
    mins: '{n} мин чтения', by: 'Azure Skyland Mongolia', toursHere: 'Туры, которые сюда заезжают', from: 'от {p} с человека в день', days: '{n} дн.', seeTour: 'Смотреть тур',
    ctaT: 'Увидьте это своими глазами', ctaP: 'Напишите даты и число путешественников, и мы предложим маршрут и цену. Индивидуальные поездки с монгольскими водителями и гидами.', wa: 'Написать в WhatsApp',
    more: 'Читать дальше', guideT: 'Путеводитель по Монголии', guideL: 'Регионы, природа и кочевая культура Монголии — от людей, которые водят и сопровождают наши поездки.',
    blogT: 'Блог о путешествиях по Монголии', blogL: 'Практические советы для поездки в Монголию: когда ехать, на сколько дней и что знать заранее.',
    faqT: 'Монголия: вопросы и ответы', faqL: 'Короткие ответы на самые частые вопросы путешественников: визы, деньги, юрты, еда и что взять с собой.',
    faqMoreT: 'Остались вопросы?', faqMoreP: 'Напишите нам в WhatsApp или на почту. Отвечает живой человек из нашей команды.', read: 'Читать', all: 'Все', rights: 'Все права защищены', privacy: 'Конфиденциальность', terms: 'Условия бронирования', top: 'Наверх',
    siteDesc: 'Индивидуальные поездки по Монголии — Гоби, Алтай, озеро Хубсугул и бескрайняя степь.' },
  zh: { skip: '跳到正文', home: '首页', tours: '线路', dest: '目的地', guide: '旅行指南', blog: '博客', faq: '常见问题', plan: '规划行程', lang: '语言', theme: '浅色或深色', menu: '菜单',
    mins: '阅读约 {n} 分钟', by: 'Azure Skyland Mongolia', toursHere: '途经这里的线路', from: '每人每天 {p} 起', days: '{n} 天', seeTour: '查看线路',
    ctaT: '亲眼去看看', ctaP: '告诉我们出行日期和人数，我们会为您推荐路线并报价。全程私人行程，配蒙古司机和导游。', wa: '通过 WhatsApp 联系',
    more: '继续阅读', guideT: '蒙古旅行指南', guideL: '蒙古各地区、自然风光与游牧文化，由为我们开车、带团的本地人撰写。',
    blogT: '蒙古旅行博客', blogL: '规划蒙古之行的实用建议：什么时候去、去几天、出发前要知道什么。',
    faqT: '蒙古旅行常见问题', faqL: '旅行者最常问的问题：签证、货币、蒙古包、饮食和行李清单。',
    faqMoreT: '还有其他问题？', faqMoreP: '通过 WhatsApp 或电子邮件联系我们，由我们团队的工作人员亲自回复。', read: '阅读', all: '全部', rights: '版权所有', privacy: '隐私', terms: '预订条款', top: '返回顶部',
    siteDesc: '蒙古私人旅行——戈壁、阿尔泰山、库苏古尔湖与辽阔草原。' },
  ko: { skip: '본문으로 건너뛰기', home: '홈', tours: '투어', dest: '여행지', guide: '여행 가이드', blog: '블로그', faq: '자주 묻는 질문', plan: '여행 계획하기', lang: '언어', theme: '밝게 또는 어둡게', menu: '메뉴',
    mins: '{n}분 읽기', by: 'Azure Skyland Mongolia', toursHere: '이곳에 가는 투어', from: '1인 1일 {p}부터', days: '{n}일', seeTour: '투어 보기',
    ctaT: '직접 가서 보세요', ctaP: '여행 날짜와 인원을 알려 주시면 일정과 가격을 제안해 드립니다. 몽골인 기사와 가이드가 함께하는 프라이빗 여행입니다.', wa: 'WhatsApp으로 문의',
    more: '더 읽기', guideT: '몽골 여행 가이드', guideL: '몽골의 지역, 자연, 유목 문화 이야기. 저희 여행을 운전하고 안내하는 사람들이 직접 썼습니다.',
    blogT: '몽골 여행 블로그', blogL: '몽골 여행을 준비할 때 필요한 실용 정보: 언제 갈지, 며칠이 필요한지, 출발 전 알아 둘 것.',
    faqT: '몽골 여행 자주 묻는 질문', faqL: '여행자들이 가장 많이 묻는 질문에 대한 답: 비자, 돈, 게르, 음식, 준비물.',
    faqMoreT: '다른 질문이 있나요?', faqMoreP: 'WhatsApp이나 이메일로 연락 주세요. 저희 팀 직원이 직접 답변합니다.', read: '읽기', all: '전체', rights: '모든 권리 보유', privacy: '개인정보', terms: '예약 조건', top: '맨 위로',
    siteDesc: '몽골 프라이빗 여행 — 고비, 알타이, 홉스골 호수, 끝없는 초원.' },
  ja: { skip: '本文へ移動', home: 'ホーム', tours: 'ツアー', dest: '目的地', guide: '旅行ガイド', blog: 'ブログ', faq: 'よくある質問', plan: '旅行を計画する', lang: '言語', theme: 'ライトまたはダーク', menu: 'メニュー',
    mins: '約{n}分で読めます', by: 'Azure Skyland Mongolia', toursHere: 'ここを訪れるツアー', from: '1人1日 {p}から', days: '{n}日間', seeTour: 'ツアーを見る',
    ctaT: '自分の目で確かめに', ctaP: '日程と人数をお知らせください。ルートと料金をご提案します。モンゴル人のドライバーとガイドによるプライベート旅行です。', wa: 'WhatsAppで問い合わせ',
    more: '続けて読む', guideT: 'モンゴル旅行ガイド', guideL: 'モンゴルの地域、自然、遊牧文化について、私たちのツアーを運転し案内するスタッフが書きました。',
    blogT: 'モンゴル旅行ブログ', blogL: 'モンゴル旅行を計画するための実用的なアドバイス：いつ行くか、何日必要か、出発前に知っておくこと。',
    faqT: 'モンゴル旅行のよくある質問', faqL: 'ビザ、お金、ゲル、食事、持ち物など、旅行者からよく聞かれる質問への答え。',
    faqMoreT: 'ほかにご質問は？', faqMoreP: 'WhatsAppまたはメールでご連絡ください。スタッフが直接お答えします。', read: '読む', all: 'すべて', rights: 'All rights reserved', privacy: 'プライバシー', terms: '予約条件', top: 'ページの先頭へ',
    siteDesc: 'モンゴルのプライベート旅行 ― ゴビ、アルタイ、フブスグル湖、果てしない草原。' },
  de: { skip: 'Zum Inhalt springen', home: 'Start', tours: 'Reisen', dest: 'Reiseziele', guide: 'Reiseführer', blog: 'Blog', faq: 'FAQ', plan: 'Reise planen', lang: 'Sprache', theme: 'Hell oder dunkel', menu: 'Menü',
    mins: '{n} Min. Lesezeit', by: 'Azure Skyland Mongolia', toursHere: 'Reisen, die hierher führen', from: 'ab {p} pro Person und Tag', days: '{n} Tage', seeTour: 'Zur Reise',
    ctaT: 'Erleben Sie es selbst', ctaP: 'Nennen Sie uns Reisedaten und Gruppengröße, und wir schlagen Route und Preis vor. Private Reisen mit mongolischen Fahrern und Guides.', wa: 'Per WhatsApp schreiben',
    more: 'Weiterlesen', guideT: 'Mongolei-Reiseführer', guideL: 'Regionen, Landschaften und Nomadenkultur der Mongolei, geschrieben von den Menschen, die unsere Reisen fahren und führen.',
    blogT: 'Mongolei-Reiseblog', blogL: 'Praktische Tipps für die Planung einer Mongolei-Reise: wann, wie lange und was man vor der Ankunft wissen sollte.',
    faqT: 'Mongolei-Reise: häufige Fragen', faqL: 'Klare Antworten auf die Fragen, die Reisende uns am häufigsten stellen: Visum, Geld, Jurten, Essen und Packliste.',
    faqMoreT: 'Noch eine Frage?', faqMoreP: 'Schreiben Sie uns per WhatsApp oder E-Mail. Es antwortet ein Mensch aus unserem Team.', read: 'Lesen', all: 'Alle', rights: 'Alle Rechte vorbehalten', privacy: 'Datenschutz', terms: 'Buchungsbedingungen', top: 'Nach oben',
    siteDesc: 'Private Reisen durch die Mongolei — Gobi, Altai, Khuvsgul-See und die weite Steppe.' },
  es: { skip: 'Saltar al contenido', home: 'Inicio', tours: 'Viajes', dest: 'Destinos', guide: 'Guía de viaje', blog: 'Blog', faq: 'Preguntas frecuentes', plan: 'Planear mi viaje', lang: 'Idioma', theme: 'Claro u oscuro', menu: 'Menú',
    mins: '{n} min de lectura', by: 'Azure Skyland Mongolia', toursHere: 'Viajes que pasan por aquí', from: 'desde {p} por persona y día', days: '{n} días', seeTour: 'Ver el viaje',
    ctaT: 'Véalo con sus propios ojos', ctaP: 'Díganos sus fechas y cuántos viajan, y le propondremos una ruta y un precio. Viajes privados con conductores y guías mongoles.', wa: 'Escríbanos por WhatsApp',
    more: 'Seguir leyendo', guideT: 'Guía de viaje de Mongolia', guideL: 'Las regiones, los paisajes y la cultura nómada de Mongolia, escritos por quienes conducen y guían nuestros viajes.',
    blogT: 'Blog de viajes por Mongolia', blogL: 'Consejos prácticos para planear un viaje a Mongolia: cuándo ir, cuántos días quedarse y qué saber antes de llegar.',
    faqT: 'Preguntas frecuentes sobre Mongolia', faqL: 'Respuestas claras a lo que más nos preguntan los viajeros: visados, dinero, gers, comida y equipaje.',
    faqMoreT: '¿Tiene otra pregunta?', faqMoreP: 'Escríbanos por WhatsApp o por correo. Le responde una persona de nuestro equipo.', read: 'Leer', all: 'Todo', rights: 'Todos los derechos reservados', privacy: 'Privacidad', terms: 'Condiciones de reserva', top: 'Volver arriba',
    siteDesc: 'Viajes privados por Mongolia: el Gobi, el Altái, el lago Khuvsgul y la estepa abierta.' },
};
const u = (l, k, vars) => { let s = (UI[l] && UI[l][k]) || UI.en[k] || k; for (const [a, b] of Object.entries(vars || {})) s = s.replace('{' + a + '}', b); return s; };

/* ---------- translation of tour names (same order as the main site: i18n files, then site.tx from /admin) ---------- */
let SITE_TX = {};
function tx(s, l) {
  if (typeof s !== 'string') return s;
  const k = s.trim(); return (D.tx && D.tx[l] && D.tx[l][k]) || (SITE_TX[l] && SITE_TX[l][k]) || s;
}
const L = (o, l) => (o && typeof o === 'object' ? (o[l] || (l === 'mn' ? '' : tx(o.en, l)) || o.en || '') : tx(String(o || ''), l));

/* ---------- a small Markdown reader: ## headings, paragraphs, - lists, 1. lists, > tips, **bold**, [links](…) ---------- */
function linkHref(h, l, ctx) {
  const m = /^(tour|guide|blog|faq|home):?(.*)$/.exec(h);
  if (m) {
    const [, kind, arg] = m;
    if (kind === 'tour') return home(l, '&tour=' + encodeURIComponent(arg) + '#tours');
    if (kind === 'home') return home(l, arg ? '#' + arg : '');
    if (kind === 'faq') return url(l, 'faq/') + (arg ? '#' + arg : '');
    const lang = ctx.exists(kind, arg, l) ? l : 'en';
    return url(lang, kind + '/' + (arg ? arg + '/' : ''));
  }
  if (/^(https?:|mailto:|\/|#)/.test(h)) return h;
  return '#';
}
function inline(s, l, ctx) {
  let out = esc(s);
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, h) => {
    const href = linkHref(h.replace(/&amp;/g, '&'), l, ctx), ext = /^https?:/.test(href) && !href.startsWith(SITE);
    return '<a href="' + esc(href) + '"' + (ext ? ' target="_blank" rel="noopener"' : '') + '>' + t + '</a>';
  });
  return out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}
function md(src, l, ctx) {
  const blocks = String(src || '').replace(/\r/g, '').split(/\n\s*\n/), out = [];
  for (const b of blocks) {
    const lines = b.split('\n').map((x) => x.trimEnd()).filter((x) => x.trim());
    if (!lines.length) continue;
    const f = lines[0].trim();
    if (/^###\s/.test(f)) { out.push('<h3>' + inline(f.slice(4), l, ctx) + '</h3>'); if (lines.length > 1) out.push('<p>' + lines.slice(1).map((x) => inline(x.trim(), l, ctx)).join('<br>') + '</p>'); continue; }
    if (/^##\s/.test(f)) {
      const id = f.slice(3).trim();
      out.push('<h2>' + inline(id, l, ctx) + '</h2>');
      if (lines.length > 1) out.push('<p>' + lines.slice(1).map((x) => inline(x.trim(), l, ctx)).join('<br>') + '</p>');
      continue;
    }
    if (lines.every((x) => /^\s*[-•]\s+/.test(x))) { out.push('<ul>' + lines.map((x) => '<li>' + inline(x.replace(/^\s*[-•]\s+/, ''), l, ctx) + '</li>').join('') + '</ul>'); continue; }
    if (lines.every((x) => /^\s*\d+[.)]\s+/.test(x))) { out.push('<ol>' + lines.map((x) => '<li>' + inline(x.replace(/^\s*\d+[.)]\s+/, ''), l, ctx) + '</li>').join('') + '</ol>'); continue; }
    if (lines.every((x) => /^\s*>/.test(x))) { out.push('<aside class="tip"><p>' + lines.map((x) => inline(x.replace(/^\s*>\s?/, ''), l, ctx)).join('<br>') + '</p></aside>'); continue; }
    out.push('<p>' + lines.map((x) => inline(x.trim(), l, ctx)).join('<br>') + '</p>');
  }
  return out.join('\n');
}

/* ---------- the logo, drawn the same way as on the main site ---------- */
function mark(uid) {
  let rays = '';
  for (let i = 0; i < 32; i++) {
    const a = (-90 + i * 360 / 32) * Math.PI / 180, r1 = 40, r2 = i % 2 ? 49 : 55;
    rays += '<line x1="' + (60 + r1 * Math.cos(a)).toFixed(2) + '" y1="' + (60 + r1 * Math.sin(a)).toFixed(2) + '" x2="' + (60 + r2 * Math.cos(a)).toFixed(2) + '" y2="' + (60 + r2 * Math.sin(a)).toFixed(2) + '"/>';
  }
  return '<svg viewBox="0 0 120 120" fill="none" aria-hidden="true"><defs><clipPath id="sk' + uid + '"><circle cx="60" cy="60" r="31"/></clipPath></defs>' +
    '<g stroke="currentColor" stroke-width="1.5" stroke-linecap="round">' + rays + '</g>' +
    '<circle cx="60" cy="60" r="35.5" stroke="currentColor" stroke-width="2"/><circle cx="60" cy="60" r="32.4" stroke="currentColor" stroke-width=".8"/>' +
    '<g clip-path="url(#sk' + uid + ')"><path fill="currentColor" d="M14 104 L14 78 L28 70 L38 60 L45 65 L58 42 L66 53 L72 48 L83 61 L94 67 L106 75 L106 104 Z"/>' +
    '<path fill="var(--logo-bg,#ECE3DA)" d="M51.22 54 L53.8 54.8 L56 50 L58.6 53.4 L61.2 49.6 L64.84 51.4 L63.53 49.6 L61.2 47.8 L58.6 51.6 L56 48.2 L53.8 53 L52.23 52.2 Z M67.68 51.6 L71.8 54.2 L73.6 52.2 L76.23 53 L74.88 51.4 L73.6 50.6 L71.8 52.6 L69.6 50 Z"/></g></svg>';
}
const ICON = {
  sun: '<svg class="ic-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  moon: '<svg class="ic-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  globe: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M3.6 12h16.8M12 3.4c2.4 2.4 3.6 5.3 3.6 8.6s-1.2 6.2-3.6 8.6c-2.4-2.4-3.6-5.3-3.6-8.6S9.6 5.8 12 3.4z" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
};

/* ---------- page shell ---------- */
function shell(o) {
  const l = o.l, langs = D.langs || LANGS.map((id) => ({ id, short: id.toUpperCase(), name: id }));
  const alts = o.alts || [l];
  const alt = (x) => SITE + url(x, o.path);
  const head = [
    '<!doctype html>', '<html lang="' + (HL[l] || l) + '">', '<head>', '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
    '<title>' + esc(o.title) + '</title>',
    '<meta name="description" content="' + esc(o.desc) + '">',
    '<link rel="canonical" href="' + esc(alt(l)) + '">',
    ...alts.map((x) => '<link rel="alternate" hreflang="' + (HL[x] || x) + '" href="' + esc(alt(x)) + '">'),
    alts.includes('en') ? '<link rel="alternate" hreflang="x-default" href="' + esc(alt('en')) + '">' : '',
    '<meta property="og:type" content="' + (o.article ? 'article' : 'website') + '">',
    '<meta property="og:site_name" content="Azure Skyland Mongolia">',
    '<meta property="og:title" content="' + esc(o.ogTitle || o.title) + '">',
    '<meta property="og:description" content="' + esc(o.desc) + '">',
    '<meta property="og:url" content="' + esc(alt(l)) + '">',
    '<meta property="og:image" content="' + esc(o.og || SITE + '/img/og.jpg') + '">',
    '<meta property="og:locale" content="' + OG_LOC[l] + '">',
    o.article ? '<meta property="article:published_time" content="' + esc(o.article.date) + '">' : '',
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta name="theme-color" content="#ECE3DA" id="themeColor">',
    '<script>(function(){var t=null;try{t=localStorage.getItem("sky-theme")}catch(e){}if(t!=="light"&&t!=="dark")t=(window.matchMedia&&matchMedia("(prefers-color-scheme: dark)").matches)?"dark":"light";document.documentElement.setAttribute("data-theme",t);var m=document.getElementById("themeColor");if(m)m.content=t==="dark"?"#0F141D":"#ECE3DA"})();</script>',
    '<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">',
    o.preload ? '<link rel="preload" as="image" href="' + esc(o.preload) + '" fetchpriority="high">' : '',
    '<link rel="stylesheet" href="/fonts.css?v=20261223a">',
    '<link rel="stylesheet" href="/pages.css?v=' + V + '">',
    ...(o.ld || []).map((j) => '<script type="application/ld+json">' + JSON.stringify(j).replace(/</g, '\\u003c') + '</script>'),
    '</head>',
  ].filter(Boolean);
  const navItem = (k, href) => '<a href="' + esc(href) + '"' + (o.active === k ? ' aria-current="page"' : '') + '>' + esc(u(l, k)) + '</a>';
  const nav = [navItem('tours', home(l, '#tours')), navItem('dest', home(l, '#destinations')), navItem('guide', url(l, 'guide/')), navItem('blog', url(l, 'blog/')), navItem('faq', url(l, 'faq/'))].join('');
  const langLinks = langs.map((x) => {
    const target = alts.includes(x.id) ? url(x.id, o.path) : url(x.id, o.fallback || '');
    return '<a href="' + esc(target) + '" lang="' + (HL[x.id] || x.id) + '" hreflang="' + (HL[x.id] || x.id) + '"' + (x.id === l ? ' aria-current="true"' : '') + '><b>' + esc(x.short) + '</b><span>' + esc(x.name) + '</span></a>';
  }).join('');
  const cur = langs.find((x) => x.id === l) || { short: l.toUpperCase() };
  const header = '<a class="skip" href="#main">' + esc(u(l, 'skip')) + '</a>' +
    '<header class="hdr"><div class="hdr-in">' +
    '<a class="brand" href="' + esc(home(l)) + '" aria-label="Azure Skyland Mongolia — ' + esc(u(l, 'home')) + '"><span class="brand-mark">' + mark(0) + '</span><span class="brand-word"><em>AZURE</em><b>SKYLAND</b><i>MONGOLIA</i></span></a>' +
    '<nav class="nav" aria-label="' + esc(u(l, 'menu')) + '">' + nav + '</nav>' +
    '<div class="hdr-right">' +
    '<button class="theme-btn" type="button" id="themeBtn" aria-label="' + esc(u(l, 'theme')) + '">' + ICON.sun + ICON.moon + '</button>' +
    '<details class="lang"><summary aria-label="' + esc(u(l, 'lang')) + '">' + ICON.globe + '<span>' + esc(cur.short) + '</span></summary><div class="lang-list">' + langLinks + '</div></details>' +
    '<a class="btn btn-ink hdr-cta" href="' + esc(home(l, '#plan')) + '">' + esc(u(l, 'plan')) + '</a>' +
    '</div></div></header>';
  const c = (D.site && D.site.contact) || {}, wa = String(c.whatsapp || D.contact.phone || '').replace(/\D/g, ''), email = c.email || D.contact.email;
  const footer = '<footer class="foot"><div class="wrap foot-in">' +
    '<a class="foot-brand" href="' + esc(home(l)) + '"><span class="foot-mark">' + mark(1) + '</span><span><b>SKYLAND</b><i>AZURE · MONGOLIA</i></span></a>' +
    '<nav class="foot-nav" aria-label="Footer">' + [navItem('tours', home(l, '#tours')), navItem('guide', url(l, 'guide/')), navItem('blog', url(l, 'blog/')), navItem('faq', url(l, 'faq/')), navItem('plan', home(l, '#plan'))].join('') + '</nav>' +
    '<p class="foot-contact"><a href="mailto:' + esc(email) + '">' + esc(email) + '</a>' + (wa ? ' · <a href="https://wa.me/' + wa + '" target="_blank" rel="noopener">WhatsApp +' + esc(wa.replace(/^(\d{3})(\d{4})(\d{4})$/, '$1 $2 $3')) + '</a>' : '') + '</p>' +
    '<p class="foot-bar"><span>© ' + new Date().getUTCFullYear() + ' Azure Skyland Mongolia · ' + esc(u(l, 'rights')) + '</span><span><a href="/legal.html#privacy">' + esc(u(l, 'privacy')) + '</a> · <a href="/legal.html#terms">' + esc(u(l, 'terms')) + '</a></span></p>' +
    '</div></footer>';
  return head.join('\n') + '\n<body>\n' + header + '\n<main id="main">\n' + o.body + '\n</main>\n' + footer + '\n<script src="/pages.js?v=' + V + '" defer></script>\n</body>\n</html>\n';
}

/* ---------- building blocks ---------- */
function crumbs(l, items) {
  return '<nav class="crumbs" aria-label="Breadcrumb"><ol>' + items.map((x, i) => '<li>' + (i < items.length - 1 ? '<a href="' + esc(x[1]) + '">' + esc(x[0]) + '</a>' : '<span aria-current="page">' + esc(x[0]) + '</span>') + '</li>').join('') + '</ol></nav>';
}
const crumbLD = (items) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x[0], item: abs(x[1]) })) });
function imgTag(src, alt, cls, eager, sizes) {
  const wh = sizeOf(src);
  return '<img class="' + cls + '" src="' + esc(imgSrc(src)) + '" alt="' + esc(alt) + '"' + (wh ? ' width="' + wh[0] + '" height="' + wh[1] + '"' : '') +
    (eager ? ' fetchpriority="high"' : ' loading="lazy"') + ' decoding="async"' + (sizes ? ' sizes="' + sizes + '"' : '') + '>';
}
function card(l, kind, it, ctx) {
  const lang = has(it.title, l) ? l : 'en';
  return '<li class="card"><a href="' + esc(url(lang, kind + '/' + it.slug + '/')) + '"' + (lang !== l ? ' hreflang="en"' : '') + '>' +
    '<span class="card-img">' + imgTag(it.img, '', 'cover', false) + '</span>' +
    '<span class="card-b"><span class="card-k">' + esc(u(l, kind)) + '</span><span class="card-t">' + esc(pick(it.title, lang)) + '</span><span class="card-d">' + esc(pick(it.desc, lang)) + '</span></span></a></li>';
}
function tourCards(l, ids, ctx) {
  const list = (ids || []).map((id) => ctx.tours.find((t) => t.id === id && !t.hidden)).filter(Boolean);
  if (!list.length) return '';
  return '<section class="tours" aria-labelledby="tours-h"><h2 id="tours-h">' + esc(u(l, 'toursHere')) + '</h2><ul class="tour-list">' + list.map((t) => {
    const min = (t.price || []).reduce((m, r) => Math.min(m, Number(r[1]) || Infinity), Infinity);
    return '<li><a href="' + esc(home(l, '&tour=' + t.id + '#tours')) + '"><span class="tl-days"><b>' + t.days + '</b>' + esc(u(l, 'days', { n: '' }).replace(/\s+$/, '').replace(/^\s+/, '')) + '</span><span class="tl-b"><span class="tl-n">' + esc(L(t.name, l)) + '</span>' +
      (isFinite(min) ? '<span class="tl-p">' + esc(u(l, 'from', { p: '$' + min })) + '</span>' : '') + '</span><span class="tl-go" aria-hidden="true">' + ICON.arrow + '</span></a></li>';
  }).join('') + '</ul></section>';
}
function cta(l) {
  const c = (D.site && D.site.contact) || {}, wa = String(c.whatsapp || D.contact.phone || '').replace(/\D/g, '');
  return '<section class="cta"><div class="cta-in"><h2>' + esc(u(l, 'ctaT')) + '</h2><p>' + esc(u(l, 'ctaP')) + '</p><p class="cta-b"><a class="btn btn-light" href="' + esc(home(l, '#plan')) + '">' + esc(u(l, 'plan')) + ' ' + ICON.arrow + '</a>' +
    (wa ? '<a class="btn btn-line" href="https://wa.me/' + wa + '" target="_blank" rel="noopener">' + esc(u(l, 'wa')) + '</a>' : '') + '</p></div></section>';
}
function contactBtns(l) {
  const c = (D.site && D.site.contact) || {}, wa = String(c.whatsapp || D.contact.phone || '').replace(/\D/g, ''), email = c.email || D.contact.email;
  return (wa ? '<a class="btn btn-ink" href="https://wa.me/' + wa + '" target="_blank" rel="noopener">WhatsApp</a>' : '') +
    (email ? '<a class="btn btn-line-ink" href="mailto:' + esc(email) + '">' + esc(email) + '</a>' : '') +
    '<a class="btn btn-line-ink" href="' + esc(home(l, '#plan')) + '">' + esc(u(l, 'plan')) + '</a>';
}
const orgLD = { '@type': 'TravelAgency', name: 'Azure Skyland Mongolia', url: SITE + '/', logo: SITE + '/assets/mark.svg' };

/* ---------- main ---------- */
const remote = await loadRemote();
const listOf = (k) => { const r = remote[k] && remote[k].data; const v = Array.isArray(r) ? r : readJSON('content/' + k + '.json'); return (Array.isArray(v) ? v : []).filter((x) => x && !x.hidden); };
const nimg = (x) => (!x ? '' : /^https?:\/\//.test(x) ? x : /\.(webp|jpe?g|png|avif)$/i.test(x) ? x.replace(/^\/+/, '') : 'img/' + x.replace(/^\/+/, '') + '.webp');
const blog = listOf('blog').filter((x) => x.slug && has(x.title, 'en')), guide = listOf('guide').filter((x) => x.slug && has(x.title, 'en')), faq = listOf('faq').filter((x) => has(x.q, 'en'));
const tours = (remote.tours && Array.isArray(remote.tours.data) ? remote.tours.data : D.tours) || [];
SITE_TX = (remote.site && remote.site.data && remote.site.data.tx) || {};
for (const x of blog.concat(guide)) x.img = nimg(x.img);
blog.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
const ctx = {
  tours,
  exists: (kind, slug, l) => { const arr = kind === 'blog' ? blog : kind === 'guide' ? guide : null; if (!arr) return true; if (!slug) return true; const it = arr.find((x) => x.slug === slug); return !!(it && has(it.title, l) && has(it.body, l)); },
};

for (const d of OUT_DIRS) fs.rmSync(path.join(ROOT, d), { recursive: true, force: true });
const files = new Map();
const write = (p, s) => { files.set(p, s); const f = path.join(ROOT, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
const sitemap = [];   // { path, alts, lastmod }

function buildItems(kind, arr) {
  for (const it of arr) {
    const langs = LANGS.filter((l) => has(it.title, l) && has(it.body, l));
    if (!langs.includes('en')) continue;
    const p = kind + '/' + it.slug + '/';
    for (const l of langs) {
      const title = pick(it.title, l), desc = pick(it.desc, l) || plain(pick(it.body, l)).slice(0, 155);
      const items = [[u(l, 'home'), home(l)], [u(l, kind), url(l, kind + '/')], [title, url(l, p)]];
      const others = (kind === 'guide' ? guide : blog).filter((x) => x.slug !== it.slug).slice(0, 3).concat((kind === 'guide' ? blog : guide).slice(0, 1));
      const date = it.updated || it.date || '';
      const body =
        '<article class="post">' +
        '<div class="wrap">' + crumbs(l, items) + '</div>' +
        '<header class="post-hero wrap"><div class="ph-text"><p class="kicker">' + esc(u(l, kind)) + '</p><h1>' + esc(title) + '</h1><p class="ph-lead">' + esc(desc) + '</p>' +
        '<p class="ph-meta">' + (date ? '<time datetime="' + esc(date) + '">' + esc(fmtDate(date, l)) + '</time> · ' : '') + esc(u(l, 'mins', { n: readMins(pick(it.body, l), l) })) + '</p></div>' +
        (it.img ? '<figure class="ph-img">' + imgTag(it.img, it.alt ? pick(it.alt, l) || pick(it.alt, 'en') : title, 'cover', true, '(max-width: 900px) 100vw, 50vw') + '</figure>' : '') + '</header>' +
        '<div class="wrap post-grid"><div class="prose">' + md(pick(it.body, l), l, ctx) + '</div>' +
        '<aside class="post-side">' + tourCards(l, it.tours, ctx) + '</aside></div>' +
        '</article>' + cta(l) +
        (others.length ? '<section class="more wrap" aria-labelledby="more-h"><h2 id="more-h">' + esc(u(l, 'more')) + '</h2><ul class="cards">' + others.map((x) => card(l, guide.includes(x) ? 'guide' : 'blog', x, ctx)).join('') + '</ul></section>' : '');
      const ld = [
        { '@context': 'https://schema.org', '@type': 'Article', headline: title, description: desc, image: [ogImg(it.img)], datePublished: it.date || undefined, dateModified: date || undefined, inLanguage: HL[l] || l,
          author: orgLD, publisher: { '@type': 'Organization', name: 'Azure Skyland Mongolia', logo: { '@type': 'ImageObject', url: SITE + '/assets/mark.svg' } }, mainEntityOfPage: SITE + url(l, p) },
        crumbLD(items),
      ];
      write(url(l, p).slice(1) + 'index.html', shell({ l, path: p, fallback: kind + '/', alts: langs, title: title + ' | Azure Skyland Mongolia', ogTitle: title, desc, og: ogImg(it.img), article: { date: it.date || '' }, active: kind, ld, body, preload: it.img && !/^https?:/.test(it.img) ? imgSrc(it.img) : '' }));
    }
    sitemap.push({ path: p, alts: langs, lastmod: it.updated || it.date || '' });
  }
}
function buildIndex(kind, arr) {
  if (!arr.length) return;
  const p = kind + '/';
  for (const l of LANGS) {
    const title = u(l, kind + 'T'), desc = u(l, kind + 'L');
    const items = [[u(l, 'home'), home(l)], [u(l, kind), url(l, p)]];
    const list = kind === 'guide' ? arr : arr;
    const body = '<div class="wrap">' + crumbs(l, items) + '</div><header class="idx-hero wrap"><p class="kicker">Azure Skyland Mongolia</p><h1>' + esc(title) + '</h1><p class="ph-lead">' + esc(desc) + '</p></header>' +
      '<section class="wrap idx"><ul class="cards cards-lg">' + list.map((x) => card(l, kind, x, ctx)).join('') + '</ul></section>' +
      (kind === 'guide' && blog.length ? '<section class="more wrap"><h2>' + esc(u(l, 'blog')) + '</h2><ul class="cards">' + blog.slice(0, 3).map((x) => card(l, 'blog', x, ctx)).join('') + '</ul></section>' : '') +
      (kind === 'blog' && guide.length ? '<section class="more wrap"><h2>' + esc(u(l, 'guide')) + '</h2><ul class="cards">' + guide.slice(0, 3).map((x) => card(l, 'guide', x, ctx)).join('') + '</ul></section>' : '') + cta(l);
    const ld = [
      { '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, description: desc, inLanguage: HL[l] || l, url: SITE + url(l, p),
        hasPart: list.filter((x) => has(x.title, l)).map((x) => ({ '@type': 'Article', headline: pick(x.title, l), url: SITE + url(l, kind + '/' + x.slug + '/') })) },
      crumbLD(items),
    ];
    write(url(l, p).slice(1) + 'index.html', shell({ l, path: p, alts: LANGS, title: title + ' | Azure Skyland Mongolia', desc, active: kind, ld, body }));
  }
  sitemap.push({ path: p, alts: LANGS, lastmod: arr.map((x) => x.updated || x.date || '').sort().pop() || '' });
}
function buildFaq() {
  if (!faq.length) return;
  const p = 'faq/';
  for (const l of LANGS) {
    const qs = faq.map((x, i) => ({ id: x.id || 'q' + (i + 1), q: has(x.q, l) ? pick(x.q, l) : pick(x.q, 'en'), a: has(x.a, l) ? pick(x.a, l) : pick(x.a, 'en'), own: has(x.q, l) && has(x.a, l) }));
    if (l !== 'en' && !qs.some((x) => x.own)) continue;
    const title = u(l, 'faqT'), desc = u(l, 'faqL');
    const items = [[u(l, 'home'), home(l)], [u(l, 'faq'), url(l, p)]];
    const body = '<div class="wrap">' + crumbs(l, items) + '</div><header class="idx-hero wrap"><p class="kicker">Azure Skyland Mongolia</p><h1>' + esc(title) + '</h1><p class="ph-lead">' + esc(desc) + '</p></header>' +
      '<section class="wrap faq-wrap"><div class="faq">' + qs.map((x, i) => '<details id="' + esc(x.id) + '"' + (i === 0 ? ' open' : '') + (x.own ? '' : ' lang="en"') + '><summary><h2>' + esc(x.q) + '</h2><span class="faq-i" aria-hidden="true">' + ICON.plus + '</span></summary><div class="prose">' + md(x.a, l, ctx) + '</div></details>').join('') + '</div>' +
      '<aside class="faq-more"><h2>' + esc(u(l, 'faqMoreT')) + '</h2><p>' + esc(u(l, 'faqMoreP')) + '</p>' + contactBtns(l) + '</aside></section>' +
      (guide.length ? '<section class="more wrap"><h2>' + esc(u(l, 'guide')) + '</h2><ul class="cards">' + guide.slice(0, 3).map((x) => card(l, 'guide', x, ctx)).join('') + '</ul></section>' : '') + cta(l);
    const ld = [
      { '@context': 'https://schema.org', '@type': 'FAQPage', inLanguage: HL[l] || l, mainEntity: qs.map((x) => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: plain(x.a) } })) },
      crumbLD(items),
    ];
    write(url(l, p).slice(1) + 'index.html', shell({ l, path: p, alts: LANGS.filter((x) => x === 'en' || faq.some((f) => has(f.q, x))), title: title + ' | Azure Skyland Mongolia', desc, active: 'faq', ld, body }));
  }
  sitemap.push({ path: p, alts: LANGS.filter((x) => x === 'en' || faq.some((f) => has(f.q, x))), lastmod: faq.map((x) => x.updated || '').sort().pop() || '' });
}

buildItems('guide', guide);
buildItems('blog', blog);
buildIndex('guide', guide);
buildIndex('blog', blog);
buildFaq();

/* ---------- small index for the home page (cards in the Travel guide section) ---------- */
const slim = (x) => ({ slug: x.slug, img: x.img, title: Object.fromEntries(LANGS.filter((l) => has(x.title, l) && has(x.body, l)).map((l) => [l, x.title[l]])), desc: Object.fromEntries(LANGS.filter((l) => has(x.desc, l) && has(x.body, l)).map((l) => [l, x.desc[l]])) });
write('pages.json', JSON.stringify({ guide: guide.map(slim), blog: blog.map(slim), faq: faq.length }) + '\n');

/* ---------- sitemap.xml ---------- */
const homeAlts = LANGS.map((l) => '    <xhtml:link rel="alternate" hreflang="' + (HL[l] || l) + '" href="' + SITE + '/?lang=' + l + '"/>').join('\n');
let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' +
  '  <url>\n    <loc>' + SITE + '/</loc>\n' + homeAlts + '\n    <xhtml:link rel="alternate" hreflang="x-default" href="' + SITE + '/"/>\n    <priority>1.0</priority>\n  </url>\n' +
  '  <url>\n    <loc>' + SITE + '/legal.html</loc>\n    <priority>0.3</priority>\n  </url>\n';
for (const s of sitemap) {
  const alts = s.alts.map((l) => '    <xhtml:link rel="alternate" hreflang="' + (HL[l] || l) + '" href="' + SITE + url(l, s.path) + '"/>').join('\n') + (s.alts.includes('en') ? '\n    <xhtml:link rel="alternate" hreflang="x-default" href="' + SITE + url('en', s.path) + '"/>' : '');
  for (const l of s.alts) xml += '  <url>\n    <loc>' + SITE + url(l, s.path) + '</loc>\n' + alts + '\n' + (s.lastmod ? '    <lastmod>' + s.lastmod + '</lastmod>\n' : '') + '    <priority>' + (s.path.split('/').length > 2 ? '0.8' : '0.7') + '</priority>\n  </url>\n';
}
xml += '</urlset>\n';
write('sitemap.xml', xml);

/* ---------- llms.txt: a plain summary for AI assistants ---------- */
const about = (D.site && D.site.about && D.site.about.text && D.site.about.text.en) || u('en', 'siteDesc');
const c = (D.site && D.site.contact) || {};
const tourLines = tours.filter((t) => !t.hidden).map((t) => {
  const min = (t.price || []).reduce((m, r) => Math.min(m, Number(r[1]) || Infinity), Infinity);
  return '- [' + (t.name && t.name.en) + '](' + SITE + '/?tour=' + t.id + '#tours): ' + t.days + ' days' + (isFinite(min) ? ', from $' + min + ' per person per day' : '') + (t.lead && t.lead.en ? '. ' + t.lead.en : '');
});
const llms = '# Azure Skyland Mongolia\n\n> ' + about.replace(/\n+/g, ' ') + '\n\n' +
  'Private, tailor-made tours across Mongolia with Mongolian drivers and English-speaking guides: the Gobi Desert, Central Mongolia and the Orkhon Valley, Lake Khuvsgul and the reindeer herders, the Altai and the Kazakh eagle hunters, Eastern Mongolia, and car rental with a driver. Website in English, Mongolian, Russian, Chinese, Korean, Japanese, German and Spanish.\n\n' +
  '- Website: ' + SITE + '/\n- Email: ' + (c.email || D.contact.email) + '\n- Phone / WhatsApp: ' + (c.whatsapp || D.contact.phone) + '\n' + (c.address && c.address.en ? '- Office: ' + c.address.en + '\n' : '') + '- Booking: send a trip request from the website; a 10% deposit confirms a tour.\n\n' +
  '## Tours\n\n' + tourLines.join('\n') + '\n\n' +
  '## Travel guide\n\n' + guide.map((x) => '- [' + x.title.en + '](' + SITE + '/guide/' + x.slug + '/): ' + (x.desc && x.desc.en || '')).join('\n') + '\n\n' +
  '## Blog\n\n' + blog.map((x) => '- [' + x.title.en + '](' + SITE + '/blog/' + x.slug + '/): ' + (x.desc && x.desc.en || '')).join('\n') + '\n\n' +
  '## FAQ\n\n- [Mongolia travel FAQ](' + SITE + '/faq/): ' + faq.map((x) => x.q.en).join(' · ') + '\n';
write('llms.txt', llms);

console.log('built', files.size, 'files:', guide.length, 'guides,', blog.length, 'articles,', faq.length, 'questions');
