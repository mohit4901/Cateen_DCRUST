# Night Canteen

Production-oriented, mobile-first hostel night canteen ordering and kitchen management platform built as a modular MERN monolith with a separate background worker process.

## Architecture

- **Frontend (`client/`)**: React 18, Vite, Tailwind CSS, React Router, TanStack Query, Socket.IO Client, React Hook Form + Zod, PWA (Manifest + Service Worker + Web Push).
- **Backend API (`server/server.js`)**: Node.js, Express, MongoDB Atlas (Mongoose with multi-document transactions), Socket.IO (prepared with Redis adapter support), Razorpay Orders/Verify/Webhooks/Refunds, `web-push` (VAPID), Groq/NVIDIA AI recommendations (server-side only with cache & rule-based fallback), Pino structured logs.
- **Background Worker (`server/worker.js`)**: Separate Node process running BullMQ + Redis workers and a persistent MongoDB Transactional Outbox poller for paid-order push notifications, student alerts, refunds, expired checkout reconciliation, and AI cache warming.

## Key Product Guarantees

- **Manual Availability Only**: Items use `AVAILABLE` / `SOLD_OUT` / `PAUSED` with a monotonically increasing `availabilityVersion`. No numeric stock quantities are required or invented.
- **Live Menu Synchronization**: Toggling an item on `/admin/quick-controls` atomically updates MongoDB and broadcasts `menu:availability.updated` over Socket.IO. Student menus and carts update live without refresh using version-aware merging; checkout always revalidates live DB state.
- **Payment Correctness**: No fake payment-success shortcuts. Backend computes totals independently, creates Razorpay orders via the Orders API, verifies HMAC-SHA256 Checkout signatures, verifies webhooks against the **raw request body**, stores processed `WebhookEvent` IDs for idempotency, and tracks refunds separately from original payments.
- **Cross-Midnight Operating Hours (`Asia/Kolkata`)**: Default `18:30`–`02:00`. `2026-12-28 20:00 IST` and `2026-12-29 01:15 IST` share `serviceDate: 2026-12-28`. Night-session order numbers (`#001`, `#002`, ...) reset per session via atomic `OrderCounter`.
- **Admin Background Push Notifications**: Real `web-push` VAPID delivery with lock-screen-friendly order details and interactive `ACCEPT` / `REJECT` actions backed by **short-lived, single-use, subscription-bound action tokens** (never long-lived JWTs in payloads). Expired `404`/`410` subscriptions are automatically deactivated. If actions cannot execute in the background, tapping opens `/admin/orders/:id`.
- **Quick Controls (`/admin/quick-controls`)**: Standalone ultra-lightweight mobile screen with oversized one-tap `MARK SOLD OUT` / `REOPEN` buttons and a PWA home-screen shortcut.

## Local Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment**:
   ```bash
   cp .env.example .env
   ```
   Generate secrets & VAPID keys:
   ```bash
   openssl rand -hex 32
   npx web-push generate-vapid-keys
   ```

3. **Seed initial menu, categories, admin & demo student**:
   ```bash
   npm run seed
   ```
   Default seeded accounts (change passwords in production):
   - **Admin**: mobile `9999999999` / password `Admin@12345`
   - **Student**: mobile `9876543210` / password `Student@123`

4. **Run API, Worker, and Frontend**:
   ```bash
   npm run dev:server
   npm run dev:worker
   npm run dev:client
   ```
   - Student App: `http://localhost:5173`
   - Admin Dashboard: `http://localhost:5173/admin`
   - Quick Controls: `http://localhost:5173/admin/quick-controls`
   - Health Check: `http://localhost:5000/api/health`

## External Credentials Required

| Integration | Env Vars | Behavior When Missing |
| --- | --- | --- |
| MongoDB Atlas (replica set) | `MONGODB_URI` | API requires MongoDB to start |
| Redis (BullMQ + Socket.IO adapter) | `REDIS_URL` | Worker falls back to MongoDB outbox poller directly |
| Razorpay (TEST mode first) | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Checkout returns honest `503 RAZORPAY_NOT_CONFIGURED` (no fake success) |
| Web Push (VAPID) | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Admin notification panel shows `Not Configured` |
| AI Recommendations | `AI_PROVIDER`, `GROQ_API_KEY` or `NVIDIA_API_KEY` | Falls back cleanly to rule-based popular picks |
| SMS OTP | `SMS_PROVIDER`, `SMS_API_KEY` | Disabled; mobile + password auth used |

## Razorpay Webhook Setup

Configure a webhook in Razorpay Dashboard pointing to:
```
https://<your-api-domain>/api/payments/webhook
```
Subscribe to events:
- `order.paid`
- `payment.captured`
- `payment.failed`
- `refund.processed`

Set the exact signing secret in `RAZORPAY_WEBHOOK_SECRET`.

## Testing & Verification

```bash
npm run lint
npm run build
npm test
```

Optional load simulation against a running API server:
```bash
API_URL=http://localhost:5000 node server/src/scripts/loadSim.js
```

## Production Deployment Notes

- Deploy **API (`node server/server.js`)** and **Worker (`node server/worker.js`)** as separate services.
- Use MongoDB Atlas (replica set required for multi-document transactions) and managed Redis (Upstash / Redis Cloud / Render Redis).
- Serve both frontend and API over **HTTPS** (required for Service Workers, PushManager, and Secure cookies).
- Set `NODE_ENV=production`, strong `JWT_SECRET` (32+ chars), `SESSION_SECRET`, `ACTION_TOKEN_SECRET`, and exact `CORS_ORIGINS`.
- Browser background push & notification action buttons depend on OS/browser support (best on Android Chrome & Desktop Chrome/Edge; iOS requires Add to Home Screen first).
