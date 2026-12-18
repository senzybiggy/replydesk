# ReplyDesk — Fireworks Ultra-fast Buildathon submission pack

**Live:** https://replydesk-adeyemoseun118-6913s-projects.vercel.app
**Repo:** https://github.com/senzybiggy/replydesk

## Problem
Small sellers lose orders in chat and voice notes when replies are slow or payment is unclear.

## Solution
ReplyDesk answers from the catalogue, takes tracked orders, and leaves payment approval to the seller. Customers ask in English or Pidgin (typed or voice), get catalogue-cited prices, confirm an order summary, then track with order ID + phone and share a receipt on WhatsApp. The agent never confirms payment or refunds.

## 60-second judge path
1. Customer chat → "Blender price?" (catalogue-cited ₦48,500)
2. "I wan buy kettle" → quantity → name → phone → address → confirm YES
3. Seller dashboard → Approve payment (stock deducts once)
4. Track my order (ID + phone) → timeline + receipt → WhatsApp share

## Technical
- Zero-dependency Node server + vanilla JS frontend; 36 automated end-to-end tests.
- Fireworks AI layer: when `FIREWORKS_API_KEY` is set, open-weight Llama 3.3 70B on Fireworks rephrases catalogue-grounded answers; any invented ₦ amount is rejected and the deterministic answer is used. Without a key it honestly runs in catalogue-rules mode (shown in UI + `/api/health`). AI calls are capped globally (default 20/minute, 200/day, env-tunable) with catalogue fallback when capped.
- Nexus Auto was used in VS Code during the build (usage/savings proof captured separately); no closed-model output is presented as Nexus work.
- Seller PIN auth via `SELLER_PIN` env (timing-safe compare); demo-open when unset, labelled in UI.
- JSON persistence (`DATA_FILE`); on Vercel `/tmp` survives warm instances only — production would use a database.
- Voice: Web Speech recognition + MediaRecorder where supported, honest fallbacks, transcripts never faked, audio never uploaded.

## Honest caveats
No real payment processing (seller approval is a recorded decision). No database/accounts yet. Tracking is order-ID + phone gated. AI mode needs a Fireworks key in env to activate.
