import { PROPERTIES, getProperty, termRows, hasExamples } from './properties.js';
import { buildAgreement } from './agreement.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KEY = 'app-reservation';
const params = new URLSearchParams(location.search);

let st = {};
try { st = JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch { st = {}; }
const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(st)); } catch {} };
if (params.get('p') && getProperty(params.get('p')) && !st.id) st.propertyId = params.get('p');
if (!st.propertyId) st.propertyId = PROPERTIES[0].id;
if (!st.tracking) st.tracking = Object.fromEntries([...params].filter(([k]) => /^(utm_|fbclid|gclid)/.test(k)));

async function api(action, data = {}) {
  const r = await fetch('/api/reserve', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, id: st.id, token: st.token, ...data }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.error || 'Something went wrong. Please try again.');
  return d;
}
const fail = (el, e) => { const m = $(el); m.textContent = e.message || String(e); m.classList.add('show'); };
const clearMsg = (el) => $(el).classList.remove('show');

// ---------- steps ----------
function go(n) {
  st.step = n; save();
  document.querySelectorAll('.step').forEach((s) => { s.hidden = Number(s.dataset.step) !== n; });
  document.querySelectorAll('#stepper li').forEach((li) => {
    const s = Number(li.dataset.s);
    li.className = s === n ? 'on' : s < n ? 'done' : '';
  });
  $('#ref-top').textContent = st.id ? `Ref. ${st.id}` : '';
  renderSummary();
  if (n === 4) renderDoc();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); go(Number(b.dataset.back)); }));

function renderSummary() {
  const p = getProperty(st.propertyId);
  const rows = termRows(p).filter(([k]) => k !== 'Property');
  $('#summary').innerHTML = `<div class="head">${esc(p.title)}</div>` +
    rows.map(([k, v]) => `<div class="row${k === 'Reservation fee' ? ' tot' : ''}"><span class="k">${esc(k)}</span><span class="v">${esc(k === 'Reservation fee' ? '$250 non-refundable' : v)}</span></div>`).join('') +
    (p.listingUrl ? `<div class="row"><span class="k">Listing</span><span class="v"><a href="${esc(p.listingUrl)}" target="_blank" rel="noopener">Land.com</a></span></div>` : '');
  $('#ex-note').hidden = !hasExamples(p);
}

// 1. parcel
function renderChoices() {
  const locked = !!st.id;
  $('#choices').innerHTML = PROPERTIES.map((p) => `
    <label class="choice${p.id === st.propertyId ? ' sel' : ''}">
      <input type="radio" name="prop" value="${p.id}" ${p.id === st.propertyId ? 'checked' : ''} ${locked ? 'disabled' : ''}>
      <span><span class="t">${esc(p.title)}</span><br><span class="s">${esc(p.place)}${p.apn ? ' · APN ' + esc(p.apn) : ''}</span><br><span class="p">${esc(p.priceLine)}</span></span>
    </label>`).join('') + (locked ? '<p class="muted" style="font-size:.85rem">This reservation is for the parcel above. To reserve a different parcel, start a new reservation from the home page.</p>' : '');
  document.querySelectorAll('input[name=prop]').forEach((r) => r.addEventListener('change', () => { st.propertyId = r.value; save(); renderChoices(); renderSummary(); }));
}
$('#to2').addEventListener('click', () => go(st.id ? (st.paid ? 4 : 3) : 2));

// 2. buyer
const bf = $('#buyer');
if (st.buyer) for (const [k, v] of Object.entries(st.buyer)) { if (bf.elements[k] && typeof v === 'string') bf.elements[k].value = v; }
bf.addEventListener('submit', async (e) => {
  e.preventDefault(); clearMsg('#m2');
  const v = (n) => bf.elements[n].value.trim();
  const buyer = { name: v('name'), email: v('email'), phone: v('phone'), street: v('street'), city: v('city'), state: v('state'), zip: v('zip'), vesting: v('vesting'), consent: bf.elements.consent.checked };
  if (!buyer.name) return fail('#m2', new Error('Please enter your full legal name.'));
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyer.email)) return fail('#m2', new Error('Please enter a valid email address.'));
  if (buyer.phone.replace(/\D/g, '').length < 10) return fail('#m2', new Error('Please enter a valid phone number.'));
  if (!buyer.street || !buyer.city || !buyer.state || !buyer.zip) return fail('#m2', new Error('Please enter your full mailing address.'));
  if (st.id) { go(st.paid ? 4 : 3); return; }
  const btn = $('#to3'); btn.disabled = true;
  try {
    const d = await api('start', { propertyId: st.propertyId, buyer, tracking: st.tracking });
    Object.assign(st, { id: d.id, token: d.token, paymentMode: d.paymentMode, buyer: { ...buyer, address: `${buyer.street}, ${buyer.city}, ${buyer.state} ${buyer.zip}` } });
    save(); setupPay(); go(3);
  } catch (err) { fail('#m2', err); }
  btn.disabled = false;
});

