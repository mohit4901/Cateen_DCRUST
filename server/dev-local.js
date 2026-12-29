import http from 'http';
import bcrypt from 'bcryptjs';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

// Configure safe local dev defaults on port 5001 (avoids macOS ControlCenter on 5000)
const PORT = Number(process.env.PORT || 5001);
process.env.PORT = String(PORT);
process.env.NODE_ENV = 'development';
const NGROK_ADMIN_URL = process.env.NGROK_ADMIN_URL || 'https://tubby-boondocks-bullseye.ngrok-free.dev';
process.env.API_URL = NGROK_ADMIN_URL;
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.ADMIN_URL = NGROK_ADMIN_URL;
process.env.CORS_ORIGINS = `http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174,${NGROK_ADMIN_URL}`;
if (!process.env.MONGODB_URI) {
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/night-canteen-local';
}

const { connectDB, disconnectDB } = await import('./src/config/db.js');
const { createApp } = await import('./src/app.js');
const { initSocketServer } = await import('./src/realtime/socket.js');
const { drainPendingOutbox } = await import('./src/workers/processors.js');
const { User, Category, MenuItem, CanteenSettings } = await import('./src/models/index.js');
const { AVAILABILITY, ROLES } = await import('./src/utils/constants.js');
const { logger } = await import('./src/config/logger.js');
const { SADDA_ADDA_CATEGORIES, SADDA_ADDA_ITEMS } = await import('./src/scripts/saddaAddaMenu.js');

async function seedLocal() {
  await CanteenSettings.findOneAndUpdate(
    { canteenId: 'main' },
    {
      $setOnInsert: {
        canteenId: 'main',
        canteenName: 'Sadda Adda — Night Canteen',
        tagline: 'Shop No. 01, DCRUST Complex · 6:30 PM–2:00 AM',
        openTime: '18:30',
        closeTime: '02:00',
        timezone: 'Asia/Kolkata',
      },
    },
    { upsert: true, new: true }
  );

  const catMap = new Map();
  for (const cat of SADDA_ADDA_CATEGORIES) {
    const doc = await Category.findOneAndUpdate({ slug: cat.slug }, { $setOnInsert: cat }, { upsert: true, new: true });
    catMap.set(cat.slug, doc._id);
  }
  for (const item of SADDA_ADDA_ITEMS) {
    await MenuItem.findOneAndUpdate(
      { name: item.name },
      {
        $setOnInsert: {
          name: item.name,
          description: item.description,
          category: catMap.get(item.category),
          price: item.price,
          isVeg: item.isVeg,
          prepTimeMinutes: item.prepTimeMinutes,
          isPopular: Boolean(item.isPopular),
          isFeatured: Boolean(item.isFeatured),
          availability: AVAILABILITY.AVAILABLE,
          availabilityVersion: 1,
        },
      },
      { upsert: true, new: true }
    );
  }

  await User.findOneAndUpdate(
    { mobile: '9999999999' },
    {
      $setOnInsert: {
        fullName: 'Rakesh Chauhan',
        mobile: '9999999999',
        passwordHash: await bcrypt.hash('Admin@12345', 10),
        hostelName: 'Shop No. 01, DCRUST Complex',
        roomNumber: '01',
        role: ROLES.ADMIN,
        securityQuestion: 'What is your hometown?',
        securityAnswerHash: await bcrypt.hash('sadda adda', 10),
      },
    },
    { upsert: true }
  );
  await User.findOneAndUpdate(
    { mobile: '9876543210' },
    {
      $setOnInsert: {
        fullName: 'Neha Kumari',
        mobile: '9876543210',
        passwordHash: await bcrypt.hash('Student@123', 10),
        hostelName: 'Gargi Hostel',
        roomNumber: '204',
        role: ROLES.STUDENT,
        securityQuestion: 'What is your favourite late-night food?',
        securityAnswerHash: await bcrypt.hash('maggi', 10),
      },
    },
    { upsert: true }
  );
}

const replSet = await MongoMemoryReplSet.create({
  replSet: { count: 1, storageEngine: 'wiredTiger' },
});
const uri = replSet.getUri('night-canteen-local');
await connectDB(uri);
await seedLocal();

const app = createApp();
const server = http.createServer(app);
initSocketServer(server);

const poller = setInterval(() => {
  drainPendingOutbox({ batchSize: 10 }).catch(() => {});
}, 3000);

server.listen(PORT, () => {
  logger.info(`Local Night Canteen API running on http://localhost:${PORT} (in-memory MongoRS seeded)`);
});

const shutdown = async () => {
  clearInterval(poller);
  server.close(async () => {
    await disconnectDB();
    await replSet.stop();
    process.exit(0);
  });
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
