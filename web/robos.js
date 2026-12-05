/*
 * Rob OS on Samsung: what Rob OS (robo7722/lg-luma, Liquid Glass design) does beyond Free My TV's home screen.
 *  - the focus lens and ring, flowing between cards like a drop of liquid (state.rs: liquid_glide, spring)
 *  - Rob OS's UI sounds: focus, select, back, and a bump at the end of a row
 *  - the Bing picture of the day behind everything (the bundled one until it comes, or without internet)
 *  - the Rob OS boot animation and the page coming in from top to bottom
 * No Retro TV design. Plain ES5, as the rest of web/ (older Chromium on TVs).
 */
(function () {
  'use strict';

  var GLIDE = 300, LIFT = 8, SCALE = 0.05;
  var reduced = false;
  try { reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  function $(id) { return document.getElementById(id); }
  function now() { return window.performance && performance.now ? performance.now() : Date.now(); }
  var raf = window.requestAnimationFrame || window.webkitRequestAnimationFrame || function (f) { return setTimeout(function () { f(now()); }, 16); };
  var caf = window.cancelAnimationFrame || window.webkitCancelAnimationFrame || clearTimeout;

  // MARK: - Liquid glide (state.rs)

  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  /** Eases out, travels about 4 % past its target and settles back at 1. */
  function spring(t) { var u = clamp(t) - 1, o = 1.15; return 1 + (o + 1) * u * u * u + o * u * u; }
  function liquid(a, b, t) {
    var lead = spring(t / 0.7), trail = spring((t - 0.18) / 0.82);
    function axis(a0, a1, b0, b1) {
      var s = b0 + b1 >= a0 + a1 ? trail : lead, e = b0 + b1 >= a0 + a1 ? lead : trail;
      return [a0 + (b0 - a0) * s, a1 + (b1 - a1) * e];
    }
    var xs = axis(a.x, a.x + a.w, b.x, b.x + b.w), ys = axis(a.y, a.y + a.h, b.y, b.y + b.h);
    var k = spring(t), pw = Math.max(a.w + (b.w - a.w) * k, 1), ph = Math.max(a.h + (b.h - a.h) * k, 1);
    var sx = Math.max((xs[1] - xs[0]) / pw - 1, 0), sy = Math.max((ys[1] - ys[0]) / ph - 1, 0);
    var ty = (ys[1] - ys[0]) * Math.min(sx * 0.25, 0.12) / 2, tx = (xs[1] - xs[0]) * Math.min(sy * 0.25, 0.12) / 2;
    return {x: xs[0] + tx, y: ys[0] + ty, w: xs[1] - xs[0] - 2 * tx, h: ys[1] - ys[0] - 2 * ty, r: a.r + (b.r - a.r) * clamp(t)};
  }

  // MARK: - Lens and ring

  // The cards with a lens: the shelf's apps, the drawer's keys and All Apps' cells. The lens lives in the card's own
  // parent, so it scrolls with the row; its place comes from layout (offsetLeft…), never from a card mid-animation.
  var lens = null, lensParent = null, shown = null, anim = 0, fadeUntil = 0;

  function focused() {
    var el = document.querySelector('#apps.open .cell.focus') || document.querySelector('.drawer-open #drawer .key.focus') ||
      document.querySelector('#tiles .tile.focus');
    if (!el || document.querySelector('.sheet.open:not(#apps)')) return null;
    return el;
  }

  function edge(parent) {
    var e = document.createElement('div');
    e.className = 'rb-edge';
    parent.appendChild(e);
    return e;
  }

  function lensIn(parent) {
    if (lens && lensParent === parent && lens.parentNode === parent) return;
    if (lens && lens.parentNode) lens.parentNode.removeChild(lens);
    lens = document.createElement('div');
    lens.className = 'rb-focus';
    var l = document.createElement('div'), r = document.createElement('div');
    l.className = 'rb-lens';
    r.className = 'rb-ring';
    edge(r);
    lens.appendChild(l);
    lens.appendChild(r);
    parent.insertBefore(lens, parent.firstChild);
    lensParent = parent;
    shown = null;
  }

  function shelfTwin(tiles) {
    var twin = $('rb-tiles');
    if (!twin) {
      twin = document.createElement('div');
      twin.id = 'rb-tiles';
      tiles.parentNode.insertBefore(twin, tiles);
    }
    var tf = tiles.style.transform || tiles.style.webkitTransform || '';
    twin.style.webkitTransform = twin.style.transform = tf;
    return twin;
  }

  /** The focused card's rectangle in its parent, raised: grown 5 % around its centre and moved up 8 px. */
  function target(el) {
    var face = el.className.indexOf('cell') >= 0 ? el.firstChild : el;
    var w = face.offsetWidth, h = face.offsetHeight, x = el.offsetLeft, y = el.offsetTop;
    if (face !== el) { x += face.offsetLeft; y += face.offsetTop; }
    var r = parseFloat(getComputedStyle(face).borderTopLeftRadius) || 22;
    var k = reduced ? 1 : 1 + SCALE, lift = reduced ? 0 : LIFT;
    return {x: x + w / 2 - w * k / 2, y: y + h / 2 - h * k / 2 - lift, w: w * k, h: h * k, r: r * k};
  }

  function draw(r) {
    var s = lens.style;
    s.left = r.x + 'px'; s.top = r.y + 'px'; s.width = r.w + 'px'; s.height = r.h + 'px';
    lens.firstChild.style.borderRadius = (r.r + 14) + 'px';
    lens.lastChild.style.borderRadius = (r.r + 8) + 'px';
  }

  function follow() {
    var el = focused();
    if (!el) {
      if (lens && lens.className.indexOf(' on') >= 0) { lens.className = 'rb-focus'; fadeUntil = now() + 420; }
      return;
    }
    var parent = el.parentNode;
    // The shelf's row is indexed by home.js (children[i]): the lens goes in a twin layer under it that scrolls with it.
    if (parent.id === 'tiles') parent = shelfTwin(parent);
    var fresh = !lens || lensParent !== parent;
    lensIn(parent);
    var to = target(el);
    var from = !fresh && shown && (lens.className.indexOf(' on') >= 0 || now() < fadeUntil) ? shown : null;
    lens.className = 'rb-focus on';
    caf(anim);
    if (!from || reduced || (from.x === to.x && from.y === to.y && from.w === to.w)) { shown = to; draw(to); return; }
    var t0 = now();
    var step = function (t) {
      var p = Math.min(((t || now()) - t0) / GLIDE, 1);
      shown = p < 1 ? liquid(from, to, p) : to;
      draw(shown);
      if (p < 1) anim = raf(step);
    };
    anim = raf(step);
  }

  /** Lit glass edges on the glass surfaces Free My TV draws (they come and go as the drawer is drawn again). */
  function edges() {
    var list = document.querySelectorAll('#platter, .glass, .round');
    for (var i = 0; i < list.length; i++) {
      var last = list[i].lastChild;
      if (!last || last.className !== 'rb-edge') edge(list[i]);
    }
  }

  // MARK: - Sounds (Rob OS: assets/sounds, at half volume)

  var audio = null, buffers = {}, plain = {};

  function loadSound(name) {
    var path = 'robos/' + name + '.wav';
    if (audio) {
      try {
        var x = new XMLHttpRequest();
        x.open('GET', path, true);
        x.responseType = 'arraybuffer';
        x.onload = function () {
          if (!x.response) return;
          audio.decodeAudioData(x.response, function (b) {
            buffers[name] = b;
            // The boot sound decoded while the animation still runs: play it now, late by a moment.
            if (name === 'robos-boot' && bootSoundDue && now() - bootSoundDue < 500) { bootSoundDue = 0; play(name); }
          }, function () {});
        };
        x.send();
        return;
      } catch (e) {}
    }
    try { plain[name] = new Audio(path); plain[name].volume = 0.5; } catch (e) {}
  }

  function play(name) {
    
    try {
      if (audio && buffers[name]) {
        if (audio.state === 'suspended' && audio.resume) audio.resume();
        var s = audio.createBufferSource(), g = audio.createGain();
        g.gain.value = 0.5;
        s.buffer = buffers[name];
        s.connect(g);
        g.connect(audio.destination);
        s.start(0);
      } else if (plain[name]) {
        plain[name].currentTime = 0;
        plain[name].play();
      }
    } catch (e) {}
  }

  try {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audio = new AC();
  } catch (e) { audio = null; }
  var names = ['focus', 'select', 'back', 'bump', 'glide', 'robos-boot'];
  for (var n = 0; n < names.length; n++) loadSound(names[n]);

  /** What has the focus now, to tell a move from a bump at the end of a row. */
  function focusKey() {
    var list = document.querySelectorAll('.focus'), out = [];
    for (var i = 0; i < list.length; i++) out.push(list[i]);
    return out;
  }
  function same(a, b) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  var BACK = {8: 1, 27: 1, 461: 1, 10009: 1};
  document.addEventListener('keydown', function (e) {
    var k = e.keyCode;
    if (booting || menu) return;
    if (k >= 37 && k <= 40) {
      var before = focusKey(), drawer = document.body.className;
      setTimeout(function () {
        var moved = !same(before, focusKey()) || drawer !== document.body.className;
        // A value changed with ← → in a sheet doesn't move the focus either: only the home screen bumps.
        play(moved || document.querySelector('.sheet.open') ? 'focus' : 'bump');
      }, 0);
    } else if (k === 13) {
      play('select');
    } else if (BACK[k]) {
      play('back');
    }
  }, true);

  // MARK: - Bing's picture of the day

  var BING = 'https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=de-DE';

  function today() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }

  function showWall(url) {
    var wall = $('rb-wall');
    if (!wall) return;
    var img = new Image();
    img.onload = function () {
      wall.style.backgroundImage = 'url("' + url + '")';
      wall.className = 'on';
    };
    img.onerror = function () { if (url.indexOf('robos/') !== 0) showWall('robos/wallpaper.jpg'); };
    img.src = url;
  }

  function bing() {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem('robos.bing') || 'null'); } catch (e) {}
    if (saved && saved.url) showWall(saved.url); else showWall('robos/wallpaper.jpg');
    if (saved && saved.day === today()) return;
    try {
      var x = new XMLHttpRequest();
      x.open('GET', BING, true);
      x.timeout = 15000;
      x.onload = function () {
        try {
          var img = JSON.parse(x.responseText).images[0];
          var url = 'https://www.bing.com' + img.urlbase + '_1920x1080.jpg';
          localStorage.setItem('robos.bing', JSON.stringify({day: today(), url: url}));
          if (!saved || saved.url !== url) showWall(url);
        } catch (e) {}
      };
      x.send();
    } catch (e) {}
  }

  // Once a day: the TV may stay on the home screen for days.
  setInterval(function () {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem('robos.bing') || 'null'); } catch (e) {}
    if (!saved || saved.day !== today()) bing();
  }, 30 * 60000);

  // MARK: - Boot animation and the page coming in

  var booting = false, bootSoundDue = 0;

  function boot() {
    var stage = $('stage'), body = document.body;
    if (reduced) { bing(); return; }
    booting = true;
    body.className += ' rb-pre';
    var b = document.createElement('div');
    b.id = 'rb-boot';
    b.innerHTML = '<div class="glow"></div><div class="logo"><img src="robos/mark.svg" alt=""><span>Rob<b>OS</b></span></div>';
    stage.appendChild(b);
    setTimeout(function () {
      b.className = 'go';
      if (buffers['robos-boot'] || !audio) play('robos-boot'); else bootSoundDue = now();
    }, 40);
    bing();
    setTimeout(function () { b.className = 'go out'; }, 1220);
    setTimeout(function () {
      if (b.parentNode) b.parentNode.removeChild(b);
      booting = false;
      body.className = body.className.replace(' rb-pre', '') + ' rb-in';
      setTimeout(function () { body.className = body.className.replace(' rb-in', ''); }, 1000);
    }, 1600);
  }

  // MARK: - Weather at the left (Rob OS's home): the city, the symbol, the temperature and the condition

  function weather() {
    var top = $('top'), box = $('rb-weather'), D = window.Data;
    if (!top || !D) return;
    if (!box) { box = document.createElement('div'); box.id = 'rb-weather'; top.appendChild(box); }
    var w = D.weather;
    if (!w) { box.className = ''; return; }
    var key = [D.city, w.code, w.isDay, D.degrees(w.temp)].join('|');
    if (box.getAttribute('data-k') === key) return;
    box.setAttribute('data-k', key);
    box.innerHTML = '';
    var city = document.createElement('div');
    city.className = 'city';
    city.textContent = D.city || '';
    box.appendChild(city);
    var s = document.createElement('span');
    s.className = 'sym';
    var url = 'url(symbols/' + D.symbol(w.code, w.isDay) + '.png)';
    s.style.webkitMaskImage = s.style.maskImage = url;
    box.appendChild(s);
    var main = document.createElement('div');
    main.className = 'main';
    main.innerHTML = '<div class="temp"></div><div class="cond"></div>';
    main.firstChild.textContent = D.degrees(w.temp);
    main.lastChild.textContent = D.condition(w.code, w.isDay);
    box.appendChild(main);
    box.className = 'on';
  }
  setInterval(weather, 20000);

  // MARK: - The time's menu (Rob OS: it drops from the clock, Control Center style)

  var menu = null, menuItems = [], menuAt = 0;

  function closeMenu() {
    if (!menu) return;
    var m = menu;
    menu = null;
    m.className = 'rb-menu';
    setTimeout(function () { if (m.parentNode) m.parentNode.removeChild(m); }, 260);
  }

  function menuFocus() {
    for (var i = 0; i < menu.lastChild.children.length; i++) menu.lastChild.children[i].className = 'item' + (i === menuAt ? ' focus' : '');
  }

  function openMenu(anchor, items, above) {
    closeMenu();
    menuItems = [];
    for (var i = 0; i < items.length; i++) if (items[i]) menuItems.push(items[i]);
    menu = document.createElement('div');
    menu.className = 'rb-menu';
    var edgeDiv = document.createElement('div');
    edgeDiv.className = 'rb-edge';
    menu.appendChild(edgeDiv);
    var list = document.createElement('div');
    menu.appendChild(list);
    menuItems.forEach(function (it, k) {
      var row = document.createElement('div');
      row.className = 'item';
      row.textContent = it[0];
      row.onmouseover = function () { menuAt = k; menuFocus(); };
      row.onclick = function () { closeMenu(); it[1](); };
      list.appendChild(row);
    });
    menuAt = 0;
    menuFocus();
    var stage = $('stage');
    stage.appendChild(menu);
    // The anchor's place on the 1920 x 1080 stage, whatever moved or scaled it.
    var sr = stage.getBoundingClientRect(), ar = anchor.getBoundingClientRect(), k = sr.width / 1920 || 1;
    var left = (ar.left - sr.left) / k, top = (ar.top - sr.top) / k, w = ar.width / k, h = ar.height / k;
    if (above) {
      menu.style.left = Math.max(40, Math.min(1880 - 380, left)) + 'px';
      menu.style.top = Math.max(40, top - menu.offsetHeight - 18) + 'px';
      menu.style.webkitTransformOrigin = menu.style.transformOrigin = '10% 100%';
    } else {
      menu.style.right = Math.max(40, 1920 - left - w) + 'px';
      menu.style.top = (top + h + 14) + 'px';
    }
    setTimeout(function () { if (menu) menu.className = 'rb-menu on'; }, 20);
  }

  // While the menu is open it takes the remote's keys.
  document.addEventListener('keydown', function (e) {
    if (!menu) return;
    var k = e.keyCode;
    e.stopPropagation();
    e.preventDefault();
    if (k === 38 || k === 40) {
      var n = Math.max(0, Math.min(menuItems.length - 1, menuAt + (k === 40 ? 1 : -1)));
      play(n === menuAt ? 'bump' : 'focus');
      menuAt = n;
      menuFocus();
    } else if (k === 13) {
      play('select');
      var run = menuItems[menuAt][1];
      closeMenu();
      run();
    } else if (BACK[k] || k === 37 || k === 39) {
      play('back');
      closeMenu();
    }
  }, true);

  // MARK: - Rows and cards flow in (Rob OS: Settings pages and sections, and the app drawer, from top to bottom)

  var flowKey = '';

  function flow(nodes, step) {
    if (reduced) return;
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      n.style.webkitAnimationDelay = n.style.animationDelay = Math.min(i * step, 360) + 'ms';
      n.className = n.className.replace(/ rb-flow/g, '') + ' rb-flow';
    }
  }

  function flows() {
    var settings = $('settings'), apps = $('apps');
    var cat = document.querySelector('#settings .cat.on');
    var cats = document.querySelectorAll('#settings .cat'), ci = -1;
    for (var i = 0; i < cats.length; i++) if (cats[i] === cat) ci = i;
    var key = (settings && settings.className.indexOf('open') >= 0 ? 's' + ci : '') + '|' + (apps && apps.className.indexOf('open') >= 0 ? 'a' : '');
    if (key === flowKey) return;
    var before = flowKey;
    flowKey = key;
    var sNow = key.split('|')[0], sThen = before.split('|')[0];
    if (sNow && sNow !== sThen) {
      if (!sThen) flow(cats, 40);
      else play('glide');   // a faint shimmer under the section change
      flow(document.querySelectorAll('#settings .row'), 38);
    }
    if (key.split('|')[1] && !before.split('|')[1]) flow(document.querySelectorAll('#apps .cell'), 26);
  }

  // MARK: - Start

  function start() {
    var sky = $('sky');
    if (sky && !$('rb-wall')) {
      var wall = document.createElement('div');
      wall.id = 'rb-wall';
      sky.insertBefore(wall, sky.querySelector('canvas'));
    }
    edges();
    weather();
    setTimeout(weather, 3000);
    boot();
    follow();
  }

  window.RobOS = {
    /** home.js calls this after every focus change. */
    focus: function () {
      edges();
      follow();
      weather();
      flows();
      // A settings page covers the home screen's dock, as Rob OS's Settings do (its pills and time stay).
      var sheet = !!document.querySelector('.sheet.open:not(#apps)'), b = document.body, has = (' ' + b.className + ' ').indexOf(' rb-sheet ') >= 0;
      if (sheet && !has) b.className += ' rb-sheet';
      else if (!sheet && has) b.className = (' ' + b.className + ' ').replace(' rb-sheet ', ' ').replace(/^\s+|\s+$/g, '');
    },
    play: play,
    menu: openMenu
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
