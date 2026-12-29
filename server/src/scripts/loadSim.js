import { io as ioClient } from 'socket.io-client';

/**
 * Load Simulation Script (run against a running staging/local API server).
 * Usage: API_URL=http://localhost:5000 node src/scripts/loadSim.js
 */
const API_URL = (process.env.API_URL || 'http://localhost:5000').replace(/\/$/, '');

async function run() {
  console.log(`Running Night Canteen load simulation against ${API_URL}`);

  // 1. 100 concurrent menu readers
  const t0 = Date.now();
  const menuResults = await Promise.allSettled(
    Array.from({ length: 100 }, () =>
      fetch(`${API_URL}/api/menu`).then((r) => ({ ok: r.ok, status: r.status }))
    )
  );
  const menuOk = menuResults.filter((r) => r.status === 'fulfilled' && r.value.ok).length;
  console.log(`[100 concurrent menu GET] ${menuOk}/100 ok in ${Date.now() - t0}ms`);

  // 2. 50 concurrent unauth checkout attempts (rate limit & guard check)
  const t1 = Date.now();
  const chkResults = await Promise.allSettled(
    Array.from({ length: 50 }, () =>
      fetch(`${API_URL}/api/orders/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: [], customer: {} }),
      }).then((r) => r.status)
    )
  );
  const statusMap = {};
  for (const r of chkResults) {
    const k = r.status === 'fulfilled' ? r.value : 'ERR';
    statusMap[k] = (statusMap[k] || 0) + 1;
  }
  console.log(`[50 concurrent checkout probes] statuses=${JSON.stringify(statusMap)} in ${Date.now() - t1}ms`);

  // 3. 30 concurrent Socket.IO connections & reconnect check
  const sockets = [];
  let connectedCount = 0;
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, 4000);
    for (let i = 0; i < 30; i += 1) {
      const s = ioClient(API_URL, { transports: ['websocket'] });
      s.on('connect', () => {
        connectedCount += 1;
        if (connectedCount === 30) {
          clearTimeout(timer);
          resolve();
        }
      });
      sockets.push(s);
    }
  });
  console.log(`[Socket.IO fanout] ${connectedCount}/30 sockets connected`);
  sockets.forEach((s) => s.disconnect());
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
