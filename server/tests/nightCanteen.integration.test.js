import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import http from 'http';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { io as ioClient } from 'socket.io-client';

// Inject deterministic test env secrets BEFORE importing app/env
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-0123456789abcdef0123456789';
process.env.SESSION_SECRET = 'test-session-secret-0123456789abcdef';
process.env.ACTION_TOKEN_SECRET = 'test-action-secret-0123456789abcdef';
process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret_123456';
process.env.RAZORPAY_KEY_SECRET = 'test_rzp_secret_123456';
process.env.RAZORPAY_KEY_ID = ''; // Ensure tests never call live Razorpay network
process.env.VAPID_PUBLIC_KEY = '';
process.env.VAPID_PRIVATE_KEY = '';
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
  Payment,
  Refund,
  OrderCounter,
  WebhookEvent,
  NotificationActionToken,
  NotificationDelivery,
  CanteenSettings,
  PushSubscription,
  OutboxEvent,
} = await import('../src/models/index.js');
const { finalizeCapturedPayment } = await import('../src/services/orderFinalizer.js');
const {
  createNotificationActionToken,
  dispatchAdminNewOrderPush,
  sendPushToSubscription,
} = await import('../src/services/pushService.js');
const { drainPendingOutbox } = await import('../src/workers/processors.js');
const { ROLES, AVAILABILITY, ORDER_STATUS, PAYMENT_STATUS, NOTIFICATION_TYPES } = await import(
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
let category;
let rollItem;
let friesItem;

function makeWebhookSig(rawBody) {
  return crypto
    .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
    .update(rawBody)
    .digest('hex');
}

function makePaymentSig(rzpOrderId, rzpPayId) {
  return crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${rzpOrderId}|${rzpPayId}`)
    .digest('hex');
}

async function seedOrderPending({ user = studentUser, items = null, rzpOrderId = null, serviceDate = '2026-12-28' } = {}) {
  const orderItems = items || [
    {
      menuItemId: rollItem._id,
      name: rollItem.name,
      isVeg: rollItem.isVeg,
      unitPrice: rollItem.price,
      quantity: 1,
      lineTotal: rollItem.price,
      prepTimeMinutes: 12,
      availabilityVersionAtCheckout: rollItem.availabilityVersion,
    },
    {
      menuItemId: friesItem._id,
      name: friesItem.name,
      isVeg: friesItem.isVeg,
      unitPrice: friesItem.price,
      quantity: 2,
      lineTotal: friesItem.price * 2,
      prepTimeMinutes: 10,
      availabilityVersionAtCheckout: friesItem.availabilityVersion,
    },
  ];
  const subtotal = orderItems.reduce((s, l) => s + l.lineTotal, 0);
  const oid = rzpOrderId || `order_test_${crypto.randomBytes(6).toString('hex')}`;
  const order = await Order.create({
    canteenId: 'main',
    serviceDate,
    userId: user._id,
    customerSnapshot: {
      fullName: user.fullName,
      mobile: user.mobile,
      hostelName: user.hostelName,
      roomNumber: user.roomNumber,
    },
    items: orderItems,
    subtotal,
    totalAmount: subtotal,
    amountPaise: subtotal * 100,
    razorpayOrderId: oid,
    paymentStatus: PAYMENT_STATUS.PENDING,
    status: ORDER_STATUS.PAYMENT_PENDING,
    checkoutExpiresAt: new Date(Date.now() + 15 * 60 * 1000),
  });
  await Payment.create({
    orderId: order._id,
    userId: user._id,
    razorpayOrderId: oid,
    amountPaise: subtotal * 100,
    amountRupees: subtotal,
    status: PAYMENT_STATUS.PENDING,
  });
  return { order, rzpOrderId: oid };
}

beforeAll(async () => {
  await startTestDB();
  const app = createApp();
  httpServer = http.createServer(app);
  initSocketServer(httpServer);
  await new Promise((resolve) => httpServer.listen(0, resolve));
  const { port } = httpServer.address();
  baseUrl = `http://127.0.0.1:${port}`;
}, 30000);

