import mongoose from 'mongoose';

export function encodeCursor(doc) {
  if (!doc) return null;
  const payload = JSON.stringify({
    t: new Date(doc.createdAt).toISOString(),
    id: String(doc._id),
  });
  return Buffer.from(payload, 'utf8').toString('base64url');
}

export function decodeCursor(cursor) {
  if (!cursor || typeof cursor !== 'string') return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (!parsed.t || !parsed.id || !mongoose.Types.ObjectId.isValid(parsed.id)) {
      return null;
    }
    const date = new Date(parsed.t);
    if (Number.isNaN(date.getTime())) return null;
    return { createdAt: date, _id: new mongoose.Types.ObjectId(parsed.id) };
  } catch {
    return null;
  }
}

export function buildCursorQuery(cursor, sortDir = -1) {
  const decoded = decodeCursor(cursor);
  if (!decoded) return {};
  const op = sortDir === 1 ? '$gt' : '$lt';
  return {
    $or: [
      { createdAt: { [op]: decoded.createdAt } },
      { createdAt: decoded.createdAt, _id: { [op]: decoded._id } },
    ],
  };
}
