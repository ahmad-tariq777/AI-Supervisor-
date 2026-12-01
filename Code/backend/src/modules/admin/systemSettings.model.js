import mongoose from 'mongoose';
import { SYSTEM_SETTINGS_DEFAULTS, SYSTEM_SETTINGS_KEY } from '../../shared/constants/aiConfig.js';

const { Schema } = mongoose;

const notificationSettingsSchema = new Schema(
  {
    emailEnabled: {
      type: Boolean,
      default: SYSTEM_SETTINGS_DEFAULTS.notifications.emailEnabled
    }
  },
  { _id: false }
);

const systemSettingsSchema = new Schema(
  {
    key: {
      type: String,
      default: SYSTEM_SETTINGS_KEY,
      required: true,
      unique: true,
      immutable: true
    },
    supervisorApprovalRequired: {
      type: Boolean,
      default: SYSTEM_SETTINGS_DEFAULTS.supervisorApprovalRequired,
      required: true
    },
    notifications: {
      type: notificationSettingsSchema,
      default: () => ({})
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  {
    timestamps: true,
    toJSON: { virtuals: false, versionKey: false },
    toObject: { versionKey: false }
  }
);

export const SystemSettings =
  mongoose.models.SystemSettings ?? mongoose.model('SystemSettings', systemSettingsSchema);
