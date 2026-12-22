/* ===== Material 3 Expressive motion (same block in PricePulse and SoundPulse, keep them identical) =====
   Springs for anything that moves, short fades for anything that only appears. Nothing loops, and Android's
   "Remove animations" setting turns all of it off. The curves live in styles.css (--spring-*). */
const Motion = (() => {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const curve = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || 'ease-out';
  const still = () => calm.matches || document.hidden;

  function play(el, frames, name, duration, delay = 0) {
    if (still() || !el.animate) return null;
    return el.animate(frames, { duration, delay, easing: curve(name), fill: 'backwards' });
  }

  /** Sheets, toasts and bars that are hidden with `.hidden` first play their way out (CSS: `.leaving`). */
  function exits(selector, ms = 260) {
    document.querySelectorAll(selector).forEach((el) => {
      let was = el.classList.contains('hidden');
      let timer = 0;
      new MutationObserver(() => {
        const now = el.classList.contains('hidden');
        if (now === was) return;
        was = now;
        clearTimeout(timer);
        if (now && !still()) {
          el.classList.add('leaving');
          timer = setTimeout(() => el.classList.remove('leaving'), ms);
        } else {
          el.classList.remove('leaving');
        }
      }).observe(el, { attributes: true, attributeFilter: ['class'] });
    });
  }

  /** The parts of a page come up into place one after another, once, the first time the page is shown. */
  const arrived = new WeakSet();
  function arrive(box) {
    if (!box || arrived.has(box)) return;
    arrived.add(box);
    [...box.children].filter((el) => el.offsetParent).slice(0, 10).forEach((el, i) => {
      play(el, [{ transform: 'translateY(36px) scale(0.95)' }, { transform: 'none' }], '--spring-slow-spatial', 600, i * 45);
      play(el, [{ opacity: 0 }, {}], '--spring-default-effects', 220, i * 45);
    });
  }

  /** Call before a list is rebuilt, then call the result after: kept rows spring to their new place, new ones pop in,
      removed ones shrink away. */
  function list(box, rows, key) {
    const at = (el, b) => { const r = el.getBoundingClientRect(); return { x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height, top: r.top, bottom: r.bottom }; };
    const seen = (r) => r.bottom > 0 && r.top < innerHeight;
    const b0 = box.getBoundingClientRect();
    const before = new Map([...box.querySelectorAll(rows)].map((el) => [el.dataset[key], { el, r: at(el, b0) }]));
    return () => {
      if (still() || !box.offsetParent) return;
      const b1 = box.getBoundingClientRect();
      const now = [...box.querySelectorAll(rows)].map((el) => ({ el, r: at(el, b1), old: before.get(el.dataset[key]) }));
      let order = 0;
      now.forEach(({ el, r, old }) => {
        before.delete(el.dataset[key]);
        if (old) {
          const dx = old.r.x - r.x;
          const dy = old.r.y - r.y;
          if ((Math.abs(dx) > 1 || Math.abs(dy) > 1) && (seen(r) || seen(old.r))) {
            play(el, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], '--spring-default-spatial', 500);
          }
        } else if (seen(r)) {
          const wait = Math.min(order++, 8) * 45;
          play(el, [{ transform: 'translateY(28px) scale(0.92)' }, { transform: 'none' }], '--spring-default-spatial', 500, wait);
          play(el, [{ opacity: 0 }, {}], '--spring-default-effects', 200, wait);
        }
      });
      [...before.values()].filter(({ r }) => seen(r)).slice(0, 6).forEach(({ el, r }) => {
        const ghost = el.cloneNode(true);
        ghost.className += ' motion-ghost';
        Object.assign(ghost.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
        ghost.setAttribute('aria-hidden', 'true');
        box.appendChild(ghost);
        const a = play(ghost, [{ transform: 'none', opacity: 1 }, { transform: 'scale(0.86)', opacity: 0 }], '--spring-default-effects', 200);
        if (a) a.onfinish = a.oncancel = () => ghost.remove(); else ghost.remove();
      });
    };
  }

  /** Only the characters that changed roll: up for more, down for less. Very fast changes (a dragged slider) just show. */
  const number = (s) => { const m = String(s).replace(/[−–]/g, '-').match(/-?\d[\d,]*\.?\d*/); return m ? Number(m[0].replace(/,/g, '')) : 0; };
  function roll(el, value, about = '') {
    const text = String(value);
    const old = el.__roll;
    const t = performance.now();
    if (old && old.text === text && old.about === about) return;
    el.__roll = { text, about, t };
    clearTimeout(el.__rollEnd);
    if (!old || old.about !== about || t - old.t < 90 || still() || !el.offsetParent) { el.textContent = text; return; }
    const from = number(text) >= number(old.text) ? 1 : -1;
    const shift = old.text.length - text.length;
    el.textContent = '';
    [...text].forEach((c, i) => {
      if (c === old.text[i + shift]) { el.append(c); return; }
      const s = document.createElement('span');
      s.className = 'motion-char';
      s.textContent = c;
      el.append(s);
      play(s, [{ transform: `translateY(${from * 70}%)` }, { transform: 'none' }], '--spring-fast-spatial', 350);
      play(s, [{ opacity: 0 }, {}], '--spring-fast-effects', 150);
    });
    el.__rollEnd = setTimeout(() => { el.textContent = text; }, 380);
  }

  /** A quick bounce when something changes: a badge, the power sign, a tab that was chosen. */
  function bump(el, turn = -14, size = 0.28) {
    if (el) play(el, [{ transform: `scale(${1 + size}) rotate(${turn}deg)` }, { transform: 'none' }], '--spring-bouncy', 600);
  }

  /** A range slider springs to [to] instead of jumping (presets, buttons, volume keys). Only the picture moves. */
  function slide(input, to) {
    slideStop(input);
    let x = Number(input.value);
    const target = Number(to);
    const span = Number(input.max) - Number(input.min) || 1;
    if (still() || input.classList.contains('is-grabbed') || !input.offsetParent || Math.abs(target - x) < span * 0.015) { input.value = target; return; }
    const step = input.step;
    let v = 0;
    let last = 0;
    const run = { frame: 0, end: () => { cancelAnimationFrame(run.frame); input.step = step; input.__slide = null; } };
    input.__slide = run;
    input.step = 'any';
    const tick = (now) => {
      const dt = Math.min(0.032, last ? (now - last) / 1000 : 0.016);
      last = now;
      for (let i = 0; i < 4; i++) { v += (380 * (target - x) - 2 * 0.8 * Math.sqrt(380) * v) * (dt / 4); x += v * (dt / 4); }
      if (Math.abs(target - x) < span * 0.001 && Math.abs(v) < span * 0.01) { run.end(); input.value = target; return; }
      input.value = x;
      run.frame = requestAnimationFrame(tick);
    };
    run.frame = requestAnimationFrame(tick);
  }
  function slideStop(input) { input.__slide?.end(); }

  /** Light and dark melt into each other. */
  function melt(change) {
    if (still() || !document.startViewTransition) { change(); return; }
    document.startViewTransition(change);
  }

  return { exits, arrive, list, roll, bump, slide, slideStop, melt };
})();

/* ===== Accent colour: the same block in PricePulse and SoundPulse (keep them identical). =====
 * A port of CricPulse's Accent.kt: a whole Material colour scheme from one colour. Every colour keeps its
 * brightness (its Material tone), so text stays as readable in yellow as in blue. Only the hue and how
 * colourful it is change. Settings: Dynamic colour (wallpaper, Android 12+), Accent colour (sheet), Vibrancy. */
const Accent = (() => {
  const KEY = 'pulse_accent_v1';
  const MONO = '#808081';
  const COMMON = [['Green', '#0B8A5F'], ['Teal', '#00897B'], ['Sky', '#0288D1'], ['Blue', '#3D5AFE'], ['Violet', '#7E57C2'], ['Magenta', '#C2185B'],
    ['Red', '#D32F2F'], ['Orange', '#F4511E'], ['Gold', '#FFB300'], ['Lime', '#7CB342'], ['Slate', '#607D8B'], ['Mono', MONO]];
  // which colour each token takes: n = background grey, v = quieter grey, s = soft accent, r = second hue
  const RETONE = { '--bg-outer': 'n', '--bg-app': 'n', '--surface-low': 'n', '--surface': 'n', '--surface-high': 'n', '--bg-glass': 'n', '--text-primary': 'n',
    '--text-secondary': 'v', '--text-muted': 'v', '--outline': 'v', '--outline-strong': 'v', '--secondary-container': 's', '--on-secondary-container': 's', '--tertiary': 'r' };
  const PRIMARY = ['--primary', '--on-primary', '--primary-container', '--on-primary-container'];
  let s = { dynamic: true, accent: null, vivid: 0.5 };
  try { s = { ...s, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} };
  let cfg = { brand: COMMON[0], replaces: 'Green', onChange: () => {} };
  let choices = COMMON;
  let wallpaper = null;
  let ownOpen = false;
  let bound = false;
  const base = {};

  // ---- colour maths (Oklab) ----
  const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const gam = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
  function linear(l, a, b) {
    const x = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3, y = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3, z = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z, -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z];
  }
  function oklab([r8, g8, b8]) {
    const [r, g, b] = [r8, g8, b8].map((v) => lin(v / 255));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), q = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * q, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * q, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * q];
  }
  const fits = (l, c, h) => linear(l, c * Math.cos(h), c * Math.sin(h)).every((v) => v >= -0.0015 && v <= 1.0015);
  const luma = ([r, g, b]) => 0.2126 * lin(r / 255) + 0.7152 * lin(g / 255) + 0.0722 * lin(b / 255);
  const toneOf = (rgb) => { const y = luma(rgb); return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y; };
  /** The colour of hue [h] whose brightness is exactly tone [t] (0 black … 100 white); as colourful as [c] where the screen can show it. */
  function tone(h, c, t) {
    if (t <= 0.5) return [0, 0, 0];
    if (t >= 99.5) return [255, 255, 255];
    const want = t > 8 ? ((t + 16) / 116) ** 3 : t / 903.3;
    let lo = 0, hi = 1, best = [0, 0, 0];
    for (let i = 0; i < 18; i++) {
      const l = (lo + hi) / 2;
      let a = 0, b = c;
      if (fits(l, c, h)) a = c; else for (let j = 0; j < 9; j++) { const m = (a + b) / 2; if (fits(l, m, h)) a = m; else b = m; }
      best = linear(l, a * Math.cos(h), a * Math.sin(h)).map((v) => Math.round(gam(Math.min(1, Math.max(0, v))) * 255));
      if (luma(best) < want) lo = l; else hi = l;
    }
    return best;
  }
  const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const hex = ([r, g, b]) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  function parse(v) {
    v = v.trim();
    if (v[0] === '#') { if (v.length === 4) v = '#' + [...v.slice(1)].map((x) => x + x).join(''); return [...rgb(v.slice(0, 7)), 1]; }
    const m = v.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  }
  const css = (c, a) => (a < 1 ? `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})` : hex(c));
  const hueOf = (h) => { const o = oklab(rgb(h)); return Math.atan2(o[2], o[1]); };
  const degOf = (h) => ((hueOf(h) * 180) / Math.PI + 360) % 360;
  const ofHue = (deg) => hex(tone((deg * Math.PI) / 180, 0.17, 52));

  /** [vivid] 0..1: how colourful the whole scheme is; 0.5 is the calm default. */
  function painter(h0, vivid) {
    const o = oklab(rgb(h0)), h = Math.atan2(o[2], o[1]), strength = Math.hypot(o[1], o[2]);
    const boost = 0.45 + vivid * 1.1;
    let c = Math.min(0.17, Math.max(0.02, strength));
    if (strength > 0.06) c = Math.max(c, 0.12);
    c = Math.min(0.32, c * boost);
    const mono = h0.toUpperCase() === MONO;
    const monoTone = { 40: 10, 80: 96, 30: 25, 90: 88 };
    return {
      p: (t) => (mono ? tone(h, 0, monoTone[t] ?? t) : tone(h, c, t)),
      s: (t) => tone(h, mono ? 0 : c * (0.3 + 0.25 * vivid), t),
      r: (t) => tone(h + 1.05, mono ? 0 : c * 0.6, t),
      n: (t) => tone(h, mono ? 0 : 0.008 * boost * boost, t),
      v: (t) => tone(h, mono ? 0 : 0.016 * boost * boost, t),
    };
  }

  // ---- applying it ----
  const usingWallpaper = () => Boolean(s.dynamic && wallpaper);
  const known = (h) => choices.find((c) => c[1] === (h || '').toUpperCase());
  const root = () => document.documentElement;
  function clear() { const st = root().style; [...PRIMARY, ...Object.keys(RETONE)].forEach((t) => st.removeProperty(t)); }
  /** The app's own colours for this theme, read from styles.css once. */
  function own() {
    const key = root().getAttribute('data-theme') || 'dark';
    if (base[key]) return base[key];
    clear();
    const cs = getComputedStyle(root());
    const d = {};
    Object.keys(RETONE).forEach((t) => { const v = cs.getPropertyValue(t); const c = v && parse(v); if (c) d[t] = c; });
    return (base[key] = d);
  }
  function apply() {
    const d = own();
    clear();
    const st = root().style;
    const dark = root().getAttribute('data-theme') !== 'light';
    if (usingWallpaper()) {
      const w = wallpaper, k = dark ? 'dark' : 'light';
      ['Primary', 'OnPrimary', 'PrimaryContainer', 'OnPrimaryContainer'].forEach((n, i) => { if (w[k + n]) st.setProperty(PRIMARY[i], w[k + n]); });
    } else if (s.accent) {
      const P = painter(s.accent, s.vivid);
      const tones = dark ? [80, 20, 30, 90] : [40, 100, 90, 30];
      PRIMARY.forEach((t, i) => st.setProperty(t, hex(P.p(tones[i]))));
      Object.entries(d).forEach(([t, c]) => st.setProperty(t, css(P[RETONE[t]](toneOf(c)), c[3])));
    }
    sync();
    cfg.onChange();
  }
  /** Saved and shown with the change of theme as a soft cross-fade. */
  function commit(change) { Motion.melt(() => { change(); save(); apply(); }); }

  // ---- Settings rows and the sheet ----
  const $ = (id) => document.getElementById(id);
  const name = () => (usingWallpaper() ? 'Wallpaper colours' : !s.accent ? cfg.brand[0] : known(s.accent)?.[0] || 'Your own colour');
  function sync() {
    $('dynamicColorRow')?.classList.toggle('hidden', !wallpaper);
    const tog = $('dynamicColorToggle');
    if (tog) tog.checked = Boolean(s.dynamic);
    const label = $('accentName');
    if (label && label.textContent !== name()) label.textContent = name();
    const sheet = $('accentSheetBackdrop');
    if (!sheet) return;
    const used = !usingWallpaper();
    const isOwn = used && s.accent && !known(s.accent);
    sheet.querySelector('.accent-sub').classList.toggle('hidden', !wallpaper);
    sheet.querySelectorAll('.accent-swatch').forEach((b) => {
      const v = b.dataset.hex;
      const on = v === 'own' ? Boolean(isOwn) : used && (s.accent ? s.accent.toUpperCase() === v : v === cfg.brand[1].toUpperCase());
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    });
    const mono = (s.accent || '').toUpperCase() === MONO;
    const vivid = sheet.querySelector('.accent-vivid');
    vivid.classList.toggle('hidden', !used || mono);
    const range = vivid.querySelector('input');
    if (!range.matches(':active')) range.value = s.vivid;
    vivid.querySelector('.accent-word').textContent = s.vivid < 0.35 ? 'Calm' : s.vivid > 0.7 ? 'Vivid' : 'Balanced';
    const a = s.accent || cfg.brand[1];
    const loud = hex(painter(a, 1).p(40));
    vivid.querySelector('.accent-track').style.background = `linear-gradient(90deg, color-mix(in srgb, ${a} 25%, #808080), ${a}, ${loud})`;
    const ownBox = sheet.querySelector('.accent-own');
    ownBox.classList.toggle('hidden', !(ownOpen || isOwn) || !used);
    if (s.accent && isOwn) { const hr = ownBox.querySelector('input'); if (!hr.matches(':active')) hr.value = Math.round(degOf(s.accent)); }
    ownBox.style.setProperty('--accent-thumb', ofHue(Number(ownBox.querySelector('input').value)));
  }

  function buildSheet() {
    const anchor = document.querySelector('.sheet-backdrop');
    if (!anchor || $('accentSheetBackdrop')) return;
    const wrap = document.createElement('div');
    wrap.className = 'sheet-backdrop hidden';
    wrap.id = 'accentSheetBackdrop';
    const rainbow = Array.from({ length: 13 }, (_, i) => ofHue(i * 30)).join(', ');
    wrap.innerHTML = `
      <div class="bottom-sheet accent-sheet" role="dialog" aria-modal="true" aria-labelledby="accentSheetTitle">
        <div class="sheet-handle"></div>
        <div class="sheet-header"><h2 id="accentSheetTitle">Accent colour</h2></div>
        <div class="sheet-body">
          <p class="accent-sub">Pick one to use it instead of the wallpaper’s colours</p>
          <div class="accent-swatches" role="radiogroup" aria-label="Accent colour">
            ${choices.map(([n, h]) => `<button type="button" class="accent-swatch" role="radio" data-hex="${h.toUpperCase()}" aria-label="${n}" style="background:${h === MONO ? 'linear-gradient(135deg, #000 50%, #fff 50%)' : h}"></button>`).join('')}
            <button type="button" class="accent-swatch" role="radio" data-hex="own" aria-label="Your own colour" style="background:conic-gradient(${rainbow})"></button>
          </div>
          <div class="accent-vivid">
            <div class="accent-head"><span>Vibrancy</span><span class="accent-word">Balanced</span></div>
            <div class="accent-slide"><div class="accent-track"></div><input type="range" min="0" max="1" step="0.01" aria-label="Vibrancy" /></div>
          </div>
          <div class="accent-own hidden">
            <div class="accent-head"><span>Your own colour</span></div>
            <div class="accent-slide"><div class="accent-track" style="background:linear-gradient(90deg, ${rainbow})"></div><input type="range" min="0" max="360" step="1" value="${Math.round(degOf(s.accent || cfg.brand[1]))}" aria-label="Hue of your own colour" /></div>
          </div>
          <div class="accent-done"><button type="button" class="btn btn-primary">Done</button></div>
        </div>
      </div>`;
    anchor.parentNode.insertBefore(wrap, anchor);
    const close = () => { save(); wrap.classList.add('hidden'); };
    wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
    wrap.querySelector('.accent-done button').addEventListener('click', close);
    wrap.querySelectorAll('.accent-swatch').forEach((b) => b.addEventListener('click', () => {
      const v = b.dataset.hex;
      if (v === 'own') {
        ownOpen = true;
        commit(() => { s.dynamic = false; s.accent = ofHue(Number(wrap.querySelector('.accent-own input').value)); });
      } else {
        ownOpen = false;
        // the app's own colour brings back its own look exactly
        commit(() => { s.dynamic = false; if (v === cfg.brand[1].toUpperCase()) { s.accent = null; s.vivid = 0.5; } else s.accent = v; });
      }
      Motion.bump(b, 0, 0.18);
    }));
    // sliders: the app follows the finger, and the choice is saved when it lifts
    const vivid = wrap.querySelector('.accent-vivid input');
    vivid.addEventListener('input', () => { s.dynamic = false; s.vivid = Number(vivid.value); if (!s.accent) s.accent = cfg.brand[1]; apply(); });
    vivid.addEventListener('change', save);
    const hue = wrap.querySelector('.accent-own input');
    hue.addEventListener('input', () => { s.dynamic = false; s.accent = ofHue(Number(hue.value)); apply(); });
    hue.addEventListener('change', save);
  }

  /** brand: [name, '#hex'] of the app's own colour, shown first; replaces: the colour from the list it stands in for. */
  function init(options) {
    cfg = { ...cfg, ...options };
    choices = [cfg.brand, ...COMMON.filter((c) => c[0] !== cfg.replaces)].map(([n, h]) => [n, h.toUpperCase()]);
    buildSheet();
    if (bound) { sync(); return; } // safe to call again
    bound = true;
    $('dynamicColorToggle')?.addEventListener('change', (e) => commit(() => { s.dynamic = e.target.checked; }));
    const row = $('accentRow');
    const open = () => { sync(); $('accentSheetBackdrop')?.classList.remove('hidden'); };
    row?.addEventListener('click', open);
    row?.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    sync();
  }
  /** Android 12+ wallpaper colours from MainActivity. */
  function setWallpaper(p) { wallpaper = p && typeof p === 'object' ? p : null; apply(); }
  const isOpen = () => !$('accentSheetBackdrop')?.classList.contains('hidden');
  const closeSheet = () => { save(); $('accentSheetBackdrop')?.classList.add('hidden'); };

  return { init, apply, setWallpaper, isOpen, closeSheet };
})();