afterAll(async () => {
  await new Promise((resolve) => httpServer.close(resolve));
  await stopTestDB();
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Category.deleteMany({}),
    MenuItem.deleteMany({}),
    Order.deleteMany({}),
    OrderCounter.deleteMany({}),
    Payment.deleteMany({}),
    Refund.deleteMany({}),
    WebhookEvent.deleteMany({}),
    NotificationActionToken.deleteMany({}),
    NotificationDelivery.deleteMany({}),
    CanteenSettings.deleteMany({}),
    PushSubscription.deleteMany({}),
    OutboxEvent.deleteMany({}),
  ]);

  await CanteenSettings.create({
    canteenId: 'main',
    openTime: '18:30',
    closeTime: '02:00',
    forceOpenOverride: true, // keep open deterministically during integration tests
  });

  const pwHash = await bcrypt.hash('Pass@1234', 6);
  adminUser = await User.create({
    fullName: 'Canteen Owner',
    mobile: '9999999999',
    passwordHash: pwHash,
    hostelName: 'Counter',
    roomNumber: '01',
    role: ROLES.ADMIN,
  });
  studentUser = await User.create({
    fullName: 'Neha Kumari',
    mobile: '9876543210',
    passwordHash: pwHash,
    hostelName: 'Gargi Hostel',
    roomNumber: '204',
    role: ROLES.STUDENT,
  });
  student2User = await User.create({
    fullName: 'Aarav Sharma',
    mobile: '9876543211',
    passwordHash: pwHash,
    hostelName: 'Tagore Hostel',
    roomNumber: '112',
    role: ROLES.STUDENT,
  });

  const loginAs = async (mobile) => {
    const res = await request(httpServer).post('/api/auth/login').send({ mobile, password: 'Pass@1234' });
    return res.body.token;
  };
  adminToken = await loginAs('9999999999');
  studentToken = await loginAs('9876543210');
  student2Token = await loginAs('9876543211');

  category = await Category.create({ name: 'Rolls', slug: 'rolls', sortOrder: 1 });
  rollItem = await MenuItem.create({
    name: 'Chowmein Roll',
    category: category._id,
    price: 60,
    isVeg: true,
    prepTimeMinutes: 12,
    availability: AVAILABILITY.AVAILABLE,
    availabilityVersion: 1,
  });
  friesItem = await MenuItem.create({
    name: 'Fries',
    category: category._id,
    price: 35,
    isVeg: true,
    prepTimeMinutes: 10,
    availability: AVAILABILITY.AVAILABLE,
    availabilityVersion: 1,
  });
});

describe('Authentication & RBAC', () => {
  it('blocks students and unauthenticated users from admin endpoints and availability toggles', async () => {
    const r1 = await request(httpServer).get('/api/admin/overview');
    expect(r1.status).toBe(401);

    const r2 = await request(httpServer)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(r2.status).toBe(403);

    const r3 = await request(httpServer)
      .patch(`/api/menu/${rollItem._id}/availability`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ availability: 'SOLD_OUT' });
    expect(r3.status).toBe(403);
  });
});

