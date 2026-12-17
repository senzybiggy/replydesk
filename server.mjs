import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const PORT = process.env.PORT || 4173;

let seq = 1000;
const id = (p) => `${p}-${++seq}`;

let products = [
  { id:'p-blender', name:'Binatone 2-in-1 Blender 1.5L', price:48500, stock:14, description:'450W blender with grinder, 1.5L jar. Good for pepper, smoothies and beans.', keywords:['blender','blend','grinder'] },
  { id:'p-fan', name:'OX 18-inch Standing Fan', price:62000, stock:9, description:'18-inch standing fan, 3 speeds, strong breeze, low noise.', keywords:['fan','standing fan','ox fan'] },
  { id:'p-kettle', name:'Scanfrost Electric Kettle 1.8L', price:18500, stock:32, description:'1.8L stainless electric kettle, auto shut-off, fast boil.', keywords:['kettle','electric kettle','boiler'] },
  { id:'p-airfryer', name:'Nunix Air Fryer 5.5L', price:78500, stock:7, description:'5.5L digital air fryer, 8 presets, little or no oil needed.', keywords:['air fryer','airfryer','fryer'] },
  { id:'p-fridge', name:'Hisense Double-Door Fridge 205L', price:485000, stock:3, description:'205L double-door fridge freezer, frost-free, inverter compressor.', keywords:['fridge','refrigerator','freezer','hisense'] },
  { id:'p-washer', name:'LG Top-Load Washing Machine 8kg', price:395000, stock:4, description:'8kg top-load washer, smart inverter motor, 10-year motor warranty.', keywords:['washing machine','washer','laundry','lg'] },
  { id:'p-generator', name:'Sumec Firman Generator 3.5kVA', price:520000, stock:2, description:'3.5kVA petrol generator, key start, carries fridge, TV, fans and lights.', keywords:['generator','gen','firman','sumec'] },
  { id:'p-microwave', name:'LG Microwave Oven 20L', price:112000, stock:11, description:'20L microwave, 700W, defrost and quick-start functions.', keywords:['microwave','oven'] },
];

let orders = [];
const sessions = new Map(); // sessionId -> {stage, productId, quantity, name, phone, address, orderId}

const money = (n) => '₦' + Number(n).toLocaleString('en-NG');

// Normalise Nigerian numbers so +234 803... matches 0803... (spaces/dashes ignored).
function normalizePhone(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('234') && d.length === 13) d = '0' + d.slice(3);
  return d;
}
function receiptText(order) {
  const lines = [
    'ReplyDesk receipt',
    `Order ID: ${order.id}`,
    `Date: ${new Date(order.createdAt).toLocaleString('en-NG')}`,
    `Customer: ${order.customer.name || '-'}`,
    `Phone: ${order.customer.phone || '-'}`,
    order.customer.address ? `Delivery address: ${order.customer.address}` : null,
    '---',
    order.type === 'order' ? `${order.quantity} x ${order.productName} @ ${money(order.unitPrice)} = ${money(order.total)}` : 'Human handover request (no items)',
    `Total: ${money(order.total || 0)}`,
    `Status: ${order.status.replace('_', ' ')}`,
    order.status === 'approved'
      ? 'Payment approved by the human seller. This receipt records the seller decision; ReplyDesk did not charge any card.'
      : 'NOT APPROVED YET: no payment has been confirmed. The agent never confirms payment - only the human seller can approve.',
  ].filter(Boolean);
  return lines.join('\n');
}
function publicOrder(order) {
  return { ...order, receipt: receiptText(order) };
}
function inboxCounts() {
  return {
    all: orders.length,
    pending: orders.filter(o => o.status === 'pending_approval' && o.type === 'order').length,
    approved: orders.filter(o => o.status === 'approved').length,
    rejected: orders.filter(o => o.status === 'rejected').length,
    handovers: orders.filter(o => o.type === 'handover').length,
  };
}
function filterOrders(filter, q) {
  let list = orders;
  if (filter === 'pending') list = list.filter(o => o.status === 'pending_approval' && o.type === 'order');
  else if (filter === 'approved') list = list.filter(o => o.status === 'approved');
  else if (filter === 'rejected') list = list.filter(o => o.status === 'rejected');
  else if (filter === 'handovers') list = list.filter(o => o.type === 'handover');
  const needle = String(q || '').trim().toLowerCase();
  if (needle) {
    const digits = needle.replace(/\D/g, '');
    list = list.filter(o => [o.id, o.customer?.name, o.customer?.phone, o.productName]
      .some(v => String(v || '').toLowerCase().includes(needle))
      || (digits && normalizePhone(o.customer?.phone).includes(normalizePhone(digits) || digits)));
  }
  return list;
}

