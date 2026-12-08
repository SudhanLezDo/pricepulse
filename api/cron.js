import { neon } from '@neondatabase/serverless';

export default async function handler(req, res) {
  const connStr = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!connStr) return res.status(500).json({ error: 'Database not configured' });

  const sql = neon(connStr);
  const now = Date.now();
  let checkedCount = 0;
  let updatedUsers = 0;

  try {
    await sql`
      CREATE TABLE IF NOT EXISTS pricepulse_backups (
        phone TEXT PRIMARY KEY,
        name TEXT,
        payload JSONB NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `;

    const rows = await sql`SELECT phone, name, payload FROM pricepulse_backups;`;

    for (const row of rows) {
      const payload = row.payload;
      if (!payload || !Array.isArray(payload.products)) continue;
      let userChanged = false;

      for (const p of payload.products) {
        if (p.paused || !p.url) continue;
        if (p.nextCheckAt && p.nextCheckAt > now) continue;

        checkedCount++;
        const fetched = await fetchPriceQuick(p.url);
        const days = Math.max(1, Number(p.intervalDays) || 1);
        p.lastCheckedAt = now;
        p.nextCheckAt = now + days * 86400000;
        p.checkCount = (p.checkCount || 0) + 1;
        userChanged = true;

        if (fetched && fetched > 0 && p.currentPrice > 0 && fetched !== p.currentPrice) {
          const prev = p.currentPrice;
          p.currentPrice = fetched;
          if (!Array.isArray(p.history)) p.history = [];
          p.history.push({ t: now, p: fetched });
          if (p.history.length > 90) p.history.shift();

          const pct = Math.round((Math.abs(fetched - prev) / prev) * 1000) / 10;
          if (!Array.isArray(p.watchLog)) p.watchLog = [];
          p.watchLog.unshift({ type: fetched < prev ? 'drop' : 'up', price: fetched, pct, count: 1, ts: now });

          const settings = payload.settings || {};
          const shouldAlert =
            (fetched < prev && settings.notifyDrop !== false) ||
            (fetched > prev && settings.notifyIncrease) ||
            (pct >= 5 && settings.notifySignificant);

          if (shouldAlert && !p.muted) {
            if (!Array.isArray(payload.alerts)) payload.alerts = [];
            payload.alerts.unshift({
              id: 'a_' + now + '_' + Math.random().toString(36).slice(2, 5),
              productId: p.id,
              title: fetched < prev ? `Price Dropped ${pct}% on ${p.store}!` : `Price Increased ${pct}% on ${p.store}`,
              desc: `${p.title} is now ${fetched} (was ${prev}).`,
              createdAt: now,
              unread: true
            });
          }
        }
      }

      if (userChanged) {
        payload.updatedAt = now;
        await sql`
          UPDATE pricepulse_backups
          SET payload = ${JSON.stringify(payload)}::jsonb, updated_at = NOW()
          WHERE phone = ${row.phone};
        `;
        updatedUsers++;
      }
    }

    return res.status(200).json({ ok: true, checkedCount, updatedUsers });
  } catch (err) {
    return res.status(500).json({ error: 'Cron failed', details: err.message });
  }
}

async function fetchPriceQuick(urlStr) {
  try {
    const res = await fetch(urlStr, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
        'Accept-Language': 'en-IN,en-US;q=0.9,en;q=0.8'
      },
      redirect: 'follow'
    });
    if (!res.ok) return null;
    const html = await res.text();
    const m =
      html.match(/"price"\s*:\s*"?([0-9,.]+)"?/i) ||
      html.match(/property=["'](?:product:price:amount|og:price:amount)["'][^>]+content=["']([0-9,.]+)["']/i) ||
      html.match(/class=["'][^"']*(?:Nx9bqj|_30jeq3|a-price-whole)[^"']*["'][^>]*>[₹$€£\s]*([0-9,.]+)</i);
    if (!m) return null;
    const v = parseFloat(m[1].replace(/[,\s]/g, ''));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}
