import mongoose from 'mongoose';
import { AI_TASK_TYPE_VALUES } from '../../shared/constants/aiTasks.js';
import { ROLE_VALUES } from '../../shared/constants/roles.js';
import { AI_JOB_STATUS, AI_JOB_STATUS_VALUES } from '../../shared/constants/statuses.js';

const { Schema } = mongoose;

const errorSchema = new Schema(
  {
    code: { type: String, required: true, maxlength: 60 },
    message: { type: String, required: true, maxlength: 300 }
  },
  { _id: false }
);

const resultRefSchema = new Schema(
  {
    collectionName: { type: String, required: true, maxlength: 60 },
    id: { type: String, required: true, maxlength: 60 }
  },
  { _id: false }
);

const aiJobSchema = new Schema(
  {
    type: { type: String, enum: AI_TASK_TYPE_VALUES, required: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    requesterRole: { type: String, enum: ROLE_VALUES, required: true },
    status: {
      type: String,
      enum: AI_JOB_STATUS_VALUES,
      default: AI_JOB_STATUS.QUEUED,
      required: true
    },
    attempts: { type: Number, default: 0, min: 0 },
    maxAttempts: { type: Number, default: 2, min: 1 },
    requestId: { type: String, maxlength: 64, default: null },
    promptVersion: { type: String, required: true, match: /^v[0-9]+$/ },
    context: { type: Schema.Types.Mixed, default: () => ({}) },
    result: { type: Schema.Types.Mixed, default: null },
    resultRef: { type: resultRefSchema, default: null },
    error: { type: errorSchema, default: null },
    queuedAt: { type: Date, default: Date.now },
    startedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
    nextAttemptAt: { type: Date, default: null }
  },
  {
    timestamps: true,
    minimize: false,
    toJSON: { virtuals: false, versionKey: false },
    toObject: { versionKey: false }
  }
);

aiJobSchema.index({ requestedBy: 1, createdAt: -1 });
aiJobSchema.index({ projectId: 1, createdAt: -1 });
aiJobSchema.index({ status: 1, createdAt: 1 });

export const AiJob = mongoose.models.AiJob ?? mongoose.model('AiJob', aiJobSchema);
