const $ = (s) => document.querySelector(s);
const money = (n) => '₦' + Number(n || 0).toLocaleString('en-NG');
const sessionId = localStorage.getItem('replydesk-session') || (() => {
  const v = 's-' + Math.random().toString(36).slice(2, 10);
  localStorage.setItem('replydesk-session', v); return v;
})();
let lastCustomerMessage = '';
let currentOrderId = null;
let lastTranscript = ''; // only ever set from real speech recognition
let inboxFilter = 'all';

async function api(path, opts = {}) {
  const pin = sessionStorage.getItem('replydesk-seller-pin') || '';
  const r = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', ...(pin ? { 'x-seller-pin': pin } : {}), ...(opts.headers || {}) } });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || ('Request failed: ' + r.status));
  return data;
}

/* tabs */
document.querySelectorAll('.tab').forEach(btn => btn.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b === btn));
  document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + btn.dataset.tab));
  if (btn.dataset.tab === 'dashboard') loadOrders();
  if (btn.dataset.tab === 'catalogue') loadProducts();
}));

/* stats */
async function loadStats() {
  try {
    const s = await api('/api/stats');
    $('#st-products').textContent = s.products;
    $('#st-orders').textContent = s.orders;
    $('#st-pending').textContent = s.pending;
    $('#st-revenue').textContent = money(s.revenue);
  } catch {}
}

/* chat */
function addMsg(from, text, product) {
  const div = document.createElement('div');
  div.className = 'msg ' + from;
  div.textContent = text;
  if (product) {
    const c = document.createElement('span');
    c.className = 'cite';
    c.textContent = `Source: catalogue → ${product.name} · ${money(product.price)} · stock ${product.stock}`;
    div.appendChild(c);
  }
  if (from !== 'customer' && 'speechSynthesis' in window) {
    const b = document.createElement('button');
    b.className = 'speak'; b.textContent = '🔊 Read reply';
    b.addEventListener('click', () => {
      speechSynthesis.cancel();
      speechSynthesis.speak(new SpeechSynthesisUtterance(text.replace(/[✅•]/g, '')));
    });
    div.appendChild(document.createElement('br')); div.appendChild(b);
  }
  $('#messages').appendChild(div);
  div.scrollIntoView({ behavior: 'smooth', block: 'end' });
  return div;
}

async function sendChat(text) {
  lastCustomerMessage = text;
  addMsg('customer', text);
  $('#handover-row').hidden = true;
  try {
    const r = await api('/api/chat', { method: 'POST', body: JSON.stringify({ sessionId, message: text }) });
    addMsg('agent', r.reply + (r.ai === 'fireworks' ? '\n\n🤖 Fireworks AI (catalogue-grounded)' : ''), r.product);
    if (r.handover) $('#handover-row').hidden = false;
    if (r.order) { currentOrderId = r.order.id; loadStats(); }
  } catch (e) { addMsg('agent', 'Network wahala: ' + e.message + '. Try again.'); }
}

$('#chat-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('#chat-input').value.trim();
  if (!v) return;
  $('#chat-input').value = '';
  sendChat(v);
});
document.querySelectorAll('.quick button').forEach(b => b.addEventListener('click', () => sendChat(b.dataset.q)));

$('#handover-btn').addEventListener('click', async () => {
  try {
    const r = await api('/api/handover', { method: 'POST', body: JSON.stringify({ sessionId, message: lastCustomerMessage }) });
    $('#handover-row').hidden = true;
    addMsg('agent', r.reply);
    loadStats();
  } catch (e) { addMsg('agent', 'Handover fail: ' + e.message); }
});

/* voice note input */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
if (!SR) {
  $('#mic-note').textContent = '🎙️ Voice-note input no dey supported for this browser — type your message instead. (Chrome/Edge support am.)';
  $('#mic-btn').addEventListener('click', () => { $('#mic-note').textContent = '🎙️ Mic no supported here. Type am, or open ReplyDesk for Chrome/Edge.'; });
} else {
  $('#mic-btn').addEventListener('click', () => {
    const rec = new SR();
    rec.lang = 'en-NG'; rec.interimResults = false;
    $('#mic-note').textContent = '🎙️ Listening… talk now (English or Pidgin).';
    rec.onresult = (e) => {
      const text = e.results[0][0].transcript;
      lastTranscript = text;
      const vt = $('#vn-transcript'); if (vt) vt.textContent = 'Transcript (from your browser speech recognition): “' + text + '”';
      $('#mic-note').textContent = '';
      $('#chat-input').value = text;
      sendChat(text); $('#chat-input').value = '';
    };
    rec.onerror = (e) => { $('#mic-note').textContent = '🎙️ Mic error: ' + e.error + '. Check mic permission, or type instead.'; };
    rec.onend = () => { if ($('#mic-note').textContent.includes('Listening')) $('#mic-note').textContent = ''; };
    rec.start();
  });
}