function findProduct(text) {
  const t = ' ' + text.toLowerCase() + ' ';
  let best = null, bestScore = 0;
  for (const p of products) {
    let score = 0;
    for (const k of [p.name.toLowerCase(), ...(p.keywords || [])]) {
      if (t.includes(k)) score = Math.max(score, k.length);
    }
    // partial word match e.g. "blend" in "blender"
    for (const w of p.name.toLowerCase().split(/[^a-z]+/)) {
      if (w.length > 3 && t.includes(w)) score = Math.max(score, w.length);
    }
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return bestScore >= 3 ? best : null;
}

function stats() {
  const approved = orders.filter(o => o.status === 'approved');
  return {
    products: products.length,
    orders: orders.filter(o => o.type === 'order').length,
    pending: orders.filter(o => o.status === 'pending_approval').length,
    revenue: approved.reduce((s, o) => s + (o.total || 0), 0),
  };
}

function createOrder(session, product) {
  const order = {
    id: id('RD'),
    type: 'order',
    productId: product.id,
    productName: product.name,
    unitPrice: product.price,
    quantity: session.quantity,
    total: product.price * session.quantity,
    customer: { name: session.name, phone: session.phone, address: session.address },
    status: 'pending_approval',
    createdAt: new Date().toISOString(),
    statusHistory: [
      { status: 'created', at: new Date().toISOString() },
      { status: 'pending_approval', at: new Date().toISOString() },
    ],
    messages: [
      { from: 'agent', text: `Order ${'created'}: ${session.quantity} × ${product.name} = ${money(product.price * session.quantity)}. A human seller must approve payment before anything is confirmed.`, at: new Date().toISOString() },
    ],
  };
  orders.unshift(order);
  return order;
}

function chat(sessionId, raw) {
  const message = String(raw || '').trim();
  if (!message) return { reply: 'Abeg, type your question — for example: “How much be this blender?”' };
  let s = sessions.get(sessionId) || { stage: 'idle' };
  sessions.set(sessionId, s);
  const lower = message.toLowerCase();

  // --- order collection flow ---
  if (s.stage === 'quantity') {
    const q = parseInt(message.match(/\d+/)?.[0] || '', 10);
    if (!q || q < 1) return { reply: 'How many you wan buy? Reply with a number, e.g. 1 or 2.' };
    const p = products.find(x => x.id === s.productId);
    if (p && q > p.stock) return { reply: `We get only ${p.stock} of ${p.name} for stock now. How many you wan take (1–${p.stock})?`, product: p };
    s.quantity = q; s.stage = 'name';
    return { reply: `Correct — ${q} × ${p.name} = ${money(p.price * q)}. Wetin be your full name?`, product: p };
  }
  if (s.stage === 'name') {
    if (message.length < 2) return { reply: 'Abeg tell me your full name for the order.' };
    s.name = message; s.stage = 'phone';
    return { reply: `Thank you, ${message.split(' ')[0]}. Your phone number (WhatsApp) nko?` };
  }
  if (s.stage === 'phone') {
    const digits = message.replace(/\D/g, '');
    if (digits.length < 10) return { reply: 'That phone number no complete. Abeg send am again, e.g. 0803 123 4567.' };
    s.phone = message; s.stage = 'address';
    return { reply: 'Last one — your delivery address (area + city)?' };
  }
  if (s.stage === 'address') {
    if (message.length < 5) return { reply: 'Abeg give fuller delivery address — street/area and city.' };
    s.address = message;
    const p = products.find(x => x.id === s.productId);
    const order = createOrder(s, p);
    s.stage = 'idle'; s.orderId = order.id;
    return {
      reply: `✅ Order ${order.id} created: ${order.quantity} × ${p.name} = ${money(order.total)}, delivery to ${s.address}. Status: pending seller approval. The seller go confirm payment and delivery — I no fit confirm payment myself.`,
      product: p, order,
    };
  }

  // --- cancel / restart ---
  if (/\b(cancel|stop|never mind|forget am)\b/.test(lower) && s.stage !== 'idle') {
    sessions.set(sessionId, { stage: 'idle' });
    return { reply: 'No wahala, I don cancel that order flow. Ask me about any product when you ready.' };
  }

  const product = findProduct(message);
  const wantsOrder = /\b(order|buy|i want|i wan|take am|book|purchase|need am|give me)\b/.test(lower);

  if (product && wantsOrder) {
    if (product.stock < 1) return { reply: `${product.name} don finish for stock now. I fit hand you to a human seller for restock date.`, product, handover: true };
    s.stage = 'quantity'; s.productId = product.id;
    return { reply: `Sharp! ${product.name} na ${money(product.price)} each, ${product.stock} dey stock. How many you wan buy?`, product };
  }

  if (product) {
    const asksDelivery = /\b(deliver|delivery|tomorrow|ship|send am|reach)\b/.test(lower);
    let reply = `${product.name} na ${money(product.price)}. ${product.description} Stock: ${product.stock} available.`;
    if (asksDelivery) reply += ' Delivery fit happen tomorrow for Lagos if seller approve your order today — seller go confirm exact time after approval.';
    reply += ' You wan order am? Reply “I wan buy” make I collect your details.';
    return { reply, product };
  }

  if (/\b(wetin una|what do you sell|catalogue|catalog|products|list|show me|dey sell)\b/.test(lower)) {
    const list = products.slice(0, 8).map(p => `• ${p.name} — ${money(p.price)}`).join('\n');
    return { reply: `Na wetin we get now:\n${list}\nAsk me about any one, or say “I wan buy blender”.` };
  }

  if (/\b(hello|hi|hey|good morning|good afternoon|good evening|how far)\b/.test(lower)) {
    return { reply: 'How far! Welcome to ReplyDesk. Ask me price of blender, fan, kettle, air fryer, fridge, washing machine, generator or microwave — English or Pidgin, I dey hear you.' };
  }

  return {
    reply: 'I no see that product for our catalogue, so I no go invent price for you. You fit ask about blender, fan, kettle, air fryer, fridge, washing machine, generator or microwave — or tap “Talk to human seller” make person help you.',
    handover: true,
  };
}

function send(res, code, body, type = 'application/json') {
  const data = type === 'application/json' ? JSON.stringify(body) : body;
  res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(data);
}

async function bodyJson(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  try { return JSON.parse(raw || '{}'); } catch { return {}; }
}

const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml', '.png':'image/png' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;
  try {
    if (path === '/api/products' && req.method === 'GET') return send(res, 200, { products });
    if (path === '/api/products' && req.method === 'POST') {
      const b = await bodyJson(req);
      if (!b.name || !(Number(b.price) > 0)) return send(res, 400, { error: 'Name and a price above ₦0 are required.' });
      const p = { id: id('p'), name: String(b.name).trim(), price: Number(b.price), stock: Math.max(0, Number(b.stock) || 0), description: String(b.description || ''), keywords: [String(b.name).toLowerCase()] };
      products.unshift(p);
      return send(res, 201, { product: p });
    }
    const pm = path.match(/^\/api\/products\/(.+)$/);
    if (pm && req.method === 'PUT') {
      const p = products.find(x => x.id === pm[1]);
      if (!p) return send(res, 404, { error: 'Product not found.' });
      const b = await bodyJson(req);
      if (b.name) p.name = String(b.name).trim();
      if (Number(b.price) > 0) p.price = Number(b.price);
      if (b.stock !== undefined) p.stock = Math.max(0, Number(b.stock) || 0);
      if (b.description !== undefined) p.description = String(b.description);
      p.keywords = [p.name.toLowerCase(), ...(p.keywords || [])];
      return send(res, 200, { product: p });
    }
    if (pm && req.method === 'DELETE') {
      const before = products.length;
      products = products.filter(x => x.id !== pm[1]);
      if (products.length === before) return send(res, 404, { error: 'Product not found.' });
      return send(res, 200, { ok: true });
    }
    if (path === '/api/orders' && req.method === 'GET') {
      const filter = url.searchParams.get('filter') || 'all';
      const q = url.searchParams.get('q') || '';
      return send(res, 200, { orders: filterOrders(filter, q), counts: inboxCounts(), stats: stats() });
    }
    if (path === '/api/track' && req.method === 'POST') {
      const b = await bodyJson(req);
      const orderId = String(b.orderId || '').trim().toUpperCase();
      const phone = normalizePhone(b.phone);
      const order = orders.find(o => o.id.toUpperCase() === orderId);
      // Same honest not-found for unknown ID and wrong phone: no data leak either way.
      if (!order || !phone || normalizePhone(order.customer?.phone) !== phone) {
        return send(res, 404, { error: 'We no fit find that order. Check the order ID and the phone number wey you use place the order, then try again.' });
      }
      return send(res, 200, { order: publicOrder(order) });
    }
    if (path === '/api/stats' && req.method === 'GET') return send(res, 200, stats());
    if (path === '/api/chat' && req.method === 'POST') {
      const b = await bodyJson(req);
      return send(res, 200, chat(b.sessionId || 'default', b.message));
    }
    if (path === '/api/handover' && req.method === 'POST') {
      const b = await bodyJson(req);
      const ticket = {
        id: id('RD'), type: 'handover', productName: 'Human handover request',
        quantity: 0, total: 0, status: 'pending_approval', createdAt: new Date().toISOString(),
        customer: { name: b.name || 'Chat customer', phone: b.phone || '', address: '' },
        statusHistory: [{ status: 'created', at: new Date().toISOString() }, { status: 'pending_approval', at: new Date().toISOString() }],
        // Voice-note audio itself is NOT uploaded/stored: metadata only, in-memory.
        voiceNote: b.voiceNote && typeof b.voiceNote === 'object' ? {
          durationSec: Math.max(0, Number(b.voiceNote.durationSec) || 0),
          mimeType: String(b.voiceNote.mimeType || ''),
          sizeBytes: Math.max(0, Number(b.voiceNote.sizeBytes) || 0),
          transcript: b.voiceNote.transcript ? String(b.voiceNote.transcript).slice(0, 1000) : '',
          note: 'Audio stayed in the customer browser; only this metadata was sent. No transcript is shown unless real speech recognition produced one.',
        } : null,
        messages: [{ from: 'customer', text: String(b.message || 'Customer asked to talk to a human seller.') + (b.voiceNote ? ' [Voice note recorded in browser - metadata attached, audio not uploaded.]' : ''), at: new Date().toISOString() }],
      };
      orders.unshift(ticket);
      return send(res, 201, { ticket, reply: `Done — human seller don get your request (${ticket.id}). Dem go reply you here / for dashboard soon.` });
    }
    const om = path.match(/^\/api\/orders\/(.+)\/(status|reply)$/);
    if (om && req.method === 'POST') {
      const order = orders.find(o => o.id === om[1]);
      if (!order) return send(res, 404, { error: 'Order not found.' });
      const b = await bodyJson(req);
      if (om[2] === 'status') {
        if (!['approved','rejected','pending_approval'].includes(b.status)) return send(res, 400, { error: 'Invalid status.' });
        order.status = b.status;
        order.statusHistory = order.statusHistory || [];
        order.statusHistory.push({ status: b.status, at: new Date().toISOString() });
        if (b.status === 'approved' && order.type === 'order') {
          const p = products.find(x => x.id === order.productId);
          if (p && !order.stockDeducted) { p.stock = Math.max(0, p.stock - order.quantity); order.stockDeducted = true; }
        }
        order.messages.push({ from: 'seller', text: b.status === 'approved' ? '✅ Seller approved payment. We go arrange delivery and confirm time with you.' : b.status === 'rejected' ? 'Seller no approve this order. Abeg chat us make we sort am.' : 'Status reset to pending approval.', at: new Date().toISOString() });
        return send(res, 200, { order, stats: stats() });
      }
      const text = String(b.message || '').trim();
      if (!text) return send(res, 400, { error: 'Reply message is empty.' });
      order.messages.push({ from: 'seller', text, at: new Date().toISOString() });
      return send(res, 200, { order });
    }
    if (path.startsWith('/api/')) return send(res, 404, { error: 'Not found.' });

    const file = path === '/' ? 'index.html' : normalize(path).replace(/^\/+/, '');
    const full = join(root, file);
    if (!full.startsWith(root)) return send(res, 403, 'Forbidden', 'text/plain');
    const data = await readFile(full);
    return send(res, 200, data, mime[extname(full)] || 'application/octet-stream');
  } catch (e) {
    if (e.code === 'ENOENT') return send(res, 404, 'Not found', 'text/plain');
    console.error(e);
    return send(res, 500, { error: 'Server error.' });
  }
});

server.listen(PORT, () => console.log(`ReplyDesk running at http://localhost:${PORT}`));
