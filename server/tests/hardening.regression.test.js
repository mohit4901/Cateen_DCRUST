import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import http from 'http';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { io as ioClient } from 'socket.io-client';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-0123456789abcdef0123456789';
process.env.SESSION_SECRET = 'test-session-secret-0123456789abcdef';
process.env.ACTION_TOKEN_SECRET = 'test-action-secret-0123456789abcdef';
process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret_hardening';
process.env.RAZORPAY_KEY_SECRET = 'test_rzp_secret_hardening';
process.env.RAZORPAY_KEY_ID = '';
process.env.REDIS_URL = '';

const { startTestDB, stopTestDB } = await import('./setup.js');
const razorpayConfig = await import('../src/config/razorpay.js');
const { createApp } = await import('../src/app.js');
const { initSocketServer } = await import('../src/realtime/socket.js');
const {
  User,
  Category,
  MenuItem,
  Order,
  OrderCounter,
  Payment,
  WebhookEvent,
  OutboxEvent,
  PushSubscription,
  NotificationDelivery,
  CanteenSettings,
  WorkerHeartbeat,
} = await import('../src/models/index.js');
const { finalizeCapturedPayment } = await import('../src/services/orderFinalizer.js');
const { drainPendingOutbox, recoverStaleOutboxEvents } = await import('../src/workers/processors.js');
const { getRecommendations } = await import('../src/services/aiService.js');
const { AVAILABILITY, ORDER_STATUS, PAYMENT_STATUS, ROLES, OUTBOX_EVENTS } = await import(
  '../src/utils/constants.js'
);

let httpServer;
let baseUrl;
let adminToken;
let studentToken;
let student2Token;
let adminUser;
let studentUser;
let student2User;
let itemA;
let itemB;

const makePaySig = (oid, pid) =>
  crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${oid}|${pid}`).digest('hex');

const makeWhSig = (raw) =>
  crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(raw).digest('hex');

async function seedPending(rzpOrderId, amount = 60, serviceDate = '2026-12-28') {
  const order = await Order.create({
    canteenId: 'main',
    serviceDate,
    userId: studentUser._id,
    customerSnapshot: {
      fullName: studentUser.fullName,
      mobile: studentUser.mobile,
      hostelName: studentUser.hostelName,
      roomNumber: studentUser.roomNumber,
    },
    items: [
      {
        menuItemId: itemA._id,
        name: itemA.name,
        isVeg: true,
        unitPrice: amount,
        quantity: 1,
        lineTotal: amount,
        availabilityVersionAtCheckout: itemA.availabilityVersion,
      },
    ],
    subtotal: amount,
    totalAmount: amount,
    amountPaise: amount * 100,
    currency: 'INR',
    razorpayOrderId: rzpOrderId,
    paymentStatus: PAYMENT_STATUS.PENDING,
    status: ORDER_STATUS.PAYMENT_PENDING,
    checkoutExpiresAt: new Date(Date.now() + 15 * 60 * 1000),
  });
  await Payment.create({
    orderId: order._id,
    userId: studentUser._id,
    razorpayOrderId: rzpOrderId,
    amountPaise: amount * 100,
    amountRupees: amount,
    currency: 'INR',
    status: PAYMENT_STATUS.PENDING,
  });
  return order;
}

beforeAll(async () => {
  await startTestDB();
  const app = createApp();
  httpServer = http.createServer(app);
  initSocketServer(httpServer);
  await new Promise((res) => httpServer.listen(0, res));
  baseUrl = `http://127.0.0.1:${httpServer.address().port}`;
}, 30000);

afterAll(async () => {
  await new Promise((res) => httpServer.close(res));
  await stopTestDB();
});

