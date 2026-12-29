import { MenuItem, Order } from '../models/index.js';
import { env } from '../config/env.js';
import { getRedis } from '../config/redis.js';
import { AVAILABILITY, ORDER_STATUS } from '../utils/constants.js';
import { logger } from '../config/logger.js';

// Redis-backed cache (shared between API & BullMQ worker processes),
// with automatic process-local Map fallback if Redis is unconfigured or unavailable.
// Availability is ALWAYS re-filtered against live MongoDB before returning!
const CACHE_TTL_SEC = 5 * 60;
const CACHE_TTL_MS = CACHE_TTL_SEC * 1000;
const recCache = new Map();

async function getCached(key) {
  const redis = getRedis();
  if (redis && redis.status === 'ready') {
    try {
      const raw = await redis.get(`nc:${key}`);
      if (raw) return JSON.parse(raw);
    } catch (err) {
      logger.warn({ err: err.message }, 'Redis AI cache read failed; falling back to local cache');
    }
  }
  const entry = recCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    recCache.delete(key);
    return null;
  }
  return entry.data;
}

async function setCached(key, data) {
  const redis = getRedis();
  if (redis && redis.status === 'ready') {
    try {
      await redis.set(`nc:${key}`, JSON.stringify(data), 'EX', CACHE_TTL_SEC);
    } catch (err) {
      logger.warn({ err: err.message }, 'Redis AI cache write failed; using local cache');
    }
  }
  if (recCache.size > 500) {
    const oldest = recCache.keys().next().value;
    recCache.delete(oldest);
  }
  recCache.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
}

