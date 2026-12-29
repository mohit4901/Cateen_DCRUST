import bcrypt from 'bcryptjs';
import { connectDB, disconnectDB } from '../config/db.js';
import { User, Category, MenuItem, CanteenSettings } from '../models/index.js';
import { AVAILABILITY, ROLES } from '../utils/constants.js';
import { logger } from '../config/logger.js';
import { SADDA_ADDA_CATEGORIES, SADDA_ADDA_ITEMS } from './saddaAddaMenu.js';

async function seed() {
  await connectDB();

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

  // Replace menu with the latest Sadda Adda menu
  await MenuItem.deleteMany({});
  await Category.deleteMany({});

  const catMap = new Map();
  for (const cat of SADDA_ADDA_CATEGORIES) {
    const doc = await Category.create(cat);
    catMap.set(cat.slug, doc._id);
  }

  for (const item of SADDA_ADDA_ITEMS) {
    await MenuItem.create({
      name: item.name,
      description: item.description,
      category: catMap.get(item.category),
      price: item.price,
      isVeg: item.isVeg,
      prepTimeMinutes: item.prepTimeMinutes,
      isPopular: item.isPopular,
      isFeatured: item.isFeatured,
      availability: AVAILABILITY.AVAILABLE,
      availabilityVersion: 1,
    });
  }

  const adminMobile = process.env.SEED_ADMIN_MOBILE || '9999999999';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'Admin@12345';
  await User.findOneAndUpdate(
    { mobile: adminMobile },
    {
      $setOnInsert: {
        fullName: 'Rakesh Chauhan',
        mobile: adminMobile,
        passwordHash: await bcrypt.hash(adminPassword, 12),
        hostelName: 'Shop No. 01, DCRUST Complex',
        roomNumber: '01',
        role: ROLES.ADMIN,
        securityQuestion: 'What is your hometown?',
        securityAnswerHash: await bcrypt.hash('sadda adda', 10),
      },
    },
    { upsert: true, new: true }
  );

  const studentMobile = process.env.SEED_STUDENT_MOBILE || '9876543210';
  const studentPassword = process.env.SEED_STUDENT_PASSWORD || 'Student@123';
  await User.findOneAndUpdate(
    { mobile: studentMobile },
    {
      $setOnInsert: {
        fullName: 'Neha Kumari',
        mobile: studentMobile,
        passwordHash: await bcrypt.hash(studentPassword, 12),
        hostelName: 'Gargi Hostel',
        roomNumber: '204',
        role: ROLES.STUDENT,
        securityQuestion: 'What is your favourite late-night food?',
        securityAnswerHash: await bcrypt.hash('maggi', 10),
      },
    },
    { upsert: true, new: true }
  );

  logger.info(
    {
      categories: SADDA_ADDA_CATEGORIES.length,
      items: SADDA_ADDA_ITEMS.length,
      adminMobile,
      studentMobile,
    },
    'Sadda Adda seed completed'
  );
  await disconnectDB();
}

seed().catch((err) => {
  logger.error({ err: err.message }, 'Seed failed');
  process.exit(1);
});
