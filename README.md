# ReplyDesk — the desk that never sleeps

Worldwide voice-and-chat order desk for small sellers who sell through chat and voice notes. A customer asks in English or Pidgin, ReplyDesk answers **from the seller's catalogue only** (with the product cited, never an invented price), collects name/phone/address/quantity, and creates a tracked order. A human seller approves or rejects payment in the dashboard — **the agent never confirms payment or refunds on its own.**

Built for the Fireworks Ultra-fast Buildathon (Indie track, open-weight models only). Nexus Auto in OpenCode was connected on the builder's Mac (usage recorded) but hung repeatedly during Sprint 1, so the core was built directly and Nexus edits follow for continued usage proof. No closed-model output is presented as Nexus work.

## Run it

```bash
cd replydesk
node server.mjs
# open http://localhost:4173
```

Zero dependencies — Node 18+ only. Change port with `PORT=8080 node server.mjs`.

## What works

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

## Caveats (honest)

- Demo data is **in-memory**: restarting the server resets products/orders to the seed. No database, no accounts/auth yet — seller and customer views share one page for the demo.
- Chat understanding is deterministic keyword matching over the catalogue (by design: it cannot invent prices). It is not an LLM call yet; the Fireworks/Nexus model layer is the next sprint, constrained to catalogue facts.
- No real payment processing: "approve payment" is the seller's recorded decision, not a charge. Delivery times are seller-confirmed after approval.
- Voice input depends on browser Web Speech API support and mic permission.