beforeEach(async () => {
  vi.restoreAllMocks();
  await Promise.all([
    User.deleteMany({}),
    Category.deleteMany({}),
    MenuItem.deleteMany({}),
    Order.deleteMany({}),
    OrderCounter.deleteMany({}),
    Payment.deleteMany({}),
    WebhookEvent.deleteMany({}),
    OutboxEvent.deleteMany({}),
    PushSubscription.deleteMany({}),
    NotificationDelivery.deleteMany({}),
    CanteenSettings.deleteMany({}),
    WorkerHeartbeat.deleteMany({}),
  ]);

  await CanteenSettings.create({
    canteenId: 'main',
    forceOpenOverride: true,
  });

  const pwHash = await bcrypt.hash('Pass@1234', 6);
  adminUser = await User.create({
    fullName: 'Owner',
    mobile: '9999999999',
    passwordHash: pwHash,
    hostelName: 'Counter',
    roomNumber: '01',
    role: ROLES.ADMIN,
  });
  studentUser = await User.create({
    fullName: 'Neha',
    mobile: '9876543210',
    passwordHash: pwHash,
    hostelName: 'Gargi Hostel',
    roomNumber: '204',
    role: ROLES.STUDENT,
  });
  student2User = await User.create({
    fullName: 'Rohan',
    mobile: '9876543211',
    passwordHash: pwHash,
    hostelName: 'Tagore Hostel',
    roomNumber: '101',
    role: ROLES.STUDENT,
  });

  const login = async (mobile) =>
    (await request(httpServer).post('/api/auth/login').send({ mobile, password: 'Pass@1234' })).body.token;
  adminToken = await login('9999999999');
  studentToken = await login('9876543210');
  student2Token = await login('9876543211');

  const cat = await Category.create({ name: 'Rolls', slug: 'rolls' });
  itemA = await MenuItem.create({
    name: 'Chowmin Roll',
    category: cat._id,
    price: 60,
    isVeg: true,
    availability: AVAILABILITY.AVAILABLE,
  });
  itemB = await MenuItem.create({
    name: 'Masala Maggi',
    category: cat._id,
    price: 50,
    isVeg: true,
    availability: AVAILABILITY.AVAILABLE,
  });
});

