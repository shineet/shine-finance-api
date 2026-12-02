// GET  /api/prefs          -> { key: value, ... }
// PUT  /api/prefs { key, value }
//
// Settings the user types in -- manual card rates, the cash cushion, expected
// income, scheduled payments. These belong to the person, not the device, so
// they live here rather than in each device's local storage.

import crypto from 'node:crypto';
import { authorize } from '../lib/plaid.js';
import { ownerUser } from '../lib/auth.js';
import { sbHeaders, rest, forUser } from '../lib/db.js';

// The Mac mini's weekly card-offers run (2026-12-02, Shine: add every Chase and Amex offer to every card) saves the
// offers it added as the owner's "cardOffers" setting, with its own OFFERS_TOKEN. That token can write that one key and
// nothing else; it cannot read anything.
const OFFERS_KEY = 'cardOffers';
function offersWriter(req) {
  const expected = process.env.OFFERS_TOKEN;
  const got = req.headers.authorization?.replace(/^Bearer\s+/i, '') || '';
  if (!expected || !got) return false;
  const a = Buffer.from(got), b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export default async function handler(req, res) {
  let user;
  if (offersWriter(req)) {
    if (req.method !== 'PUT' || req.body?.key !== OFFERS_KEY) return res.status(403).json({ error: 'This key may only save cardOffers.' });
    user = await ownerUser();
    if (!user) return res.status(500).json({ error: 'No owner account' });
  } else {
    user = await authorize(req, res);
    if (!user) return;
  }

  try {
    if (req.method === 'GET') {
      const r = await fetch(
        rest(`user_prefs?select=key,value&${forUser(user)}`),
        { headers: sbHeaders() }
      );
      if (!r.ok) throw new Error(await r.text());
      const rows = await r.json();
      const out = {};
      for (const row of rows) out[row.key] = row.value;
      return res.status(200).json(out);
    }

    if (req.method === 'PUT') {
      const { key, value } = req.body || {};
      if (!key) return res.status(400).json({ error: 'key required' });

      const r = await fetch(rest('user_prefs'), {
        method: 'POST',
        headers: { ...sbHeaders(), Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({
          user_id: user.id,
          key,
          value: value ?? null,
          updated_at: new Date().toISOString(),
        }),
      });
      if (!r.ok) throw new Error(await r.text());
      return res.status(200).json({ saved: key });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
