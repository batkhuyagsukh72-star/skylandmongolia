/* Skyland Mongolia — guide pages: light/dark switch and the language menu */
(function () {
  var root = document.documentElement, btn = document.getElementById('themeBtn'), meta = document.getElementById('themeColor');
  if (btn) btn.addEventListener('click', function () {
    var t = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', t);
    if (meta) meta.content = t === 'dark' ? '#0F141D' : '#ECE3DA';
    try { localStorage.setItem('sky-theme', t); } catch (e) {}
  });
  var lang = document.querySelector('details.lang');
  if (lang) {
    document.addEventListener('click', function (e) { if (lang.open && !lang.contains(e.target)) lang.open = false; });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && lang.open) { lang.open = false; lang.querySelector('summary').focus(); } });
    lang.addEventListener('click', function (e) {
      var a = e.target.closest('a[hreflang]');
      if (a) try { localStorage.setItem('sky-lang', a.getAttribute('hreflang') === 'zh-Hans' ? 'zh' : a.getAttribute('hreflang')); } catch (x) {}
    });
  }
  try { localStorage.setItem('sky-lang', root.lang === 'zh-Hans' ? 'zh' : root.lang); } catch (e) {}
})();