function computeRuleBasedPicks({ availableItems, recentOrders, vegOnly, budget }) {
  const orderedCountMap = new Map();
  for (const ord of recentOrders) {
    for (const line of ord.items || []) {
      const k = String(line.menuItemId);
      orderedCountMap.set(k, (orderedCountMap.get(k) || 0) + line.quantity);
    }
  }

  const filtered = availableItems.filter((item) => {
    if (vegOnly && !item.isVeg) return false;
    if (budget && item.price > budget) return false;
    return true;
  });

  const scored = filtered.map((item) => {
    const personal = orderedCountMap.get(String(item._id)) || 0;
    const score =
      (item.isPopular ? 30 : 0) +
      (item.isFeatured ? 15 : 0) +
      Math.min(item.orderCount || 0, 50) +
      personal * 12;
    let reason = 'Popular tonight';
    if (personal > 0) reason = 'One of your go-to picks';
    else if (item.isFeatured) reason = 'Kitchen special';
    else if (item.price <= 70) reason = 'Great late-night value';
    return { itemId: String(item._id), reason, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 6).map(({ itemId, reason }) => ({ itemId, reason }));
}

async function callLlmRanker({ availableItems, recentOrders, hourIST, vegOnly, budget }) {
  const provider = env.AI_PROVIDER;
  if (provider === 'none') return null;

  const isGroq = provider === 'groq';
  const apiKey = isGroq ? env.GROQ_API_KEY : env.NVIDIA_API_KEY;
  if (!apiKey) return null;

  const endpoint = isGroq
    ? 'https://api.groq.com/openai/v1/chat/completions'
    : 'https://integrate.api.nvidia.com/v1/chat/completions';
  const model = isGroq ? env.GROQ_MODEL : env.NVIDIA_MODEL;

  const catalog = availableItems.slice(0, 30).map((it) => ({
    id: String(it._id),
    name: it.name,
    price: it.price,
    isVeg: it.isVeg,
    popular: it.isPopular,
  }));

  const pastNames = recentOrders
    .flatMap((o) => o.items.map((i) => i.name))
    .slice(0, 10);

  const prompt = [
    `You recommend late-night hostel canteen dishes. Current hour (IST): ${hourIST}.`,
    vegOnly ? 'Student prefers vegetarian only.' : '',
    budget ? `Budget per item: ₹${budget}.` : '',
    pastNames.length ? `Student previously ordered: ${pastNames.join(', ')}.` : '',
    `ONLY choose item IDs from this AVAILABLE list: ${JSON.stringify(catalog)}`,
    'Return ONLY strict JSON array of up to 5 objects: [{"itemId":"...","reason":"short 4-7 word reason"}].',
  ]
    .filter(Boolean)
    .join('\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        max_tokens: 300,
        messages: [
          { role: 'system', content: 'Return valid JSON only. No markdown.' },
          { role: 'user', content: prompt },
        ],
      }),
      signal: controller.signal,
    });

    if (!resp.ok) {
      logger.warn({ status: resp.status, provider }, 'AI recommendation provider returned non-OK');
      return null;
    }

    const data = await resp.json();
    const content = data?.choices?.[0]?.message?.content?.trim() || '';
    const jsonStart = content.indexOf('[');
    const jsonEnd = content.lastIndexOf(']');
    if (jsonStart === -1 || jsonEnd === -1) return null;
    const parsed = JSON.parse(content.slice(jsonStart, jsonEnd + 1));
    if (!Array.isArray(parsed)) return null;

    const validIds = new Set(availableItems.map((i) => String(i._id)));
    return parsed
      .filter((p) => p && validIds.has(String(p.itemId)))
      .slice(0, 6)
      .map((p) => ({
        itemId: String(p.itemId),
        reason: String(p.reason || 'Recommended for tonight').slice(0, 60),
      }));
  } catch (err) {
    logger.warn({ err: err.message, provider }, 'AI recommendation call failed — falling back');
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Get personalized recommendations.
 * - Never blocks checkout or menu loading.
 * - Never recommends SOLD_OUT or PAUSED items (always re-validated against live DB).
 * - Gracefully falls back to rule-based popular picks when AI keys are missing or down.
 */
export async function getRecommendations({ userId = null, vegOnly = false, budget = null } = {}) {
  const availableItems = await MenuItem.find({
    isArchived: false,
    availability: AVAILABILITY.AVAILABLE,
  })
    .populate('category', 'name slug')
    .lean();

  if (availableItems.length === 0) {
    return { source: 'empty', items: [] };
  }

  const cacheKey = `rec:${userId || 'anon'}:${vegOnly ? 'veg' : 'all'}:${budget || 'any'}`;
  const availableMap = new Map(availableItems.map((it) => [String(it._id), it]));

  const cached = await getCached(cacheKey);
  if (cached) {
    // Re-filter against CURRENT live availability so SOLD_OUT items never leak
    const liveItems = cached.picks
      .map((p) => {
        const doc = availableMap.get(p.itemId);
        return doc ? { ...doc, recommendationReason: p.reason } : null;
      })
      .filter(Boolean);
    if (liveItems.length > 0) {
      return { source: cached.source, cached: true, items: liveItems };
    }
  }

  const recentOrders = userId
    ? await Order.find({
        userId,
        status: { $in: [ORDER_STATUS.COMPLETED, ORDER_STATUS.ACCEPTED, ORDER_STATUS.READY, ORDER_STATUS.PREPARING] },
      })
        .sort({ createdAt: -1 })
        .limit(8)
        .select('items')
        .lean()
    : [];

  const hourIST = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }).format(
      new Date()
    )
  );

  let picks = await callLlmRanker({ availableItems, recentOrders, hourIST, vegOnly, budget });
  let source = 'ai';
  if (!picks || picks.length === 0) {
    picks = computeRuleBasedPicks({ availableItems, recentOrders, vegOnly, budget });
    source = 'popular_rules';
  }

  await setCached(cacheKey, { source, picks });

  const items = picks
    .map((p) => {
      const doc = availableMap.get(p.itemId);
      return doc ? { ...doc, recommendationReason: p.reason } : null;
    })
    .filter(Boolean);

  return { source, cached: false, items };
}
