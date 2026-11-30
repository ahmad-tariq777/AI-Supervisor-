import mongoose from 'mongoose';
import { AI_TASK_TYPE_VALUES } from '../../shared/constants/aiTasks.js';

const { Schema } = mongoose;

const APPEND_ONLY_MESSAGE = 'AI interaction log entries are append-only';

const BLOCKED_QUERY_OPERATIONS = [
  'updateOne',
  'updateMany',
  'replaceOne',
  'findOneAndUpdate',
  'findOneAndReplace',
  'findOneAndDelete',
  'deleteOne',
  'deleteMany'
];

export const INTERACTION_OUTCOME = Object.freeze({
  SUCCEEDED: 'succeeded',
  FAILED: 'failed'
});

const issueSchema = new Schema(
  {
    path: { type: String, maxlength: 200, default: '' },
    message: { type: String, maxlength: 300, default: '' }
  },
  { _id: false }
);

const validationSchema = new Schema(
  {
    passed: { type: Boolean, required: true },
    aiServiceValidated: { type: Boolean, default: null },
    redactions: { type: Number, default: 0, min: 0 },
    issues: { type: [issueSchema], default: [] }
  },
  { _id: false }
);

const errorSchema = new Schema(
  {
    code: { type: String, maxlength: 60 },
    reason: { type: String, maxlength: 60, default: null },
    message: { type: String, maxlength: 300 }
  },
  { _id: false }
);

const aiInteractionLogSchema = new Schema(
  {
    jobId: { type: Schema.Types.ObjectId, ref: 'AiJob', required: true, immutable: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, immutable: true },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    taskType: { type: String, enum: AI_TASK_TYPE_VALUES, required: true, immutable: true },
    promptVersion: { type: String, required: true, immutable: true },
    requestId: { type: String, maxlength: 64, default: null, immutable: true },
    attempt: { type: Number, required: true, min: 1, immutable: true },
    outcome: {
      type: String,
      enum: Object.values(INTERACTION_OUTCOME),
      required: true,
      immutable: true
    },
    model: { type: String, default: null, immutable: true },
    parameters: { type: Schema.Types.Mixed, default: null, immutable: true },
    sourceIds: { type: [String], default: [], immutable: true },
    mlVersions: { type: Schema.Types.Mixed, default: () => ({}), immutable: true },
    output: { type: Schema.Types.Mixed, default: null, immutable: true },
    validation: { type: validationSchema, required: true, immutable: true },
    error: { type: errorSchema, default: null, immutable: true },
    durationMs: { type: Number, default: 0, min: 0, immutable: true },
    timings: { type: Schema.Types.Mixed, default: null, immutable: true }
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
    minimize: false,
    toJSON: { virtuals: false, versionKey: false },
    toObject: { versionKey: false }
  }
);

function rejectChange(next) {
  next(new Error(APPEND_ONLY_MESSAGE));
}

aiInteractionLogSchema.pre(BLOCKED_QUERY_OPERATIONS, rejectChange);
aiInteractionLogSchema.pre('deleteOne', { document: true, query: false }, rejectChange);
aiInteractionLogSchema.pre('save', function blockExistingDocumentSave(next) {
  if (!this.isNew) return rejectChange(next);
  return next();
});

aiInteractionLogSchema.index({ jobId: 1, attempt: 1 });
aiInteractionLogSchema.index({ projectId: 1, createdAt: -1 });
aiInteractionLogSchema.index({ taskType: 1, createdAt: -1 });
aiInteractionLogSchema.index({ createdAt: -1 });

export const AiInteractionLog =
  mongoose.models.AiInteractionLog ?? mongoose.model('AiInteractionLog', aiInteractionLogSchema);
