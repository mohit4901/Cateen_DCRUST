import mongoose from 'mongoose';

const workerHeartbeatSchema = new mongoose.Schema(
  {
    workerId: { type: String, required: true },
    hostname: { type: String, default: '' },
    pid: { type: Number, default: null },
    mode: { type: String, enum: ['bullmq_redis', 'mongo_outbox_only'], default: 'mongo_outbox_only' },
    lastBeatAt: { type: Date, default: Date.now },
    startedAt: { type: Date, default: Date.now },
    processedOutboxCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

workerHeartbeatSchema.index({ workerId: 1 }, { unique: true });

export const WorkerHeartbeat = mongoose.model('WorkerHeartbeat', workerHeartbeatSchema);
