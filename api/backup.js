import { neon } from '@neondatabase/serverless';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const connStr = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!connStr) {
    return res.status(500).json({ error: 'Database not configured' });
  }

  const sql = neon(connStr);

  try {
    await sql`
      CREATE TABLE IF NOT EXISTS pricepulse_backups (
        phone TEXT PRIMARY KEY,
        name TEXT,
        payload JSONB NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `;

    if (req.method === 'GET') {
      const rawPhone = String(req.query.phone || '').replace(/\D/g, '');
      if (rawPhone.length < 6) {
        return res.status(400).json({ error: 'Valid phone number required' });
      }
      if (req.query.tsOnly === '1') {
        const rows = await sql`
          SELECT (payload->>'updatedAt') AS payload_ts, updated_at
          FROM pricepulse_backups
          WHERE phone = ${rawPhone}
          LIMIT 1;
        `;
        if (!rows.length) return res.status(404).json({ found: false });
        const ts = Number(rows[0].payload_ts) || new Date(rows[0].updated_at).getTime() || 0;
        return res.status(200).json({ found: true, ts });
      }
      const rows = await sql`
        SELECT phone, name, payload, updated_at
        FROM pricepulse_backups
        WHERE phone = ${rawPhone}
        LIMIT 1;
      `;
      if (!rows.length) {
        return res.status(404).json({ found: false });
      }
      return res.status(200).json({ found: true, ...rows[0] });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const rawPhone = String(body.phone || '').replace(/\D/g, '');
      if (rawPhone.length < 6 || !body.payload) {
        return res.status(400).json({ error: 'Phone number and payload required' });
      }
      const name = body.name ? String(body.name).slice(0, 80) : '';
      const payloadJson = JSON.stringify(body.payload);

      await sql`
        INSERT INTO pricepulse_backups (phone, name, payload, updated_at)
        VALUES (${rawPhone}, ${name}, ${payloadJson}::jsonb, NOW())
        ON CONFLICT (phone)
        DO UPDATE SET
          name = EXCLUDED.name,
          payload = EXCLUDED.payload,
          updated_at = NOW();
      `;
      return res.status(200).json({ ok: true, phone: rawPhone });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: 'Backup error', details: err.message });
  }
}