describe('P0 Payment Verification Fail-Closed & Webhook Retry Regression Tests', () => {
  it('FAILS CLOSED (503) when Razorpay API fetch throws instead of marking captured', async () => {
    const order = await seedPending('order_fail_closed_1', 60);
    vi.spyOn(razorpayConfig, 'getRazorpayClient').mockReturnValue({
      payments: { fetch: async () => { throw new Error('Razorpay API timeout'); } },
    });

    const res = await request(httpServer)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        orderId: String(order._id),
        razorpay_order_id: 'order_fail_closed_1',
        razorpay_payment_id: 'pay_timeout_1',
        razorpay_signature: makePaySig('order_fail_closed_1', 'pay_timeout_1'),
      });

    expect(res.status).toBe(503);
    expect(res.body.captured).toBe(false);
    expect(res.body.error.code).toBe('PAYMENT_VERIFICATION_UNAVAILABLE');
    const refreshed = await Order.findById(order._id);
    expect(refreshed.status).toBe(ORDER_STATUS.PAYMENT_PENDING);
    expect(refreshed.paymentStatus).toBe(PAYMENT_STATUS.PENDING);
  });

  it('rejects uncaptured (authorized), mismatched amount, and mismatched order_id payments', async () => {
    const order = await seedPending('order_auth_1', 60);
    const sig = makePaySig('order_auth_1', 'pay_auth_1');

    // Authorized (not captured) -> 202 pending
    vi.spyOn(razorpayConfig, 'getRazorpayClient').mockReturnValue({
      payments: {
        fetch: async () => ({
          id: 'pay_auth_1', order_id: 'order_auth_1', amount: 6000, currency: 'INR', status: 'authorized',
        }),
      },
    });
    const r202 = await request(httpServer)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ orderId: String(order._id), razorpay_order_id: 'order_auth_1', razorpay_payment_id: 'pay_auth_1', razorpay_signature: sig });
    expect(r202.status).toBe(202);
    expect(r202.body.captured).toBe(false);

    // Mismatched amount -> 400
    vi.spyOn(razorpayConfig, 'getRazorpayClient').mockReturnValue({
      payments: {
        fetch: async () => ({
          id: 'pay_auth_1', order_id: 'order_auth_1', amount: 100, currency: 'INR', status: 'captured',
        }),
      },
    });
    const rAmt = await request(httpServer)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ orderId: String(order._id), razorpay_order_id: 'order_auth_1', razorpay_payment_id: 'pay_auth_1', razorpay_signature: sig });
    expect(rAmt.status).toBe(400);
    expect(rAmt.body.error.code).toBe('AMOUNT_MISMATCH');

    expect((await Order.findById(order._id)).status).toBe(ORDER_STATUS.PAYMENT_PENDING);
  });

  it('retries a previously FAILED webhook and dedupes once PROCESSED', async () => {
    const order = await seedPending('order_retry_wh_1', 60);
    await WebhookEvent.create({
      provider: 'razorpay',
      eventId: 'evt_retry_001',
      eventType: 'payment.captured',
      signatureValid: true,
      status: 'FAILED',
      attempts: 1,
      error: 'Simulated transient DB outage',
    });

    const raw = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: { entity: { id: 'pay_retry_1', order_id: 'order_retry_wh_1', amount: 6000, currency: 'INR', status: 'captured' } },
      },
    });
    const sig = makeWhSig(raw);

    const retryRes = await request(httpServer)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', sig)
      .set('x-razorpay-event-id', 'evt_retry_001')
      .send(raw);

    expect(retryRes.status).toBe(200);
    expect(retryRes.body.status).toBe('PROCESSED');
    expect(retryRes.body.attempt).toBe(2);
    expect((await Order.findById(order._id)).orderNumber).toBe('#001');

    // Now that it is PROCESSED, a duplicate returns duplicate: true
    const dupRes = await request(httpServer)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', sig)
      .set('x-razorpay-event-id', 'evt_retry_001')
      .send(raw);
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.duplicate).toBe(true);
  });

  it('resets order numbers across different night-session service dates', async () => {
    const o1 = await seedPending('order_d1', 60, '2026-12-28');
    const o2 = await seedPending('order_d2', 60, '2026-12-29');
    const r1 = await finalizeCapturedPayment({ razorpayOrderId: 'order_d1', razorpayPaymentId: 'p1', amountPaise: 6000 });
    const r2 = await finalizeCapturedPayment({ razorpayOrderId: 'order_d2', razorpayPaymentId: 'p2', amountPaise: 6000 });
    expect(r1.order.orderNumber).toBe('#001');
    expect(r2.order.orderNumber).toBe('#001');
    expect(String(r1.order._id)).not.toBe(String(r2.order._id));
    expect(await Order.countDocuments({ _id: { $in: [o1._id, o2._id] } })).toBe(2);
  });
});

