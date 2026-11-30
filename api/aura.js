// Aura, read only (2026-11-30). Shine's assistant on his Mac mini asks "did my salary credit?", "what did I spend at
// Costco this week?". Its own key (AURA_READ_TOKEN), the owner's data only, only reads: never a write, never an
// access token. Figures go only to his chat (the assistant never stores them).
import crypto from 'node:crypto';
import { rest, sbHeaders, forUser } from '../lib/db.js';
import { ownerUser } from '../lib/auth.js';
import { accountBook } from '../lib/accounts.js';

const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const get = async (path) => { const r = await fetch(rest(path), { headers: sbHeaders() }); if (!r.ok) throw new Error(`db ${r.status}`); return r.json(); };

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).end(); return; }
  const want = process.env.AURA_READ_TOKEN || '', got = String(req.headers['x-aura-token'] || '');
  if (!want || !same(got, want)) { res.status(401).json({ error: 'unauthorized' }); return; }
  let body = req.body; if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } } body = body || {};
  try {
    const owner = await ownerUser();
    if (!owner) { res.status(404).json({ error: 'no owner' }); return; }
    const me = forUser(owner);
    // When the bank data was last refreshed, so the answer can say how fresh it is.
    const items = await get(`plaid_items?select=institution_name,updated_at&${me}`);
    const fresh = items.map((i) => ({ bank: i.institution_name, synced: i.updated_at }));

    if (body.what === 'transactions') {
      const since = /^\d{4}-\d{2}-\d{2}$/.test(body.since || '') ? body.since : new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
      const q = String(body.q || '').replace(/[^\w &.'-]/g, '').slice(0, 40);
      let path = `plaid_transactions?select=date,name,amount,pending,category_label,account_id,institution&${me}&date=gte.${since}&order=date.desc&limit=${Math.min(Number(body.limit) || 60, 200)}`;
      if (q) path += `&or=(name.ilike.${encodeURIComponent(`*${q}*`)},raw_name.ilike.${encodeURIComponent(`*${q}*`)})`;
      if (body.direction === 'in') path += '&amount=lt.0';       // Plaid: money in is negative
      if (body.direction === 'out') path += '&amount=gt.0';
      const rows = await get(path);
      const book = await accountBook(owner).catch(() => new Map());
      res.status(200).json({ since, fresh, transactions: rows.map((t) => ({ date: t.date, name: t.name, amount: -Number(t.amount),
        pending: t.pending, category: t.category_label, account: book.get(t.account_id)?.label || t.institution })) });
      return;
    }
    if (body.what === 'balances') {
      const book = await accountBook(owner);
      res.status(200).json({ fresh, accounts: [...book.values()].map((a) => ({ account: a.label, type: a.type, subtype: a.subtype,
        current: a.current, available: a.available, limit: a.limit })) });
      return;
    }
    res.status(400).json({ error: 'what: transactions (q, since, direction in|out) | balances' });
  } catch (e) { res.status(500).json({ error: String(e.message || e) }); }
}
