import { put, get } from '@vercel/blob';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { getProperty, RESERVATION_FEE_CENTS, SELLER } from '../assets/properties.js';
import { buildAgreement, agreementText } from '../assets/agreement.js';

// Reservation flow: start -> checkout -> confirm -> sign. Records are private JSON
// files in the project's Vercel Blob store under reservations/<id>/.
// Payments run in demo mode (no charge) unless STRIPE_SECRET_KEY is set.

const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const sha256 = (s) => createHash('sha256').update(s).digest('hex');

function stripeMode() {
  const key = process.env.STRIPE_SECRET_KEY || '';
  if (!key) return 'demo';
  if (key.startsWith('sk_live_') && process.env.STRIPE_ALLOW_LIVE !== 'true') return 'blocked';
  return key.startsWith('sk_live_') ? 'live' : 'test';
}

async function stripe(path, method = 'GET', form) {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
      ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
    },
    body: form ? new URLSearchParams(form).toString() : undefined,
  });
  const data = await r.json();
  if (!r.ok) throw new Error((data.error && data.error.message) || `Stripe ${r.status}`);
  return data;
}

const recPath = (id) => `reservations/${id}/record.json`;

async function saveRecord(rec) {
  rec.updatedAt = new Date().toISOString();
  await put(recPath(rec.id), JSON.stringify(rec, null, 2), {
    access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true,
  });
}

async function loadRecord(id) {
  if (!/^APP-[0-9]{6}-[A-Z0-9]{6}$/.test(id || '')) return null;
  const res = await get(recPath(id), { access: 'private', useCache: false });
  if (!res || res.statusCode !== 200) return null;
  return JSON.parse(await new Response(res.stream).text());
}

function tokenOk(rec, token) {
  if (!rec || typeof token !== 'string' || token.length < 20) return false;
  const a = Buffer.from(sha256(token)); const b = Buffer.from(rec.tokenHash);
  return a.length === b.length && timingSafeEqual(a, b);
}

function publicView(rec) {
  const { tokenHash, signature, ...rest } = rec;
  return { ...rest, signed: !!rec.signedAt };
}

function newId() {
  const d = new Date();
  const ymd = `${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = ''; const b = randomBytes(6);
  for (let i = 0; i < 6; i++) s += chars[b[i] % chars.length];
  return `APP-${ymd}-${s}`;
}

function origin(req) {
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return `https://${host}`;
}

// ---------- PDF ----------
const pdfSafe = (s) => String(s)
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/[–—]/g, '-').replace(/·/g, '-').replace(/…/g, '...')
  .replace(/[^\x20-\x7E\n]/g, '');