/* catalogue */
async function loadProducts() {
  const { products } = await api('/api/products');
  $('#product-list').innerHTML = products.map(p => `
    <div class="card">
      <h3>${escapeHtml(p.name)}</h3>
      <div class="price">${money(p.price)}</div>
      <p>${escapeHtml(p.description || '')}</p>
      <p class="note">Stock: ${p.stock}</p>
      <div class="row">
        <button data-edit="${p.id}">Edit</button>
        <button data-del="${p.id}" class="danger">Delete</button>
        <button data-buy="${escapeHtml(p.name)}" class="primary">Customer: order this</button>
      </div>
    </div>`).join('') || '<p class="note">No products yet. Add one above.</p>';
  document.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => {
    const p = products.find(x => x.id === b.dataset.edit);
    $('#pf-id').value = p.id; $('#pf-name').value = p.name; $('#pf-price').value = p.price;
    $('#pf-stock').value = p.stock; $('#pf-desc').value = p.description || '';
    $('#pf-submit').textContent = 'Save changes'; $('#pf-cancel').hidden = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }));
  document.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('Delete this product from catalogue?')) return;
    await api('/api/products/' + b.dataset.del, { method: 'DELETE' });
    loadProducts(); loadStats();
  }));
  document.querySelectorAll('[data-buy]').forEach(b => b.addEventListener('click', () => {
    document.querySelector('[data-tab="chat"]').click();
    sendChat('I wan buy ' + b.dataset.buy);
  }));
  loadStats();
}

$('#product-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = { name: $('#pf-name').value, price: Number($('#pf-price').value), stock: Number($('#pf-stock').value), description: $('#pf-desc').value };
  const editId = $('#pf-id').value;
  try {
    if (editId) await api('/api/products/' + editId, { method: 'PUT', body: JSON.stringify(payload) });
    else await api('/api/products', { method: 'POST', body: JSON.stringify(payload) });
    e.target.reset(); $('#pf-id').value = ''; $('#pf-stock').value = 1;
    $('#pf-submit').textContent = 'Add product'; $('#pf-cancel').hidden = true;
    loadProducts();
  } catch (err) { alert(err.message); }
});
$('#pf-cancel').addEventListener('click', () => {
  $('#product-form').reset(); $('#pf-id').value = ''; $('#pf-stock').value = 1;
  $('#pf-submit').textContent = 'Add product'; $('#pf-cancel').hidden = true;
});

/* dashboard */
function statusLabel(s) { return s.replace('_', ' '); }
async function loadOrders() {
  const q = ($('#inbox-search')?.value || '').trim();
  const params = new URLSearchParams({ filter: inboxFilter, q });
  const { orders, counts } = await api('/api/orders?' + params.toString());
  if (counts) for (const k of ['all','pending','approved','rejected','handovers']) {
    const el = $('#count-' + k); if (el) el.textContent = counts[k];
  }
  $('#order-list').innerHTML = orders.map(o => `
    <div class="card">
      <h3>${o.id} · ${escapeHtml(o.productName)} <span class="badge ${o.status}">${statusLabel(o.status)}</span>${o.type === 'handover' ? ' <span class="badge pending_approval">handover</span>' : ''}</h3>
      <p>${o.type === 'order' ? `${o.quantity} × ${money(o.unitPrice)} = <strong>${money(o.total)}</strong>` : 'Human handover request'}
      · ${escapeHtml(o.customer.name || '')} ${escapeHtml(o.customer.phone || '')}</p>
      <p class="note">${new Date(o.createdAt).toLocaleString()} ${o.customer.address ? '· ' + escapeHtml(o.customer.address) : ''}</p>
      ${o.voiceNote ? `<p class="note">🎙️ Voice note metadata attached (${o.voiceNote.durationSec}s, ${o.voiceNote.mimeType || 'audio'}, ${o.voiceNote.sizeBytes} bytes). Audio stayed in customer browser — not uploaded.${o.voiceNote.transcript ? ' Transcript: “' + escapeHtml(o.voiceNote.transcript) + '”' : ' No transcript (none was produced by speech recognition).'}</p>` : ''}
      <div class="row"><button data-open="${o.id}">Open / reply</button>${o.type === 'order' ? `<button data-receipt="${o.id}">🧾 Receipt</button>` : ''}</div>
    </div>`).join('') || '<p class="note">Nothing matches this filter/search. Try All, or clear the search.</p>';
  document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => openOrder(orders.find(o => o.id === b.dataset.open))));
  document.querySelectorAll('[data-receipt]').forEach(b => b.addEventListener('click', () => openReceipt(orders.find(o => o.id === b.dataset.receipt))));
  loadStats();
}
document.querySelectorAll('.filter-btn').forEach(b => b.addEventListener('click', () => {
  inboxFilter = b.dataset.filter;
  document.querySelectorAll('.filter-btn').forEach(x => x.classList.toggle('active', x === b));
  loadOrders();
}));
let searchTimer = null;
$('#inbox-search').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(loadOrders, 250); });
$('#refresh-orders').addEventListener('click', loadOrders);