// 3. fee
function setupPay() {
  const demo = (st.paymentMode || 'demo') === 'demo';
  $('#pay-demo').hidden = !demo;
  $('#pay-stripe').hidden = demo;
  $('#pay').textContent = demo ? 'Pay $250 (demo, no charge)' : 'Continue to payment';
}
$('#pay').addEventListener('click', async () => {
  clearMsg('#m3'); const btn = $('#pay'); btn.disabled = true;
  try {
    const d = await api('checkout');
    if (d.url) { location.href = d.url; return; }
    st.paid = true; st.demo = !!d.demo; save(); go(4);
  } catch (err) { fail('#m3', err); }
  btn.disabled = false;
});

// 4. agreement
function renderDoc() {
  const a = buildAgreement(getProperty(st.propertyId), st.buyer);
  const tbl = (rows) => `<table>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`;
  $('#doc').innerHTML = `
    <span class="draft">${esc(a.draftLabel)}${st.demo ? ' · Demo, no payment collected' : ''}</span>
    <h2>${esc(a.title)}</h2>
    <div class="meta">Ref. ${esc(st.id || '')} · Version ${esc(a.version)}</div>
    <h3>Parties</h3>${tbl(a.parties)}
    <h3>Property and terms</h3>${tbl(a.terms)}
    <h3>Agreement</h3>
    <ol>${a.clauses.map(([h, t]) => `<li><b>${esc(h)}.</b> ${esc(t)}</li>`).join('')}</ol>`;
  $('#s-date').textContent = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  sizePad();
}

// signature pad
const pad = $('#pad'); const ctx = pad.getContext('2d'); let drawing = false; let inked = false; let last = null;
function sizePad() {
  const r = pad.getBoundingClientRect(); if (!r.width) return;
  const dpr = window.devicePixelRatio || 1;
  pad.width = Math.round(r.width * dpr); pad.height = Math.round(r.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#1E2320';
  inked = false;
}
const pt = (e) => { const r = pad.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
pad.addEventListener('pointerdown', (e) => { drawing = true; last = pt(e); pad.setPointerCapture(e.pointerId); e.preventDefault(); });
pad.addEventListener('pointermove', (e) => {
  if (!drawing) return; const p = pt(e);
  ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p; inked = true;
});
['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => pad.addEventListener(t, () => { drawing = false; }));
$('#clear').addEventListener('click', () => { ctx.clearRect(0, 0, pad.width, pad.height); inked = false; });
window.addEventListener('resize', () => { if (st.step === 4 && !inked) sizePad(); });

$('#sign').addEventListener('submit', async (e) => {
  e.preventDefault(); clearMsg('#m4');
  const acks = [...document.querySelectorAll('input[name=ack]')];
  if (acks.some((a) => !a.checked)) return fail('#m4', new Error('Please tick each box to confirm.'));
  const typedName = $('#s-name').value.trim();
  if (!typedName) return fail('#m4', new Error('Please type your full legal name.'));
  if (!inked) return fail('#m4', new Error('Please draw your signature in the box.'));
  const btn = $('#sign-btn'); btn.disabled = true; btn.textContent = 'Signing…';
  try {
    const d = await api('sign', { typedName, acknowledgements: acks.map((a) => a.value), signaturePng: pad.toDataURL('image/png') });
    const bytes = Uint8Array.from(atob(d.pdfBase64), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    $('#pdf').href = url; $('#pdf').download = `${d.id}-reservation-agreement.pdf`;
    $('#ref').textContent = d.id;
    $('#demo-done').hidden = !d.demo;
    st.signed = true; save();
    go(5);
    try { sessionStorage.removeItem(KEY); } catch {}
  } catch (err) { fail('#m4', err); }
  btn.disabled = false; btn.textContent = 'Sign agreement';
});

// ---------- start ----------
(async function init() {
  renderChoices(); setupPay();
  const sid = params.get('session_id');
  if (sid && st.id && params.get('rid') === st.id) {
    try { await api('confirm', { sessionId: sid }); st.paid = true; save(); history.replaceState(null, '', '/reserve.html'); go(4); return; }
    catch (err) { go(3); fail('#m3', err); return; }
  }
  if (params.get('canceled') && st.id) { go(3); fail('#m3', new Error('Payment was canceled. You can try again.')); return; }
  if (st.id && !st.signed) {
    try {
      const d = await api('status');
      st.paymentMode = d.paymentMode; st.paid = !!(d.reservation.payment && d.reservation.payment.status === 'paid');
      st.demo = !!(d.reservation.payment && d.reservation.payment.mode === 'demo');
      save(); setupPay();
      if (d.reservation.signed) { sessionStorage.removeItem(KEY); st = { propertyId: st.propertyId }; go(1); return; }
      go(st.paid ? 4 : 3); return;
    } catch { st = { propertyId: st.propertyId, tracking: st.tracking }; save(); }
  }
  go(1);
})();
