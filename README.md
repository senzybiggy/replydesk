# ReplyDesk — the desk that never sleeps

Worldwide voice-and-chat order desk for small sellers who sell through chat and voice notes. A customer asks in English or Pidgin, ReplyDesk answers **from the seller's catalogue only** (with the product cited, never an invented price), collects name/phone/address/quantity, and creates a tracked order. A human seller approves or rejects payment in the dashboard — **the agent never confirms payment or refunds on its own.**

Built for the Fireworks Ultra-fast Buildathon (Indie track, open-weight models only). Nexus Auto was used in VS Code on the builder's Mac during the build (usage/savings proof captured separately). No closed-model output is presented as Nexus work.

## Run it

```bash
cd replydesk
node server.mjs
# open http://localhost:4173
```

Zero dependencies — Node 18+ only. Change port with `PORT=8080 node server.mjs`.

## Sprint 3 additions (2026-12-18)
- **Fireworks AI grounded layer:** set `FIREWORKS_API_KEY` (and optionally `FIREWORKS_MODEL`, default `accounts/fireworks/models/llama-v3p3-70b-instruct`) and catalogue Q&A is rephrased by the open-weight model on Fireworks — with a hard guardrail: any ₦ amount not in the catalogue facts rejects the model reply and falls back to the deterministic answer. No key = honest "catalogue-rules mode" pill in UI and `/api/health`. Keys only from env, never in code/browser. **AI cost caps:** global `AI_CAP_PER_MINUTE` (default 20) and `AI_CAP_PER_DAY` (default 200), counted before each attempted call; when capped, chat falls back to the deterministic catalogue answer and `/api/health` reports usage. Caps are warm-instance scope on Vercel.
- **Confirm-before-order:** address step now shows an order summary; customer replies YES to create or CANCEL to stop.
- **Compare + budget:** "Compare blender and air fryer", "Wetin I fit buy under 100k?" — catalogue-only.
- **Seller PIN auth:** set `SELLER_PIN` and seller APIs (catalogue writes, order list/approve/reply) require the `x-seller-pin` header (timing-safe compare, unlock UI in dashboard). Unset = demo-open, labelled.
- **Persistence:** products/orders/sequence saved to JSON (`DATA_FILE`, default `./data.json`; Vercel `/tmp` = warm-instance only). Restored on restart.
- **WhatsApp receipt share** + 60-second judge path on the chat tab. 36 automated tests.

## Sprint 2 additions

- **Customer order tracking ("Track my order" tab):** order ID + the phone number used on the order. The order is shown only if the phone matches (spaces/dashes ignored, `+234…` and `0…` treated the same, order ID case-insensitive). Wrong phone and unknown ID get the same honest not-found — no data leaks either way. Shows status timeline (created → pending approval → approved/rejected, with times), items, total, delivery address and seller messages.
- **Receipt:** from the tracking view and from the seller dashboard (list + detail). Clean receipt with order ID, date, customer, phone, items, total and status, plus working **Copy receipt text** and **Print receipt** buttons. Before approval the receipt plainly says **NOT APPROVED YET** — no payment confirmed, and the agent never confirms payment. After approval it records the human seller's decision and states ReplyDesk charged no card.
- **Seller inbox filters + search:** All / Pending / Approved / Rejected / Handovers tabs with live counts, plus search by order ID, customer name, phone or product (server-side via `GET /api/orders?filter=&q=`). Approve / Reject / Back to pending, human takeover reply, catalogue CRUD and handover all still work; approval deducts stock exactly once.
- **Voice-note intake (honest):** the 🎙️ speech-to-text mic stays where Web Speech is supported. New record/playback panel uses `MediaRecorder` where supported, with a clear fallback message where it is not. The audio **stays in the customer's browser** — attaching it to a handover ticket sends metadata only (duration, type, size), held in memory. A transcript is attached/shown **only** if real speech recognition produced one; transcripts are never faked.

## What works (Sprint 1)

- **Customer chat (English/Pidgin):** price/stock/delivery questions answered from catalogue with source citation; unknown products get an honest "not in catalogue" + **Talk to human seller** handover (creates a dashboard ticket).
- **Order flow in chat:** "I wan buy kettle" → quantity → name → phone → address → tracked order ID (`RD-…`), status `pending approval`.
- **Voice-note style input:** 🎙️ mic button uses the Web Speech API where supported (Chrome/Edge), with a clear fallback message elsewhere. 🔊 **Read reply** speaks agent replies (text-to-speech).
- **Seller catalogue:** add / edit / delete products (name, ₦ price, stock, description). Seeded with 8 Nigerian home appliances: blender, standing fan, kettle, air fryer, fridge, washing machine, generator, microwave.
- **Seller dashboard:** orders + handover tickets, order detail with full conversation, **Approve payment / Reject / Back to pending** buttons that really change status (approval deducts stock), and a human-takeover reply box that appends to the conversation.
- **Stats header:** products, orders, pending approvals, approved revenue — live from the API.

## API

| Route | Purpose |
|---|---|
| `GET/POST /api/products`, `PUT/DELETE /api/products/:id` | Catalogue CRUD |
| `POST /api/chat` `{sessionId, message}` | Catalogue-only chat + order collection |
| `POST /api/handover` | Human handover ticket |
| `GET /api/orders`, `GET /api/stats` | Dashboard + stats |
| `POST /api/orders/:id/status` `{status}` | Human approve/reject/pending |
| `POST /api/orders/:id/reply` `{message}` | Human takeover reply |
| `POST /api/track` `{orderId, phone}` | Customer tracking — order + receipt text only if phone matches, else generic 404 |
| `GET /api/orders?filter=all\|pending\|approved\|rejected\|handovers&q=` | Seller inbox filter/search + counts |
| `POST /api/handover` `{message, voiceNote?}` | Handover ticket; optional voice-note **metadata only** (audio never uploaded) |

## Caveats (honest)

- Persistence is a JSON file (local `./data.json`; Vercel `/tmp` survives warm instances only, resets on cold start). No database/accounts yet — seller PIN is optional via `SELLER_PIN`, demo-open when unset.
- Chat core is deterministic catalogue matching (cannot invent prices). Fireworks AI rephrase layer activates only with `FIREWORKS_API_KEY` in env; invented-price replies are rejected. Without a key, UI/health honestly say catalogue-rules mode.
- No real payment processing: "approve payment" is the seller's recorded decision, not a charge. Delivery times are seller-confirmed after approval.
- Voice input depends on browser Web Speech API support and mic permission. Voice-note recording needs `MediaRecorder` + mic permission; audio is never uploaded or stored server-side — only metadata on the handover ticket, in memory, lost on restart. No transcript exists unless the browser's speech recognition produced one.
- Tracking is phone-number-gated only (no accounts/OTP yet): anyone who knows both the order ID and the exact phone used can view that order. Seller dashboard still has no auth — demo only.