function openOrder(o) {
  const box = $('#order-detail');
  box.hidden = false;
  box.innerHTML = `
    <h3>${o.id} — ${escapeHtml(o.productName)}</h3>
    <p>Status: <span class="badge ${o.status}">${statusLabel(o.status)}</span></p>
    ${o.type === 'order' ? `<p>${o.quantity} × ${money(o.unitPrice)} = <strong>${money(o.total)}</strong></p>` : ''}
    <p>Customer: ${escapeHtml(o.customer.name || '-')} · ${escapeHtml(o.customer.phone || '-')} · ${escapeHtml(o.customer.address || '-')}</p>
    <div id="detail-msgs">${o.messages.map(m => `<div class="msg ${m.from === 'customer' ? 'customer' : m.from}">${escapeHtml(m.from)}: ${escapeHtml(m.text)}</div>`).join('')}</div>
    <div class="row">
      <button class="primary" id="approve-btn">✅ Approve payment</button>
      <button class="danger" id="reject-btn">Reject</button>
      <button id="pending-btn">Back to pending</button>
      ${o.type === 'order' ? '<button id="detail-receipt-btn">🧾 Receipt</button>' : ''}
    </div>
    <form id="takeover-form" class="row">
      <input id="takeover-input" placeholder="Human takeover reply to customer…">
      <button class="primary" type="submit">Send as seller</button>
    </form>`;
  const setStatus = async (status) => {
    const r = await api(`/api/orders/${o.id}/status`, { method: 'POST', body: JSON.stringify({ status }) });
    openOrder(r.order); loadOrders();
    if (currentOrderId === o.id) addMsg('seller', r.order.messages[r.order.messages.length - 1].text);
  };
  $('#approve-btn').addEventListener('click', () => setStatus('approved'));
  $('#reject-btn').addEventListener('click', () => setStatus('rejected'));
  $('#pending-btn').addEventListener('click', () => setStatus('pending_approval'));
  const drb = $('#detail-receipt-btn'); if (drb) drb.addEventListener('click', () => openReceipt(o));
  $('#takeover-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = $('#takeover-input').value.trim();
    if (!text) return;
    const r = await api(`/api/orders/${o.id}/reply`, { method: 'POST', body: JSON.stringify({ message: text }) });
    openOrder(r.order);
    if (currentOrderId === o.id) addMsg('seller', text);
  });
  box.scrollIntoView({ behavior: 'smooth' });
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}


