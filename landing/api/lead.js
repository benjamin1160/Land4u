import { put } from '@vercel/blob';
import { randomUUID } from 'node:crypto';
import { getProperty } from '../assets/properties.js';

// Stores each property request as one private JSON file in the project's
// Vercel Blob store, under leads/. Nothing is sent to any CRM.
const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  if (!body || typeof body !== 'object') {
    return res.status(400).json({ ok: false, error: 'Invalid request.' });
  }

  // Honeypot: real visitors never fill this field.
  if (clip(body.company, 200)) return res.status(200).json({ ok: true });

  const name = clip(body.name, 120);
  const phone = clip(body.phone, 40);
  const email = clip(body.email, 160);
  if (!name) return res.status(400).json({ ok: false, error: 'Please enter your name.' });
  if (phone.replace(/\D/g, '').length < 10) return res.status(400).json({ ok: false, error: 'Please enter a valid phone number.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });

  const tracking = {};
  if (body.tracking && typeof body.tracking === 'object') {
    for (const [k, v] of Object.entries(body.tracking).slice(0, 10)) tracking[clip(k, 40)] = clip(v, 200);
  }

  const now = new Date();
  const id = randomUUID();
  const lead = {
    id,
    receivedAt: now.toISOString(),
    property: (() => { const p = getProperty(clip(body.propertyId, 60)); return p ? { id: p.id, title: p.title, apn: p.apn } : { id: 'any' }; })(),
    name,
    phone,
    email,
    message: clip(body.message, 2000),
    consentToCallsAndTexts: body.consent === true,
    consentText: body.consent === true ? clip(body.consentText, 600) : '',
    cta: clip(body.cta, 40),
    page: clip(body.page, 200),
    tracking,
    userAgent: clip(req.headers['user-agent'], 300),
    ip: clip(String(req.headers['x-forwarded-for'] || '').split(',')[0], 60),
  };

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    console.error('lead not stored: BLOB_READ_WRITE_TOKEN is not set');
    return res.status(503).json({ ok: false, error: 'Requests are not being accepted right now. Please try again later.' });
  }

  try {
    const stamp = now.toISOString().replace(/[:.]/g, '-');
    await put(`leads/${stamp}_${id}.json`, JSON.stringify(lead, null, 2), {
      access: 'private',
      contentType: 'application/json',
      addRandomSuffix: false,
    });
    console.log(`lead stored ${id}`);
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('lead store failed', err && err.message);
    return res.status(500).json({ ok: false, error: 'Something went wrong. Please try again.' });
  }
}
