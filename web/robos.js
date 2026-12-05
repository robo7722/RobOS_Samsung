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

  var VERSION = '1.4.6';
  // Weak TVs (Free My TV's lite/flat classes, set from deviceMemory in tv.js): snap the lens, no flowing-in.
  function isWeak() {
    var cls = document.documentElement.className || '';
    if (/\b(lite|flat|rb-weak)\b/.test(cls)) return true;
    var dm = navigator.deviceMemory;
    var isTv = !!window.tizen || !!window.webOS || (window.TV && TV.name && TV.name !== 'browser');
    // Most Tizen/webOS sets report little or no memory; treat those as weak so the heavy effects stay off.
    return !!isTv && (typeof dm === 'undefined' || dm <= 2);
  }
  var weak = false;
  var GLIDE = 300, LIFT = 8, SCALE = 0.05;

  // MARK: - Rob OS's own settings, kept on the TV (localStorage)

  function pref(name, fallback) {
    try { var v = localStorage.getItem('robos.' + name); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
  }
  function setPref(name, value) { try { localStorage.setItem('robos.' + name, JSON.stringify(value)); } catch (e) {} }

  var reduced = pref('reducedMotion', false);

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
    // Static selection point: the lens jumps to the focused card (no liquid glide). Lighter and smoother on the TV.
    shown = to;
    draw(to);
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

  var audio = null, buffers = {}, plain = {}, voices = [];

  /** Rob OS's mix (audio.rs, Cue::gain): every cue at a quarter of the clip's level, the glide far below, the boot sting a bit above. */
  function gainOf(name) { return 0.25 * (name === 'glide' ? 0.3 : name === 'robos-boot' ? 1.4 : 1); }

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
    try { plain[name] = new Audio(path); plain[name].volume = gainOf(name); } catch (e) {}
  }

  function play(name) {
    
    try {
      if (audio && buffers[name]) {
        if (audio.state === 'suspended' && audio.resume) audio.resume();
        var s = audio.createBufferSource(), g = audio.createGain();
        g.gain.value = gainOf(name);
        s.buffer = buffers[name];
        s.connect(g);
        g.connect(audio.destination);
        // At most six voices, as Rob OS: scrolling fast drops the oldest instead of piling them up.
        voices.push(s);
        if (voices.length > 6) { try { voices.shift().stop(0); } catch (e) {} }
        s.onended = function () { var i = voices.indexOf(s); if (i >= 0) voices.splice(i, 1); };
        s.start(0);
      } else if (plain[name]) {
        plain[name].volume = gainOf(name);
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
  /** As Rob OS's navigate(): the focus, what it shows (a value that changed), the open page and the scroll. */
  function focusKey() {
    var list = document.querySelectorAll('.focus, .moving'), out = [document.body.className];
    for (var i = 0; i < list.length; i++) out.push(list[i], list[i].className, list[i].textContent);
    var sheets = document.querySelectorAll('.sheet.open, #tiles, #apps .grid, .sheet .rows');
    for (var j = 0; j < sheets.length; j++) out.push(sheets[j].id + (sheets[j].style.transform || ''));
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
    if (booting || menu || page) return;
    if (k >= 37 && k <= 40) {
      var before = focusKey();
      // Rob OS: a tick when anything moved or changed, a soft bump at an edge, everywhere (Settings too).
      setTimeout(function () { play(same(before, focusKey()) ? 'bump' : 'focus'); }, 0);
    } else if (k === 13) {
      play('select');
    } else if (BACK[k]) {
      play('back');
    }
  }, true);

  // MARK: - Bing's picture of the day

  var BING = 'https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=de-DE';

  function today() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }

  var wallReady = false;

  function showWall(url) {
    var wall = $('rb-wall');
    if (!wall) return;
    var img = new Image();
    img.onload = function () {
      wall.style.backgroundImage = 'url("' + url + '")';
      wall.className = 'on';
      wallReady = true;
      if (booting) finishBoot();
    };
    img.onerror = function () { if (url.indexOf('robos/') !== 0) showWall('robos/wall/summit.jpg'); };
    img.src = url;
  }

  // MARK: - Background: the gallery (Rob OS's wallpapers), Bing's picture of the day, and changing on its own

  var WALLS = [
    ['bing', 'Bing-Bild des Tages', "Bing's picture of the day"],
    ['yosemite', 'Yosemite', 'Yosemite', 'jpg'], ['summit', 'Gipfel', 'Summit', 'jpg'], ['dunes', 'Dünen', 'Dunes', 'jpg'],
    ['forest', 'Wald', 'Forest', 'jpg'], ['northern-lights', 'Nordlichter', 'Northern lights', 'jpg'],
    ['san-francisco', 'San Francisco', 'San Francisco', 'jpg'], ['midnight', 'Mitternacht', 'Midnight', 'svg'],
    ['prism', 'Prisma', 'Prism', 'svg'], ['slate', 'Schiefer', 'Slate', 'svg']
  ];

  function de() { return /^de/.test((window.I18N && I18N.lang) || 'de'); }
  function L(en, ge) { return de() ? ge : en; }
  function wallName(id) { for (var i = 0; i < WALLS.length; i++) if (WALLS[i][0] === id) return de() ? WALLS[i][1] : WALLS[i][2]; return id; }
  function wallUrl(w) { return w[0] === 'bing' ? null : (w[3] === 'svg' ? 'robos/wall/' : 'robos/wall/') + w[0] + '.' + w[3]; }
  function thumbUrl(w) { return w[3] === 'svg' ? 'robos/wall/' + w[0] + '.svg' : 'robos/thumb/' + w[0] + '.jpg'; }

  function applyWall() {
    var id = pref('wall', 'bing');
    var rotate = pref('rotate', 'off');
    if (rotate !== 'off') {
      // Changes by itself: every hour or every day, through the gallery (Bing's included).
      var slot = Math.floor(Date.now() / (rotate === 'hour' ? 3600000 : 86400000));
      id = WALLS[slot % WALLS.length][0];
    }
    if (id === 'bing') { bing(); return; }
    for (var i = 0; i < WALLS.length; i++) if (WALLS[i][0] === id) showWall(wallUrl(WALLS[i]));
  }

  function bing() {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem('robos.bing') || 'null'); } catch (e) {}
    if (saved && saved.url) showWall(saved.url); else showWall('robos/wall/summit.jpg');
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
  var lastWall = '';
  setInterval(function () {
    var key = pref('wall', 'bing') + pref('rotate', 'off') + Math.floor(Date.now() / 3600000) + today();
    if (key !== lastWall) { lastWall = key; applyWall(); }
    evening();
    weather();
  }, 5 * 60000);

  // MARK: - Boot animation and the page coming in

  var booting = false, bootSoundDue = 0;

  var bootBox = null, bootMinAt = 0, ready = false, bootDone = false;

  function boot() {
    var stage = $('stage'), body = document.body;
    var b = $('rb-boot') || document.createElement('div');
    if (reduced) { if (b.parentNode) b.parentNode.removeChild(b); body.className = body.className.replace(' rb-pre', ''); applyWall(); return; }
    booting = true;
    bootBox = b;
    if (body.className.indexOf('rb-pre') < 0) body.className += ' rb-pre';
    b.id = 'rb-boot';
    b.innerHTML = '<div class="glow"></div><div class="logo"><img src="robos/mark.svg" alt=""><span>Rob<b>OS</b></span></div>';
    if (!b.parentNode) stage.appendChild(b);
    setTimeout(function () {
      b.className = 'go';
      if (buffers['robos-boot'] || !audio) play('robos-boot'); else bootSoundDue = now();
    }, 40);
    applyWall();
    bootMinAt = now() + 1700;             // the logo shows at least this long
    setTimeout(function () { finishBoot(true); }, 5000);   // safety: never hang on the boot screen
  }

  /** Fade the boot screen out, once the home is ready and the logo has shown long enough (force ignores both). */
  function finishBoot(force) {
    if (bootDone || !bootBox) return;
    if (!force && (!ready || !wallReady || now() < bootMinAt)) { setTimeout(finishBoot, 120); return; }
    bootDone = true;
    var b = bootBox, body = document.body;
    b.className = 'go out';
    setTimeout(function () {
      if (b.parentNode) b.parentNode.removeChild(b);
      booting = false;
      body.className = body.className.replace(' rb-pre', '') + ' rb-in';
      setTimeout(function () { body.className = body.className.replace(' rb-in', ''); }, 1000);
    }, 400);
  }

  // MARK: - Weather at the left (Rob OS's home): the city, the symbol, the temperature and the condition

  function weather() {
    var top = $('top'), box = $('rb-weather'), D = window.Data;
    if (!top || !D) return;
    if (!box) { box = document.createElement('div'); box.id = 'rb-weather'; top.appendChild(box); }
    var w = D.weather;
    if (!w) { box.className = ''; return; }
    var style = pref('weatherStyle', 'standard'), greet = pref('greeting', false);
    var key = [D.city, w.code, w.isDay, D.degrees(w.temp), style, greet, greeting()].join('|');
    if (box.getAttribute('data-k') === key) return;
    box.setAttribute('data-k', key);
    box.innerHTML = '';
    function add(cls, text, parent) { var d = document.createElement(cls === 'sym' ? 'span' : 'div'); d.className = cls; if (text) d.textContent = text; (parent || box).appendChild(d); return d; }
    function symbol(parent) { var s = add('sym', '', parent); s.style.webkitMaskImage = s.style.maskImage = 'url(symbols/' + D.symbol(w.code, w.isDay) + '.png)'; return s; }
    if (greet) add('greet', greeting());
    if (style === 'compact') {
      // Compact: the temperature, then a small symbol beside the condition and the place.
      add('temp', D.degrees(w.temp));
      var line = add('line', '');
      symbol(line);
      line.appendChild(document.createTextNode(D.condition(w.code, w.isDay) + (D.city ? ' · ' + D.city : '')));
    } else {
      add('city', D.city || '');
      if (style !== 'noicon') symbol();
      var main = add('main', '');
      add('temp', D.degrees(w.temp), main);
      add('cond', D.condition(w.code, w.isDay), main);
    }
    box.className = 'on ' + style;
  }
  setInterval(weather, 20000);

  function greeting() {
    var h = new Date().getHours();
    return h < 5 ? L('Good night', 'Gute Nacht') : h < 11 ? L('Good morning', 'Guten Morgen') : h < 18 ? L('Good afternoon', 'Guten Tag') : h < 22 ? L('Good evening', 'Guten Abend') : L('Good night', 'Gute Nacht');
  }

  // MARK: - Evening mode: the background and the glass dimmer from a chosen hour until 06:00

  function evening() {
    var from = pref('evening', 0), h = new Date().getHours(), on = from > 0 && (h >= from || h < 6), b = document.body;
    var has = (' ' + b.className + ' ').indexOf(' rb-evening ') >= 0;
    if (on && !has) b.className += ' rb-evening';
    else if (!on && has) b.className = (' ' + b.className + ' ').replace(' rb-evening ', ' ').replace(/^\s+|\s+$/g, '');
  }

  function motionClass() {
    var b = document.body, has = (' ' + b.className + ' ').indexOf(' rb-still ') >= 0;
    if (reduced && !has) b.className += ' rb-still';
    else if (!reduced && has) b.className = (' ' + b.className + ' ').replace(' rb-still ', ' ').replace(/^\s+|\s+$/g, '');
  }

  // MARK: - The time's menu (Rob OS: it drops from the clock, Control Center style)

  var menu = null, menuItems = [], menuAt = 0, menuFresh = false;
  document.addEventListener('keyup', function (e) { if (e.keyCode === 13) menuFresh = false; }, true);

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
    menuFresh = true;
    setTimeout(function () { menuFresh = false; }, 900);   // a remote that sends no keyup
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
    if (k === 13 && (e.repeat || menuFresh)) return;   // OK still held from opening the menu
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
    // Element.animate() restarts cleanly each call and is what Rob OS's own entrance uses on the TV;
    // a CSS class doesn't restart on persisting elements. Where WAAPI is missing, nothing animates (no harm).
    if (reduced || weak || !Element.prototype.animate) return;
    for (var i = 0; i < nodes.length; i++) {
      try {
        nodes[i].animate([{opacity: 0, transform: 'translateY(26px)'}, {opacity: 1, transform: 'none'}],
          {duration: 460, delay: Math.min(i * step, 360), easing: 'cubic-bezier(.34,1.22,.64,1)', fill: 'backwards'});
      } catch (e) {}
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

  // MARK: - Apps: sorting (Alphabetically, Usage count, Custom), usage, recent apps, hidden apps

  function used(id) {
    var counts = pref('usage', {}), recent = pref('recent', []);
    counts[id] = (counts[id] || 0) + 1;
    setPref('usage', counts);
    var at = recent.indexOf(id);
    if (at >= 0) recent.splice(at, 1);
    recent.unshift(id);
    setPref('recent', recent.slice(0, 12));
  }

  function sortApps(list) {
    var how = pref('sort', 'alpha'), out = list.slice(), counts = pref('usage', {}), order = pref('order', []);
    function name(a) { return (a.title || a.id || '').toLowerCase(); }
    function alpha(a, b) { return name(a) < name(b) ? -1 : name(a) > name(b) ? 1 : 0; }
    if (how === 'usage') out.sort(function (a, b) { return (counts[b.id] || 0) - (counts[a.id] || 0) || alpha(a, b); });
    else if (how === 'custom') {
      out.sort(function (a, b) {
        var x = order.indexOf(a.id), y = order.indexOf(b.id);
        if (x < 0 && y < 0) return alpha(a, b);
        if (x < 0) return 1;
        if (y < 0) return -1;
        return x - y;
      });
    } else out.sort(alpha);
    return out;
  }

  /** Moving an app in the drawer keeps its new place: Custom order. */
  function customOrder(list) {
    setPref('order', list.map(function (a) { return a.id; }));
    setPref('sort', 'custom');
  }

  function isHidden(id) { return pref('hidden', []).indexOf(id) >= 0; }
  function hide(id, on) {
    var h = pref('hidden', []), at = h.indexOf(id);
    if (on && at < 0) h.push(id);
    if (!on && at >= 0) h.splice(at, 1);
    setPref('hidden', h);
  }

  // MARK: - Pages over Settings and Home: the background gallery, hidden apps, recent apps

  var page = null;

  function closePage() {
    if (!page) return;
    var p = page;
    page = null;
    p.node.className = 'rb-page';
    document.body.className = (' ' + document.body.className + ' ').replace(' rb-paged ', ' ').replace(/^\s+|\s+$/g, '');
    setTimeout(function () { if (p.node.parentNode) p.node.parentNode.removeChild(p.node); }, 300);
    if (window.RobOSHome) RobOSHome.settingsChanged();
    if (p.done) p.done();
  }

  /** A page: a title pill at the left, and a grid of pictures (cols > 1) or a list of rows at the right. */
  function openPage(title, items, cols, done, at) {
    closePage();
    var node = document.createElement('div');
    node.className = 'rb-page';
    node.innerHTML = '<div class="title"></div><div class="body"></div>';
    node.firstChild.textContent = title;
    var body = node.lastChild;
    items.forEach(function (it, i) {
      var cell = document.createElement('div');
      if (cols > 1) {
        cell.className = 'pic';
        cell.style.left = (i % cols) * 376 + 'px';
        cell.style.top = Math.floor(i / cols) * 262 + 'px';
        var face = document.createElement('div');
        face.className = 'face';
        if (it.thumb) face.style.backgroundImage = 'url("' + it.thumb + '")';
        else face.innerHTML = '<span class="word"></span>';
        if (!it.thumb) face.firstChild.textContent = it.label;
        cell.appendChild(face);
        var ring = document.createElement('div');
        ring.className = 'ring';
        edge(ring);
        cell.appendChild(ring);
        var label = document.createElement('div');
        label.className = 'label';
        label.textContent = it.label + (it.on ? '  ✓' : '');
        cell.appendChild(label);
      } else {
        cell.className = 'row';
        cell.textContent = it.label;
        if (it.value) { var v = document.createElement('span'); v.className = 'value'; v.textContent = it.value; cell.appendChild(v); }
      }
      cell.onmouseover = function () { page.at = i; pageFocus(); };
      cell.onclick = function () { page.at = i; pageOk(); };
      body.appendChild(cell);
    });
    if (!items.length) {
      var empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = L('Nothing here.', 'Hier ist nichts.');
      body.appendChild(empty);
    }
    $('stage').appendChild(node);
    page = {node: node, items: items, cols: cols, at: Math.max(0, Math.min(items.length - 1, at || 0)), done: done};
    if ((' ' + document.body.className + ' ').indexOf(' rb-paged ') < 0) document.body.className += ' rb-paged';
    pageFocus();
    flow(body.children, cols > 1 ? 26 : 38);
    setTimeout(function () { if (page && page.node === node) node.className = 'rb-page on'; }, 20);
  }

  function pageFocus() {
    var cells = page.node.lastChild.children;
    for (var i = 0; i < cells.length; i++) cells[i].className = cells[i].className.replace(/ focus/g, '') + (i === page.at ? ' focus' : '');
    var row = Math.floor(page.at / page.cols), shift = page.cols > 1 ? Math.max(0, row - 1) * 262 : Math.max(0, page.at - 6) * 78;
    page.node.lastChild.style.webkitTransform = page.node.lastChild.style.transform = 'translateY(' + (-shift) + 'px)';
  }

  function pageOk() {
    var it = page.items[page.at];
    if (it && it.run) it.run();
  }

  document.addEventListener('keydown', function (e) {
    if (!page || menu) return;
    var k = e.keyCode, n = page.items.length, c = page.cols, to = page.at;
    e.stopPropagation();
    e.preventDefault();
    if (k === 37 && c > 1 && page.at % c > 0) to--;
    else if (k === 39 && c > 1 && page.at % c < c - 1 && page.at + 1 < n) to++;
    else if (k === 38) to -= c;
    else if (k === 40) to = Math.min(n - 1, to + c > n - 1 && Math.floor(to / c) < Math.floor((n - 1) / c) ? n - 1 : to + c);
    else if (k === 13) { if (!e.repeat) { play('select'); pageOk(); } return; }
    else if (BACK[k] || (k === 37 && (c === 1 || page.at % c === 0))) { play('back'); closePage(); return; }
    else return;
    if (to < 0 || to >= n || to === page.at) { play('bump'); return; }
    play('focus');
    page.at = to;
    pageFocus();
  }, true);

  function gallery() {
    var current = pref('wall', 'bing'), at = 0;
    var items = WALLS.map(function (w, i) {
      if (w[0] === current) at = i;
      return {label: de() ? w[1] : w[2], thumb: w[0] === 'bing' ? bingThumb() : thumbUrl(w), on: w[0] === current,
        run: function () { setPref('wall', w[0]); setPref('rotate', 'off'); applyWall(); gallery(); }};
    });
    openPage(L('Background', 'Hintergrund'), items, 3, null, at);
  }

  function bingThumb() {
    try { var s = JSON.parse(localStorage.getItem('robos.bing') || 'null'); if (s && s.url) return s.url.replace('_1920x1080', '_400x240'); } catch (e) {}
    return null;
  }

  function hiddenPage(at) {
    var ids = pref('hidden', []);
    RobOSHome.hiddenApps(function (list) {
      var items = [];
      list.forEach(function (a) {
        if (ids.indexOf(a.id) >= 0) items.push({label: a.title || a.id, value: L('Show', 'Einblenden'), run: function () { hide(a.id, false); RobOSHome.reload(); hiddenPage(page ? page.at : 0); }});
      });
      openPage(L('Hidden apps', 'Ausgeblendete Apps'), items, 1, null, at);
    });
  }

  function recents() {
    var ids = pref('recent', []), apps = window.RobOSHome ? RobOSHome.apps() : [], items = [];
    ids.forEach(function (id) {
      for (var i = 0; i < apps.length; i++) if (apps[i].id === id) {
        (function (a) { items.push({label: a.title || a.id, thumb: a.icon || null, run: function () { closePage(); RobOSHome.launch(a); }}); })(apps[i]);
        break;
      }
    });
    openPage(L('Recent apps', 'Letzte Apps'), items.slice(0, 9), 3);
  }

  // MARK: - Rob OS's rows in Settings, by section (General, Apps, Background, Widgets, System)

  function cycle(name, values, d, fallback) {
    var i = values.indexOf(pref(name, fallback));
    setPref(name, values[(i + (d || 1) + values.length) % values.length]);
  }

  function rows(cat) {
    var out = [];
    if (cat === 0) {
      var ev = pref('evening', 0), sort = pref('sort', 'alpha');
      out.push({label: L('Sounds', 'Töne'), toggle: pref('sounds', true), step: function () { setPref('sounds', !pref('sounds', true)); }});
      out.push({label: L('Reduce motion', 'Bewegung reduzieren'), toggle: reduced, step: function () { reduced = !reduced; setPref('reducedMotion', reduced); motionClass(); }});
      out.push({label: L('Evening mode', 'Abendmodus'), value: ev ? L('From ', 'Ab ') + ev + ':00' : L('Off', 'Aus'),
        step: function (d) { cycle('evening', [0, 18, 19, 20, 21, 22, 23], d, 0); evening(); }});
      out.push({label: L('App sorting', 'App-Sortierung'), value: sort === 'usage' ? L('Usage count', 'Nach Nutzung') : sort === 'custom' ? L('Custom order', 'Eigene') : L('Alphabetically', 'Alphabetisch'),
        step: function (d) { cycle('sort', ['alpha', 'usage', 'custom'], d, 'alpha'); RobOSHome.reload(); }});
    } else if (cat === 1) {
      var n = pref('hidden', []).length;
      out.push({label: L('Hidden apps', 'Ausgeblendete Apps'), value: String(n), opens: true, step: function (d) { if (d >= 0) hiddenPage(0); }});
    } else if (cat === 2) {
      var rot = pref('rotate', 'off');
      out.push({label: L('Wallpaper', 'Hintergrundbild'), value: rot === 'off' ? wallName(pref('wall', 'bing')) : L('Changing', 'Wechselnd'), opens: true, step: function (d) { if (d >= 0) gallery(); }});
      out.push({label: L('Change wallpaper', 'Bild wechseln'), value: rot === 'hour' ? L('Every hour', 'Stündlich') : rot === 'day' ? L('Every day', 'Täglich') : L('Off', 'Aus'),
        step: function (d) { cycle('rotate', ['off', 'hour', 'day'], d, 'off'); applyWall(); }});
    } else if (cat === 3) {
      var ws = pref('weatherStyle', 'standard');
      out.push({label: L('Weather style', 'Wetter-Stil'), value: ws === 'noicon' ? L('No icon', 'Ohne Symbol') : ws === 'compact' ? L('Compact', 'Kompakt') : 'Standard',
        step: function (d) { cycle('weatherStyle', ['standard', 'noicon', 'compact'], d, 'standard'); weather(); }});
      out.push({label: L('Greeting', 'Begrüßung'), toggle: pref('greeting', false), step: function () { setPref('greeting', !pref('greeting', false)); weather(); }});
    } else if (cat === 4) {
      out.push({label: L('Version', 'Version'), value: 'Rob OS ' + VERSION, okOnly: true, step: function () {}});
      out.push({label: L('Restart Rob OS', 'Rob OS neu starten'), value: '›', step: function (d) { if (d >= 0) location.reload(); }});
    }
    return out;
  }

  // MARK: - Start

  function start() {
    var sky = $('sky');
    if (sky && !$('rb-wall')) {
      var wall = document.createElement('div');
      wall.id = 'rb-wall';
      sky.insertBefore(wall, sky.querySelector('canvas'));
    }
    weak = isWeak();
    if (weak && document.documentElement.className.indexOf('rb-weak') < 0) document.documentElement.className += ' rb-weak';
    edges();
    evening();
    motionClass();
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
    menu: openMenu,
    ready: function () { ready = true; if (booting) finishBoot(); },
    rows: rows,
    sortApps: sortApps,
    customOrder: customOrder,
    used: used,
    isHidden: isHidden,
    hide: hide,
    recents: recents
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
