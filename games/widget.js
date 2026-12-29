/* widget.js: the games box on the dashboard. Nothing below loads until the box is nearly in view. */
(function () {
  'use strict';
  const box = document.getElementById('gamesBox'); if (!box) return;
  const HOME = document.currentScript.src.replace(/games\/[^/]*$/, ''), PARTS = ['archive/data/index.js', 'archive/archive.js', 'archive/ukmap.js', 'games/games.js', 'games/where.js', 'games/half.js'];
  const load = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = HOME + src; s.onload = ok; s.onerror = no; document.head.append(s); });
  let begun = false;
  async function begin() {
    if (begun) return; begun = true;
    try { for (const p of PARTS) await load(p); box.textContent = ''; window.Games.mount(box, {}); }
    catch (e) { box.textContent = 'The games did not load. Reload the page to try again.'; }
  }
  if (!('IntersectionObserver' in window)) { begin(); return; }
  const near = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { near.disconnect(); begin(); } }, { rootMargin: '300px' }); near.observe(box);
})();