export async function buildPdf(rec, agreement, sigPngBytes) {
  const doc = await PDFDocument.create();
  doc.setTitle(`${agreement.title} ${rec.id}`);
  doc.setAuthor(SELLER.name);
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const serifB = await doc.embedFont(StandardFonts.TimesRomanBold);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const mono = await doc.embedFont(StandardFonts.Courier);
  const ink = rgb(0.12, 0.14, 0.13); const muted = rgb(0.35, 0.37, 0.36); const clay = rgb(0.61, 0.29, 0.17);
  const W = 612, H = 792, M = 60, CW = W - M * 2;
  let page, y;

  const header = () => {
    page.drawText(pdfSafe(SELLER.name.toUpperCase()), { x: M, y: H - 40, size: 8, font: sans, color: muted });
    page.drawText(pdfSafe(`Ref. ${rec.id}`), { x: W - M - mono.widthOfTextAtSize(`Ref. ${rec.id}`, 8), y: H - 40, size: 8, font: mono, color: muted });
    page.drawLine({ start: { x: M, y: H - 46 }, end: { x: W - M, y: H - 46 }, thickness: 0.5, color: muted });
    const label = rec.payment && rec.payment.mode === 'demo'
      ? `${agreement.draftLabel.toUpperCase()}  |  DEMO: NO PAYMENT COLLECTED`
      : agreement.draftLabel.toUpperCase();
    page.drawText(pdfSafe(label), { x: M, y: 30, size: 7.5, font: sans, color: clay });
  };
  const newPage = () => { page = doc.addPage([W, H]); y = H - 76; header(); };
  const need = (h) => { if (y - h < 56) newPage(); };
  const wrap = (text, font, size, width) => {
    const words = pdfSafe(text).split(/\s+/); const out = []; let line = '';
    for (const w of words) {
      const t = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(t, size) > width && line) { out.push(line); line = w; } else line = t;
    }
    if (line) out.push(line);
    return out;
  };
  const para = (text, { font = serif, size = 10.5, gap = 4, indent = 0, color = ink } = {}) => {
    for (const ln of wrap(text, font, size, CW - indent)) {
      need(size + 3); page.drawText(ln, { x: M + indent, y, size, font, color }); y -= size + 3;
    }
    y -= gap;
  };
  const ledger = (rows) => {
    for (const [k, v] of rows) {
      const lines = wrap(v, serif, 10.5, CW - 160);
      need(lines.length * 13.5 + 6);
      page.drawText(pdfSafe(k), { x: M, y, size: 9, font: sans, color: muted });
      lines.forEach((ln, i) => page.drawText(ln, { x: M + 160, y: y - i * 13.5, size: 10.5, font: serif, color: ink }));
      y -= lines.length * 13.5;
      page.drawLine({ start: { x: M, y: y + 7 }, end: { x: W - M, y: y + 7 }, thickness: 0.3, color: rgb(0.8, 0.78, 0.72) });
      y -= 9;
    }
    y -= 6;
  };
  const h2 = (t) => { need(30); y -= 6; page.drawText(pdfSafe(t.toUpperCase()), { x: M, y, size: 9, font: sans, color: muted }); y -= 16; };

  newPage();
  for (const ln of wrap(agreement.title, serifB, 18, CW)) { page.drawText(ln, { x: M, y, size: 18, font: serifB, color: ink }); y -= 22; }
  para(`Version ${agreement.version}. Reservation reference ${rec.id}.`, { font: sans, size: 9, color: muted, gap: 10 });

  h2('Parties'); ledger(agreement.parties);
  h2('Property and terms'); ledger(agreement.terms);
  h2('Agreement');
  agreement.clauses.forEach(([h, t], i) => {
    need(30);
    para(`${i + 1}. ${h}.`, { font: serifB, size: 10.5, gap: 1 });
    para(t, { gap: 8 });
  });

  h2('Payment');
  const p = rec.payment || {};
  ledger([
    ['Reservation fee', `$${(RESERVATION_FEE_CENTS / 100).toFixed(2)}`],
    ['Payment method', p.mode === 'demo' ? 'Demo checkout, no card charged' : `Stripe (${p.mode})`],
    ['Payment reference', p.reference || 'n/a'],
    ['Recorded', p.paidAt || 'n/a'],
  ]);

  need(190); h2('Buyer signature');
  if (sigPngBytes) {
    const img = await doc.embedPng(sigPngBytes);
    const scale = Math.min(220 / img.width, 70 / img.height, 1);
    page.drawImage(img, { x: M, y: y - img.height * scale, width: img.width * scale, height: img.height * scale });
    y -= 74;
  } else {
    const ital = await doc.embedFont(StandardFonts.TimesRomanItalic);
    y -= 30;
    page.drawText(pdfSafe(`/s/ ${rec.signature.typedName}`), { x: M + 4, y: y + 6, size: 20, font: ital, color: ink });
    y -= 6;
  }
  page.drawLine({ start: { x: M, y }, end: { x: M + 260, y }, thickness: 0.6, color: ink });
  y -= 13;
  page.drawText(pdfSafe(rec.signature.typedName), { x: M, y, size: 10.5, font: serif, color: ink });
  page.drawText(pdfSafe(`Signed ${rec.signedAtDisplay}`), { x: M + 280, y, size: 9, font: sans, color: muted });
  y -= 30;
  page.drawLine({ start: { x: M, y }, end: { x: M + 260, y }, thickness: 0.6, color: ink });
  y -= 13;
  page.drawText(pdfSafe(`${SELLER.name}, Seller (countersignature pending)`), { x: M, y, size: 10.5, font: serif, color: ink });
  y -= 24;

  h2('Audit trail');
  ledger([
    ['Reservation started', rec.createdAt],
    ['Fee recorded', p.paidAt || 'n/a'],
    ['Agreement signed', rec.signedAt],
    ['Signer email', rec.buyer.email],
    ['Signer IP', rec.signature.ip || 'n/a'],
    ['Signature method', rec.signature.method || 'drawn signature'],
    ['Acknowledgements', rec.signature.acknowledgements.join('; ')],
    ['Document hash (SHA-256)', `${rec.agreementHash.slice(0, 32)} ${rec.agreementHash.slice(32)}`],
  ]);
  return await doc.save();
}