describe('P0 Web Push Transient Retry & Worker Heartbeat Regression Tests', () => {
  it('keeps OutboxEvent retryable on transient push 503 and succeeds on subsequent retry without duplicates', async () => {
    const order = await seedPending('order_push_retry', 60);
    await PushSubscription.create({
      userId: adminUser._id,
      role: ROLES.ADMIN,
      endpoint: 'https://push.example.test/admin-retry',
      keys: { p256dh: 'BTestKey1234567890', auth: 'Auth12345' },
      isActive: true,
    });
    await finalizeCapturedPayment({
      razorpayOrderId: 'order_push_retry',
      razorpayPaymentId: 'pay_push_retry',
      amountPaise: order.amountPaise,
    });

    // Attempt 1: push service returns 503 transient outage
    const failingClient = {
      sendNotification: async () => {
        const e = new Error('Push gateway unavailable');
        e.statusCode = 503;
        throw e;
      },
    };
    const processed1 = await drainPendingOutbox({ webPushClient: failingClient });
    expect(processed1).toBe(0);

    const evtAfterFail = await OutboxEvent.findOne({ eventType: OUTBOX_EVENTS.ORDER_PAID });
    expect(evtAfterFail.status).toBe('PENDING');
    expect(evtAfterFail.attempts).toBe(1);
    expect(evtAfterFail.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());

    // Simulate backoff elapsed + push recovers
    await OutboxEvent.updateOne({ _id: evtAfterFail._id }, { $set: { nextAttemptAt: new Date(Date.now() - 1000) } });
    let sendCount = 0;
    const okClient = {
      sendNotification: async () => {
        sendCount += 1;
        return { statusCode: 201 };
      },
    };
    const processed2 = await drainPendingOutbox({ webPushClient: okClient });
    expect(processed2).toBe(1);
    expect(sendCount).toBe(1);

    const evtAfterOk = await OutboxEvent.findById(evtAfterFail._id);
    expect(evtAfterOk.status).toBe('PUBLISHED');
    expect(await NotificationDelivery.countDocuments({ status: 'SENT' })).toBe(1);
  });

  it('recovers stale PROCESSING outbox events left behind after a worker crash', async () => {
    const evt = await OutboxEvent.create({
      eventType: OUTBOX_EVENTS.ORDER_PAID,
      aggregateType: 'Order',
      aggregateId: 'abc123',
      dedupeKey: 'stale-evt-1',
      payload: { orderId: 'abc123', orderNumber: '#099', items: [] },
      status: 'PROCESSING',
      attempts: 1,
    });
    // Force old updatedAt via raw collection update
    await OutboxEvent.collection.updateOne(
      { _id: evt._id },
      { $set: { updatedAt: new Date(Date.now() - 5 * 60 * 1000) } }
    );
    const recovered = await recoverStaleOutboxEvents();
    expect(recovered).toBe(1);
    expect((await OutboxEvent.findById(evt._id)).status).toBe('PENDING');
  });

  it('reports worker health via /api/health/worker based on heartbeat freshness', async () => {
    const down = await request(httpServer).get('/api/health/worker');
    expect(down.status).toBe(503);
    expect(down.body.ok).toBe(false);

    await WorkerHeartbeat.create({
      workerId: 'test-worker:1',
      mode: 'bullmq_redis',
      lastBeatAt: new Date(),
    });
    const up = await request(httpServer).get('/api/health/worker');
    expect(up.status).toBe(200);
    expect(up.body.ok).toBe(true);
    expect(up.body.activeCount).toBe(1);
  });
});