(() => {
  const STORAGE_KEY = 'pricepulse_state_v1';
  const PROFILE_KEY = 'pricepulse_active_profile';
  const APP_VERSION_CODE = 57;
  const APP_VERSION_NAME = '1.0.56';
  const UPDATE_MANIFEST_URL = 'https://price-tracker-chi-two.vercel.app/version.json';

  const DEFAULT_SETTINGS = {
    theme: 'system',
    currency: '₹',
    defaultFreq: 1,
    viewMode: 'list',
    notifyDrop: true,
    notifyIncrease: false,
    notifySignificant: false
  };

  function createDemoProducts() {
    return [];
  }

  function createDemoAlerts() {
    return [];
  }

  let activeProfile = loadProfile();
  let state = loadState();
  let activeFilter = 'all';
  let activeSort = 'newest';
  let searchQuery = '';
  let addSheetSelectedTags = [];
  let bulkSelectMode = false;
  let bulkSelectedIds = new Set();
  let activeTab = 'watchlist';
  let selectedProductId = null;
  let pendingDeleteId = null;
  let selectedDays = [1, 3, 7].includes(Number(state.settings.defaultFreq)) ? Number(state.settings.defaultFreq) : 1;
  let swRegistration = null;

  function loadProfile() {
    try {
      const raw = localStorage.getItem(PROFILE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function getStorageKey() {
    if (activeProfile && activeProfile.phone) {
      const digits = activeProfile.phone.replace(/\D/g, '') || 'user';
      return `pricepulse_user_${digits}`;
    }
    return STORAGE_KEY;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(getStorageKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
          tags: Array.isArray(parsed.tags) ? parsed.tags : ['Electronics'],
          products: Array.isArray(parsed.products) ? parsed.products : createDemoProducts(),
          alerts: Array.isArray(parsed.alerts) ? parsed.alerts : createDemoAlerts()
        };
      }
    } catch (e) {
      console.warn('Failed to parse saved state', e);
    }
    return {
      settings: { ...DEFAULT_SETTINGS },
      tags: ['Electronics'],
      products: createDemoProducts(),
      alerts: createDemoAlerts()
    };
  }

  let autoBackupTimer = null;

  function scheduleAutoBackup() {
    if (!activeProfile || !activeProfile.phone) return;
    clearTimeout(autoBackupTimer);
    autoBackupTimer = setTimeout(() => {
      autoBackupTimer = null;
      const api = location.protocol === 'https:' ? '/api/backup' : 'https://price-tracker-chi-two.vercel.app/api/backup';
      fetch(api, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: activeProfile.phone,
          name: activeProfile.name || '',
          payload: state
        })
      }).then((res) => {
        if (res.ok && $('cloudBackupDesc')) {
          $('cloudBackupDesc').textContent = `Auto-synced (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`;
        }
      }).catch(() => {});
    }, 150);
  }

  let isPullingCloud = false;
  async function syncFromCloud() {
    if (document.hidden || !activeProfile || !activeProfile.phone || autoBackupTimer || isPullingCloud) return;
    isPullingCloud = true;
    try {
      const api = location.protocol === 'https:' ? '/api/backup' : 'https://price-tracker-chi-two.vercel.app/api/backup';
      const localTs = Number(state.updatedAt) || 0;
      const tsRes = await fetch(`${api}?phone=${encodeURIComponent(activeProfile.phone)}&tsOnly=1`, { cache: 'no-store' });
      if (!tsRes.ok) return;
      const tsData = await tsRes.json();
      if (!tsData.found || (Number(tsData.ts) || 0) <= localTs) return;

      const res = await fetch(`${api}?phone=${encodeURIComponent(activeProfile.phone)}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.found && data.payload && Array.isArray(data.payload.products)) {
        const remoteTs = Number(data.payload.updatedAt) || new Date(data.updated_at).getTime() || 0;
        if (remoteTs > localTs) {
          state = {
            settings: { ...DEFAULT_SETTINGS, ...(data.payload.settings || {}) },
            tags: Array.isArray(data.payload.tags) ? data.payload.tags : state.tags,
            products: data.payload.products,
            alerts: Array.isArray(data.payload.alerts) ? data.payload.alerts : [],
            updatedAt: remoteTs
          };
          saveState(true);
          initSettings();
          renderFilterStrip();
          renderWatchlist();
          renderAlerts();
          if ($('cloudBackupDesc')) {
            $('cloudBackupDesc').textContent = `Synced (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`;
          }
        }
      }
    } catch {
    } finally {
      isPullingCloud = false;
    }
  }

  function saveState(skipAutoBackup = false) {
    if (!skipAutoBackup) {
      state.updatedAt = Date.now();
    }
    localStorage.setItem(getStorageKey(), JSON.stringify(state));
    if (window.AndroidBridge && typeof window.AndroidBridge.syncWatchlist === 'function') {
      const payload = (state.products || []).map((p) => ({
        ...p,
        notifyDrop: state.settings.notifyDrop !== false,
        notifyIncrease: !!state.settings.notifyIncrease,
        notifySignificant: !!state.settings.notifySignificant
      }));
      window.AndroidBridge.syncWatchlist(JSON.stringify(payload));
    }
    if (!skipAutoBackup) scheduleAutoBackup();
  }

  // DOM Elements
  const $ = (id) => document.getElementById(id);
  const productListEl = $('productList');
  const alertListEl = $('alertList');
  const addSheet = $('addSheetBackdrop');
  const detailSheet = $('detailSheetBackdrop');
  const confirmSheet = $('confirmSheetBackdrop');
  const toastEl = $('toast');

  function formatScheduleLabel(p) {
    const days = p.intervalDays || (p.timesPerDay ? 1 : 1);
    if (days === 1) return 'Daily';
    if (days === 3) return 'Every 3 days';
    if (days === 7) return 'Weekly';
    return `Every ${days}d`;
  }

  // Formatters
  function formatMoney(val) {
    const sym = state.settings.currency || '₹';
    const num = Number(val) || 0;
    const locale = sym === '₹' ? 'en-IN' : 'en-US';
    return `${sym}${num.toLocaleString(locale, { maximumFractionDigits: 2 })}`;
  }

  function formatRelativeTime(ts) {
    const diff = Math.max(0, Date.now() - ts);
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
  }

  function formatCountdown(ts) {
    const diff = Math.max(0, ts - Date.now());
    const mins = Math.ceil(diff / 60000);
    if (mins <= 1) return 'Due soon';
    if (mins < 60) return `In ${mins}m`;
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return remMins > 0 ? `In ${hrs}h ${remMins}m` : `In ${hrs}h`;
  }

  function cleanProductUrl(rawInput) {
    const str = String(rawInput || '').trim();
    const urlMatch = str.match(/https?:\/\/[^\s"'<>]+/i);
    if (!urlMatch) return str;
    try {
      const u = new URL(urlMatch[0]);
      const stripPrefixes = ['utm_', 'fbclid', 'gclid', 'mc_', 'srsltid', 'aff', 'cmpid', 'ppt', 'lid', 'marketplace', 'store', 'ref', 'tag', 'linkcode', 'psc', 'th', 'qid', 'sr', 'keywords', 'dib', 'sp_csd', 'crid', 'sprefix', 'pf_rd_', 'pd_rd_', 'content-id'];
      for (const key of [...u.searchParams.keys()]) {
        const low = key.toLowerCase();
        if (stripPrefixes.some((p) => low === p || low.startsWith(p))) {
          u.searchParams.delete(key);
        }
      }
      return u.toString();
    } catch {
      return urlMatch[0];
    }
  }

  function detectStore(urlStr) {
    try {
      const url = new URL(urlStr);
      const host = url.hostname.toLowerCase();
      if (host.includes('amazon.') || host.includes('amzn.')) return 'Amazon';
      if (host.includes('flipkart.') || host.includes('fkrt.')) return 'Flipkart';
      if (host.includes('myntra.')) return 'Myntra';
      if (host.includes('ajio.')) return 'Ajio';
      if (host.includes('apple.')) return 'Apple';
      return host.replace(/^www\./, '').split('.')[0].replace(/^\w/, (c) => c.toUpperCase());
    } catch {
      return 'Store';
    }
  }

  function guessTitleFromUrl(urlStr) {
    try {
      const url = new URL(urlStr);
      const segments = url.pathname.split('/').filter((s) => {
        const low = s.toLowerCase();
        if (s.length <= 3 || ['dp', 'gp', 'product', 'p', 'd'].includes(low)) return false;
        if (/^[A-Z0-9]{8,14}$/i.test(s) && !s.includes('-')) return false;
        return true;
      });
      if (!segments.length) return '';
      const candidate = segments[0].replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      return candidate.length > 60 ? candidate.slice(0, 60).trim() : candidate;
    } catch {
      return '';
    }
  }

  function showToast(message) {
    if (!toastEl.classList.contains('hidden')) bumpToast();
    toastEl.textContent = message;
    toastEl.classList.remove('hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => toastEl.classList.add('hidden'), 2600);
  }

  /** A toast that is already up gives a small nudge when its text changes. */
  function bumpToast() {
    toastEl.animate?.([{ transform: 'translate(-50%, 0) scale(0.94)' }, { transform: 'translate(-50%, 0) scale(1)' }], { duration: 350, easing: 'cubic-bezier(0.42, 1.67, 0.21, 0.9)' });
  }

  function showUndoToast(message, undoFn) {
    toastEl.innerHTML = '';
    const textSpan = document.createElement('span');
    textSpan.textContent = message;
    const undoBtn = document.createElement('button');
    undoBtn.type = 'button';
    undoBtn.className = 'toast-undo-btn';
    undoBtn.textContent = 'Undo';
    undoBtn.addEventListener('click', () => {
      clearTimeout(showToast._timer);
      toastEl.classList.add('hidden');
      if (typeof undoFn === 'function') undoFn();
    });
    toastEl.appendChild(textSpan);
    toastEl.appendChild(undoBtn);
    toastEl.classList.remove('hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => toastEl.classList.add('hidden'), 5000);
  }

  // SVG Chart Builders
  function buildSparklineSVG(history, isDown) {
    if (!history || history.length < 2) return '';
    const prices = history.map((h) => h.p);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const range = max - min || 1;
    const w = 108;
    const h = 40;
    const pad = 4;
    const pts = prices.map((p, i) => {
      const x = (i / (prices.length - 1)) * (w - pad * 2) + pad;
      const y = h - pad - ((p - min) / range) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const stroke = isDown ? '#10B981' : '#6366F1';
    return `
      <svg viewBox="0 0 ${w} ${h}" width="100%" height="100%" preserveAspectRatio="none">
        <polyline fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="${pts.join(' ')}" />
      </svg>
    `;
  }

  function buildDetailChartSVG(history) {
    if (!history || history.length < 2) {
      return '<p class="muted-label" style="text-align:center;padding-top:46px;">More data points will appear after scheduled checks.</p>';
    }
    const prices = history.map((h) => h.p);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const range = max - min || 1;
    const w = 340;
    const h = 130;
    const pad = 10;
    const coords = prices.map((p, i) => {
      const x = (i / (prices.length - 1)) * (w - pad * 2) + pad;
      const y = h - pad - ((p - min) / range) * (h - pad * 2);
      return [x, y];
    });
    const linePts = coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    const areaPts = `${pad},${h} ${linePts} ${w - pad},${h}`;
    const last = coords[coords.length - 1];
    return `
      <svg viewBox="0 0 ${w} ${h}" width="100%" height="100%" preserveAspectRatio="none">
        <defs>
          <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#10B981" stop-opacity="0.32" />
            <stop offset="100%" stop-color="#10B981" stop-opacity="0.0" />
          </linearGradient>
        </defs>
        <polygon class="chart-area" points="${areaPts}" fill="url(#areaGrad)" />
        <polyline class="chart-line" pathLength="1" fill="none" stroke="#10B981" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${linePts}" />
        <circle class="chart-dot" cx="${last[0]}" cy="${last[1]}" r="4.5" fill="#10B981" stroke="#FFFFFF" stroke-width="2" />
      </svg>
    `;
  }

  // Notifications
  function updateNotifUI() {
    const banner = $('permissionBanner');
    if (!banner) return;
    if (window.AndroidBridge || !('Notification' in window) || Notification.permission !== 'default') {
      banner.classList.add('hidden');
    } else {
      banner.classList.remove('hidden');
    }
  }

  async function requestNotificationPermission() {
    if (!('Notification' in window)) {
      showToast('Browser notifications not supported');
      return false;
    }
    const result = await Notification.requestPermission();
    updateNotifUI();
    if (result === 'granted') {
      showToast('Push alerts enabled!');
      sendOSNotification('PricePulse Alerts Active', 'You will be notified immediately when tracked prices drop.');
      return true;
    }
    showToast('Permission declined');
    return false;
  }

  function sendOSNotification(title, body, url = './index.html', productId = '') {
    if (window.AndroidBridge && typeof window.AndroidBridge.notify === 'function') {
      window.AndroidBridge.notify(title, body, productId || '');
      return;
    }
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    if (swRegistration && swRegistration.showNotification) {
      swRegistration.showNotification(title, {
        body,
        icon: './icon.svg',
        badge: './icon.svg',
        data: { url, productId },
        actions: [
          { action: 'view', title: 'View' },
          { action: 'ignore', title: 'Ignore' },
          { action: 'mute', title: 'Mute' }
        ]
      });
    } else {
      new Notification(title, { body, icon: './icon.svg' });
    }
  }

  function pushAlert(product, newPrice, oldPrice, storeName) {
    if (product.muted) return;
    const now = Date.now();
    const recentDup = state.alerts.find(
      (a) => a.productId === product.id && a.price === newPrice && now - (a.createdAt || 0) < 600000
    );
    if (recentDup) return;

    const store = storeName || product.store;
    const dropPct = oldPrice > 0 ? Math.round(((oldPrice - newPrice) / oldPrice) * 100) : 0;
    const hitTarget = product.targetPrice > 0 && newPrice <= product.targetPrice;
    const title = hitTarget
      ? `Target Hit on ${store}!`
      : `Price Dropped ${dropPct}% on ${store}`;
    const desc = `${product.title} is now ${formatMoney(newPrice)} (was ${formatMoney(oldPrice)}).`;

    state.alerts.unshift({
      id: 'a_' + now,
      productId: product.id,
      price: newPrice,
      title,
      desc,
      createdAt: now,
      unread: true
    });

    sendOSNotification(title, desc, product.url, product.id);
    saveState();
    renderAlerts();
  }

  // Merge prices + alerts the Android background job found while the app was closed.
  // The job already posted the OS notification, so alerts are only added in-app here
  // (this also stops the app from re-detecting the same drop and notifying twice).
  function mergeBackgroundUpdates() {
    if (!window.AndroidBridge || typeof window.AndroidBridge.consumeBackgroundUpdates !== 'function') return false;
    let data;
    try {
      data = JSON.parse(window.AndroidBridge.consumeBackgroundUpdates() || '{}');
    } catch (e) {
      return false;
    }
    let changed = false;
    const fields = ['currentPrice', 'url', 'store', 'links', 'history', 'watchLog', 'lastCheckedAt', 'nextCheckAt', 'targetAlerted', 'checkCount'];
    (data.watchlist || []).forEach((bg) => {
      const local = state.products.find((p) => p.id === bg.id);
      if (!local || !(bg.lastCheckedAt > (local.lastCheckedAt || 0))) return;
      fields.forEach((k) => {
        if (bg[k] !== undefined) local[k] = bg[k];
      });
      changed = true;
    });
    (data.alerts || []).forEach((a) => {
      if (state.alerts.some((x) => x.productId === a.productId && x.createdAt === a.createdAt)) return;
      state.alerts.unshift({
        id: 'a_' + a.createdAt + '_bg',
        productId: a.productId,
        price: a.price,
        title: a.title,
        desc: a.desc,
        createdAt: a.createdAt,
        unread: true
      });
      changed = true;
    });
    if (changed) {
      state.alerts.sort((x, y) => (y.createdAt || 0) - (x.createdAt || 0));
      saveState();
      renderWatchlist();
      renderAlerts();
    }
    return changed;
  }

  // Native Android On-Device Price Fetch
  const nativeFetchCallbacks = {};
  window.__onNativeFetch = (cbId, data) => {
    const cb = nativeFetchCallbacks[cbId];
    if (cb) {
      delete nativeFetchCallbacks[cbId];
      cb(data || {});
    }
  };

  function fetchPriceNative(url) {
    return new Promise((resolve) => {
      if (!window.AndroidBridge || typeof window.AndroidBridge.fetchPrice !== 'function') {
        resolve(null);
        return;
      }
      const cbId = 'cb_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
      const timer = setTimeout(() => {
        delete nativeFetchCallbacks[cbId];
        resolve(null);
      }, 14000);
      nativeFetchCallbacks[cbId] = (data) => {
        clearTimeout(timer);
        resolve(data);
      };
      window.AndroidBridge.fetchPrice(url, cbId);
    });
  }

  function openPricePickerNative(url) {
    return new Promise((resolve) => {
      if (!window.AndroidBridge || typeof window.AndroidBridge.openPricePicker !== 'function') {
        resolve(null);
        return;
      }
      const cbId = 'pick_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
      nativeFetchCallbacks[cbId] = (data) => resolve(data || {});
      window.AndroidBridge.openPricePicker(url, cbId);
    });
  }

  function recordWatchLog(product, type, price, pct) {
    if (!Array.isArray(product.watchLog)) product.watchLog = [];
    const now = Date.now();
    if (type === 'unchanged' && product.watchLog.length && product.watchLog[0].type === 'unchanged') {
      product.watchLog[0].count = (product.watchLog[0].count || 1) + 1;
      product.watchLog[0].ts = now;
    } else {
      product.watchLog.unshift({ type, price, pct, count: 1, ts: now });
    }
    if (product.watchLog.length > 25) product.watchLog.length = 25;
  }

  // Price Checking
  async function checkProductPrice(product, forceDrop = false) {
    if (product.paused && !forceDrop) {
      showToast('Tracking is paused for this product');
      return;
    }
    let newPrice = product.currentPrice;
    const prevPrice = product.currentPrice;
    let blockedByStore = false;
    let alertedThisCheck = false;

    const liveEndpoint =
      location.protocol === 'https:'
        ? '/api/price'
        : 'https://price-tracker-chi-two.vercel.app/api/price';

    if (forceDrop) {
      const base = product.currentPrice > 0 ? product.currentPrice : 24990;
      if (product.originalPrice <= 0) product.originalPrice = base;
      newPrice = Math.max(1, Math.round(base * 0.86));
    } else {
      let nativeData = null;
      if (window.AndroidBridge && typeof window.AndroidBridge.fetchPrice === 'function') {
        nativeData = await fetchPriceNative(product.url);
      }
      let apiData = null;
      if (!nativeData || !nativeData.price || !nativeData.image) {
        try {
          const res = await fetch(`${liveEndpoint}?url=${encodeURIComponent(product.url)}`);
          if (res.ok) {
            apiData = await res.json();
          } else {
            blockedByStore = true;
          }
        } catch (err) {
          console.warn('Live endpoint fetch failed', err);
        }
      }
      const data = {
        price: nativeData?.price || apiData?.price || null,
        title: nativeData?.title || apiData?.title || null,
        image: nativeData?.image || apiData?.image || null,
        outOfStock: Boolean(nativeData?.outOfStock || apiData?.outOfStock)
      };
      if (data) {
        if (typeof data.price === 'number' && data.price > 0) {
          newPrice = data.price;
          blockedByStore = false;
        }
        if (data.title && typeof data.title === 'string') {
          product.title = data.title.replace(/^Amazon\.in:\s*/i, '').slice(0, 90);
        }
        if (data.image && typeof data.image === 'string') {
          product.image = data.image;
        }
        const wasOutOfStock = Boolean(product.outOfStock);
        product.outOfStock = Boolean(data.outOfStock && !(typeof data.price === 'number' && data.price > 0));
        if (wasOutOfStock && !product.outOfStock && newPrice > 0) {
          recordWatchLog(product, 'restock', newPrice, 0);
          if (!alertedThisCheck) {
            pushAlert(product, newPrice, prevPrice || newPrice);
            alertedThisCheck = true;
          }
          showToast(`${product.title} is back in stock!`);
        } else if (!wasOutOfStock && product.outOfStock) {
          recordWatchLog(product, 'oos', product.currentPrice || 0, 0);
        }
      }
    }

    const now = Date.now();
    const days = product.intervalDays || 1;
    const intervalMs = days * 86400000;
    product.lastCheckedAt = now;
    product.nextCheckAt = now + intervalMs;
    product.checkCount = (product.checkCount || 0) + 1;

    if (newPrice > 0 && newPrice !== prevPrice) {
      if (product.originalPrice <= 0) product.originalPrice = newPrice;
      product.currentPrice = newPrice;
      product.history.push({ t: now, p: newPrice });
      if (product.history.length > 90) product.history.shift();
      const pct = prevPrice > 0 ? Math.round((Math.abs(newPrice - prevPrice) / prevPrice) * 1000) / 10 : 0;

      if (prevPrice > 0 && newPrice < prevPrice) {
        recordWatchLog(product, 'drop', newPrice, pct);
        if (!alertedThisCheck && (state.settings.notifyDrop !== false || (state.settings.notifySignificant && pct >= 5))) {
          pushAlert(product, newPrice, prevPrice);
          alertedThisCheck = true;
        }
        showToast(`Price drop found: ${formatMoney(newPrice)}!`);
      } else if (prevPrice > 0 && newPrice > prevPrice) {
        recordWatchLog(product, 'up', newPrice, pct);
        if (!alertedThisCheck && (state.settings.notifyIncrease || (state.settings.notifySignificant && pct >= 5))) {
          pushAlert(product, newPrice, prevPrice);
          alertedThisCheck = true;
        }
        showToast(`Price increased: ${formatMoney(newPrice)}`);
      } else {
        recordWatchLog(product, 'first', newPrice, 0);
        showToast(`Price recorded: ${formatMoney(newPrice)}`);
      }
    } else if (forceDrop === false) {
      if (newPrice > 0) {
        recordWatchLog(product, 'unchanged', newPrice, 0);
        showToast(`${product.store}: Price unchanged (${formatMoney(newPrice)})`);
      } else if (blockedByStore) {
        showToast(`${product.store} blocked auto-fetch — tap ⋮ → Check or Open Link`);
      } else {
        showToast(`${product.store}: Could not read price yet`);
      }
    }

    if (product.targetPrice > 0 && newPrice > 0) {
      if (newPrice <= product.targetPrice && !product.targetAlerted) {
        product.targetAlerted = true;
        if (!alertedThisCheck) {
          pushAlert(product, newPrice, prevPrice || product.originalPrice || newPrice);
          alertedThisCheck = true;
        }
        showToast(`🎯 Target price hit: ${formatMoney(newPrice)}!`);
      } else if (newPrice > product.targetPrice) {
        product.targetAlerted = false;
      }
    }

    // Check all store links equally (no primary — lowest price wins)
    if (!forceDrop && Array.isArray(product.links) && product.links.length > 0) {
      // The first link is always the product's own URL — sync it
      const ownLink = product.links.find((l) => l.url === product.url);
      if (ownLink) {
        ownLink.price = product.currentPrice || ownLink.price;
        ownLink.outOfStock = Boolean(product.outOfStock);
        ownLink.lastCheckedAt = now;
      }
      // Fetch prices for every other link
      const others = product.links.filter((l) => l !== ownLink && l.url);
      for (const link of others) {
        const fetched = await fetchStoreLinkQuick(link.url);
        if (fetched) {
          const prevLinkPrice = link.price;
          if (fetched.price > 0) link.price = fetched.price;
          link.outOfStock = Boolean(fetched.outOfStock && !(fetched.price > 0));
          link.lastCheckedAt = now;
          // Notify if any secondary link's price dropped
          if (fetched.price > 0 && prevLinkPrice > 0 && fetched.price < prevLinkPrice && !alertedThisCheck) {
            const dropPct = Math.round(((prevLinkPrice - fetched.price) / prevLinkPrice) * 1000) / 10;
            if (state.settings.notifyDrop !== false || (state.settings.notifySignificant && dropPct >= 5)) {
              pushAlert(product, fetched.price, prevLinkPrice, link.store);
              alertedThisCheck = true;
            }
            showToast(`${link.store}: Price dropped to ${formatMoney(fetched.price)}!`);
          }
        }
      }
      // Update product's displayed price to the lowest across all links
      const allLinkPrices = product.links.filter((l) => l.price > 0 && !l.outOfStock).map((l) => l.price);
      if (allLinkPrices.length) {
        const best = Math.min(...allLinkPrices);
        const bestLink = product.links.find((l) => l.price === best && !l.outOfStock);
        if (bestLink) {
          product.currentPrice = best;
          product.url = bestLink.url;
          product.store = bestLink.store;
        }
      }
    }

    saveState();
    renderWatchlist();
    if (selectedProductId === product.id && !detailSheet.classList.contains('hidden')) {
      openDetailSheet(product.id);
    }
  }

  // Renderers
  function renderSummary() {
    const products = state.products;
    const drops = products.filter((p) => p.originalPrice > 0 && p.currentPrice < p.originalPrice).length;
    const bestDropPct = products.reduce((max, p) => {
      if (p.originalPrice > 0 && p.currentPrice > 0 && p.currentPrice < p.originalPrice) {
        const pct = Math.round(((p.originalPrice - p.currentPrice) / p.originalPrice) * 100);
        return Math.max(max, pct);
      }
      return max;
    }, 0);

    Motion.roll($('statTracking'), products.length);
    Motion.roll($('statDrops'), drops);
    Motion.roll($('statBestDrop'), bestDropPct > 0 ? `↓ ${bestDropPct}%` : '0%');
  }

  function extractAmazonAsinImage(urlStr) {
    try {
      const m = String(urlStr).match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i);
      if (m && m[1]) {
        return `https://images-na.ssl-images-amazon.com/images/P/${m[1].toUpperCase()}.01._SCLZZZZZZZ_.jpg`;
      }
    } catch {}
    return '';
  }

  function generateFallbackThumb(p) {
    const storeColors = {
      Amazon: ['#F59E0B', '#78350F'],
      Flipkart: ['#3B82F6', '#1E3A8A'],
      Myntra: ['#EC4899', '#831843'],
      Apple: ['#64748B', '#1E293B']
    };
    const [c1, c2] = storeColors[p.store] || ['#7C3AED', '#312E81'];
    const letter = (p.title || p.store || 'P').trim().charAt(0).toUpperCase();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="120" height="120" fill="url(#g)"/><circle cx="60" cy="48" r="22" fill="rgba(255,255,255,0.16)"/><text x="60" y="57" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-size="28" font-weight="800">${letter}</text><text x="60" y="96" text-anchor="middle" fill="rgba(255,255,255,0.82)" font-family="sans-serif" font-size="12" font-weight="700">${escapeHtml(p.store.toUpperCase())}</text></svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }

  function renderFilterStrip() {
    const strip = $('filterStrip');
    if (!strip) return;
    const baseFilters = [
      { id: 'all', label: 'All' },
      { id: 'dropped', label: 'Dropped' },
      { id: 'amazon', label: 'Amazon' },
      { id: 'flipkart', label: 'Flipkart' },
      { id: 'other', label: 'Other' }
    ];
    const customTags = (state.tags || []).map((t) => ({ id: `tag:${t}`, label: t }));
    const allChips = [...baseFilters, ...customTags];

    strip.innerHTML =
      allChips
        .map((c) => `<button class="chip ${activeFilter === c.id ? 'active' : ''}" data-filter="${escapeHtml(c.id)}">${escapeHtml(c.label)}</button>`)
        .join('') +
      `<button class="chip chip-add-tag" id="addTagChip" type="button">+ Tag</button>`;

    strip.querySelectorAll('.chip[data-filter]').forEach((chip) => {
      const f = chip.dataset.filter;
      let lpTimer = null;
      let lpFired = false;
      let startX = 0;
      let startY = 0;

      if (f && f.startsWith('tag:')) {
        const tagName = f.slice(4);
        chip.addEventListener('pointerdown', (e) => {
          lpFired = false;
          startX = e.clientX;
          startY = e.clientY;
          clearTimeout(lpTimer);
          lpTimer = setTimeout(() => {
            lpFired = true;
            if (navigator.vibrate) navigator.vibrate(15);
            openEditTagSheet(tagName);
          }, 480);
        }, { passive: true });

        chip.addEventListener('pointermove', (e) => {
          if (!lpTimer) return;
          if (Math.hypot(e.clientX - startX, e.clientY - startY) > 10) {
            clearTimeout(lpTimer);
            lpTimer = null;
          }
        }, { passive: true });

        const cancelLp = () => {
          clearTimeout(lpTimer);
          lpTimer = null;
        };
        chip.addEventListener('pointerup', cancelLp, { passive: true });
        chip.addEventListener('pointercancel', cancelLp, { passive: true });
        chip.addEventListener('contextmenu', (e) => e.preventDefault());
      }

      chip.addEventListener('click', (e) => {
        if (lpFired) {
          lpFired = false;
          e.preventDefault();
          return;
        }
        activeFilter = f;
        renderFilterStrip();
        renderWatchlist();
      });
    });

    const addTagBtn = $('addTagChip');
    if (addTagBtn) {
      addTagBtn.addEventListener('click', () => openTagSheet(null));
    }
  }

  let shownCards = '';
  function renderWatchlist() {
    renderSummary();
    const settle = Motion.list(productListEl, '.product-card:not(.motion-ghost)', 'id');
    const mode = state.settings.viewMode || 'list';
    productListEl.className = `product-list view-${mode}`;

    const q = searchQuery.trim().toLowerCase();
    const filtered = state.products
      .filter((p) => {
        if (q) {
          const hay = `${p.title || ''} ${p.store || ''} ${(p.tags || []).join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (activeFilter === 'dropped') return p.originalPrice > 0 && p.currentPrice < p.originalPrice;
        if (activeFilter === 'amazon') return p.store.toLowerCase() === 'amazon';
        if (activeFilter === 'flipkart') return p.store.toLowerCase() === 'flipkart';
        if (activeFilter === 'other') return !['amazon', 'flipkart'].includes(p.store.toLowerCase());
        if (activeFilter.startsWith('tag:')) {
          const tag = activeFilter.slice(4);
          return Array.isArray(p.tags) && p.tags.includes(tag);
        }
        return true;
      })
      .sort((a, b) => {
        const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
        if (pinDiff !== 0) return pinDiff;
        if (activeSort === 'drop') {
          const dA = a.originalPrice > 0 && a.currentPrice > 0 ? (a.originalPrice - a.currentPrice) / a.originalPrice : -1;
          const dB = b.originalPrice > 0 && b.currentPrice > 0 ? (b.originalPrice - b.currentPrice) / b.originalPrice : -1;
          return dB - dA;
        }
        if (activeSort === 'low') {
          const pA = a.currentPrice > 0 ? a.currentPrice : Number.MAX_SAFE_INTEGER;
          const pB = b.currentPrice > 0 ? b.currentPrice : Number.MAX_SAFE_INTEGER;
          return pA - pB;
        }
        if (activeSort === 'high') {
          return (b.currentPrice || 0) - (a.currentPrice || 0);
        }
        return 0;
      });

    if (!filtered.length) {
      productListEl.innerHTML = `
        <div class="empty-state">
          <h3>No products here yet</h3>
          <p>Paste an Amazon, Flipkart, or any e-commerce product link to start tracking price drops.</p>
          <button class="btn btn-primary" onclick="document.getElementById('openAddSheetBtn').click()">+ Track a Product</button>
        </div>
      `;
      shownCards = '';
      settle();
      return;
    }

    const cards = filtered
      .map((p, idx) => {
        const hasPrice = p.currentPrice > 0;
        const diff = hasPrice && p.originalPrice > 0 ? p.currentPrice - p.originalPrice : 0;
        const pct = p.originalPrice > 0 ? Math.round((Math.abs(diff) / p.originalPrice) * 100) : 0;
        const isDown = diff < 0;
        const isUp = diff > 0;
        const deltaClass = isDown ? 'down' : isUp ? 'up' : 'flat';
        const deltaLabel = !hasPrice ? 'Pending' : isDown ? `↓ ${pct}%` : isUp ? `↑ ${pct}%` : 'Flat';
        const fallbackThumb = generateFallbackThumb(p);
        const imgSrc = p.image || extractAmazonAsinImage(p.url) || fallbackThumb;

        const isSelected = bulkSelectMode && bulkSelectedIds.has(p.id);
        const isTargetHit = p.targetPrice > 0 && hasPrice && p.currentPrice <= p.targetPrice;
        const uniqueStores = Array.isArray(p.links) && p.links.length > 1
          ? [...new Set(p.links.map((l) => l.store).filter(Boolean))]
          : [p.store];

        return `
          <article class="product-card ${isDown ? 'is-dropped' : ''} ${isSelected ? 'is-selected' : ''}" data-id="${p.id}" style="--i:${idx}">
            <div class="product-thumb">
              <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(p.title)}" loading="lazy" onerror="this.onerror=null;this.src='${fallbackThumb}';" />
            </div>
            <div class="card-body">
              <div class="card-top">
                <div class="card-stores-row">
                  ${uniqueStores.map((s) => `<span class="store-tag" data-store="${escapeHtml(s)}">${escapeHtml(s)}</span>`).join('')}
                </div>
                <div class="card-top-right">
                  ${p.pinned ? '<span class="pin-badge" title="Pinned">📌</span>' : ''}
                  ${p.outOfStock ? '<span class="oos-pill">Out of Stock</span>' : ''}
                  ${isTargetHit ? '<span class="target-hit-pill">🎯 Target</span>' : ''}
                  ${p.paused ? '<span class="muted-pill">Paused</span>' : p.muted ? '<span class="muted-pill">Muted</span>' : `<span class="freq-pill">${formatScheduleLabel(p)}</span>`}
                  <button type="button" class="card-remove-btn" data-remove-id="${p.id}" title="Remove product" aria-label="Remove product">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M3 6h18" />
                      <path d="M8 6V4h8v2" />
                      <path d="M19 6l-1 14H6L5 6" />
                    </svg>
                  </button>
                </div>
              </div>
              <h3 class="card-title">${escapeHtml(p.title)}</h3>
              <div class="card-middle">
                <div class="price-block">
                  <div class="price-row">
                    <span class="current-price">${hasPrice ? formatMoney(p.currentPrice) : 'Pending'}</span>
                    ${hasPrice && p.originalPrice > 0 && p.currentPrice !== p.originalPrice ? `<span class="old-price">${formatMoney(p.originalPrice)}</span>` : ''}
                  </div>
                  <span class="delta-badge ${deltaClass}">${deltaLabel}</span>
                </div>
                <div class="compact-remove-wrap">
                  <button type="button" class="card-remove-btn" data-remove-id="${p.id}" title="Remove product" aria-label="Remove product">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M3 6h18" />
                      <path d="M8 6V4h8v2" />
                      <path d="M19 6l-1 14H6L5 6" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
    // nothing changed: keep the cards (and whatever they are doing) instead of building them again
    if (cards === shownCards) {
      settle();
      return;
    }
    shownCards = cards;
    productListEl.innerHTML = cards;

    productListEl.querySelectorAll('.card-remove-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openConfirmDelete(btn.dataset.removeId);
      });
    });

    productListEl.querySelectorAll('.product-card').forEach((card) => {
      let lpTimer = null;
      let lpMoved = false;
      let lpTriggered = false;
      const startLp = () => {
        if (bulkSelectMode) return;
        lpMoved = false;
        lpTriggered = false;
        clearTimeout(lpTimer);
        lpTimer = setTimeout(() => {
          if (lpMoved) return;
          lpTriggered = true;
          bulkSelectMode = true;
          bulkSelectedIds.add(card.dataset.id);
          if (navigator.vibrate) {
            try { navigator.vibrate(18); } catch {}
          }
          updateBulkBar();
          renderWatchlist();
        }, 450);
      };
      const cancelLp = () => clearTimeout(lpTimer);

      card.addEventListener('touchstart', startLp, { passive: true });
      card.addEventListener('touchmove', () => { lpMoved = true; cancelLp(); }, { passive: true });
      card.addEventListener('touchend', cancelLp, { passive: true });
      card.addEventListener('touchcancel', cancelLp, { passive: true });
      card.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (!bulkSelectMode) {
          bulkSelectMode = true;
          bulkSelectedIds.add(card.dataset.id);
          updateBulkBar();
          renderWatchlist();
        }
      });

      card.addEventListener('click', () => {
        if (lpTriggered) {
          lpTriggered = false;
          return;
        }
        if (bulkSelectMode) {
          const id = card.dataset.id;
          if (bulkSelectedIds.has(id)) bulkSelectedIds.delete(id);
          else bulkSelectedIds.add(id);
          if (bulkSelectedIds.size === 0) bulkSelectMode = false;
          updateBulkBar();
          renderWatchlist();
        } else {
          openDetailSheet(card.dataset.id);
        }
      });
    });
    settle();
  }

  function renderAlerts() {
    const unreadCount = state.alerts.filter((a) => a.unread).length;
    const badge = $('navAlertBadge');
    const settle = Motion.list(alertListEl, '.alert-card:not(.motion-ghost)', 'alertId');
    if (unreadCount > 0) {
      if (badge.textContent !== String(unreadCount)) Motion.bump(badge, 0, 0.5);
      badge.textContent = unreadCount;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }

    if (!state.alerts.length) {
      alertListEl.innerHTML = `
        <div class="empty-state">
          <h3>No alerts yet</h3>
          <p>When a tracked product drops in price, you'll see it here and receive a push notification.</p>
        </div>
      `;
      settle();
      return;
    }

    alertListEl.innerHTML = state.alerts
      .map(
        (a) => `
        <div class="alert-card ${a.unread ? 'unread' : ''}" data-alert-id="${a.id}" data-product-id="${a.productId || ''}">
          <div class="alert-icon">↓</div>
          <div class="alert-content">
            <h4 class="alert-title">${escapeHtml(a.title)}</h4>
            <p class="alert-desc">${escapeHtml(a.desc)}</p>
            <span class="alert-time">${formatRelativeTime(a.createdAt)}</span>
          </div>
        </div>
      `
      )
      .join('');

    alertListEl.querySelectorAll('.alert-card').forEach((el) => {
      const alertId = el.dataset.alertId;
      const productId = el.dataset.productId;
      el.addEventListener('click', () => {
        const alert = state.alerts.find((x) => x.id === alertId);
        if (alert) alert.unread = false;
        saveState();
        renderAlerts();
        if (productId && state.products.some((p) => p.id === productId)) {
          openDetailSheet(productId);
        }
      });
    });
    settle();
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  // Navigation (Horizontal ViewPager Slide)
  const TABS_ORDER = ['watchlist', 'alerts', 'settings'];

  function switchTab(tab) {
    const idx = Math.max(0, TABS_ORDER.indexOf(tab));
    activeTab = TABS_ORDER[idx];
    const track = $('pagesTrack');
    if (track) {
      track.classList.remove('dragging');
      track.style.transform = `translate3d(-${idx * 33.333333}%, 0, 0)`;
    }
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${activeTab}`));
    document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.tab === activeTab));
    Motion.arrive($(`view-${activeTab}`));
  }

  // Smart Helpers: Auto-Tagging, Duplicate Guard, Deal Signal & Offer Calculator
  function autoDetectTag(title, url) {
    const text = `${title || ''} ${url || ''}`.toLowerCase();
    const rules = [
      { tag: 'Electronics', re: /\b(iphone|samsung|pixel|smartphone|phone|oneplus|redmi|xiaomi|realme|ipad|tablet|laptop|macbook|smartwatch|airpods|headphone|earbuds|speaker|monitor|camera|ssd|keyboard|mouse|charger|powerbank|tv|television)\b/ },
      { tag: 'Fashion', re: /\b(shoe|sneaker|t-shirt|shirt|jeans|jacket|dress|kurta|saree|hoodie|fashion|apparel|clothing|sunglass|backpack|handbag)\b/ },
      { tag: 'Home', re: /\b(sofa|chair|table|bed|mattress|lamp|kitchen|cooker|mixer|blender|vacuum|purifier|refrigerator|fridge|washing|furniture|home)\b/ },
      { tag: 'Beauty', re: /\b(cream|serum|shampoo|perfume|lipstick|sunscreen|facewash|moisturizer|grooming|trimmer|beauty)\b/ },
      { tag: 'Books', re: /\b(book|novel|kindle|paperback|hardcover)\b/ },
      { tag: 'Fitness', re: /\b(protein|supplement|vitamin|dumbbell|yoga|fitness|treadmill)\b/ }
    ];
    for (const rule of rules) {
      if (rule.re.test(text)) return rule.tag;
    }
    return null;
  }

  function normalizeProductIdentity(url) {
    if (!url) return '';
    const asinMatch = url.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i);
    if (asinMatch) return `asin:${asinMatch[1].toUpperCase()}`;
    try {
      const u = new URL(url);
      return `${u.origin}${u.pathname}`.replace(/\/+$/, '').toLowerCase();
    } catch {
      return url.trim().toLowerCase();
    }
  }

  function findDuplicateProduct(url) {
    const targetId = normalizeProductIdentity(url);
    if (!targetId) return null;
    return (
      state.products.find(
        (p) =>
          normalizeProductIdentity(p.url) === targetId ||
          (Array.isArray(p.links) && p.links.some((l) => normalizeProductIdentity(l.url) === targetId))
      ) || null
    );
  }

  function computeEffectivePrice(price, offerText) {
    if (!price || price <= 0 || !offerText) return null;
    const raw = String(offerText).trim();
    if (!raw) return null;
    const pctMatch = raw.match(/(\d+(?:\.\d+)?)\s*%/);
    if (pctMatch) {
      const pct = Math.min(95, Math.max(0, parseFloat(pctMatch[1])));
      const eff = Math.max(0, Math.round(price * (1 - pct / 100)));
      return { effective: eff, savings: price - eff };
    }
    const flatMatch = raw.match(/(\d+(?:,\d+)*(?:\.\d+)?)/);
    if (flatMatch) {
      const flat = parseFloat(flatMatch[1].replace(/,/g, ''));
      if (flat > 0 && flat < price) {
        const eff = Math.max(0, Math.round(price - flat));
        return { effective: eff, savings: price - eff };
      }
    }
    return null;
  }

  function updateEffectivePriceDisplay(p) {
    const box = $('detailEffectivePrice');
    if (!box) return;
    if (!p || !p.currentPrice || p.currentPrice <= 0) {
      box.textContent = '—';
      return;
    }
    const res = computeEffectivePrice(p.currentPrice, p.offerText);
    box.textContent = res
      ? `${formatMoney(res.effective)} (save ${formatMoney(res.savings)})`
      : formatMoney(p.currentPrice);
  }

  function getDealSignal(p) {
    const prices = (p.history || []).map((h) => h.p).filter((x) => x > 0);
    if (!p.currentPrice || p.currentPrice <= 0 || prices.length < 2) return null;
    const min = Math.min(...prices);
    const avg = prices.reduce((s, x) => s + x, 0) / prices.length;
    if (p.currentPrice <= min) return { cls: 'buy', text: '🔥 Best Price · Buy Now' };
    if (p.currentPrice <= min * 1.05) return { cls: 'near', text: '✓ Near Lowest · Good Deal' };
    if (p.currentPrice > avg * 1.05) return { cls: 'wait', text: '⏳ Above Average · Wait' };
    return { cls: 'near', text: '• Fair Price · Watch' };
  }

  function renderAddSheetTagChips() {
    const wrap = $('addSheetTagChips');
    if (!wrap) return;
    const tags = state.tags || [];
    if (!tags.length) {
      wrap.innerHTML = '<span class="muted-label">Auto-tagged from product link</span>';
      return;
    }
    wrap.innerHTML = tags
      .map((t) => {
        const active = addSheetSelectedTags.includes(t);
        return `<button type="button" class="chip ${active ? 'active' : ''}" data-add-tag="${escapeHtml(t)}">${escapeHtml(t)}${active ? ' ✓' : ''}</button>`;
      })
      .join('');
    wrap.querySelectorAll('.chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.dataset.addTag;
        if (addSheetSelectedTags.includes(t)) {
          addSheetSelectedTags = addSheetSelectedTags.filter((x) => x !== t);
        } else {
          addSheetSelectedTags.push(t);
        }
        renderAddSheetTagChips();
      });
    });
  }

  // Sheets
  function openAddSheet(productToEdit = null) {
    $('addProductForm').reset();
    $('editProductId').value = '';
    $('detectedStoreBadge').classList.add('hidden');
    addSheetSelectedTags = productToEdit && Array.isArray(productToEdit.tags) ? [...productToEdit.tags] : [];
    renderAddSheetTagChips();

    if (productToEdit) {
      $('addSheetTitle').textContent = 'Edit Tracker';
      $('submitProductBtn').textContent = 'Save Changes';
      $('editProductId').value = productToEdit.id;
      $('productUrl').value = productToEdit.url;
      setSelectedDays(productToEdit.intervalDays || 1);
      updateDetectedStore(productToEdit.url);
    } else {
      $('addSheetTitle').textContent = 'Track a Product';
      $('submitProductBtn').textContent = 'Start Tracking';
      setSelectedDays(state.settings.defaultFreq || 1);
    }

    addSheet.classList.remove('hidden');
  }

  function setSelectedDays(days) {
    const valid = [1, 3, 7];
    selectedDays = valid.includes(Number(days)) ? Number(days) : 1;
    document.querySelectorAll('.freq-option').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.days) === selectedDays);
    });
  }

  function updateDetectedStore(url) {
    if (!url || !url.startsWith('http')) {
      $('detectedStoreBadge').classList.add('hidden');
      return;
    }
    const store = detectStore(url);
    $('detectedStoreName').textContent = `${store} detected`;
    $('detectedStoreBadge').classList.remove('hidden');
  }

  let pendingConfirmAction = null;

  function openConfirmDelete(id) {
    const p = state.products.find((item) => item.id === id);
    if (!p) return;
    pendingDeleteId = id;
    pendingConfirmAction = null;
    $('confirmTitle').textContent = 'Remove Product?';
    $('confirmDeleteBtn').textContent = 'Remove';
    $('confirmDesc').textContent = `Remove "${p.title}" from your watchlist?`;
    confirmSheet.classList.remove('hidden');
  }

  function openConfirmAction(title, desc, btnLabel, onConfirm) {
    pendingDeleteId = null;
    pendingConfirmAction = onConfirm;
    $('confirmTitle').textContent = title;
    $('confirmDesc').textContent = desc;
    $('confirmDeleteBtn').textContent = btnLabel;
    confirmSheet.classList.remove('hidden');
  }

  function isLikelyDifferentProduct(baseTitle, candidateTitle) {
    if (!baseTitle || !candidateTitle) return false;
    const stop = new Set(['the', 'and', 'for', 'with', 'from', 'online', 'buy', 'best', 'price', 'india', 'amazon', 'flipkart', 'myntra', 'meesho', 'store', 'shop', 'new', 'latest', 'tracked', 'product']);
    const tokenize = (s) =>
      String(s)
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !stop.has(w));
    const a = tokenize(baseTitle);
    const b = new Set(tokenize(candidateTitle));
    if (a.length < 2 || b.size < 2) return false;
    const matches = a.filter((w) => b.has(w));
    return matches.length === 0;
  }

  let activeChartRange = '1M';
  let tagTargetProductId = null;

  let shownChart = '';
  function renderDetailChartForRange(p, range) {
    activeChartRange = range || '1M';
    const now = Date.now();
    const rangesMs = { '1D': 86400000, '1W': 7 * 86400000, '1M': 30 * 86400000, '1Y': 365 * 86400000 };
    const cutoff = now - (rangesMs[activeChartRange] || rangesMs['1M']);
    let pts = (p.history || []).filter((h) => h.t >= cutoff);
    if (pts.length < 2 && p.history && p.history.length >= 2) {
      pts = p.history;
    }
    const prices = pts.map((h) => h.p).filter((x) => x > 0);
    $('detailChartStats').textContent = prices.length
      ? `Low: ${formatMoney(Math.min(...prices))} • High: ${formatMoney(Math.max(...prices))}`
      : 'Waiting for price data';
    const chart = buildDetailChartSVG(pts);
    if (chart !== shownChart) $('detailChartWrap').innerHTML = chart; // unchanged: do not draw the line again
    shownChart = chart;
    document.querySelectorAll('#chartRangeTabs .range-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.range === activeChartRange);
    });
  }

  function renderWatchLog(p) {
    const el = $('detailWatchLog');
    if (!el) return;
    const logs = p.watchLog || [];
    if (!logs.length) {
      el.innerHTML = `
        <div class="watch-log-row">
          <div class="watch-log-left"><span class="watch-log-dot"></span><span>Added from ${escapeHtml(p.store)}</span></div>
          <span class="watch-log-right">${formatRelativeTime(p.lastCheckedAt)}</span>
        </div>`;
      return;
    }
    el.innerHTML = logs
      .slice(0, 6)
      .map((item) => {
        let label = 'Checked';
        let dotClass = '';
        let right = formatRelativeTime(item.ts);
        if (item.type === 'unchanged') {
          label = `No change · ${item.count || 1} check${(item.count || 1) > 1 ? 's' : ''}`;
        } else if (item.type === 'drop') {
          label = `Dropped ${item.pct || 0}%`;
          dotClass = 'drop';
          right = formatMoney(item.price);
        } else if (item.type === 'up') {
          label = `Increased ${item.pct || 0}%`;
          right = formatMoney(item.price);
        } else if (item.type === 'first') {
          label = 'First price recorded';
          right = formatMoney(item.price);
        }
        return `
          <div class="watch-log-row">
            <div class="watch-log-left"><span class="watch-log-dot ${dotClass}"></span><span>${escapeHtml(label)}</span></div>
            <span class="watch-log-right">${right}</span>
          </div>`;
      })
      .join('');
  }

  function openDetailSheet(id) {
    const p = state.products.find((item) => item.id === id);
    if (!p) return;
    selectedProductId = id;

    const uniqueStores = Array.isArray(p.links) && p.links.length > 1
      ? [...new Set(p.links.map((l) => l.store).filter(Boolean))]
      : [p.store];
    const storePillEl = $('detailStorePill');
    if (uniqueStores.length > 1) {
      storePillEl.className = 'detail-store-pills';
      storePillEl.innerHTML = uniqueStores
        .map((s) => `<span class="store-tag" data-store="${escapeHtml(s)}">${escapeHtml(s)}</span>`)
        .join('');
    } else {
      storePillEl.className = 'detail-store-pill';
      storePillEl.textContent = p.store;
    }
    $('detailTitle').textContent = p.title;
    $('detailUrlLink').href = p.url;
    $('detailUrlLink').textContent = uniqueStores.length > 1
      ? `Open best price on ${p.store} ↗`
      : `Open on ${p.store} ↗`;
    Motion.roll($('detailCurrentPrice'), p.currentPrice > 0 ? formatMoney(p.currentPrice) : 'Pending', p.id);

    const hasPrice = p.currentPrice > 0 && p.originalPrice > 0;
    const diff = hasPrice ? p.currentPrice - p.originalPrice : 0;
    const pct = hasPrice ? Math.round((Math.abs(diff) / p.originalPrice) * 1000) / 10 : 0;
    const badge = $('detailDeltaBadge');
    badge.className = `delta-badge ${diff < 0 ? 'down' : diff > 0 ? 'up' : 'flat'}`;
    badge.textContent = !hasPrice ? 'Pending' : diff < 0 ? `↓ ${pct}%` : diff > 0 ? `↑ ${pct}%` : 'Flat';

    const baseCompare = $('detailBaseCompare');
    if (baseCompare) {
      baseCompare.textContent = hasPrice && diff !== 0
        ? `from ${formatMoney(p.originalPrice)} · ${diff < 0 ? 'down' : 'up'} ${formatMoney(Math.abs(diff))}`
        : `Schedule: ${formatScheduleLabel(p)}`;
    }

    renderDetailChartForRange(p, activeChartRange);

    const allPrices = (p.history || []).map((h) => h.p).filter((x) => x > 0);
    if (p.currentPrice > 0 && !allPrices.length) allPrices.push(p.currentPrice);
    $('detailLowest').textContent = allPrices.length ? formatMoney(Math.min(...allPrices)) : '—';
    $('detailHighest').textContent = allPrices.length ? formatMoney(Math.max(...allPrices)) : '—';
    Motion.roll($('detailChecksCount'), p.checkCount || Math.max(1, (p.history || []).length), p.id);
    $('detailNextCheck').textContent = p.paused ? 'Paused' : formatCountdown(p.nextCheckAt);
    $('detailNoteInput').value = p.note || '';
    $('detailOfferInput').value = p.offerText || '';
    updateEffectivePriceDisplay(p);

    const titleEditRow = $('detailTitleEditRow');
    if (titleEditRow) titleEditRow.classList.add('hidden');
    const targetInput = $('detailTargetPriceInput');
    if (targetInput) targetInput.value = p.targetPrice > 0 ? String(p.targetPrice) : '';
    updateTargetProgress(p);

    const signalEl = $('detailDealSignal');
    if (signalEl) {
      const sig = getDealSignal(p);
      if (sig) {
        signalEl.className = `deal-signal-pill ${sig.cls}`;
        signalEl.textContent = sig.text;
        signalEl.classList.remove('hidden');
      } else {
        signalEl.classList.add('hidden');
      }
    }
    renderWatchLog(p);
    renderDetailStoreLinks(p);

    detailSheet.classList.remove('hidden');
  }

  async function fetchStoreLinkQuick(url) {
    const liveEndpoint =
      location.protocol === 'https:'
        ? '/api/price'
        : 'https://price-tracker-chi-two.vercel.app/api/price';
    let nativeData = null;
    if (window.AndroidBridge && typeof window.AndroidBridge.fetchPrice === 'function') {
      nativeData = await fetchPriceNative(url);
    }
    let apiData = null;
    if (!nativeData || !nativeData.price) {
      try {
        const res = await fetch(`${liveEndpoint}?url=${encodeURIComponent(url)}`);
        if (res.ok) apiData = await res.json();
      } catch {}
    }
    return {
      price: nativeData?.price || apiData?.price || 0,
      title: nativeData?.title || apiData?.title || '',
      outOfStock: Boolean(nativeData?.outOfStock || apiData?.outOfStock)
    };
  }

  function removeStoreLink(p, linkId) {
    if (!p || !Array.isArray(p.links) || p.links.length <= 1) return;
    p.links = p.links.filter((l) => l.id !== linkId);
    if (p.links.length === 1) {
      const only = p.links[0];
      p.url = only.url;
      p.store = only.store;
      p.outOfStock = Boolean(only.outOfStock);
      if (only.price > 0) p.currentPrice = only.price;
      delete p.links;
    } else {
      // Update product to best-priced remaining link
      const best = p.links.filter((l) => l.price > 0 && !l.outOfStock).sort((a, b) => a.price - b.price)[0];
      if (best) {
        p.currentPrice = best.price;
        p.url = best.url;
        p.store = best.store;
      }
    }
    saveState();
    renderWatchlist();
    openDetailSheet(p.id);
    showToast('Store link removed');
  }

  function renderDetailStoreLinks(p) {
    const listEl = $('detailStoreLinksList');
    const hintEl = $('detailCompareHint');
    if (!listEl) return;
    const links = Array.isArray(p.links) && p.links.length
      ? p.links
      : [{ id: 'l_0', store: p.store, url: p.url, price: p.currentPrice || 0, outOfStock: Boolean(p.outOfStock) }];

    const validPrices = links.filter((l) => l.price > 0 && !l.outOfStock).map((l) => l.price);
    const minPrice = validPrices.length ? Math.min(...validPrices) : 0;

    if (hintEl) {
      hintEl.textContent = links.length > 1 ? `${links.length} stores tracked` : 'Add another store link';
    }

    listEl.innerHTML = links
      .map((l) => {
        const isBest = links.length > 1 && minPrice > 0 && l.price === minPrice && !l.outOfStock;
        return `
          <div class="store-link-row">
            <div class="store-link-info">
              <span class="store-tag" data-store="${escapeHtml(l.store)}">${escapeHtml(l.store)}</span>
              <span class="store-link-price">${l.outOfStock ? 'Out of Stock' : l.price > 0 ? formatMoney(l.price) : 'Pending'}</span>
              ${isBest ? '<span class="best-store-pill">Best Price</span>' : ''}
            </div>
            <div class="store-link-actions">
              <a href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer" class="icon-btn-sm" title="Open link" aria-label="Open link">↗</a>
              ${links.length > 1 ? `<button type="button" class="icon-btn-sm" data-remove-link="${escapeHtml(l.id)}" title="Remove link" aria-label="Remove link">✕</button>` : ''}
            </div>
          </div>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-remove-link]').forEach((btn) => {
      btn.addEventListener('click', () => removeStoreLink(p, btn.dataset.removeLink));
    });
  }

  function updateTargetProgress(p) {
    const wrap = $('detailTargetWrap');
    const fill = $('detailTargetBarFill');
    const status = $('detailTargetStatus');
    if (!wrap || !fill || !status) return;
    if (!p || !p.targetPrice || p.targetPrice <= 0 || !p.currentPrice || p.currentPrice <= 0) {
      wrap.classList.add('hidden');
      return;
    }
    wrap.classList.remove('hidden');
    if (p.currentPrice <= p.targetPrice) {
      fill.style.width = '100%';
      fill.classList.add('hit');
      status.textContent = `🎯 Target reached! (${formatMoney(p.targetPrice)})`;
    } else {
      const start = Math.max(p.originalPrice || p.currentPrice, p.currentPrice);
      const totalDist = Math.max(1, start - p.targetPrice);
      const covered = Math.max(0, start - p.currentPrice);
      const pct = Math.min(95, Math.max(8, Math.round((covered / totalDist) * 100)));
      fill.style.width = `${pct}%`;
      fill.classList.remove('hit');
      status.textContent = `${formatMoney(p.currentPrice - p.targetPrice)} away from target`;
    }
  }

  function updateBulkBar() {
    const bar = $('bulkActionBar');
    const countEl = $('bulkCountLabel');
    const btn = $('bulkSelectBtn');
    if (btn) btn.textContent = bulkSelectMode ? 'Done' : 'Select';
    if (!bar || !countEl) return;
    if (!bulkSelectMode) {
      bar.classList.add('hidden');
      return;
    }
    bar.classList.remove('hidden');
    Motion.roll(countEl, `${bulkSelectedIds.size} selected`);
  }

  let editingTagName = null;

  function openEditTagSheet(tagName) {
    if (!tagName) return;
    editingTagName = tagName;
    const input = $('editTagInput');
    if (input) {
      input.value = tagName;
      setTimeout(() => {
        input.focus();
        input.select();
      }, 180);
    }
    $('editTagSheetBackdrop')?.classList.remove('hidden');
  }

  function renameCustomTag(oldName, rawNewName) {
    const nextName = String(rawNewName || '').trim().slice(0, 28);
    if (!nextName) {
      showToast('Enter a valid tag name');
      return false;
    }
    if (nextName === oldName) return true;
    const duplicate = (state.tags || []).some(
      (t) => t !== oldName && t.toLowerCase() === nextName.toLowerCase()
    );
    if (duplicate) {
      showToast(`Tag "${nextName}" already exists`);
      return false;
    }
    state.tags = (state.tags || []).map((t) => (t === oldName ? nextName : t));
    state.products.forEach((item) => {
      if (Array.isArray(item.tags) && item.tags.includes(oldName)) {
        item.tags = [...new Set(item.tags.map((t) => (t === oldName ? nextName : t)))];
      }
    });
    if (activeFilter === `tag:${oldName}`) {
      activeFilter = `tag:${nextName}`;
    }
    saveState(true);
    renderFilterStrip();
    renderWatchlist();
    if (!$('tagSheetBackdrop')?.classList.contains('hidden')) {
      openTagSheet(tagTargetProductId);
    }
    showToast(`Renamed tag to "${nextName}"`);
    return true;
  }

  function deleteCustomTag(tagName) {
    if (!tagName) return;
    state.tags = (state.tags || []).filter((t) => t !== tagName);
    state.products.forEach((item) => {
      if (Array.isArray(item.tags)) {
        item.tags = item.tags.filter((t) => t !== tagName);
      }
    });
    if (activeFilter === `tag:${tagName}`) {
      activeFilter = 'all';
    }
    saveState(true);
    renderFilterStrip();
    renderWatchlist();
    if (!$('tagSheetBackdrop')?.classList.contains('hidden')) {
      openTagSheet(tagTargetProductId);
    }
    showToast(`Deleted tag "${tagName}"`);
  }

  function openTagSheet(productId = null) {
    tagTargetProductId = productId;
    const isBulk = productId === '__BULK__';
    const p = !isBulk && productId ? state.products.find((x) => x.id === productId) : null;
    $('tagSheetTitle').textContent = isBulk ? `Tag ${bulkSelectedIds.size} Products` : p ? 'Assign Tags' : 'Manage Tags';
    const listEl = $('tagManagerList');
    const tags = state.tags || [];
    if (!tags.length) {
      listEl.innerHTML = '<span class="muted-label">No tags yet. Add one above!</span>';
    } else {
      listEl.innerHTML = tags
        .map((t) => {
          const isAssigned = p ? Array.isArray(p.tags) && p.tags.includes(t) : false;
          return `<button type="button" class="chip ${isAssigned ? 'active' : ''}" data-tag-name="${escapeHtml(t)}">${escapeHtml(t)}${p ? (isAssigned ? ' ✓' : '') : isBulk ? ' +' : ' ✎'}</button>`;
        })
        .join('');
      listEl.querySelectorAll('.chip').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tName = btn.dataset.tagName;
          if (isBulk) {
            state.products.forEach((item) => {
              if (bulkSelectedIds.has(item.id)) {
                if (!Array.isArray(item.tags)) item.tags = [];
                if (!item.tags.includes(tName)) item.tags.push(tName);
              }
            });
            saveState(true);
            renderWatchlist();
            showToast(`Added "${tName}" to ${bulkSelectedIds.size} items`);
            $('tagSheetBackdrop').classList.add('hidden');
          } else if (p) {
            if (!Array.isArray(p.tags)) p.tags = [];
            if (p.tags.includes(tName)) p.tags = p.tags.filter((x) => x !== tName);
            else p.tags.push(tName);
            saveState(true);
            openTagSheet(p.id);
            renderWatchlist();
          } else {
            openEditTagSheet(tName);
          }
        });
      });
    }
    $('tagSheetBackdrop').classList.remove('hidden');
  }

  // Theme & Dynamic Phone Colors
  let dynamicPalette = null;
  let nativeSystemDark = null;
  const systemDarkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function resolveEffectiveTheme(mode) {
    if (mode === 'system') {
      if (window.AndroidBridge && typeof window.AndroidBridge.isSystemDark === 'function') {
        try {
          return window.AndroidBridge.isSystemDark() ? 'dark' : 'light';
        } catch {}
      }
      if (nativeSystemDark !== null) {
        return nativeSystemDark ? 'dark' : 'light';
      }
      return systemDarkQuery && !systemDarkQuery.matches ? 'light' : 'dark';
    }
    return mode === 'amoled' ? 'amoled' : mode === 'light' ? 'light' : 'dark';
  }

  window.setSystemTheme = (isDark) => {
    nativeSystemDark = Boolean(isDark);
    if (state.settings.theme === 'system') {
      applyTheme('system');
    }
  };

  function applyTheme(mode) {
    const effective = resolveEffectiveTheme(mode);
    const isDarkLike = effective === 'dark' || effective === 'amoled';
    document.documentElement.setAttribute('data-theme', effective);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (window.AndroidBridge && typeof window.AndroidBridge.setThemeMode === 'function') {
      window.AndroidBridge.setThemeMode(isDarkLike, effective === 'amoled');
    } else if (window.AndroidBridge && typeof window.AndroidBridge.setTheme === 'function') {
      window.AndroidBridge.setTheme(isDarkLike);
    }
    Accent.apply(); // wallpaper colours, the chosen accent, or the app's own
  }

  if (systemDarkQuery && systemDarkQuery.addEventListener) {
    systemDarkQuery.addEventListener('change', () => {
      if (state.settings.theme === 'system') applyTheme('system');
    });
  }

  function renderProfileUI() {
    if (activeProfile && activeProfile.phone) {
      $('profileNameDisplay').textContent = activeProfile.name || 'Signed In';
      $('profilePhoneDisplay').textContent = activeProfile.phone;
      $('openProfileBtn').textContent = 'Edit';
      $('logoutProfileBtn').classList.remove('hidden');
    } else {
      $('profileNameDisplay').textContent = 'Guest Profile';
      $('profilePhoneDisplay').textContent = 'Sign in with your mobile number (no OTP)';
      $('openProfileBtn').textContent = 'Sign In';
      $('logoutProfileBtn').classList.add('hidden');
    }
  }

  window.applyDynamicColors = (palette) => {
    if (!palette || typeof palette !== 'object') return;
    dynamicPalette = palette;
    Accent.setWallpaper(palette);
  };

  window.handleNotificationAction = (action, productId) => {
    if (action === 'mute' && productId) {
      const prod = state.products.find((p) => p.id === productId);
      if (prod) {
        prod.muted = true;
        saveState();
        renderWatchlist();
        showToast(`Muted notifications for ${prod.title}`);
      }
      return;
    }
    if (action === 'view' && productId && state.products.some((p) => p.id === productId)) {
      switchTab('watchlist');
      openDetailSheet(productId);
    }
  };

  function syncM3Select(dropdownId, value) {
    const wrap = $(dropdownId);
    if (!wrap) return;
    const strVal = String(value);
    const labelEl = wrap.querySelector('.m3-select-label');
    wrap.querySelectorAll('.m3-menu-item').forEach((item) => {
      const match = item.dataset.value === strVal;
      item.classList.toggle('active', match);
      if (match && labelEl) labelEl.textContent = item.textContent;
    });
  }

  function initSettings() {
    Accent.init({
      brand: ['Iris', '#5E3FBE'],
      replaces: 'Violet',
      // the browser's bar takes the page's background colour
      onChange: () => {
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.content = getComputedStyle(document.documentElement).getPropertyValue('--bg-app').trim() || '#0E0E14';
      },
    });
    applyTheme(state.settings.theme);
    renderProfileUI();
    syncM3Select('themeDropdown', state.settings.theme || 'system');
    syncM3Select('currencyDropdown', state.settings.currency || '₹');
    syncM3Select('defaultFreqDropdown', state.settings.defaultFreq || 1);
    if ($('ruleDropToggle')) $('ruleDropToggle').checked = state.settings.notifyDrop !== false;
    if ($('ruleIncreaseToggle')) $('ruleIncreaseToggle').checked = !!state.settings.notifyIncrease;
    if ($('ruleSignificantToggle')) $('ruleSignificantToggle').checked = !!state.settings.notifySignificant;
    const mode = state.settings.viewMode || 'list';
    document.querySelectorAll('#viewSwitcher .view-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.view === mode);
    });
  }

  // Event Listeners
  function bindEvents() {
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Drag / scrub across the bottom navigation bar to switch tabs live
    const tabsOrder = ['watchlist', 'alerts', 'settings'];
    const bottomNav = document.querySelector('.bottom-nav');
    let isDraggingNav = false;

    function pickNavTabByX(clientX) {
      const rect = bottomNav.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(0.999, (clientX - rect.left) / rect.width));
      const targetTab = tabsOrder[Math.floor(ratio * tabsOrder.length)];
      if (targetTab && targetTab !== activeTab) {
        switchTab(targetTab);
      }
    }

    bottomNav.addEventListener('pointerdown', (e) => {
      isDraggingNav = true;
      bottomNav.setPointerCapture(e.pointerId);
      pickNavTabByX(e.clientX);
    });

    bottomNav.addEventListener('pointermove', (e) => {
      if (!isDraggingNav) return;
      pickNavTabByX(e.clientX);
    });

    const endNavDrag = () => { isDraggingNav = false; };
    bottomNav.addEventListener('pointerup', endNavDrag);
    bottomNav.addEventListener('pointercancel', endNavDrag);

    // Live Finger-Following Horizontal Swipe between Watchlist <-> Alerts <-> Settings
    const mainEl = $('appMain');
    const trackEl = $('pagesTrack');
    let touchStartX = 0;
    let touchStartY = 0;
    let isHorizSwiping = false;
    let ignoreSwipe = false;

    mainEl.addEventListener('touchstart', (e) => {
      if (e.target.closest('.filter-strip')) {
        ignoreSwipe = true;
        return;
      }
      ignoreSwipe = false;
      isHorizSwiping = false;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    }, { passive: true });

    mainEl.addEventListener('touchmove', (e) => {
      if (ignoreSwipe || !trackEl) return;
      const dx = e.touches[0].clientX - touchStartX;
      const dy = e.touches[0].clientY - touchStartY;
      if (!isHorizSwiping) {
        if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          isHorizSwiping = true;
          trackEl.classList.add('dragging');
        } else if (Math.abs(dy) > 14) {
          ignoreSwipe = true;
          return;
        }
      }
      if (isHorizSwiping) {
        const idx = TABS_ORDER.indexOf(activeTab);
        const pageW = mainEl.clientWidth || 1;
        let clampedDx = dx;
        if ((idx === 0 && dx > 0) || (idx === TABS_ORDER.length - 1 && dx < 0)) {
          clampedDx = dx * 0.25;
        }
        const offsetPx = -(idx * pageW) + clampedDx;
        trackEl.style.transform = `translate3d(${offsetPx}px, 0, 0)`;
      }
    }, { passive: true });

    mainEl.addEventListener('touchend', (e) => {
      if (ignoreSwipe || !isHorizSwiping) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const idx = TABS_ORDER.indexOf(activeTab);
      const threshold = Math.min(68, (mainEl.clientWidth || 360) * 0.18);
      if (dx < -threshold && idx < TABS_ORDER.length - 1) {
        switchTab(TABS_ORDER[idx + 1]);
      } else if (dx > threshold && idx > 0) {
        switchTab(TABS_ORDER[idx - 1]);
      } else {
        switchTab(TABS_ORDER[idx]);
      }
      isHorizSwiping = false;
    }, { passive: true });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data?.type === 'NOTIF_ACTION') {
          window.handleNotificationAction(event.data.action, event.data.productId);
        }
      });
    }

    $('openAddSheetBtn').addEventListener('click', () => openAddSheet());
    if ($('quickPasteTrigger')) {
      $('quickPasteTrigger').addEventListener('click', () => openAddSheet());
    }
    $('closeAddSheetBtn').addEventListener('click', () => addSheet.classList.add('hidden'));
    $('closeDetailSheetBtn').addEventListener('click', () => detailSheet.classList.add('hidden'));
    $('confirmCancelBtn').addEventListener('click', () => {
      pendingDeleteId = null;
      pendingConfirmAction = null;
      confirmSheet.classList.add('hidden');
    });
    $('confirmDeleteBtn').addEventListener('click', () => {
      if (typeof pendingConfirmAction === 'function') {
        const fn = pendingConfirmAction;
        pendingConfirmAction = null;
        confirmSheet.classList.add('hidden');
        fn();
        return;
      }
      if (pendingDeleteId) {
        const idx = state.products.findIndex((x) => x.id === pendingDeleteId);
        const removed = idx >= 0 ? state.products[idx] : null;
        if (removed) {
          state.products.splice(idx, 1);
          saveState();
          renderWatchlist();
          showUndoToast('Product removed', () => {
            state.products.splice(Math.min(idx, state.products.length), 0, removed);
            saveState();
            renderWatchlist();
            showToast('Product restored');
          });
        }
      }
      pendingDeleteId = null;
      confirmSheet.classList.add('hidden');
    });

    const actionsSheet = $('actionsSheetBackdrop');
    const tagSheet = $('tagSheetBackdrop');
    const editTagSheet = $('editTagSheetBackdrop');
    const summarySheet = $('summarySheetBackdrop');

    [addSheet, detailSheet, confirmSheet, actionsSheet, tagSheet, editTagSheet, summarySheet].forEach((backdrop) => {
      if (!backdrop) return;
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.add('hidden');
      });
    });

    $('closeActionsSheetBtn').addEventListener('click', () => actionsSheet.classList.add('hidden'));
    $('closeTagSheetBtn').addEventListener('click', () => tagSheet.classList.add('hidden'));
    $('closeEditTagSheetBtn')?.addEventListener('click', () => editTagSheet?.classList.add('hidden'));
    $('editTagForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!editingTagName) return;
      if (renameCustomTag(editingTagName, $('editTagInput')?.value)) {
        editingTagName = null;
        editTagSheet?.classList.add('hidden');
      }
    });
    $('deleteTagBtn')?.addEventListener('click', () => {
      if (!editingTagName) return;
      deleteCustomTag(editingTagName);
      editingTagName = null;
      editTagSheet?.classList.add('hidden');
    });
    if ($('closeSummarySheetBtn')) {
      $('closeSummarySheetBtn').addEventListener('click', () => summarySheet.classList.add('hidden'));
    }

    const summaryTrigger = $('summaryCardTrigger');
    const openSummarySheet = () => {
      if (!summarySheet) return;
      const totalValue = state.products.reduce((s, p) => s + (p.currentPrice > 0 ? p.currentPrice : 0), 0);
      const totalSavings = state.products.reduce((s, p) => {
        if (p.originalPrice > 0 && p.currentPrice > 0 && p.currentPrice < p.originalPrice) {
          return s + (p.originalPrice - p.currentPrice);
        }
        return s;
      }, 0);
      const activeCount = state.products.filter((p) => !p.paused).length;
      const droppedCount = state.products.filter((p) => p.originalPrice > 0 && p.currentPrice > 0 && p.currentPrice < p.originalPrice).length;
      const pausedCount = state.products.filter((p) => p.paused).length;
      $('sumTotalValue').textContent = formatMoney(totalValue);
      $('sumTotalSavings').textContent = formatMoney(totalSavings);
      $('sumActiveCount').textContent = String(activeCount);
      $('sumDroppedCount').textContent = String(droppedCount);
      $('sumPausedCount').textContent = String(pausedCount);
      summarySheet.classList.remove('hidden');
    };
    if (summaryTrigger) {
      summaryTrigger.addEventListener('click', openSummarySheet);
      summaryTrigger.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openSummarySheet();
        }
      });
    }

    if ($('searchInput')) {
      $('searchInput').addEventListener('input', (e) => {
        searchQuery = e.target.value;
        renderWatchlist();
      });
    }

    wireM3Dropdown('sortDropdown', (val) => {
      activeSort = val || 'newest';
      renderWatchlist();
    });

    if ($('detailOfferInput')) {
      $('detailOfferInput').addEventListener('input', (e) => {
        const p = state.products.find((x) => x.id === selectedProductId);
        if (!p) return;
        p.offerText = e.target.value;
        saveState(true);
        updateEffectivePriceDisplay(p);
      });
    }

    if ($('addStoreLinkInput')) {
      $('addStoreLinkInput').addEventListener('input', (e) => {
        const cleaned = cleanProductUrl(e.target.value);
        if (cleaned !== e.target.value && cleaned.startsWith('http')) {
          e.target.value = cleaned;
        }
      });
    }

    if ($('addStoreLinkForm')) {
      $('addStoreLinkForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const p = state.products.find((x) => x.id === selectedProductId);
        if (!p) return;
        const rawUrl = cleanProductUrl($('addStoreLinkInput').value);
        if (!rawUrl.startsWith('http')) {
          showToast('Please paste a valid store link');
          return;
        }
        const dup = findDuplicateProduct(rawUrl);
        if (dup) {
          showToast(dup.id === p.id ? 'Store link already added' : 'Already tracking this link on another card');
          return;
        }

        let picked = null;
        if (window.AndroidBridge && typeof window.AndroidBridge.openPricePicker === 'function') {
          picked = await openPricePickerNative(rawUrl);
          if (picked && picked.cancelled) return;
        }

        const finalUrl = (picked && picked.url) ? picked.url : rawUrl;
        const store = detectStore(finalUrl);
        let price = (picked && typeof picked.price === 'number' && picked.price > 0) ? picked.price : 0;
        let candidateTitle = (picked && picked.title) ? picked.title.replace(/^Amazon\.in:\s*/i, '').slice(0, 90) : '';
        let outOfStock = false;

        if (!price || !candidateTitle) {
          const quick = await fetchStoreLinkQuick(finalUrl);
          if (!price) price = quick.price || 0;
          if (!candidateTitle && quick.title) candidateTitle = quick.title.replace(/^Amazon\.in:\s*/i, '').slice(0, 90);
          outOfStock = Boolean(quick.outOfStock);
        }
        if (!candidateTitle) candidateTitle = guessTitleFromUrl(finalUrl) || '';

        const commitLink = () => {
          if (!Array.isArray(p.links) || !p.links.length) {
            p.links = [
              {
                id: 'l_0',
                store: p.store,
                url: p.url,
                price: p.currentPrice || 0,
                outOfStock: Boolean(p.outOfStock),
                lastCheckedAt: p.lastCheckedAt || Date.now()
              }
            ];
          }
          p.links.push({
            id: 'l_' + Date.now(),
            store,
            url: finalUrl,
            price,
            outOfStock,
            lastCheckedAt: Date.now()
          });

          $('addStoreLinkInput').value = '';
          saveState();
          renderWatchlist();
          renderDetailStoreLinks(p);
          showToast(`${store} link added for comparison`);
        };

        if (isLikelyDifferentProduct(p.title, candidateTitle)) {
          openConfirmAction(
            'Different Product?',
            `This link looks like a different product ("${candidateTitle}"). Add it to "${p.title}" anyway?`,
            'Add Anyway',
            commitLink
          );
          return;
        }

        commitLink();
      });
    }

    if ($('detailTargetPriceInput')) {
      $('detailTargetPriceInput').addEventListener('input', (e) => {
        const p = state.products.find((x) => x.id === selectedProductId);
        if (!p) return;
        p.targetPrice = Math.max(0, Number(e.target.value) || 0);
        p.targetAlerted = false;
        saveState(true);
        updateTargetProgress(p);
        renderWatchlist();
      });
    }

    if ($('editDetailTitleBtn')) {
      $('editDetailTitleBtn').addEventListener('click', () => {
        const p = state.products.find((x) => x.id === selectedProductId);
        const row = $('detailTitleEditRow');
        const input = $('detailTitleInput');
        if (!p || !row || !input) return;
        row.classList.toggle('hidden');
        if (!row.classList.contains('hidden')) {
          input.value = p.title || '';
          input.focus();
          setTimeout(() => {
            input.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }, 350);
        }
      });

      // Keep input visible when virtual keyboard opens
      const dtInput = $('detailTitleInput');
      if (dtInput) {
        dtInput.addEventListener('focus', () => {
          setTimeout(() => {
            dtInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }, 350);
        });
      }
    }

    if ($('saveDetailTitleBtn')) {
      $('saveDetailTitleBtn').addEventListener('click', () => {
        const p = state.products.find((x) => x.id === selectedProductId);
        const row = $('detailTitleEditRow');
        const input = $('detailTitleInput');
        if (!p || !row || !input) return;
        const next = input.value.trim().slice(0, 90);
        if (next) {
          p.title = next;
          $('detailTitle').textContent = next;
          saveState();
          renderWatchlist();
          showToast('Title updated');
        }
        row.classList.add('hidden');
      });
    }

    if ($('bulkCancelBtn')) {
      $('bulkCancelBtn').addEventListener('click', () => {
        bulkSelectMode = false;
        bulkSelectedIds.clear();
        updateBulkBar();
        renderWatchlist();
      });
    }

    if ($('bulkRefreshBtn')) {
      $('bulkRefreshBtn').addEventListener('click', async () => {
        if (!bulkSelectedIds.size) return showToast('Select at least 1 product');
        const targets = state.products.filter((p) => bulkSelectedIds.has(p.id));
        showToast(`Refreshing ${targets.length} item(s)…`);
        for (const p of targets) await checkProductPrice(p, false);
        showToast('Bulk refresh complete');
      });
    }

    if ($('bulkPauseBtn')) {
      $('bulkPauseBtn').addEventListener('click', () => {
        if (!bulkSelectedIds.size) return showToast('Select at least 1 product');
        const targets = state.products.filter((p) => bulkSelectedIds.has(p.id));
        const allPaused = targets.every((p) => p.paused);
        targets.forEach((p) => { p.paused = !allPaused; });
        saveState();
        renderWatchlist();
        showToast(allPaused ? 'Resumed selected' : 'Paused selected');
      });
    }

    if ($('bulkTagBtn')) {
      $('bulkTagBtn').addEventListener('click', () => {
        if (!bulkSelectedIds.size) return showToast('Select at least 1 product');
        openTagSheet('__BULK__');
      });
    }

    if ($('bulkDeleteBtn')) {
      $('bulkDeleteBtn').addEventListener('click', () => {
        if (!bulkSelectedIds.size) return showToast('Select at least 1 product');
        const removed = [];
        state.products = state.products.filter((p, idx) => {
          if (bulkSelectedIds.has(p.id)) {
            removed.push({ item: p, idx });
            return false;
          }
          return true;
        });
        bulkSelectMode = false;
        bulkSelectedIds.clear();
        updateBulkBar();
        saveState();
        renderWatchlist();
        showUndoToast(`Removed ${removed.length} item(s)`, () => {
          removed.forEach(({ item, idx }) => {
            state.products.splice(Math.min(idx, state.products.length), 0, item);
          });
          saveState();
          renderWatchlist();
          showToast('Restored');
        });
      });
    }

    // Overscroll spring bounce (top + bottom rubber-band)
    const watchlistView = $('view-watchlist');
    if (watchlistView && productListEl) {
      let osTouchY = 0;
      let osActive = false;      // true while finger is in an overscroll zone
      let osDirection = 0;       // 1 = top overscroll, -1 = bottom overscroll

      watchlistView.addEventListener('touchstart', (e) => {
        if (e.touches.length !== 1) return;
        osTouchY = e.touches[0].clientY;
        osActive = false;
        osDirection = 0;
        productListEl.classList.add('os-bouncing');
      }, { passive: true });

      watchlistView.addEventListener('touchmove', (e) => {
        if (!e.touches.length) return;
        const dy = e.touches[0].clientY - osTouchY;
        const st = watchlistView.scrollTop;
        const atTop = st <= 0 && dy > 0;
        const atBottom = st + watchlistView.clientHeight >= watchlistView.scrollHeight && dy < 0;

        if (atTop || atBottom) {
          osActive = true;
          osDirection = atTop ? 1 : -1;
          // Damped rubber-band: diminishing returns beyond ~60px
          const raw = Math.abs(dy);
          const damped = Math.round(Math.pow(raw, 0.72) * 0.65) * osDirection;
          const clamped = Math.max(-60, Math.min(60, damped));
          productListEl.style.transform = `translate3d(0, ${clamped}px, 0)`;
        } else if (osActive) {
          // Finger scrolled back into content — snap back
          osActive = false;
          productListEl.classList.remove('os-bouncing');
          productListEl.style.transform = '';
        }
      }, { passive: true });

      const springBack = () => {
        osActive = false;
        osDirection = 0;
        productListEl.classList.remove('os-bouncing');
        productListEl.style.transform = '';
      };
      watchlistView.addEventListener('touchend', springBack, { passive: true });
      watchlistView.addEventListener('touchcancel', springBack, { passive: true });
    }

    $('productUrl').addEventListener('input', (e) => {
      const cleaned = cleanProductUrl(e.target.value);
      if (cleaned !== e.target.value && cleaned.startsWith('http')) {
        e.target.value = cleaned;
      }
      updateDetectedStore(cleaned);
    });

    document.querySelectorAll('.freq-option').forEach((btn) => {
      btn.addEventListener('click', () => {
        setSelectedDays(Number(btn.dataset.days));
      });
    });

    $('addProductForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const editId = $('editProductId').value;
      const url = cleanProductUrl($('productUrl').value);
      if (!url.startsWith('http')) {
        showToast('Please paste a valid product link');
        return;
      }
      const store = detectStore(url);
      const guessedTitle = guessTitleFromUrl(url) || `Tracked Product on ${store}`;
      const now = Date.now();
      const intervalMs = selectedDays * 86400000;

      if (editId) {
        const existing = state.products.find((p) => p.id === editId);
        if (existing) {
          existing.url = url;
          existing.store = store;
          existing.intervalDays = selectedDays;
          existing.nextCheckAt = now + intervalMs;
          existing.tags = [...addSheetSelectedTags];
          renderFilterStrip();
          showToast('Tracker updated');
        }
      } else {
        const duplicate = findDuplicateProduct(url);
        if (duplicate) {
          addSheet.classList.add('hidden');
          openDetailSheet(duplicate.id);
          showToast('Already tracking this product');
          return;
        }
        addSheet.classList.add('hidden');
        let picked = null;
        if (window.AndroidBridge && typeof window.AndroidBridge.openPricePicker === 'function') {
          picked = await openPricePickerNative(url);
          if (picked && picked.cancelled) return;
        }

        const finalUrl = (picked && picked.url) ? picked.url : url;
        const finalStore = detectStore(finalUrl);
        const finalTitle = (picked && picked.title)
          ? picked.title.replace(/^Amazon\.in:\s*/i, '').slice(0, 90)
          : guessedTitle;
        const finalPrice = (picked && typeof picked.price === 'number' && picked.price > 0) ? picked.price : 0;
        const finalImage = (picked && picked.image) ? picked.image : '';

        let finalTags = [...addSheetSelectedTags];
        if (!finalTags.length) {
          const detected = autoDetectTag(finalTitle, finalUrl);
          if (detected) finalTags = [detected];
        }
        if (finalTags.length) {
          if (!Array.isArray(state.tags)) state.tags = [];
          finalTags.forEach((t) => {
            if (!state.tags.includes(t)) state.tags.push(t);
          });
          renderFilterStrip();
        }

        const newProduct = {
          id: 'p_' + now,
          title: finalTitle,
          url: finalUrl,
          store: finalStore,
          image: finalImage,
          originalPrice: finalPrice,
          currentPrice: finalPrice,
          targetPrice: 0,
          intervalDays: selectedDays,
          checkCount: 1,
          lastCheckedAt: now,
          nextCheckAt: now + intervalMs,
          history: finalPrice > 0 ? [{ t: now, p: finalPrice }] : [],
          watchLog: finalPrice > 0 ? [{ type: 'first', price: finalPrice, ts: now }] : [],
          tags: finalTags,
          pinned: false,
          paused: false,
          note: ''
        };
        state.products.unshift(newProduct);
        showToast(`Tracking on ${finalStore} (${formatScheduleLabel(newProduct)})`);
        if ('Notification' in window && Notification.permission === 'default') {
          requestNotificationPermission();
        }
        saveState();
        renderWatchlist();
        if (finalPrice === 0) {
          checkProductPrice(newProduct, false);
        }
        return;
      }

      saveState();
      addSheet.classList.add('hidden');
      renderWatchlist();
    });

    $('filterStrip').querySelectorAll('.chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        $('filterStrip').querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        activeFilter = chip.dataset.filter;
        renderWatchlist();
      });
    });

    $('viewSwitcher').querySelectorAll('.view-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('viewSwitcher').querySelectorAll('.view-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.settings.viewMode = btn.dataset.view;
        saveState();
        renderWatchlist();
      });
    });

    // Detail sheet actions
    $('detailCheckNowBtn').addEventListener('click', () => {
      const p = state.products.find((x) => x.id === selectedProductId);
      if (!p) return;
      const btn = $('detailCheckNowBtn');
      btn.classList.add('is-busy');
      Promise.resolve(checkProductPrice(p, false)).finally(() => btn.classList.remove('is-busy'));
    });

    $('chartRangeTabs').querySelectorAll('.range-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const p = state.products.find((x) => x.id === selectedProductId);
        if (p) renderDetailChartForRange(p, tab.dataset.range);
      });
    });

    $('detailNoteInput').addEventListener('input', (e) => {
      const p = state.products.find((x) => x.id === selectedProductId);
      if (p) {
        p.note = e.target.value;
        saveState();
      }
    });

    $('detailActionsMenuBtn').addEventListener('click', () => {
      const p = state.products.find((x) => x.id === selectedProductId);
      if (!p) return;
      $('actPinLabel').textContent = p.pinned ? '📌 Unpin from Top' : '📌 Pin to Top';
      $('actPauseLabel').textContent = p.paused ? '▶ Resume Tracking' : '⏸ Pause Tracking';
      actionsSheet.classList.remove('hidden');
    });

    $('actCheckNow').addEventListener('click', () => {
      actionsSheet.classList.add('hidden');
      const p = state.products.find((x) => x.id === selectedProductId);
      if (p) checkProductPrice(p, false);
    });

    $('actOpenLink').addEventListener('click', () => {
      actionsSheet.classList.add('hidden');
      const p = state.products.find((x) => x.id === selectedProductId);
      if (p) window.open(p.url, '_blank', 'noopener');
    });

    $('actShare').addEventListener('click', async () => {
      actionsSheet.classList.add('hidden');
      const p = state.products.find((x) => x.id === selectedProductId);
      if (!p) return;
      const text = `${p.title} — ${p.currentPrice > 0 ? formatMoney(p.currentPrice) : ''}\n${p.url}`;
      if (navigator.share) {
        try { await navigator.share({ title: p.title, text, url: p.url }); } catch {}
      } else if (navigator.clipboard) {
        try { await navigator.clipboard.writeText(text); showToast('Link copied to share'); } catch {}
      }
    });

    $('actEdit').addEventListener('click', () => {
      actionsSheet.classList.add('hidden');
      const p = state.products.find((x) => x.id === selectedProductId);
      if (p) {
        detailSheet.classList.add('hidden');
        openAddSheet(p);
      }
    });

    $('actTags').addEventListener('click', () => {
      actionsSheet.classList.add('hidden');
      if (selectedProductId) openTagSheet(selectedProductId);
    });

    $('actPin').addEventListener('click', () => {
      actionsSheet.classList.add('hidden');
      const p = state.products.find((x) => x.id === selectedProductId);
      if (p) {
        p.pinned = !p.pinned;
        saveState();
        renderWatchlist();
        showToast(p.pinned ? 'Pinned to top' : 'Unpinned');
      }
    });

    $('actPause').addEventListener('click', () => {
      actionsSheet.classList.add('hidden');
      const p = state.products.find((x) => x.id === selectedProductId);
      if (p) {
        p.paused = !p.paused;
        saveState();
        renderWatchlist();
        openDetailSheet(p.id);
        showToast(p.paused ? 'Tracking paused' : 'Tracking resumed');
      }
    });

    $('actDelete').addEventListener('click', () => {
      actionsSheet.classList.add('hidden');
      const idx = state.products.findIndex((x) => x.id === selectedProductId);
      const removed = idx >= 0 ? state.products[idx] : null;
      if (removed) {
        state.products.splice(idx, 1);
        saveState();
        detailSheet.classList.add('hidden');
        renderWatchlist();
        showUndoToast('Tracker removed', () => {
          state.products.splice(Math.min(idx, state.products.length), 0, removed);
          saveState();
          renderWatchlist();
          showToast('Tracker restored');
        });
      }
    });

    $('newTagForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = $('newTagInput').value.trim();
      if (!name) return;
      if (!Array.isArray(state.tags)) state.tags = [];
      if (!state.tags.includes(name)) state.tags.push(name);
      if (tagTargetProductId) {
        const p = state.products.find((x) => x.id === tagTargetProductId);
        if (p) {
          if (!Array.isArray(p.tags)) p.tags = [];
          if (!p.tags.includes(name)) p.tags.push(name);
        }
      }
      $('newTagInput').value = '';
      saveState();
      renderFilterStrip();
      renderWatchlist();
      openTagSheet(tagTargetProductId);
    });

    // Alerts actions
    $('enableNotifBtn').addEventListener('click', requestNotificationPermission);
    $('markReadBtn').addEventListener('click', () => {
      state.alerts.forEach((a) => (a.unread = false));
      saveState();
      renderAlerts();
    });
    $('clearAlertsBtn').addEventListener('click', () => {
      state.alerts = [];
      saveState();
      renderAlerts();
      showToast('All alerts cleared');
    });

    // Profile actions (Mobile Number Login, No OTP)
    const profileSheet = $('profileSheetBackdrop');
    $('openProfileBtn').addEventListener('click', () => {
      $('profilePhoneInput').value = activeProfile?.phone || '';
      $('profileNameInput').value = activeProfile?.name || '';
      profileSheet.classList.remove('hidden');
    });
    $('closeProfileSheetBtn').addEventListener('click', () => profileSheet.classList.add('hidden'));
    profileSheet.addEventListener('click', (e) => {
      if (e.target === profileSheet) profileSheet.classList.add('hidden');
    });

    $('profileForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const phone = $('profilePhoneInput').value.trim();
      const name = $('profileNameInput').value.trim();
      if (!phone) return;
      saveState();
      activeProfile = { phone, name };
      localStorage.setItem(PROFILE_KEY, JSON.stringify(activeProfile));
      if (!localStorage.getItem(getStorageKey())) {
        saveState();
      } else {
        state = loadState();
      }
      initSettings();
      renderFilterStrip();
      renderWatchlist();
      renderAlerts();
      profileSheet.classList.add('hidden');
      showToast(`Signed in as ${name || phone}`);
      await cloudRestore(true);
    });

    $('logoutProfileBtn').addEventListener('click', () => {
      saveState();
      activeProfile = null;
      localStorage.removeItem(PROFILE_KEY);
      state = loadState();
      initSettings();
      renderWatchlist();
      renderAlerts();
      profileSheet.classList.add('hidden');
      showToast('Switched to Guest profile');
    });

    // Custom M3 Expressive Dropdowns
    function closeAllM3Menus() {
      document.querySelectorAll('.m3-select').forEach((el) => {
        el.classList.remove('open');
        const menu = el.querySelector('.m3-menu');
        const btn = el.querySelector('.m3-select-btn');
        if (btn) btn.setAttribute('aria-expanded', 'false');
        if (menu && !menu.classList.contains('hidden') && !menu.classList.contains('closing')) {
          menu.classList.add('closing');
          clearTimeout(menu.__closeTimer);
          menu.__closeTimer = setTimeout(() => {
            menu.classList.remove('closing');
            menu.classList.add('hidden');
          }, 155);
        }
      });
    }

    function wireM3Dropdown(dropdownId, onChange) {
      const wrap = $(dropdownId);
      if (!wrap) return;
      const btn = wrap.querySelector('.m3-select-btn');
      const menu = wrap.querySelector('.m3-menu');
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const wasOpen = wrap.classList.contains('open');
        closeAllM3Menus();
        if (!wasOpen) {
          clearTimeout(menu.__closeTimer);
          menu.classList.remove('closing', 'hidden');
          wrap.classList.add('open');
          btn.setAttribute('aria-expanded', 'true');
        }
      });
      wrap.querySelectorAll('.m3-menu-item').forEach((item) => {
        item.addEventListener('click', (e) => {
          e.stopPropagation();
          syncM3Select(dropdownId, item.dataset.value);
          closeAllM3Menus();
          onChange(item.dataset.value);
        });
      });
    }

    document.addEventListener('click', closeAllM3Menus);

    wireM3Dropdown('themeDropdown', (val) => {
      state.settings.theme = val;
      Motion.melt(() => applyTheme(val));
      saveState();
    });

    wireM3Dropdown('currencyDropdown', (val) => {
      state.settings.currency = val;
      saveState();
      renderWatchlist();
      renderAlerts();
    });

    wireM3Dropdown('defaultFreqDropdown', (val) => {
      state.settings.defaultFreq = Number(val);
      saveState();
      showToast('Default frequency updated');
    });

    // Keyboard offset & smooth sheet lift when typing
    if (window.visualViewport) {
      const updateKbOffset = () => {
        const diff = Math.max(0, window.innerHeight - window.visualViewport.height);
        document.documentElement.style.setProperty('--kb-offset', `${Math.round(diff)}px`);
      };
      window.visualViewport.addEventListener('resize', updateKbOffset);
    }

    document.addEventListener('focusin', (e) => {
      const target = e.target;
      if (target && target.closest('.bottom-sheet') && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        setTimeout(() => {
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 180);
      }
    });

    $('ruleDropToggle').addEventListener('change', (e) => {
      state.settings.notifyDrop = e.target.checked;
      saveState();
    });
    $('ruleIncreaseToggle').addEventListener('change', (e) => {
      state.settings.notifyIncrease = e.target.checked;
      saveState();
    });
    $('ruleSignificantToggle').addEventListener('change', (e) => {
      state.settings.notifySignificant = e.target.checked;
      saveState();
    });

    const BACKUP_API = location.protocol === 'https:'
      ? '/api/backup'
      : 'https://price-tracker-chi-two.vercel.app/api/backup';

    async function cloudBackup(silent = false) {
      if (!activeProfile || !activeProfile.phone) {
        if (!silent) {
          showToast('Sign in with your mobile number first');
          $('openProfileBtn').click();
        }
        return;
      }
      try {
        if (!silent) $('cloudBackupBtn').textContent = 'Saving…';
        const res = await fetch(BACKUP_API, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone: activeProfile.phone,
            name: activeProfile.name || '',
            payload: state
          })
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        if (!silent) {
          $('cloudBackupDesc').textContent = `Backed up (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`;
          showToast('Cloud backup saved!');
        }
      } catch {
        if (!silent) showToast('Cloud backup failed');
      } finally {
        $('cloudBackupBtn').textContent = 'Backup';
      }
    }

    async function cloudRestore(silent = false) {
      if (!activeProfile || !activeProfile.phone) {
        if (!silent) {
          showToast('Sign in with your mobile number first');
          $('openProfileBtn').click();
        }
        return;
      }
      try {
        if (!silent) $('cloudRestoreBtn').textContent = 'Loading…';
        const res = await fetch(`${BACKUP_API}?phone=${encodeURIComponent(activeProfile.phone)}`, { cache: 'no-store' });
        if (res.status === 404) {
          if (!silent) showToast('No cloud backup found for this number');
          return;
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        if (data && data.found && data.payload && Array.isArray(data.payload.products)) {
          state = {
            settings: { ...DEFAULT_SETTINGS, ...(data.payload.settings || {}) },
            tags: Array.isArray(data.payload.tags) ? data.payload.tags : state.tags,
            products: data.payload.products,
            alerts: Array.isArray(data.payload.alerts) ? data.payload.alerts : []
          };
          saveState(true);
          initSettings();
          renderFilterStrip();
          renderWatchlist();
          renderAlerts();
          $('cloudBackupDesc').textContent = `Restored ${state.products.length} products from cloud`;
          showToast(`Restored ${state.products.length} products from cloud!`);
        }
      } catch {
        if (!silent) showToast('Cloud restore failed');
      } finally {
        $('cloudRestoreBtn').textContent = 'Restore';
      }
    }

    $('cloudBackupBtn').addEventListener('click', () => cloudBackup(false));
    $('cloudRestoreBtn').addEventListener('click', () => cloudRestore(false));

    $('exportDataBtn').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pricepulse-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Watchlist exported');
    });

    $('importDataBtn').addEventListener('click', () => $('importFileInput').click());
    $('importFileInput').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (Array.isArray(parsed.products)) {
            state = {
              settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
              tags: Array.isArray(parsed.tags) ? parsed.tags : state.tags,
              products: parsed.products,
              alerts: Array.isArray(parsed.alerts) ? parsed.alerts : []
            };
            saveState(true);
            initSettings();
            renderFilterStrip();
            renderWatchlist();
            renderAlerts();
            showToast(`Imported ${state.products.length} products`);
          }
        } catch {
          showToast('Invalid backup file');
        }
      };
      reader.readAsText(file);
    });

    $('checkUpdateBtn').addEventListener('click', () => {
      $('checkUpdateBtn').classList.add('is-busy');
      checkForAppUpdate(true).finally(() => $('checkUpdateBtn').classList.remove('is-busy'));
    });
    $('updateLaterBtn').addEventListener('click', () => $('updateSheetBackdrop').classList.add('hidden'));
    $('updateSheetBackdrop').addEventListener('click', (e) => {
      if (e.target === $('updateSheetBackdrop')) $('updateSheetBackdrop').classList.add('hidden');
    });
  }

  let pendingUpdateData = null;

  async function checkForAppUpdate(manual = false) {
    try {
      const url = location.protocol === 'https:'
        ? `./version.json?t=${Date.now()}`
        : `${UPDATE_MANIFEST_URL}?t=${Date.now()}`;
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (data && Number(data.versionCode) > APP_VERSION_CODE) {
        pendingUpdateData = data;
        $('updateVersionPill').textContent = `v${data.versionName || 'New'}`;
        $('updateNotes').textContent = data.notes || 'A newer version of PricePulse is available.';
        $('updateSheetBackdrop').classList.remove('hidden');
      } else if (manual) {
        showToast(`You're up to date (v${APP_VERSION_NAME})`);
      }
    } catch {
      if (manual) showToast('Could not check for updates right now');
    }
  }

  window.__onUpdateProgress = (pct) => {
    $('updateNowBtn').textContent = `Downloading ${pct}%`;
  };
  window.__onUpdateReady = () => {
    $('updateSheetBackdrop').classList.add('hidden');
    $('updateNowBtn').textContent = 'Update Now';
    $('updateNowBtn').disabled = false;
  };
  window.__onUpdateError = () => {
    $('updateNowBtn').textContent = 'Update Now';
    $('updateNowBtn').disabled = false;
    showToast('Download failed — try again');
  };

  $('updateNowBtn').addEventListener('click', () => {
    if (window.AndroidBridge && typeof window.AndroidBridge.downloadAndInstallUpdate === 'function' && pendingUpdateData?.apkUrl) {
      $('updateNowBtn').disabled = true;
      $('updateNowBtn').textContent = 'Downloading…';
      window.AndroidBridge.downloadAndInstallUpdate(pendingUpdateData.apkUrl);
    } else if (location.protocol === 'file:' && pendingUpdateData?.apkUrl) {
      $('updateSheetBackdrop').classList.add('hidden');
      window.location.href = pendingUpdateData.apkUrl;
    } else {
      $('updateSheetBackdrop').classList.add('hidden');
      window.location.reload();
    }
  });

  // Background Check Scheduler (runs while app is open — only re-renders when a due check runs)
  setInterval(() => {
    const now = Date.now();
    state.products.forEach((p) => {
      if (!p.paused && p.nextCheckAt <= now) {
        checkProductPrice(p, false);
      }
    });
  }, 30000);

  // Register Service Worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => (swRegistration = reg))
      .catch((err) => console.warn('SW registration failed:', err));
  }

  // Native Android Share-to-PricePulse hook
  window.handleSharedUrl = (sharedUrl) => {
    if (!sharedUrl) return;
    const cleaned = cleanProductUrl(sharedUrl);
    switchTab('watchlist');
    openAddSheet();
    $('productUrl').value = cleaned;
    updateDetectedStore(cleaned);
  };

  window.handleAndroidBack = () => {
    if (Accent.isOpen()) { Accent.closeSheet(); return true; }
    const modals = [
      'updateSheetBackdrop',
      'confirmSheetBackdrop',
      'editTagSheetBackdrop',
      'tagSheetBackdrop',
      'actionsSheetBackdrop',
      'profileSheetBackdrop',
      'summarySheetBackdrop',
      'addSheetBackdrop',
      'detailSheetBackdrop'
    ];
    for (const id of modals) {
      const el = $(id);
      if (el && !el.classList.contains('hidden')) {
        el.classList.add('hidden');
        if (id === 'confirmSheetBackdrop') {
          pendingDeleteId = null;
          pendingConfirmAction = null;
        }
        return true;
      }
    }
    if (bulkSelectMode) {
      bulkSelectMode = false;
      bulkSelectedIds.clear();
      updateBulkBar();
      renderWatchlist();
      return true;
    }
    if (activeTab !== 'watchlist') {
      switchTab('watchlist');
      return true;
    }
    return false;
  };

  // M3 Expressive tap press feedback (ensures quick mobile taps visibly morph & spring)
  document.addEventListener('pointerdown', (e) => {
    const btn = e.target.closest('.btn, .chip, .nav-item, .nav-fab, .icon-btn-sm, .view-btn, .m3-select-btn, .pill-toggle, .mini-chip, .paste-btn, .toast-undo-btn, .alert-action-pill, .text-btn, .range-tab, .freq-option, .action-menu-item');
    if (!btn || btn.disabled) return;
    btn.classList.add('is-pressed');
    clearTimeout(btn.__pressTimer);
    btn.__pressTimer = setTimeout(() => btn.classList.remove('is-pressed'), 140);
  }, { passive: true });

  // Boot
  if (window.AndroidBridge) {
    document.body.classList.add('is-native-app');
  }
  initSettings();
  bindEvents();
  updateNotifUI();
  renderFilterStrip();
  mergeBackgroundUpdates();
  renderWatchlist();
  renderAlerts();
  Motion.exits('.sheet-backdrop, .toast, .bulk-action-bar', 240);
  Motion.arrive($('view-watchlist'));
  // Phones like OnePlus / Xiaomi / Oppo stop background checks unless battery optimisation is off.
  // Ask once, after the user has something to track.
  setTimeout(() => {
    try {
      if (
        window.AndroidBridge &&
        typeof window.AndroidBridge.isBackgroundRestricted === 'function' &&
        state.products.length > 0 &&
        !localStorage.getItem('pp_bg_access_asked') &&
        window.AndroidBridge.isBackgroundRestricted()
      ) {
        localStorage.setItem('pp_bg_access_asked', '1');
        showToast('Allow PricePulse to run in background for price-drop alerts');
        setTimeout(() => window.AndroidBridge.requestBackgroundAccess(), 1200);
      }
    } catch (e) {}
  }, 3500);
  if ($('appVersionLabel')) $('appVersionLabel').textContent = `Version ${APP_VERSION_NAME}`;
  setTimeout(() => checkForAppUpdate(false), 2000);
  setTimeout(syncFromCloud, 800);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      mergeBackgroundUpdates();
      syncFromCloud();
    }
  });
  window.addEventListener('focus', syncFromCloud);
  setInterval(syncFromCloud, 2500);
})();