// ---------- handler ----------
export default async function handler(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, error: 'Method not allowed' }); }
  if (!process.env.BLOB_READ_WRITE_TOKEN) return res.status(503).json({ ok: false, error: 'Reservations are offline right now. Please try again later.' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  if (!body || typeof body !== 'object') return res.status(400).json({ ok: false, error: 'Invalid request.' });
  const action = clip(body.action, 20);

  try {
    // 1. Start: buyer details for a chosen property
    if (action === 'start') {
      const property = getProperty(clip(body.propertyId, 60));
      if (!property) return res.status(400).json({ ok: false, error: 'Please choose a property.' });
      const b = body.buyer || {};
      const buyer = {
        name: clip(b.name, 120), email: clip(b.email, 160), phone: clip(b.phone, 40),
        street: clip(b.street, 160), city: clip(b.city, 80), state: clip(b.state, 40), zip: clip(b.zip, 12),
        vesting: clip(b.vesting, 160), consentToCallsAndTexts: b.consent === true,
      };
      if (!buyer.name) return res.status(400).json({ ok: false, error: 'Please enter your full legal name.' });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyer.email)) return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
      if (buyer.phone.replace(/\D/g, '').length < 10) return res.status(400).json({ ok: false, error: 'Please enter a valid phone number.' });
      buyer.address = buyer.street && buyer.city && buyer.state && buyer.zip
        ? `${buyer.street}, ${buyer.city}, ${buyer.state} ${buyer.zip}`
        : 'Provided with final documents';
      const token = randomBytes(24).toString('base64url');
      const rec = {
        id: newId(), status: 'started', createdAt: new Date().toISOString(),
        propertyId: property.id, property: { title: property.title, apn: property.apn, place: property.place },
        buyer, tokenHash: sha256(token), paymentMode: stripeMode(),
        tracking: typeof body.tracking === 'object' && body.tracking ? Object.fromEntries(Object.entries(body.tracking).slice(0, 10).map(([k, v]) => [clip(k, 40), clip(v, 200)])) : {},
        client: { ip: clip(String(req.headers['x-forwarded-for'] || '').split(',')[0], 60), userAgent: clip(req.headers['user-agent'], 300) },
      };
      await saveRecord(rec);
      return res.status(200).json({ ok: true, id: rec.id, token, paymentMode: rec.paymentMode });
    }

    const rec = await loadRecord(clip(body.id, 40));
    if (!rec || !tokenOk(rec, body.token)) return res.status(404).json({ ok: false, error: 'Reservation not found. Please start again.' });

    if (action === 'status') return res.status(200).json({ ok: true, reservation: publicView(rec), paymentMode: stripeMode() });

    // 2. Checkout: demo, or a Stripe Checkout session
    if (action === 'checkout') {
      if (rec.payment && rec.payment.status === 'paid') return res.status(200).json({ ok: true, alreadyPaid: true });
      const mode = stripeMode();
      if (mode === 'blocked') return res.status(503).json({ ok: false, error: 'Payments are not configured. Please contact us.' });
      if (mode === 'demo') {
        rec.payment = { mode: 'demo', status: 'paid', amountCents: RESERVATION_FEE_CENTS, reference: `DEMO-${randomBytes(4).toString('hex').toUpperCase()}`, paidAt: new Date().toISOString(), note: 'Demo checkout. No card was charged.' };
        rec.status = 'fee_recorded';
        await saveRecord(rec);
        return res.status(200).json({ ok: true, demo: true, reference: rec.payment.reference });
      }
      const o = origin(req);
      const session = await stripe('checkout/sessions', 'POST', {
        mode: 'payment',
        client_reference_id: rec.id,
        customer_email: rec.buyer.email,
        'line_items[0][quantity]': '1',
        'line_items[0][price_data][currency]': 'usd',
        'line_items[0][price_data][unit_amount]': String(RESERVATION_FEE_CENTS),
        'line_items[0][price_data][product_data][name]': `Reservation fee: ${rec.property.title}`,
        'line_items[0][price_data][product_data][description]': 'Non-refundable. Covers title transfer and admin.',
        'metadata[reservation_id]': rec.id,
        success_url: `${o}/reserve.html?rid=${rec.id}&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${o}/reserve.html?rid=${rec.id}&canceled=1`,
      });
      rec.payment = { mode, status: 'pending', sessionId: session.id, amountCents: RESERVATION_FEE_CENTS };
      await saveRecord(rec);
      return res.status(200).json({ ok: true, url: session.url });
    }

    // 3. Confirm a Stripe payment after redirect
    if (action === 'confirm') {
      if (rec.payment && rec.payment.status === 'paid') return res.status(200).json({ ok: true });
      const sid = clip(body.sessionId, 200);
      if (!rec.payment || rec.payment.sessionId !== sid) return res.status(400).json({ ok: false, error: 'Payment not found.' });
      const s = await stripe(`checkout/sessions/${encodeURIComponent(sid)}`);
      if (s.payment_status !== 'paid' || s.client_reference_id !== rec.id || s.amount_total !== RESERVATION_FEE_CENTS) {
        return res.status(402).json({ ok: false, error: 'Payment has not completed.' });
      }
      rec.payment = { ...rec.payment, status: 'paid', reference: s.payment_intent || s.id, paidAt: new Date().toISOString() };
      rec.status = 'fee_recorded';
      await saveRecord(rec);
      return res.status(200).json({ ok: true });
    }

    // 4. Sign the agreement and produce the PDF
    if (action === 'sign') {
      if (!rec.payment || rec.payment.status !== 'paid') return res.status(402).json({ ok: false, error: 'The reservation fee has not been recorded yet.' });
      if (rec.signedAt) return res.status(409).json({ ok: false, error: 'This agreement is already signed.' });
      const typedName = clip(body.typedName, 120);
      if (!typedName) return res.status(400).json({ ok: false, error: 'Please type your full legal name.' });
      const acks = Array.isArray(body.acknowledgements) ? body.acknowledgements.slice(0, 6).map((a) => clip(a, 400)).filter(Boolean) : [];
      if (acks.length < 1) return res.status(400).json({ ok: false, error: 'Please tick the box to confirm.' });
      const typedOnly = body.typedOnly === true;
      let sigBytes = null;
      if (!typedOnly) {
        const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(body.signaturePng || ''));
        if (!m || m[1].length > 400000) return res.status(400).json({ ok: false, error: 'Please sign in the box, or use your typed name.' });
        sigBytes = Buffer.from(m[1], 'base64');
      }

      const property = getProperty(rec.propertyId);
      const agreement = buildAgreement(property, rec.buyer);
      const text = agreementText(agreement);
      const now = new Date();
      rec.agreementVersion = agreement.version;
      rec.agreementHash = sha256(text);
      rec.signedAt = now.toISOString();
      rec.signedAtDisplay = now.toLocaleString('en-US', { timeZone: 'America/Denver', dateStyle: 'long', timeStyle: 'short' }) + ' MT';
      rec.signature = {
        typedName, acknowledgements: acks, method: typedOnly ? 'typed name' : 'drawn signature',
        ip: clip(String(req.headers['x-forwarded-for'] || '').split(',')[0], 60),
        userAgent: clip(req.headers['user-agent'], 300),
      };
      const pdf = await buildPdf(rec, agreement, sigBytes);
      if (sigBytes) await put(`reservations/${rec.id}/signature.png`, sigBytes, { access: 'private', contentType: 'image/png', addRandomSuffix: false, allowOverwrite: true });
      await put(`reservations/${rec.id}/agreement.pdf`, Buffer.from(pdf), { access: 'private', contentType: 'application/pdf', addRandomSuffix: false, allowOverwrite: true });
      await put(`reservations/${rec.id}/agreement.txt`, text, { access: 'private', contentType: 'text/plain', addRandomSuffix: false, allowOverwrite: true });
      rec.status = 'signed';
      rec.files = sigBytes ? ['agreement.pdf', 'agreement.txt', 'signature.png'] : ['agreement.pdf', 'agreement.txt'];
      await saveRecord(rec);
      console.log(`reservation signed ${rec.id}`);
      return res.status(200).json({ ok: true, id: rec.id, signedAt: rec.signedAtDisplay, demo: rec.payment.mode === 'demo', pdfBase64: Buffer.from(pdf).toString('base64') });
    }

    return res.status(400).json({ ok: false, error: 'Unknown action.' });
  } catch (err) {
    console.error('reserve error', action, err && err.message);
    return res.status(500).json({ ok: false, error: 'Something went wrong. Please try again.' });
  }
}