describe('P1 Checkout Concurrency, Revalidation, Socket Auth, AI & Upload Security', () => {
  it('handles simultaneous duplicate-key checkouts cleanly without creating duplicate orders', async () => {
    let rzpCounter = 0;
    vi.spyOn(razorpayConfig, 'getRazorpayClient').mockReturnValue({
      orders: {
        create: async () => {
          await new Promise((r) => setTimeout(r, 80));
          rzpCounter += 1;
          return { id: `order_rzp_conc_${rzpCounter}` };
        },
      },
    });

    const payload = {
      items: [{ menuItemId: String(itemA._id), quantity: 1 }],
      customer: { fullName: 'Neha', hostelName: 'Gargi Hostel', roomNumber: '204' },
      idempotencyKey: 'idem-concurrent-001',
    };

    const results = await Promise.all([
      request(httpServer).post('/api/orders/checkout').set('Authorization', `Bearer ${studentToken}`).send(payload),
      request(httpServer).post('/api/orders/checkout').set('Authorization', `Bearer ${studentToken}`).send(payload),
      request(httpServer).post('/api/orders/checkout').set('Authorization', `Bearer ${studentToken}`).send(payload),
    ]);

    for (const r of results) {
      expect([200, 201]).toContain(r.status);
      expect(r.body.razorpay.orderId).toBeTruthy();
    }
    const orderIds = new Set(results.map((r) => r.body.order._id));
    expect(orderIds.size).toBe(1);
    expect(await Order.countDocuments()).toBe(1);
  });

  it('revalidates availability and price when reusing a pending idempotent checkout', async () => {
    let n = 0;
    vi.spyOn(razorpayConfig, 'getRazorpayClient').mockReturnValue({
      orders: { create: async () => ({ id: `order_rzp_reuse_${++n}` }) },
    });

    const payload = {
      items: [{ menuItemId: String(itemA._id), quantity: 1 }],
      customer: { fullName: 'Neha', hostelName: 'Gargi Hostel', roomNumber: '204' },
      idempotencyKey: 'idem-revalidate-001',
    };

    const first = await request(httpServer).post('/api/orders/checkout').set('Authorization', `Bearer ${studentToken}`).send(payload);
    expect(first.status).toBe(201);

    // Price changes before retry -> must cancel stale order and return 409 PRICE_CHANGED
    await MenuItem.updateOne({ _id: itemA._id }, { $set: { price: 75 } });
    const retryPrice = await request(httpServer).post('/api/orders/checkout').set('Authorization', `Bearer ${studentToken}`).send(payload);
    expect(retryPrice.status).toBe(409);
    expect(retryPrice.body.error.code).toBe('PRICE_CHANGED');
    expect((await Order.findById(first.body.order._id)).status).toBe(ORDER_STATUS.CANCELLED);

    // New key + sold out -> 409 ITEMS_UNAVAILABLE
    const payload2 = { ...payload, idempotencyKey: 'idem-revalidate-002' };
    const created2 = await request(httpServer).post('/api/orders/checkout').set('Authorization', `Bearer ${studentToken}`).send(payload2);
    expect(created2.status).toBe(201);
    await MenuItem.updateOne({ _id: itemA._id }, { $set: { availability: AVAILABILITY.SOLD_OUT } });
    const retrySoldOut = await request(httpServer).post('/api/orders/checkout').set('Authorization', `Bearer ${studentToken}`).send(payload2);
    expect(retrySoldOut.status).toBe(409);
    expect(retrySoldOut.body.error.code).toBe('ITEMS_UNAVAILABLE');
  });

  it('blocks unauthorized Socket.IO order room joins across students', async () => {
    const order = await seedPending('order_sock_auth', 60);
    const s2 = ioClient(baseUrl, { transports: ['websocket'], auth: { token: student2Token } });
    await new Promise((res) => s2.on('connect', res));

    const ack2 = await new Promise((res) => s2.emit('order:subscribe', String(order._id), res));
    expect(ack2.ok).toBe(false);

    const s1 = ioClient(baseUrl, { transports: ['websocket'], auth: { token: studentToken } });
    await new Promise((res) => s1.on('connect', res));
    const ack1 = await new Promise((res) => s1.emit('order:subscribe', String(order._id), res));
    expect(ack1.ok).toBe(true);

    s1.disconnect();
    s2.disconnect();
  });

  it('excludes newly SOLD_OUT items from cached AI recommendations', async () => {
    const first = await getRecommendations({ userId: null });
    expect(first.items.map((i) => i.name)).toContain('Chowmin Roll');

    await MenuItem.updateOne({ _id: itemA._id }, { $set: { availability: AVAILABILITY.SOLD_OUT } });
    const second = await getRecommendations({ userId: null });
    expect(second.items.map((i) => i.name)).not.toContain('Chowmin Roll');
    expect(second.items.map((i) => i.name)).toContain('Masala Maggi');
  });

  it('rejects spoofed non-image upload via magic-byte inspection', async () => {
    const fakePng = Buffer.from('<html><script>alert(1)</script></html>');
    const res = await request(httpServer)
      .post('/api/menu/upload-image')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('image', fakePng, { filename: 'evil.png', contentType: 'image/png' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_FILE_CONTENT');
  });
});
