// Joins content/src/en.json (structure + English) with content/src/<lang>.json (translations)
// into content/blog.json, content/guide.json and content/faq.json — the starting content of the Travel guide pages.
// After the owner first saves in /admin, Supabase holds the live copy and these files are only the fallback.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'content', 'src');
const LANGS = ['en', 'mn', 'ru', 'zh', 'ko', 'ja', 'de', 'es'];
const en = JSON.parse(fs.readFileSync(path.join(SRC, 'en.json'), 'utf8'));
const tr = {};
for (const l of LANGS.slice(1)) { const f = path.join(SRC, l + '.json'); if (fs.existsSync(f)) tr[l] = JSON.parse(fs.readFileSync(f, 'utf8')); }

const fields = (kind, it, keys, idKey) => {
  const o = {};
  for (const k of keys) {
    o[k] = { en: it[k] };
    for (const l of Object.keys(tr)) { const t = tr[l][kind] && tr[l][kind][it[idKey]]; if (t && t[k]) o[k][l] = t[k]; }
  }
  return o;
};
const posts = (kind) => en[kind].map((it) => ({ slug: it.slug, date: it.date, img: it.img, tours: it.tours, ...fields(kind, it, ['title', 'desc', 'body'], 'slug') }));
fs.writeFileSync(path.join(ROOT, 'content', 'blog.json'), JSON.stringify(posts('blog'), null, 1) + '\n');
fs.writeFileSync(path.join(ROOT, 'content', 'guide.json'), JSON.stringify(posts('guide'), null, 1) + '\n');
fs.writeFileSync(path.join(ROOT, 'content', 'faq.json'), JSON.stringify(en.faq.map((it) => ({ id: it.id, ...fields('faq', it, ['q', 'a'], 'id') })), null, 1) + '\n');
const miss = [];
for (const l of LANGS.slice(1)) {
  for (const kind of ['blog', 'guide']) for (const it of en[kind]) if (!(tr[l] && tr[l][kind] && tr[l][kind][it.slug])) miss.push(l + ':' + kind + '/' + it.slug);
  for (const it of en.faq) if (!(tr[l] && tr[l].faq && tr[l].faq[it.id])) miss.push(l + ':faq/' + it.id);
}
console.log('merged.', miss.length ? miss.length + ' translations missing: ' + miss.slice(0, 12).join(', ') + (miss.length > 12 ? ' …' : '') : 'all 8 languages complete');
