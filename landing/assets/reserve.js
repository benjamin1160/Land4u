import { PROPERTIES, getProperty, termRows, hasExamples, EXAMPLE_NOTE, money } from './properties.js';
import { buildAgreement } from './agreement.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KEY = 'app-reservation-v2';
const params = new URLSearchParams(location.search);
const PREVIEW = params.has('preview');

let st = {};
try { st = PREVIEW ? {} : JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch { st = {}; }
const save = () => { if (PREVIEW) return; try { sessionStorage.setItem(KEY, JSON.stringify(st)); } catch {} };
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
const fail = (el, msg) => { const m = $(el); m.textContent = msg; m.classList.add('show'); m.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
const clear = (el) => $(el).classList.remove('show');

// ---------- layout ----------
const BAR_LABEL = { 1: 'Continue to payment', 2: 'Pay $250', 3: 'Sign and reserve' };
function go(n) {
  st.step = n; save();
  document.querySelectorAll('.step').forEach((s) => { s.hidden = Number(s.dataset.step) !== n; });
  document.querySelectorAll('#steps li').forEach((li) => {
    const s = Number(li.dataset.s); li.className = s === n ? 'on' : s < n ? 'done' : '';
  });
  $('#bar').style.width = `${Math.min(n, 3) / 3 * 100}%`;
  $('#ref-top').textContent = st.id ? st.id : '';
  $('#cobar').hidden = n >= 4;
  $('#cobar-btn').textContent = n === 2 && demo() ? 'Pay $250 (demo)' : BAR_LABEL[n] || 'Continue';
  renderSummary();
  if (n === 3) renderSign();
  window.scrollTo({ top: 0 });
}
const demo = () => (st.paymentMode || 'demo') === 'demo';
document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => go(Number(b.dataset.back))));
$('#cobar-btn').addEventListener('click', () => {
  if (st.step === 1) $('#f1').requestSubmit();
  else if (st.step === 2) $('#pay').click();
  else if (st.step === 3) $('#f3').requestSubmit();
});

const wide = window.matchMedia('(min-width: 860px)');
function renderSummary() {
  const p = getProperty(st.propertyId);
  const rows = Object.fromEntries(termRows(p));
  const locked = !!st.id;
  const picker = locked ? '' : `<select id="pick" aria-label="Change parcel">${PROPERTIES.map((x) => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select>`;
  const show = ['APN', 'Acreage', 'Purchase price', 'Down payment', 'Monthly payment', 'Term'];
  $('#summary').innerHTML = `
    <div class="sum-head"><h2>${esc(p.title)}</h2>${picker}</div>
    <details class="sum-det" ${wide.matches ? 'open' : ''}>
      <summary><span>${esc(money(p.monthly))}/mo · ${esc(p.acres)} acres</span><span class="sum-tog">Details</span></summary>
      <div class="sum-place">${esc(p.place)}${p.listingUrl ? ` · <a href="${esc(p.listingUrl)}" target="_blank" rel="noopener">Land.com listing</a>` : ''}</div>
      <div class="sum-rows">${show.map((k) => `<div class="sum-row"><span>${esc(k)}</span><span class="v">${esc(rows[k])}</span></div>`).join('')}</div>
    </details>
    <div class="sum-total"><span>Reservation fee due today</span><span class="v">$250.00</span></div>
    ${hasExamples(p) ? `<div class="sum-ex">${esc(EXAMPLE_NOTE)}</div>` : ''}`;
  const pick = $('#pick');
  if (pick) pick.addEventListener('change', () => { st.propertyId = pick.value; save(); renderSummary(); });
}

