import mongoose from 'mongoose';
import { NOTIFICATION_TYPE_VALUES } from '../../shared/constants/notificationTypes.js';

const { Schema } = mongoose;

export const INTERNAL_LINK_PATTERN = /^\/(?!\/)[^\s\\]*$/;

const notificationSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPE_VALUES,
      required: true
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 150
    },
    message: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 500
    },
    projectId: {
      type: Schema.Types.ObjectId,
      ref: 'Project',
      default: null
    },
    link: {
      type: String,
      trim: true,
      maxlength: 300,
      match: [INTERNAL_LINK_PATTERN, 'Link must be a path inside the application'],
      default: null
    },
    readAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true,
    toJSON: { virtuals: false, versionKey: false },
    toObject: { versionKey: false }
  }
);

notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, readAt: 1 });

export const Notification =
  mongoose.models.Notification ?? mongoose.model('Notification', notificationSchema);
