/* games.js: runs any of the archive's small games: the day's set, the score, the recap. A game itself only knows one round.
     Games.add({ id, title, line: one sentence, rounds, most: points a round can give,
                 pool: () => formations it can use, fits: (r, chosen) => may r join today's set?,
                 needs: () => promise, anything to load first,
                 round: (host, r, done) => {} })          call done({ points, text }) once; stay on screen to show the answer
     Games.mount(host, { game, only }) puts the games in a page. The dashboard and games/index.html share this. */
(function () {
  'use strict';
  const A = window.Archive, { el } = A, KEY = 'ccw.games.v1', list = [], G = window.Games = { list };
  G.add = g => list.push(g);
  const day = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-'); };
  // The date and the game's name choose the set, so everyone gets the same one that day.
  G.choose = (g, seed) => {
    const rnd = A.seeded(g.id + seed), pool = g.pool().filter(r => !r.notice).sort((a, b) => a.id < b.id ? -1 : 1), out = [];
    for (let i = 0; i < 6000 && out.length < g.rounds; i++) { const r = pool[Math.floor(rnd() * pool.length)]; if (!out.includes(r) && (i > 4000 || !g.fits || g.fits(r, out))) out.push(r); }
    return out;
  };
  // A day already begun keeps its own set, even if the archive changes under it. Null when one of them has gone.
  G.resume = s => { const set = (s.set || []).map(A.get); return set.length && set.every(r => r && r.glyph) ? set : null; };
  function saved(id, today) {
    const all = A.store.get(KEY, {}), s = all && typeof all === 'object' && all[id] || {};
    const got = s.day === today && Array.isArray(s.got) && s.got.every(x => x && typeof x.points === 'number' && typeof x.text === 'string') ? s.got : [];
    return { day: today, got, set: got.length && Array.isArray(s.set) ? s.set : null, best: +s.best || 0, days: +s.days || 0 };
  }
  const keep = (id, s) => { const all = A.store.get(KEY, {}) || {}; all[id] = s; A.store.set(KEY, all); };

  G.mount = (host, opt = {}) => {
    const games = opt.only ? list.filter(g => opt.only.includes(g.id)) : list, tabs = el('div', { class: 'row gm-tabs', role: 'group', 'aria-label': 'Games' }), room = el('div', { class: 'gm-room' }); host.classList.add('gm');
    if (games.length > 1) host.append(tabs); host.append(room);
    let now = null, turn = 0;
    games.forEach(g => tabs.append(el('button', { type: 'button', class: 'btn', 'data-game': g.id, onclick: () => open(g) }, g.title)));
    function open(g, free) {
      now = g; const me = ++turn; tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.game === g.id))); if (opt.onopen) opt.onopen(g.id);
      room.replaceChildren(el('p', { class: 'dim' }, 'Loading.'));
      Promise.resolve(g.needs && g.needs()).then(() => { if (me === turn) play(g, free); }).catch(e => { console.error(e); if (me === turn) room.replaceChildren(el('p', {}, 'This game did not load. Check the connection and reload the page.')); });
    }
    function play(g, free) {
      const today = day(), s = free ? { got: [] } : saved(g.id, today), set = G.resume(s) || G.choose(g, free ? String(Math.random()) : today), sum = () => s.got.reduce((t, x) => t + x.points, 0); round();
      function round() {
        const i = s.got.length; if (i >= set.length) { finish(); return; }
        const r = set[i], stage = el('div', { class: 'gm-stage' }), foot = el('div', { class: 'gm-foot' }), total = el('span', { class: 'dim' }, i ? sum() + ' points so far' : ''); let over = false;
        room.replaceChildren(el('div', { class: 'gm-top' }, el('p', {}, g.line), el('p', { class: 'dim' }, (free ? 'Practice, ' : 'Today, ') + (i + 1) + ' of ' + set.length + '. ', total)), stage, foot);
        g.round(stage, r, res => {
          if (over) return; over = true; s.got.push({ points: res.points, text: res.text }); s.set = set.map(x => x.id);
          if (!free) { if (s.got.length === set.length) { s.days++; s.best = Math.max(s.best, sum()); } keep(g.id, s); }
          total.textContent = sum() + ' points so far';
          const next = el('button', { type: 'button', class: 'btn main', onclick: () => { round(); room.scrollIntoView({ block: 'nearest' }); } }, i + 1 < set.length ? 'Next' : 'See your score');
          foot.replaceChildren(el('div', { class: 'gm-answer', role: 'status' }, el('h3', {}, r.name + (r.year ? ', ' + r.year : '')), el('p', {}, el('b', {}, res.points + ' of ' + g.most + ' points. '), res.text), el('p', { class: 'dim' }, [r.when, r.place].filter(Boolean).join('. ') + '.'),
            el('p', { class: 'row' }, el('a', { href: A.link.walk(r) }, 'Walk inside it'), el('a', { href: A.link.map(r) }, 'On the map'), el('a', { href: A.link.like(r) }, 'Find similar'))), next); next.focus({ preventScroll: true });
        });
      }
      function finish() {
        const all = g.rounds * g.most, say = () => 'Crop Circle Watch, ' + g.title.toLowerCase() + (free ? '' : ', ' + today) + '\n' + s.got.map(x => Math.round(x.points / g.most * 100)).join(' + ') + (g.most === 100 ? ' = ' : ' (of 100 each): ') + sum() + ' of ' + all;
        const copy = el('button', { type: 'button', class: 'btn', onclick: () => { A.copy(say()); copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy score'; }, 1800); } }, 'Copy score');
        room.replaceChildren(el('h3', {}, sum() + ' of ' + all + ' points'), !free && s.days > 1 ? el('p', { class: 'dim' }, 'Your best day: ' + s.best + '. Days played: ' + s.days + '.') : '',
          el('ol', { class: 'gm-recap' }, set.map((r, i) => el('li', {}, el('a', { href: A.link.open(r), 'aria-label': r.name + ', ' + r.year }, A.picture(r)), el('b', {}, r.name + ', ' + r.year), el('span', { class: 'dim' }, s.got[i].points + ' points')))),
          el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn main', onclick: () => open(g, true) }, 'Play with new ones'), copy, el('a', { href: A.root('explore/index.html') }, 'Explore the archive')), free ? '' : el('p', { class: 'dim' }, 'A new set tomorrow.'));
      }
    }
    const first = games.find(g => g.id === opt.game) || games[0]; open(first); return { open: id => { const g = games.find(x => x.id === id); if (g && g !== now) open(g); } };
  };
})();
