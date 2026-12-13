(function () {
  var pref = 'system';
  try {
    pref = localStorage.getItem('waymark-theme') || 'system';
  } catch {
    /* storage blocked: follow the system setting */
  }
  var dark =
    pref === 'dark' ||
    (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
})();