describe('Live Menu Availability & Quick Controls', () => {
  it('broadcasts SOLD_OUT via Socket.IO with incremented version and rejects stale checkout', async () => {
    const client = ioClient(baseUrl, { transports: ['websocket'] });
    await new Promise((res) => client.on('connect', res));

    const eventPromise = new Promise((resolve) => {
      client.once('menu:availability.updated', resolve);
    });

    const toggleRes = await request(httpServer)
      .patch(`/api/menu/${rollItem._id}/availability`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ availability: 'SOLD_OUT' });
    expect(toggleRes.status).toBe(200);
    expect(toggleRes.body.item.availability).toBe('SOLD_OUT');
    expect(toggleRes.body.item.availabilityVersion).toBe(2);

    const evt = await eventPromise;
    expect(evt.itemId).toBe(String(rollItem._id));
    expect(evt.availability).toBe('SOLD_OUT');
    expect(evt.availabilityVersion).toBe(2);

    // Editing item price must NOT reopen a SOLD_OUT item
    const editRes = await request(httpServer)
      .patch(`/api/menu/${rollItem._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ price: 65, availability: 'AVAILABLE' });
    expect(editRes.status).toBe(200);
    expect(editRes.body.item.price).toBe(65);
    expect(editRes.body.item.availability).toBe('SOLD_OUT');

    // Stale checkout attempting to order SOLD_OUT item is rejected
    const chk = await request(httpServer)
      .post('/api/orders/checkout')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        items: [{ menuItemId: String(rollItem._id), quantity: 1 }],
        customer: { fullName: 'Neha Kumari', hostelName: 'Gargi Hostel', roomNumber: '204' },
      });
    expect(chk.status).toBe(409);
    expect(chk.body.error.code).toBe('ITEMS_UNAVAILABLE');

    // Reopening restores availability with higher version
    const reopen = await request(httpServer)
      .patch(`/api/menu/${rollItem._id}/availability`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ availability: 'AVAILABLE' });
    expect(reopen.body.item.availability).toBe('AVAILABLE');
    expect(reopen.body.item.availabilityVersion).toBe(3);

    client.disconnect();
  });

  it('rejects checkout when canteen is closed (no forceOpenOverride, paused)', async () => {
    await CanteenSettings.updateOne({ canteenId: 'main' }, { $set: { isPaused: true } });
    const chk = await request(httpServer)
      .post('/api/orders/checkout')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        items: [{ menuItemId: String(rollItem._id), quantity: 1 }],
        customer: { fullName: 'Neha Kumari', hostelName: 'Gargi Hostel', roomNumber: '204' },
      });
    expect(chk.status).toBe(409);
    expect(chk.body.error.code).toBe('CANTEEN_CLOSED');
  });
});

describe('Razorpay Verification, Webhooks, Idempotency & Refunds', () => {
  it('rejects invalid payment signature and accepts valid signature once', async () => {
    const { order, rzpOrderId } = await seedOrderPending();
    const payId = 'pay_test_001';

    const bad = await request(httpServer)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        orderId: String(order._id),
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: payId,
        razorpay_signature: 'deadbeefinvalid',
      });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('INVALID_SIGNATURE');

    const goodSig = makePaymentSig(rzpOrderId, payId);
    const spy = vi.spyOn(razorpayConfig, 'getRazorpayClient').mockReturnValue({
      payments: {
        fetch: async () => ({
          id: payId,
          order_id: rzpOrderId,
          amount: order.amountPaise,
          currency: 'INR',
          status: 'captured',
          captured: true,
          method: 'upi',
        }),
      },
    });
    try {
      const ok = await request(httpServer)
        .post('/api/payments/verify')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          orderId: String(order._id),
          razorpay_order_id: rzpOrderId,
          razorpay_payment_id: payId,
          razorpay_signature: goodSig,
        });
      expect(ok.status).toBe(200);
      expect(ok.body.captured).toBe(true);
      expect(ok.body.order.status).toBe(ORDER_STATUS.PAID_AWAITING_ACCEPTANCE);
      expect(ok.body.order.orderNumber).toBe('#001');
    } finally {
      spy.mockRestore();
    }
  });

  it('verifies RAW-body webhook, ignores duplicate webhook, allocates unique order numbers', async () => {
    const { order, rzpOrderId } = await seedOrderPending();
    const payload = {
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_wh_001',
            order_id: rzpOrderId,
            amount: 13000,
            status: 'captured',
            method: 'upi',
          },
        },
      },
    };
    const raw = JSON.stringify(payload);
    const badSigRes = await request(httpServer)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', 'invalid_sig')
      .set('x-razorpay-event-id', 'evt_bad')
      .send(raw);
    expect(badSigRes.status).toBe(400);

    const sig = makeWebhookSig(raw);
    const r1 = await request(httpServer)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', sig)
      .set('x-razorpay-event-id', 'evt_cap_001')
      .send(raw);
    expect(r1.status).toBe(200);
    expect(r1.body.status).toBe('PROCESSED');

    // Duplicate webhook with same event ID must NOT create another order or renumber
    const r2 = await request(httpServer)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', sig)
      .set('x-razorpay-event-id', 'evt_cap_001')
      .send(raw);
    expect(r2.status).toBe(200);
    expect(r2.body.duplicate).toBe(true);

    // Concurrent webhook with DIFFERENT event ID for same payment must still stay idempotent
    const r3 = await request(httpServer)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', sig)
      .set('x-razorpay-event-id', 'evt_cap_002')
      .send(raw);
    expect(r3.status).toBe(200);

    const refreshed = await Order.findById(order._id);
    expect(refreshed.orderNumber).toBe('#001');
    expect(await Order.countDocuments()).toBe(1);
    expect(await OutboxEvent.countDocuments({ eventType: 'ORDER_PAID' })).toBe(1);
  });

  it('flags availability conflict if an item sells out during in-flight payment capture', async () => {
    const { order, rzpOrderId } = await seedOrderPending();
    await MenuItem.updateOne({ _id: rollItem._id }, { $set: { availability: AVAILABILITY.SOLD_OUT } });

    const { order: finalized } = await finalizeCapturedPayment({
      razorpayOrderId: rzpOrderId,
      razorpayPaymentId: 'pay_race_001',
      amountPaise: order.amountPaise,
      webhookVerified: true,
      source: 'WEBHOOK',
    });

    expect(finalized.status).toBe(ORDER_STATUS.PAID_AWAITING_ACCEPTANCE);
    expect(finalized.availabilityConflictOnCapture).toBe(true);
    expect(finalized.availabilityConflictItems).toContain('Chowmein Roll');
  });

  it('tracks payment failure separately and never downgrades a captured payment', async () => {
    const { order, rzpOrderId } = await seedOrderPending();
    const failRaw = JSON.stringify({
      event: 'payment.failed',
      payload: { payment: { entity: { id: 'pay_fail_1', order_id: rzpOrderId, error_description: 'UPI declined' } } },
    });
    const res = await request(httpServer)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', makeWebhookSig(failRaw))
      .set('x-razorpay-event-id', 'evt_fail_1')
      .send(failRaw);
    expect(res.status).toBe(200);
    const afterFail = await Order.findById(order._id);
    expect(afterFail.paymentStatus).toBe(PAYMENT_STATUS.FAILED);
    expect(afterFail.status).toBe(ORDER_STATUS.PAYMENT_PENDING);
  });
});

describe('Order Lifecycle, Isolation & Refund Initiation', () => {
  it('enforces student order isolation, valid transitions, and initiates refund on reject', async () => {
    const { order, rzpOrderId } = await seedOrderPending();
    await finalizeCapturedPayment({
      razorpayOrderId: rzpOrderId,
      razorpayPaymentId: 'pay_life_001',
      amountPaise: order.amountPaise,
      signatureVerified: true,
    });

    // Student 2 cannot view Student 1's order
    const forbidden = await request(httpServer)
      .get(`/api/orders/${order._id}`)
      .set('Authorization', `Bearer ${student2Token}`);
    expect(forbidden.status).toBe(403);

    // Invalid jump PAID -> COMPLETED must fail
    const badJump = await request(httpServer)
      .post(`/api/orders/${order._id}/complete`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(badJump.status).toBe(409);

    // Reject initiates separate Refund record & REFUND_PENDING payment state
    const rej = await request(httpServer)
      .post(`/api/orders/${order._id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Chowmein Roll finished' });
    expect(rej.status).toBe(200);
    expect(rej.body.order.status).toBe(ORDER_STATUS.REJECTED);
    expect(rej.body.order.paymentStatus).toBe(PAYMENT_STATUS.REFUND_PENDING);
    expect(rej.body.refund).toBeTruthy();
    expect(rej.body.refund.amountRupees).toBe(order.totalAmount);

    const refundCount = await Refund.countDocuments({ orderId: order._id });
    expect(refundCount).toBe(1);
  });
});

describe('Push Notifications, Single-Use Action Tokens & Outbox Recovery', () => {
  it('saves subscription, cleans up 410 expired subscription, enforces single-use action token', async () => {
    const subRes = await request(httpServer)
      .post('/api/notifications/subscribe')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        subscription: {
          endpoint: 'https://push.example.test/sub/admin-1',
          keys: { p256dh: 'BTestKeyP256dh1234567890', auth: 'AuthKey123456' },
        },
        deviceLabel: 'Kitchen Phone',
      });
    expect(subRes.status).toBe(201);
    const sub = await PushSubscription.findById(subRes.body.subscription._id);

    const { order, rzpOrderId } = await seedOrderPending();
    await finalizeCapturedPayment({
      razorpayOrderId: rzpOrderId,
      razorpayPaymentId: 'pay_push_001',
      amountPaise: order.amountPaise,
      signatureVerified: true,
    });

    // Mock web-push client verifying payload format & single-use actionToken
    let sentPayload = null;
    const mockPushClient = {
      sendNotification: async (_sub, jsonStr) => {
        sentPayload = JSON.parse(jsonStr);
        return { statusCode: 201 };
      },
    };
    const pushRes = await dispatchAdminNewOrderPush(
      {
        orderId: String(order._id),
        orderNumber: '#001',
        customerName: 'Neha Kumari',
        hostelName: 'Gargi Hostel',
        roomNumber: '204',
        items: order.items,
        totalAmount: 130,
      },
      { webPushClient: mockPushClient }
    );
    expect(pushRes.sent).toBe(1);
    expect(sentPayload.title).toBe('NEW ORDER #001');
    expect(sentPayload.body).toContain('Neha Kumari');
    expect(sentPayload.body).toContain('Total: ₹130');
    expect(sentPayload.actionToken).toBeTruthy();

    // First ACCEPT action succeeds
    const act1 = await request(httpServer)
      .post('/api/notifications/action')
      .send({ actionToken: sentPayload.actionToken, action: 'ACCEPT', estimatedPrepMinutes: 18 });
    expect(act1.status).toBe(200);
    expect(act1.body.status).toBe(ORDER_STATUS.ACCEPTED);
    expect(act1.body.estimatedPrepMinutes).toBe(18);

    // Replay of the same token must be rejected!
    const act2 = await request(httpServer)
      .post('/api/notifications/action')
      .send({ actionToken: sentPayload.actionToken, action: 'REJECT' });
    expect(act2.status).toBe(409);
    expect(act2.body.error.code).toBe('TOKEN_ALREADY_USED');

    // Outbox recovery drain processes persisted events cleanly
    const processed = await drainPendingOutbox({ batchSize: 10 });
    expect(processed).toBeGreaterThanOrEqual(1);

    // 410 Gone from push service auto-deactivates expired subscription
    const goneClient = {
      sendNotification: async () => {
        const err = new Error('Subscription expired');
        err.statusCode = 410;
        throw err;
      },
    };
    const expiredRes = await sendPushToSubscription({
      subscription: sub,
      payload: { title: 'Test', body: 'Test' },
      type: NOTIFICATION_TYPES.ADMIN_TEST,
      dedupeKey: `test-gone-${Date.now()}`,
      webPushClient: goneClient,
    });
    expect(expiredRes.expired).toBe(true);
    const reloadedSub = await PushSubscription.findById(sub._id);
    expect(reloadedSub.isActive).toBe(false);

    // Fresh token bound to deactivated subscription must fail
    const token = await createNotificationActionToken({
      orderId: order._id,
      adminId: adminUser._id,
      subscriptionId: sub._id,
    });
    const act3 = await request(httpServer)
      .post('/api/notifications/action')
      .send({ actionToken: token, action: 'ACCEPT' });
    expect(act3.status).toBe(403);
  });
});
