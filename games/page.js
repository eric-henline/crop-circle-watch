/* page.js: games/index.html. #half or #where opens that one. */
(function () {
  'use strict';
  const m = window.Games.mount(document.getElementById('games'), { game: location.hash.slice(1), onopen: id => history.replaceState(null, '', '#' + id) });
  addEventListener('hashchange', () => m.open(location.hash.slice(1)));
})();