// ---------- 1. details ----------
const f1 = $('#f1');
if (st.buyer) ['name', 'email', 'phone'].forEach((k) => { if (st.buyer[k]) f1.elements[k].value = st.buyer[k]; });
f1.addEventListener('submit', async (e) => {
  e.preventDefault(); clear('#m1');
  const v = (k) => f1.elements[k].value.trim();
  const buyer = { name: v('name'), email: v('email'), phone: v('phone'), consent: f1.elements.consent.checked };
  if (!buyer.name) return fail('#m1', 'Please enter your full legal name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyer.email)) return fail('#m1', 'Please enter a valid email address.');
  if (buyer.phone.replace(/\D/g, '').length < 10) return fail('#m1', 'Please enter a valid phone number.');
  st.buyer = buyer;
  if (PREVIEW || st.id) { save(); setupPay(); return go(st.paid ? 3 : 2); }
  busy(true);
  try {
    const d = await api('start', { propertyId: st.propertyId, buyer, tracking: st.tracking });
    Object.assign(st, { id: d.id, token: d.token, paymentMode: d.paymentMode });
    save(); setupPay(); go(2);
  } catch (err) { fail('#m1', err.message); }
  busy(false);
});

function busy(on, label) {
  const b = $('#cobar-btn'); b.disabled = on;
  if (on) b.textContent = label || 'Please wait…'; else b.textContent = st.step === 2 && demo() ? 'Pay $250 (demo)' : BAR_LABEL[st.step] || 'Continue';
  document.querySelectorAll('.co-desk').forEach((x) => { x.disabled = on; });
}

// ---------- 2. payment ----------
function setupPay() {
  $('#pay-demo').hidden = !demo();
  $('#pay-stripe').hidden = demo();
  $('#pay').textContent = demo() ? 'Pay $250 (demo, no charge)' : 'Continue to secure payment';
}
$('#pay').addEventListener('click', async () => {
  clear('#m2');
  if (PREVIEW) { st.paid = true; st.demo = true; return go(3); }
  busy(true, 'Processing…');
  try {
    const d = await api('checkout');
    if (d.url) { location.href = d.url; return; }
    st.paid = true; st.demo = !!d.demo; save(); busy(false); go(3);
  } catch (err) { busy(false); fail('#m2', err.message); }
});

// ---------- 3. sign ----------
function renderSign() {
  const p = getProperty(st.propertyId);
  const rows = Object.fromEntries(termRows(p));
  const key = ['Purchase price', 'Down payment', 'Monthly payment', 'Term', 'Interest', 'Reservation fee'];
  $('#keyterms').innerHTML = key.map((k) => `<div><span>${esc(k)}</span><b>${esc(k === 'Reservation fee' ? '$250, non-refundable' : rows[k])}</b></div>`).join('')
    + (hasExamples(p) ? `<div class="ex">${esc(EXAMPLE_NOTE)}</div>` : '');
  const a = buildAgreement(p, { name: st.buyer && st.buyer.name, address: 'Provided with final documents' });
  const tbl = (r) => `<table>${r.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`;
  $('#doc').innerHTML = `<span class="draft">${esc(a.draftLabel)}${st.demo || PREVIEW ? ' · Demo, no payment collected' : ''}</span>
    <h2>${esc(a.title)}</h2><div class="meta">Ref. ${esc(st.id || 'PREVIEW')} · Version ${esc(a.version)}</div>
    <h3>Parties</h3>${tbl(a.parties)}<h3>Property and terms</h3>${tbl(a.terms)}
    <h3>Agreement</h3><ol>${a.clauses.map(([h, t]) => `<li><b>${esc(h)}.</b> ${esc(t)}</li>`).join('')}</ol>`;
  if (!$('#sname').value && st.buyer) $('#sname').value = st.buyer.name || '';
  requestAnimationFrame(sizePad);
}

// Signature pad: strokes are kept so a resize (e.g. the phone's address bar
// showing or hiding) redraws instead of wiping the signature.
const pad = $('#pad'); const box = $('#sigbox'); const ctx = pad.getContext('2d');
let strokes = []; let cur = null;
function sizePad() {
  const r = pad.getBoundingClientRect(); if (!r.width) return;
  const dpr = window.devicePixelRatio || 1;
  pad.width = Math.round(r.width * dpr); pad.height = Math.round(r.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  redraw();
}
function redraw() {
  const r = pad.getBoundingClientRect();
  ctx.clearRect(0, 0, r.width, r.height);
  ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#1E2320';
  for (const s of strokes) {
    if (s.length === 1) { ctx.beginPath(); ctx.arc(s[0][0] * r.width, s[0][1] * r.height, 1.2, 0, Math.PI * 2); ctx.fillStyle = '#1E2320'; ctx.fill(); continue; }
    ctx.beginPath(); ctx.moveTo(s[0][0] * r.width, s[0][1] * r.height);
    for (let i = 1; i < s.length; i++) ctx.lineTo(s[i][0] * r.width, s[i][1] * r.height);
    ctx.stroke();
  }
  $('#sig-hint').hidden = strokes.length > 0;
}
const rel = (e) => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
function start(e) {
  if (e.button !== undefined && e.button > 0) return;
  e.preventDefault();
  document.body.classList.add('signing');
  try { pad.setPointerCapture(e.pointerId); } catch {}
  cur = [rel(e)]; strokes.push(cur); redraw();
}
function move(e) {
  if (!cur) return; e.preventDefault();
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ev of evs) cur.push(rel(ev));
  redraw();
}
function end() { cur = null; document.body.classList.remove('signing'); }
pad.addEventListener('pointerdown', start);
pad.addEventListener('pointermove', move);
pad.addEventListener('pointerup', end);
pad.addEventListener('pointercancel', end);
// iOS Safari: stop the page from scrolling or zooming while the finger is on the pad.
['touchstart', 'touchmove', 'touchend'].forEach((t) => box.addEventListener(t, (e) => { e.preventDefault(); }, { passive: false }));
$('#clear').addEventListener('click', () => { strokes = []; redraw(); });
window.addEventListener('resize', () => { if (st.step === 3) sizePad(); });
$('#typed-only').addEventListener('change', (e) => { box.classList.toggle('off', e.target.checked); });

$('#f3').addEventListener('submit', async (e) => {
  e.preventDefault(); clear('#m3');
  if (!$('#ack').checked) return fail('#m3', 'Please tick the box to confirm you have read the agreement.');
  const typedName = $('#sname').value.trim();
  if (!typedName) return fail('#m3', 'Please type your full legal name.');
  const typedOnly = $('#typed-only').checked;
  if (!typedOnly && strokes.length === 0) return fail('#m3', 'Please sign in the box, or tick "Use my typed name".');
  if (PREVIEW) { $('#ref').textContent = 'PREVIEW'; $('#demo-done').hidden = false; $('#pdf').removeAttribute('href'); $('#pdf').textContent = 'PDF is created on a real reservation'; return go(4); }
  busy(true, 'Signing…');
  try {
    const d = await api('sign', {
      typedName, typedOnly,
      acknowledgements: [$('#ack').nextElementSibling.textContent.trim()],
      signaturePng: typedOnly ? null : pad.toDataURL('image/png'),
    });
    const bytes = Uint8Array.from(atob(d.pdfBase64), (c) => c.charCodeAt(0));
    $('#pdf').href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    $('#pdf').download = `${d.id}-reservation-agreement.pdf`;
    $('#ref').textContent = d.id;
    $('#demo-done').hidden = !d.demo;
    busy(false); go(4);
    try { sessionStorage.removeItem(KEY); } catch {}
  } catch (err) { busy(false); fail('#m3', err.message); }
});

// ---------- start ----------
(async function init() {
  setupPay();
  if (PREVIEW) {
    $('#preview-banner').hidden = false;
    const n = Number(params.get('preview')) || 1;
    st.buyer = { name: 'Jane Sample', email: 'jane@example.com', phone: '555 555 0100' };
    if (n > 1) ['name', 'email', 'phone'].forEach((k) => { f1.elements[k].value = st.buyer[k]; });
    st.demo = true; return go(Math.min(Math.max(n, 1), 3));
  }
  const sid = params.get('session_id');
  if (sid && st.id && params.get('rid') === st.id) {
    try { await api('confirm', { sessionId: sid }); st.paid = true; save(); history.replaceState(null, '', '/reserve.html'); return go(3); }
    catch (err) { go(2); return fail('#m2', err.message); }
  }
  if (params.get('canceled') && st.id) { go(2); return fail('#m2', 'Payment was canceled. You can try again.'); }
  if (st.id) {
    try {
      const d = await api('status');
      st.paymentMode = d.paymentMode;
      st.paid = !!(d.reservation.payment && d.reservation.payment.status === 'paid');
      st.demo = !!(d.reservation.payment && d.reservation.payment.mode === 'demo');
      save(); setupPay();
      if (d.reservation.signed) { sessionStorage.removeItem(KEY); st = { propertyId: st.propertyId }; return go(1); }
      return go(st.paid ? 3 : 2);
    } catch { st = { propertyId: st.propertyId, tracking: st.tracking }; save(); }
  }
  go(1);
})();
