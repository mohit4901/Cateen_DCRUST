import { CanteenSettings } from '../models/CanteenSettings.js';
import { env } from '../config/env.js';
import { evaluateCanteenStatus } from '../utils/serviceDate.js';

export async function getOrCreateSettings(canteenId = env.CANTEEN_ID) {
  let settings = await CanteenSettings.findOne({ canteenId });
  if (!settings) {
    settings = await CanteenSettings.findOneAndUpdate(
      { canteenId },
      { $setOnInsert: { canteenId } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
  }
  return settings;
}

export async function getCanteenStatusInfo(now = new Date()) {
  const settings = await getOrCreateSettings();
  const status = evaluateCanteenStatus(settings, now);
  return {
    settings,
    status,
  };
}
