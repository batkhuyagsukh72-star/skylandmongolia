// Tells Bing (which also feeds ChatGPT search), Yandex and other IndexNow engines about the site's pages.
// Run by .github/workflows/pages.yml after the guide pages change. Key file: /91ed8a712e7244a271e3aec989268813.txt
import fs from 'node:fs';
const KEY = '91ed8a712e7244a271e3aec989268813', HOST = 'skylandmongolia.com';
const xml = fs.readFileSync(new URL('../sitemap.xml', import.meta.url), 'utf8');
const urlList = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const r = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: HOST, key: KEY, keyLocation: 'https://' + HOST + '/' + KEY + '.txt', urlList }),
});
console.log('IndexNow', r.status, urlList.length, 'URLs');