/* ===== Sprint 2: receipt, tracking, voice note ===== */
function buildReceiptText(o) {
  if (o.receipt) return o.receipt; // server-built text from /api/track
  const lines = [
    'ReplyDesk receipt',
    `Order ID: ${o.id}`,
    `Date: ${new Date(o.createdAt).toLocaleString('en-NG')}`,
    `Customer: ${o.customer.name || '-'}`,
    `Phone: ${o.customer.phone || '-'}`,
    o.customer.address ? `Delivery address: ${o.customer.address}` : null,
    '---',
    o.type === 'order' ? `${o.quantity} x ${o.productName} @ ${money(o.unitPrice)} = ${money(o.total)}` : 'Human handover request (no items)',
    `Total: ${money(o.total || 0)}`,
    `Status: ${statusLabel(o.status)}`,
    o.status === 'approved'
      ? 'Payment approved by the human seller. This receipt records the seller decision; ReplyDesk did not charge any card.'
      : 'NOT APPROVED YET: no payment has been confirmed. The agent never confirms payment - only the human seller can approve.',
  ].filter(Boolean);
  return lines.join('\n');
}
function openReceipt(o) {
  if (!o) return;
  $('#receipt-text').textContent = buildReceiptText(o);
  $('#receipt-note').textContent = o.status === 'approved' ? '' : 'This order is not approved yet — the receipt says so plainly. No payment is confirmed by the agent.';
  $('#receipt-modal').hidden = false;
}
$('#receipt-close').addEventListener('click', () => { $('#receipt-modal').hidden = true; });
$('#receipt-modal').addEventListener('click', (e) => { if (e.target.id === 'receipt-modal') $('#receipt-modal').hidden = true; });
$('#receipt-copy').addEventListener('click', async () => {
  const text = $('#receipt-text').textContent;
  try {
    await navigator.clipboard.writeText(text);
    $('#receipt-note').textContent = '✅ Receipt copied — paste am anywhere.';
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove();
    $('#receipt-note').textContent = ok ? '✅ Receipt copied — paste am anywhere.' : 'Copy no work for this browser — select the receipt text and copy manually.';
  }
});
$('#receipt-print').addEventListener('click', () => {
  const text = $('#receipt-text').textContent;
  const w = window.open('', '_blank');
  if (!w) { $('#receipt-note').textContent = 'Print window blocked by browser — allow pop-ups, or copy the receipt text instead.'; return; }
  w.document.write('<html><head><title>ReplyDesk receipt</title></head><body><pre style="font-family:monospace;font-size:14px;line-height:1.6">' + escapeHtml(text) + '</pre></body></html>');
  w.document.close(); w.focus(); w.print();
});

/* customer order tracking */
$('#track-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#track-error').textContent = '';
  $('#track-result').hidden = true;
  try {
    const { order: o } = await api('/api/track', { method: 'POST', body: JSON.stringify({ orderId: $('#track-id').value, phone: $('#track-phone').value }) });
    const steps = [
      { key: 'created', label: 'Order created' },
      { key: 'pending_approval', label: 'Pending seller approval' },
      { key: o.status === 'rejected' ? 'rejected' : 'approved', label: o.status === 'rejected' ? 'Rejected by seller' : 'Approved by seller' },
    ];
    const reached = new Set((o.statusHistory || []).map(h => h.status));
    reached.add('created');
    const timeline = steps.map(st => {
      const done = reached.has(st.key);
      const current = (st.key === 'pending_approval' && o.status === 'pending_approval') || st.key === o.status;
      const at = (o.statusHistory || []).filter(h => h.status === st.key).pop()?.at;
      return `<li class="${done ? 'done' : ''} ${current ? 'current' : ''}">${done ? '●' : '○'} ${st.label}${at ? ' — ' + new Date(at).toLocaleString() : ''}</li>`;
    }).join('');
    const sellerMsgs = (o.messages || []).filter(m => m.from === 'seller');
    $('#track-result').innerHTML = `
      <div class="card">
        <h3>${o.id} · ${escapeHtml(o.productName)} <span class="badge ${o.status}">${statusLabel(o.status)}</span></h3>
        <ul class="timeline">${timeline}</ul>
        ${o.type === 'order' ? `<p>Items: ${o.quantity} × ${escapeHtml(o.productName)} @ ${money(o.unitPrice)}</p><p>Total: <strong>${money(o.total)}</strong></p>` : '<p>Human handover request — no items.</p>'}
        <p class="note">Ordered ${new Date(o.createdAt).toLocaleString()}${o.customer.address ? ' · Delivery: ' + escapeHtml(o.customer.address) : ''}</p>
        ${o.status !== 'approved' ? '<p class="note">Payment is not confirmed yet. Only the human seller can approve — the agent never confirms payment.</p>' : ''}
        <h4>Seller messages</h4>
        ${sellerMsgs.length ? sellerMsgs.map(m => `<div class="msg seller">${escapeHtml(m.text)}<span class="cite">${new Date(m.at).toLocaleString()}</span></div>`).join('') : '<p class="note">No seller message yet.</p>'}
        <div class="row"><button id="track-receipt-btn" class="primary">🧾 View receipt</button></div>
      </div>`;
    $('#track-result').hidden = false;
    $('#track-receipt-btn').addEventListener('click', () => openReceipt(o));
  } catch (err) {
    $('#track-error').textContent = err.message;
  }
});

