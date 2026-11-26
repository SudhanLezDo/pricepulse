(() => {
  const STORAGE_KEY = 'pricepulse_state_v1';
  const PROFILE_KEY = 'pricepulse_active_profile';
  const APP_VERSION_CODE = 10;
  const APP_VERSION_NAME = '1.0.9';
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
    const now = Date.now();
    const day = 86400000;
    return [
      {
        id: 'p1',
        title: 'Sony WH-1000XM5 Wireless Noise Cancelling Headphones',
        url: 'https://www.amazon.in/dp/B09XS7JWHH',
        store: 'Amazon',
        originalPrice: 29990,
        currentPrice: 24990,
        targetPrice: 25990,
        timesPerDay: 4,
        preferredTime: '09:00',
        lastCheckedAt: now - 1000 * 60 * 14,
        nextCheckAt: now + 1000 * 60 * 346,
        history: [
          { t: now - 6 * day, p: 29990 },
          { t: now - 5 * day, p: 29990 },
          { t: now - 4 * day, p: 28490 },
          { t: now - 3 * day, p: 28490 },
          { t: now - 2 * day, p: 26990 },
          { t: now - 1 * day, p: 25490 },
          { t: now, p: 24990 }
        ]
      },
      {
        id: 'p2',
        title: 'Apple iPhone 16 (128 GB) — Ultramarine',
        url: 'https://www.flipkart.com/apple-iphone-16-ultramarine-128-gb/p/itm12345',
        store: 'Flipkart',
        originalPrice: 79900,
        currentPrice: 74900,
        targetPrice: 71999,
        timesPerDay: 6,
        preferredTime: '08:00',
        lastCheckedAt: now - 1000 * 60 * 42,
        nextCheckAt: now + 1000 * 60 * 198,
        history: [
          { t: now - 6 * day, p: 79900 },
          { t: now - 5 * day, p: 79900 },
          { t: now - 4 * day, p: 77900 },
          { t: now - 3 * day, p: 76900 },
          { t: now - 2 * day, p: 76900 },
          { t: now - 1 * day, p: 75400 },
          { t: now, p: 74900 }
        ]
      },
      {
        id: 'p3',
        title: 'Logitech MX Master 3S Performance Wireless Mouse',
        url: 'https://www.amazon.in/dp/B0B11LJ69K',
        store: 'Amazon',
        originalPrice: 9495,
        currentPrice: 9495,
        targetPrice: 8200,
        timesPerDay: 2,
        preferredTime: '10:00',
        lastCheckedAt: now - 1000 * 60 * 120,
        nextCheckAt: now + 1000 * 60 * 600,
        history: [
          { t: now - 5 * day, p: 9495 },
          { t: now - 4 * day, p: 9295 },
          { t: now - 3 * day, p: 9495 },
          { t: now - 2 * day, p: 9495 },
          { t: now - 1 * day, p: 9495 },
          { t: now, p: 9495 }
        ]
      }
    ];
  }

  function createDemoAlerts() {
    const now = Date.now();
    return [
      {
        id: 'a1',
        productId: 'p1',
        title: 'Target Price Hit on Amazon!',
        desc: 'Sony WH-1000XM5 dropped to ₹24,990 (below your ₹25,990 target).',
        createdAt: now - 1000 * 60 * 14,
        unread: true
      }
    ];
  }

  let activeProfile = loadProfile();
  let state = loadState();
  let activeFilter = 'all';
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

  function saveState() {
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
    toastEl.textContent = message;
    toastEl.classList.remove('hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => toastEl.classList.add('hidden'), 2600);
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
        <polygon points="${areaPts}" fill="url(#areaGrad)" />
        <polyline fill="none" stroke="#10B981" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${linePts}" />
        <circle cx="${last[0]}" cy="${last[1]}" r="4.5" fill="#10B981" stroke="#FFFFFF" stroke-width="2" />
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

  function pushAlert(product, newPrice, oldPrice) {
    if (product.muted) return;
    const dropPct = Math.round(((oldPrice - newPrice) / oldPrice) * 100);
    const hitTarget = product.targetPrice > 0 && newPrice <= product.targetPrice;
    const title = hitTarget
      ? `Target Hit on ${product.store}!`
      : `Price Dropped ${dropPct}% on ${product.store}`;
    const desc = `${product.title} is now ${formatMoney(newPrice)} (was ${formatMoney(oldPrice)}).`;

    state.alerts.unshift({
      id: 'a_' + Date.now(),
      productId: product.id,
      title,
      desc,
      createdAt: Date.now(),
      unread: true
    });

    sendOSNotification(title, desc, product.url, product.id);
    saveState();
    renderAlerts();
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
        image: nativeData?.image || apiData?.image || null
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
        if (state.settings.notifyDrop !== false || (state.settings.notifySignificant && pct >= 5)) {
          pushAlert(product, newPrice, prevPrice);
        }
        showToast(`Price drop found: ${formatMoney(newPrice)}!`);
      } else if (prevPrice > 0 && newPrice > prevPrice) {
        recordWatchLog(product, 'up', newPrice, pct);
        if (state.settings.notifyIncrease || (state.settings.notifySignificant && pct >= 5)) {
          pushAlert(product, newPrice, prevPrice);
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

    $('statTracking').textContent = products.length;
    $('statDrops').textContent = drops;
    $('statBestDrop').textContent = bestDropPct > 0 ? `↓ ${bestDropPct}%` : '0%';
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
      chip.addEventListener('click', () => {
        activeFilter = chip.dataset.filter;
        renderFilterStrip();
        renderWatchlist();
      });
    });

    const addTagBtn = $('addTagChip');
    if (addTagBtn) {
      addTagBtn.addEventListener('click', () => openTagSheet(null));
    }
  }

  function renderWatchlist() {
    renderSummary();
    const mode = state.settings.viewMode || 'list';
    productListEl.className = `product-list view-${mode}`;

    const filtered = state.products
      .filter((p) => {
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
      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));

    if (!filtered.length) {
      productListEl.innerHTML = `
        <div class="empty-state">
          <h3>No products here yet</h3>
          <p>Paste an Amazon, Flipkart, or any e-commerce product link to start tracking price drops.</p>
          <button class="btn btn-primary" onclick="document.getElementById('openAddSheetBtn').click()">+ Track a Product</button>
        </div>
      `;
      return;
    }

    productListEl.innerHTML = filtered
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

        return `
          <article class="product-card ${isDown ? 'is-dropped' : ''}" data-id="${p.id}" style="--i:${idx}">
            <div class="product-thumb">
              <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(p.title)}" loading="lazy" onerror="this.onerror=null;this.src='${fallbackThumb}';" />
            </div>
            <div class="card-body">
              <div class="card-top">
                <span class="store-tag" data-store="${p.store}">${p.store}</span>
                <div class="card-top-right">
                  ${p.pinned ? '<span class="pin-badge" title="Pinned">📌</span>' : ''}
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
                <div class="sparkline-box">${buildSparklineSVG(p.history, isDown)}</div>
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
              <div class="card-footer">
                <span>${formatCountdown(p.nextCheckAt)}</span>
                <span>${formatRelativeTime(p.lastCheckedAt)}</span>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    productListEl.querySelectorAll('.card-remove-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openConfirmDelete(btn.dataset.removeId);
      });
    });

    productListEl.querySelectorAll('.product-card').forEach((card) => {
      card.addEventListener('click', () => openDetailSheet(card.dataset.id));
    });
  }

  function renderAlerts() {
    const unreadCount = state.alerts.filter((a) => a.unread).length;
    const badge = $('navAlertBadge');
    if (unreadCount > 0) {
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
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  // Navigation
  function switchTab(tab) {
    activeTab = tab;
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    $(`view-${tab}`).classList.add('active');
    document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.tab === tab));
  }

  // Sheets
  function openAddSheet(productToEdit = null) {
    $('addProductForm').reset();
    $('editProductId').value = '';
    $('detectedStoreBadge').classList.add('hidden');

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

  function openConfirmDelete(id) {
    const p = state.products.find((item) => item.id === id);
    if (!p) return;
    pendingDeleteId = id;
    $('confirmDesc').textContent = `Remove "${p.title}" from your watchlist?`;
    confirmSheet.classList.remove('hidden');
  }

  let activeChartRange = '1M';
  let tagTargetProductId = null;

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
    $('detailChartWrap').innerHTML = buildDetailChartSVG(pts);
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

    $('detailStorePill').textContent = p.store;
    $('detailTitle').textContent = p.title;
    $('detailUrlLink').href = p.url;
    $('detailCurrentPrice').textContent = p.currentPrice > 0 ? formatMoney(p.currentPrice) : 'Pending';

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
    $('detailChecksCount').textContent = String(p.checkCount || Math.max(1, (p.history || []).length));
    $('detailNextCheck').textContent = p.paused ? 'Paused' : formatCountdown(p.nextCheckAt);
    $('detailNoteInput').value = p.note || '';
    renderWatchLog(p);

    detailSheet.classList.remove('hidden');
  }

  function openTagSheet(productId = null) {
    tagTargetProductId = productId;
    const p = productId ? state.products.find((x) => x.id === productId) : null;
    $('tagSheetTitle').textContent = p ? 'Assign Tags' : 'Manage Tags';
    const listEl = $('tagManagerList');
    const tags = state.tags || [];
    if (!tags.length) {
      listEl.innerHTML = '<span class="muted-label">No tags yet. Add one above!</span>';
    } else {
      listEl.innerHTML = tags
        .map((t) => {
          const isAssigned = p ? Array.isArray(p.tags) && p.tags.includes(t) : false;
          return `<button type="button" class="chip ${isAssigned ? 'active' : ''}" data-tag-name="${escapeHtml(t)}">${escapeHtml(t)}${p ? (isAssigned ? ' ✓' : '') : ' ✕'}</button>`;
        })
        .join('');
      listEl.querySelectorAll('.chip').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tName = btn.dataset.tagName;
          if (p) {
            if (!Array.isArray(p.tags)) p.tags = [];
            if (p.tags.includes(tName)) p.tags = p.tags.filter((x) => x !== tName);
            else p.tags.push(tName);
            saveState();
            openTagSheet(p.id);
            renderWatchlist();
          } else {
            state.tags = state.tags.filter((x) => x !== tName);
            if (activeFilter === `tag:${tName}`) activeFilter = 'all';
            saveState();
            openTagSheet(null);
            renderFilterStrip();
            renderWatchlist();
          }
        });
      });
    }
    $('tagSheetBackdrop').classList.remove('hidden');
  }

  // Theme & Dynamic Phone Colors
  let dynamicPalette = null;
  const systemDarkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function resolveEffectiveTheme(mode) {
    if (mode === 'system') {
      return systemDarkQuery && !systemDarkQuery.matches ? 'light' : 'dark';
    }
    return mode === 'light' ? 'light' : 'dark';
  }

  function applyTheme(mode) {
    const effective = resolveEffectiveTheme(mode);
    document.documentElement.setAttribute('data-theme', effective);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.content = effective === 'dark' ? '#0E0E14' : '#FAF7FF';
    if (window.AndroidBridge && typeof window.AndroidBridge.setTheme === 'function') {
      window.AndroidBridge.setTheme(effective === 'dark');
    }
    if (dynamicPalette) {
      applyDynamicPaletteTokens(dynamicPalette, effective);
    }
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

  function applyDynamicPaletteTokens(palette, theme) {
    const root = document.documentElement.style;
    if (theme === 'dark') {
      if (palette.darkPrimary) root.setProperty('--primary', palette.darkPrimary);
      if (palette.darkOnPrimary) root.setProperty('--on-primary', palette.darkOnPrimary);
      if (palette.darkPrimaryContainer) root.setProperty('--primary-container', palette.darkPrimaryContainer);
      if (palette.darkOnPrimaryContainer) root.setProperty('--on-primary-container', palette.darkOnPrimaryContainer);
    } else {
      if (palette.lightPrimary) root.setProperty('--primary', palette.lightPrimary);
      if (palette.lightOnPrimary) root.setProperty('--on-primary', palette.lightOnPrimary);
      if (palette.lightPrimaryContainer) root.setProperty('--primary-container', palette.lightPrimaryContainer);
      if (palette.lightOnPrimaryContainer) root.setProperty('--on-primary-container', palette.lightOnPrimaryContainer);
    }
  }

  window.applyDynamicColors = (palette) => {
    if (!palette || typeof palette !== 'object') return;
    dynamicPalette = palette;
    applyDynamicPaletteTokens(palette, resolveEffectiveTheme(state.settings.theme));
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

    // Swipe / Drag on main content between Watchlist -> Alerts -> Settings
    const mainEl = $('appMain');
    let touchStartX = 0;
    let touchStartY = 0;
    let ignoreSwipe = false;

    mainEl.addEventListener('touchstart', (e) => {
      if (e.target.closest('.filter-strip')) {
        ignoreSwipe = true;
        return;
      }
      ignoreSwipe = false;
      touchStartX = e.changedTouches[0].clientX;
      touchStartY = e.changedTouches[0].clientY;
    }, { passive: true });

    mainEl.addEventListener('touchend', (e) => {
      if (ignoreSwipe) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        const idx = tabsOrder.indexOf(activeTab);
        if (dx < 0 && idx < tabsOrder.length - 1) {
          switchTab(tabsOrder[idx + 1]);
        } else if (dx > 0 && idx > 0) {
          switchTab(tabsOrder[idx - 1]);
        }
      }
    }, { passive: true });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data?.type === 'NOTIF_ACTION') {
          window.handleNotificationAction(event.data.action, event.data.productId);
        }
      });
    }

    $('openAddSheetBtn').addEventListener('click', () => openAddSheet());
    $('quickPasteTrigger').addEventListener('click', () => openAddSheet());
    $('closeAddSheetBtn').addEventListener('click', () => addSheet.classList.add('hidden'));
    $('closeDetailSheetBtn').addEventListener('click', () => detailSheet.classList.add('hidden'));
    $('confirmCancelBtn').addEventListener('click', () => {
      pendingDeleteId = null;
      confirmSheet.classList.add('hidden');
    });
    $('confirmDeleteBtn').addEventListener('click', () => {
      if (pendingDeleteId) {
        state.products = state.products.filter((x) => x.id !== pendingDeleteId);
        saveState();
        renderWatchlist();
        showToast('Product removed');
      }
      pendingDeleteId = null;
      confirmSheet.classList.add('hidden');
    });

    const actionsSheet = $('actionsSheetBackdrop');
    const tagSheet = $('tagSheetBackdrop');

    [addSheet, detailSheet, confirmSheet, actionsSheet, tagSheet].forEach((backdrop) => {
      if (!backdrop) return;
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.add('hidden');
      });
    });

    $('closeActionsSheetBtn').addEventListener('click', () => actionsSheet.classList.add('hidden'));
    $('closeTagSheetBtn').addEventListener('click', () => tagSheet.classList.add('hidden'));

    $('productUrl').addEventListener('input', (e) => updateDetectedStore(e.target.value.trim()));

    $('pasteUrlBtn').addEventListener('click', async () => {
      try {
        const text = await navigator.clipboard.readText();
        if (text) {
          $('productUrl').value = text.trim();
          updateDetectedStore(text.trim());
        }
      } catch {
        showToast('Clipboard access blocked — paste manually');
      }
    });

    document.querySelectorAll('.freq-option').forEach((btn) => {
      btn.addEventListener('click', () => {
        setSelectedDays(Number(btn.dataset.days));
      });
    });

    $('addProductForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const editId = $('editProductId').value;
      const url = $('productUrl').value.trim();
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
          showToast('Tracker updated');
        }
      } else {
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
          tags: [],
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
      if (p) checkProductPrice(p, false);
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
      state.products = state.products.filter((x) => x.id !== selectedProductId);
      saveState();
      detailSheet.classList.add('hidden');
      renderWatchlist();
      showToast('Tracker removed');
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

    $('profileForm').addEventListener('submit', (e) => {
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
      renderWatchlist();
      renderAlerts();
      profileSheet.classList.add('hidden');
      showToast(`Signed in as ${name || phone}`);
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
        if (menu) menu.classList.add('hidden');
        if (btn) btn.setAttribute('aria-expanded', 'false');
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
          wrap.classList.add('open');
          menu.classList.remove('hidden');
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
      applyTheme(val);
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
            saveState();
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

    $('checkUpdateBtn').addEventListener('click', () => checkForAppUpdate(true));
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

  $('updateNowBtn').addEventListener('click', () => {
    $('updateSheetBackdrop').classList.add('hidden');
    if (location.protocol === 'file:' && pendingUpdateData?.apkUrl) {
      window.location.href = pendingUpdateData.apkUrl;
    } else {
      window.location.reload();
    }
  });

  // Background Check Scheduler (runs while app is open)
  setInterval(() => {
    const now = Date.now();
    state.products.forEach((p) => {
      if (p.nextCheckAt <= now) {
        checkProductPrice(p, false);
      }
    });
    renderWatchlist();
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
    switchTab('watchlist');
    openAddSheet();
    $('productUrl').value = sharedUrl.trim();
    updateDetectedStore(sharedUrl.trim());
  };

  // Boot
  initSettings();
  bindEvents();
  updateNotifUI();
  renderFilterStrip();
  renderWatchlist();
  renderAlerts();
  if ($('appVersionLabel')) $('appVersionLabel').textContent = `Version ${APP_VERSION_NAME}`;
  setTimeout(() => checkForAppUpdate(false), 2000);
})();
