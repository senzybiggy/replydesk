const $ = (s) => document.querySelector(s);
const money = (n) => '₦' + Number(n || 0).toLocaleString('en-NG');
const sessionId = localStorage.getItem('replydesk-session') || (() => {
  const v = 's-' + Math.random().toString(36).slice(2, 10);
  localStorage.setItem('replydesk-session', v); return v;
})();
let lastCustomerMessage = '';
let currentOrderId = null;

async function api(path, opts = {}) {
  const r = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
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
    addMsg('agent', r.reply, r.product);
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
  const { orders } = await api('/api/orders');
  $('#order-list').innerHTML = orders.map(o => `
    <div class="card">
      <h3>${o.id} · ${escapeHtml(o.productName)} <span class="badge ${o.status}">${statusLabel(o.status)}</span></h3>
      <p>${o.type === 'order' ? `${o.quantity} × ${money(o.unitPrice)} = <strong>${money(o.total)}</strong>` : 'Human handover request'}
      · ${escapeHtml(o.customer.name || '')} ${escapeHtml(o.customer.phone || '')}</p>
      <p class="note">${new Date(o.createdAt).toLocaleString()} ${o.customer.address ? '· ' + escapeHtml(o.customer.address) : ''}</p>
      <div class="row"><button data-open="${o.id}">Open / reply</button></div>
    </div>`).join('') || '<p class="note">No orders yet. Customer orders from chat go appear here.</p>';
  document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => openOrder(orders.find(o => o.id === b.dataset.open))));
  loadStats();
}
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

/* boot */
addMsg('agent', 'How far! I be ReplyDesk. Ask me price for English or Pidgin — try “Abeg, how much be this blender, and una fit deliver tomorrow?” I answer only from seller catalogue, no invented prices.');
loadStats(); loadProducts();