/* voice-note record / playback / attach (honest: audio never leaves browser) */
let vnRecorder = null, vnChunks = [], vnBlob = null, vnStartedAt = 0, vnDurationSec = 0;
const vnSupported = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
if (!vnSupported) {
  $('#vn-status').textContent = 'Voice-note recording no dey supported for this browser (needs MediaRecorder + mic). Type your message, or use Chrome/Edge. We no go fake am.';
  $('#vn-record').disabled = true;
}
$('#vn-record').addEventListener('click', async () => {
  if (!vnSupported) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    vnChunks = []; vnBlob = null;
    vnRecorder = new MediaRecorder(stream);
    vnRecorder.ondataavailable = (e) => { if (e.data.size) vnChunks.push(e.data); };
    vnRecorder.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      vnDurationSec = Math.max(1, Math.round((Date.now() - vnStartedAt) / 1000));
      vnBlob = new Blob(vnChunks, { type: vnRecorder.mimeType || 'audio/webm' });
      const audio = $('#vn-audio');
      audio.src = URL.createObjectURL(vnBlob); audio.hidden = false;
      $('#vn-stop').hidden = true; $('#vn-record').hidden = false;
      $('#vn-attach').disabled = false;
      $('#vn-status').textContent = `Voice note recorded (${vnDurationSec}s). Play am back above. Audio dey only for your browser until you attach metadata to a handover.`;
      if (!lastTranscript) $('#vn-transcript').textContent = 'No transcript: speech recognition never produce one, so we no invent any.';
    };
    vnStartedAt = Date.now();
    vnRecorder.start();
    $('#vn-record').hidden = true; $('#vn-stop').hidden = false;
    $('#vn-status').textContent = '● Recording… talk now, then tap Stop.';
  } catch (e) {
    $('#vn-status').textContent = 'Mic no gree: ' + e.message + '. Check mic permission, or type instead.';
  }
});
$('#vn-stop').addEventListener('click', () => { if (vnRecorder && vnRecorder.state !== 'inactive') vnRecorder.stop(); });
$('#vn-attach').addEventListener('click', async () => {
  if (!vnBlob) { $('#vn-status').textContent = 'Record a voice note first.'; return; }
  try {
    const r = await api('/api/handover', { method: 'POST', body: JSON.stringify({
      sessionId,
      message: lastCustomerMessage || 'Customer sent a voice note for the human seller.',
      voiceNote: { durationSec: vnDurationSec, mimeType: vnBlob.type, sizeBytes: vnBlob.size, transcript: lastTranscript || '' },
    }) });
    $('#vn-status').textContent = '✅ ' + r.reply + ' (Metadata attached; audio stayed in your browser — seller sees length/size' + (lastTranscript ? ' + real transcript' : ', no transcript') + '.)';
    $('#vn-attach').disabled = true;
    loadStats();
  } catch (e) { $('#vn-status').textContent = 'Attach fail: ' + e.message; }
});

/* Sprint 3: health pills, seller unlock, WhatsApp receipt */
async function loadHealth() {
  try {
    const h = await api('/api/health');
    $('#ai-pill').textContent = h.ai === 'fireworks' ? '🤖 Fireworks AI grounded' : '📚 Catalogue-rules mode (add FIREWORKS_API_KEY for AI)';
    $('#auth-pill').textContent = h.sellerAuth === 'pin' ? '🔐 Seller PIN on' : '🔓 Demo seller mode';
    $('#seller-auth-note').textContent = h.sellerAuth === 'pin'
      ? 'Seller PIN is set on the server. Enter it to unlock catalogue edits and order approvals.'
      : 'Demo mode: no SELLER_PIN set on server, so seller tools are open for judging. Set SELLER_PIN in production.';
  } catch { $('#ai-pill').textContent = 'AI mode unknown'; }
}
$('#seller-unlock-btn').addEventListener('click', async () => {
  sessionStorage.setItem('replydesk-seller-pin', $('#seller-pin').value.trim());
  try { await loadOrders(); $('#seller-auth-note').textContent = '✅ Seller mode unlocked for this browser session.'; }
  catch (e) { $('#seller-auth-note').textContent = '❌ ' + e.message; }
});
$('#seller-lock-btn').addEventListener('click', () => {
  sessionStorage.removeItem('replydesk-seller-pin'); $('#seller-pin').value = '';
  $('#seller-auth-note').textContent = 'Seller mode locked in this browser.';
});
$('#receipt-whatsapp').addEventListener('click', () => {
  const text = encodeURIComponent($('#receipt-text').textContent);
  window.open('https://wa.me/?text=' + text, '_blank');
});

/* boot */
addMsg('agent', 'How far! I be ReplyDesk. Ask me price for English or Pidgin — try “Abeg, how much be this blender, and una fit deliver tomorrow?” I answer only from seller catalogue, no invented prices.');
loadStats(); loadProducts(); loadHealth();
