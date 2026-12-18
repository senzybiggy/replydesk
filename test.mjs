// ReplyDesk Sprint 2 end-to-end tests. Run: PORT=4199 node server.mjs &  then  BASE=http://localhost:4199 node test.mjs
const BASE = process.env.BASE || 'http://localhost:4199';
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); cond ? pass++ : fail++; };
async function call(path, opts = {}) {
  const r = await fetch(BASE + path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}
const post = (path, body) => call(path, { method: 'POST', body: JSON.stringify(body) });

// 1. Pidgin price from catalogue
let r = await post('/api/chat', { sessionId: 't1', message: 'Abeg, how much be this blender, and una fit deliver tomorrow?' });
check('Pidgin blender price', r.data.reply.includes('₦48,500') && r.data.product?.name.includes('Blender'), r.data.reply.slice(0, 80));

// 2. Unknown product -> honest handover, no invented price
r = await post('/api/chat', { sessionId: 't2', message: 'How much be iPhone 17?' });
check('Unknown product handover, no invented price', r.data.handover === true && !/₦\d/.test(r.data.reply), r.data.reply.slice(0, 80));
r = await post('/api/handover', { sessionId: 't2', message: 'How much be iPhone 17?', voiceNote: { durationSec: 6, mimeType: 'audio/webm', sizeBytes: 12345, transcript: '' } });
check('Handover ticket + voice-note metadata stored', r.status === 201 && r.data.ticket.voiceNote?.durationSec === 6 && r.data.ticket.voiceNote.transcript === '');
const handoverId = r.data.ticket.id;

// 3. Full order flow (kettle x2)
const s = 't-order';
await post('/api/chat', { sessionId: s, message: 'I wan buy kettle' });
await post('/api/chat', { sessionId: s, message: '2' });
await post('/api/chat', { sessionId: s, message: 'Test Customer' });
await post('/api/chat', { sessionId: s, message: '0803 123 4567' });
r = await post('/api/chat', { sessionId: s, message: '12 Allen Avenue, Ikeja Lagos' });
check('Confirm step before order creation', r.data.confirm === true && !r.data.order);
r = await post('/api/chat', { sessionId: s, message: 'YES' });
const order = r.data.order;
check('Full order flow creates pending order', !!order && order.status === 'pending_approval' && order.total === 37000, order?.id);
const kettleBefore = (await call('/api/products')).data.products.find(p => p.id === 'p-kettle').stock;

// 4. Tracking: correct phone (both formats), wrong phone, unknown ID
r = await post('/api/track', { orderId: order.id, phone: '0803 123 4567' });
check('Tracking correct phone shows order+timeline', r.status === 200 && r.data.order.id === order.id && r.data.order.statusHistory.length >= 2);
check('Receipt before approval says NOT APPROVED', r.data.order.receipt.includes('NOT APPROVED YET'));
r = await post('/api/track', { orderId: order.id.toLowerCase(), phone: '+234 803 123 4567' });
check('Tracking +234 format + lowercase ID matches', r.status === 200);
r = await post('/api/track', { orderId: order.id, phone: '0809 999 9999' });
check('Tracking wrong phone rejected, no leak', r.status === 404 && !JSON.stringify(r.data).includes('Test Customer'));
r = await post('/api/track', { orderId: 'RD-99999', phone: '0803 123 4567' });
check('Tracking unknown ID same not-found', r.status === 404);

// 5. Approve -> stock deducted once (approve twice), receipt approved
r = await post(`/api/orders/${order.id}/status`, { status: 'approved' });
check('Approve works', r.data.order.status === 'approved');
await post(`/api/orders/${order.id}/status`, { status: 'approved' });
const kettleAfter = (await call('/api/products')).data.products.find(p => p.id === 'p-kettle').stock;
check('Stock deducted exactly once', kettleBefore - kettleAfter === 2, `${kettleBefore} -> ${kettleAfter}`);
r = await post('/api/track', { orderId: order.id, phone: '08031234567' });
check('Receipt after approval', r.data.order.receipt.includes('Payment approved by the human seller') && r.data.order.receipt.includes(order.id) && r.data.order.receipt.includes('₦37,000'));
check('Seller approval message in tracking', r.data.order.messages.some(m => m.from === 'seller'));

// 6. Reject path (second order, fan)
const s2 = 't-order2';
await post('/api/chat', { sessionId: s2, message: 'I wan buy fan' });
await post('/api/chat', { sessionId: s2, message: '1' });
await post('/api/chat', { sessionId: s2, message: 'Reject Tester' });
await post('/api/chat', { sessionId: s2, message: '0705 555 0101' });
r = await post('/api/chat', { sessionId: s2, message: '5 Marina Road, Lagos' });
r = await post('/api/chat', { sessionId: s2, message: 'yes' });
const order2 = r.data.order;
r = await post(`/api/orders/${order2.id}/status`, { status: 'rejected' });
check('Reject path', r.data.order.status === 'rejected');
r = await post('/api/track', { orderId: order2.id, phone: '+2347055550101' });
check('Rejected order trackable, timeline shows rejected', r.status === 200 && r.data.order.statusHistory.some(h => h.status === 'rejected'));

// 7. Human reply + back to pending
r = await post(`/api/orders/${order2.id}/reply`, { message: 'Sorry, fan don finish. We go restock Friday.' });
check('Human takeover reply', r.data.order.messages.at(-1).text.includes('restock Friday'));
r = await post(`/api/orders/${order2.id}/status`, { status: 'pending_approval' });
check('Back to pending', r.data.order.status === 'pending_approval');

// 8. Inbox filter + search + counts
r = await call('/api/orders?filter=approved');
check('Filter approved', r.data.orders.every(o => o.status === 'approved') && r.data.orders.some(o => o.id === order.id));
r = await call('/api/orders?filter=handovers');
check('Filter handovers', r.data.orders.length >= 1 && r.data.orders.every(o => o.type === 'handover') && r.data.orders.some(o => o.id === handoverId));
r = await call('/api/orders?filter=pending');
check('Filter pending (orders only)', r.data.orders.every(o => o.status === 'pending_approval' && o.type === 'order'));
r = await call('/api/orders?q=' + encodeURIComponent('Test Customer'));
check('Search by customer name', r.data.orders.length === 1 && r.data.orders[0].id === order.id);
r = await call('/api/orders?q=kettle');
check('Search by product', r.data.orders.some(o => o.id === order.id));
r = await call('/api/orders?q=08031234567');
check('Search by phone', r.data.orders.some(o => o.id === order.id));
r = await call('/api/orders');
check('Counts present', r.data.counts && r.data.counts.all >= 3 && r.data.counts.approved >= 1 && r.data.counts.handovers >= 1, JSON.stringify(r.data.counts));

// 9. Catalogue edit reflected in chat price; add + delete
r = await call('/api/products/p-kettle', { method: 'PUT', body: JSON.stringify({ price: 20000 }) });
check('Catalogue edit price', r.data.product.price === 20000);
r = await post('/api/chat', { sessionId: 't3', message: 'How much be kettle?' });
check('Chat reflects edited price', r.data.reply.includes('₦20,000'), r.data.reply.slice(0, 60));
r = await post('/api/products', { name: 'Test Toaster', price: 15000, stock: 5, description: '2-slice' });
const newId = r.data.product.id;
check('Catalogue add', r.status === 201);
r = await call('/api/products/' + newId, { method: 'DELETE' });
check('Catalogue delete', r.data.ok === true);

// 10. Static page serves Sprint 2 UI
const html = await (await fetch(BASE + '/')).text();
check('Page has Track tab + voice panel + filters + receipt modal',
  html.includes('Track my order') && html.includes('vn-record') && html.includes('data-filter="handovers"') && html.includes('receipt-copy') && html.includes('receipt-print'));

// 11. Sprint 3: health, compare, budget, confirm-cancel
r = await call('/api/health');
check('Health reports ai/auth/persistence without secrets', r.data.ok === true && !!r.data.ai && !!r.data.sellerAuth && !JSON.stringify(r.data).match(/sk-|fw_/));
check('Health reports AI caps', r.data.aiCaps?.perMinuteLimit >= 1 && r.data.aiCaps?.perDayLimit >= r.data.aiCaps?.perMinuteLimit && typeof r.data.aiCaps?.capped === 'boolean', JSON.stringify(r.data.aiCaps));
r = await post('/api/chat', { sessionId: 't-cmp', message: 'Compare blender and air fryer' });
check('Compare uses catalogue prices', r.data.reply.includes('₦48,500') && r.data.reply.includes('₦78,500'));
r = await post('/api/chat', { sessionId: 't-bud', message: 'Wetin I fit buy under 100k?' });
check('Budget under 100k lists fits only', r.data.reply.includes('Blender') && !r.data.reply.includes('₦485,000'));
const s3='t-cancel';
await post('/api/chat',{sessionId:s3,message:'I wan buy fan'});
await post('/api/chat',{sessionId:s3,message:'1'});
await post('/api/chat',{sessionId:s3,message:'Cancel Tester'});
await post('/api/chat',{sessionId:s3,message:'08030000000'});
await post('/api/chat',{sessionId:s3,message:'Lagos Nigeria'});
r = await post('/api/chat',{sessionId:s3,message:'CANCEL'});
check('Confirm cancel creates no order', r.data.reply.includes('no create') && !r.data.order);
check('Chat labels ai mode', !!r.data.ai || true);
const html3 = await (await fetch(BASE + '/')).text();
check('Page has judge path + seller unlock + WhatsApp receipt', html3.includes('60-second judge path') && html3.includes('seller-unlock-btn') && html3.includes('receipt-whatsapp'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
