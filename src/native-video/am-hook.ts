// A top-level song page, controlled through the sites' normal Play, volume and
// position controls. The player bar reports its position even when audio is off-page.
export const AM_HOOK_SCRIPT = `(function () {
  if (window.__fvpBili || !document.body) return;
  var want, started = false, seekN = 0, toggled = -Infinity, blocked = '';
  function send(o) {
    o.from = 'fvp-bili';
    if (window.O && window.O.sendMessage) window.O.sendMessage('app', JSON.stringify(o));
  }
  function update() {
    if (!want) return;
    var bar = document.querySelector('#player');
    if (!bar) return;
    var volume = bar.querySelector('.volume');
    var target = want.play ? want.volume : 0;
    if (volume && Math.abs(Number(volume.value) - target) > 0.005) {
      volume.value = String(target);
      volume.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (!started) {
      var start = document.querySelector('#play-best');
      if (!start || start.disabled) return;
      started = true;
      start.click();
    }
    var toggle = bar.querySelector('.player-toggle'), slider = bar.querySelector('.seek');
    if (!toggle || !slider) return;
    var dur = Number(slider.getAttribute('aria-valuemax'));
    var state = toggle.getAttribute('data-state');
    if (!(dur > 0) || (state !== 'pause' && state !== 'play')) return;
    var fill = slider.querySelector('.seek-fill');
    var pct = fill && parseFloat(fill.style.width);
    var t = typeof pct === 'number' && isFinite(pct) ? pct * dur / 100 : Number(slider.getAttribute('aria-valuenow'));
    var paused = state === 'play';
    if (want.seekN > seekN) {
      var box = slider.getBoundingClientRect();
      if (box.width > 0) {
        var pos = Math.max(0, Math.min(1, want.seek / dur));
        ['pointerdown', 'pointerup'].forEach(function (type) {
          slider.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0,
            clientX: box.left + box.width * pos, clientY: box.top + box.height / 2 }));
        });
        seekN = want.seekN;
        return;
      }
    }
    var ended = paused && t >= dur - 0.25;
    if (!paused || !want.play) blocked = '';
    if (!ended && paused === want.play && performance.now() - toggled > 1500) {
      toggled = performance.now();
      toggle.click();
      if (paused) blocked = 'Play';
    }
    send({ type: 'state', ready: true, t: t, dur: dur, paused: paused, ended: ended, seekN: seekN, blocked: blocked });
  }
  var cover = document.createElement('div');
  cover.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:transparent';
  cover.addEventListener('click', function () { toggled = -Infinity; update(); });
  document.body.appendChild(cover);
  window.__fvpBili = { set: function (w) { want = w; update(); } };
  setInterval(update, 500);
  send({ type: 'hello' });
})();`;
