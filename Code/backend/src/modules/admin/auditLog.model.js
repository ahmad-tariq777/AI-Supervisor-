import mongoose from 'mongoose';
import { ROLE_VALUES } from '../../shared/constants/roles.js';
import { AUDIT_OUTCOME_VALUES } from '../../shared/constants/auditActions.js';

const { Schema } = mongoose;

const APPEND_ONLY_MESSAGE = 'Audit log entries are append-only';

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

const auditLogSchema = new Schema(
  {
    actorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      immutable: true
    },
    actorRole: {
      type: String,
      enum: [...ROLE_VALUES, null],
      default: null,
      immutable: true
    },
    action: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
      immutable: true
    },
    targetType: {
      type: String,
      trim: true,
      maxlength: 60,
      default: null,
      immutable: true
    },
    targetId: {
      type: String,
      trim: true,
      maxlength: 100,
      default: null,
      immutable: true
    },
    projectId: {
      type: Schema.Types.ObjectId,
      ref: 'Project',
      default: null,
      immutable: true
    },
    outcome: {
      type: String,
      enum: AUDIT_OUTCOME_VALUES,
      required: true,
      immutable: true
    },
    statusCode: {
      type: Number,
      default: null,
      immutable: true
    },
    requestId: {
      type: String,
      maxlength: 64,
      default: null,
      immutable: true
    },
    ipAddress: {
      type: String,
      maxlength: 64,
      default: null,
      immutable: true
    },
    userAgent: {
      type: String,
      maxlength: 300,
      default: null,
      immutable: true
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: () => ({}),
      immutable: true
    }
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
    toJSON: { virtuals: false, versionKey: false },
    toObject: { versionKey: false }
  }
);

function rejectChange(next) {
  next(new Error(APPEND_ONLY_MESSAGE));
}

auditLogSchema.pre(BLOCKED_QUERY_OPERATIONS, rejectChange);
auditLogSchema.pre('deleteOne', { document: true, query: false }, rejectChange);
auditLogSchema.pre('save', function blockExistingDocumentSave(next) {
  if (!this.isNew) return rejectChange(next);
  return next();
});

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ actorId: 1, createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });
auditLogSchema.index({ projectId: 1, createdAt: -1 });

export const AuditLog = mongoose.models.AuditLog ?? mongoose.model('AuditLog', auditLogSchema);
