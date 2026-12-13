import mongoose from 'mongoose';
import {
  DISCOVERY_FIELD_VALUES,
  DISCOVERY_LIMITS,
  DISCOVERY_PATH,
  DISCOVERY_PATH_VALUES,
  DISCOVERY_ROLE_VALUES,
  OPTIONAL_FIELDS
} from '../../shared/constants/discovery.js';

const { Schema } = mongoose;

const textField = (field) => ({
  type: String,
  trim: true,
  maxlength: DISCOVERY_LIMITS.textMax[field],
  default: ''
});

const listField = () => ({
  type: [{ type: String, trim: true, maxlength: DISCOVERY_LIMITS.listItemMax }],
  default: [],
  validate: {
    validator: (items) => items.length <= DISCOVERY_LIMITS.listMaxItems,
    message: `A list can hold at most ${DISCOVERY_LIMITS.listMaxItems} items`
  }
});

const messageSchema = new Schema(
  {
    role: { type: String, enum: DISCOVERY_ROLE_VALUES, required: true },
    content: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: DISCOVERY_LIMITS.messageMax
    },
    field: { type: String, enum: [...DISCOVERY_FIELD_VALUES, null], default: null },
    jobId: { type: Schema.Types.ObjectId, ref: 'AiJob', default: null },
    createdAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const discoveryProfileSchema = new Schema(
  {
    projectId: {
      type: Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
      unique: true
    },
    path: {
      type: String,
      enum: DISCOVERY_PATH_VALUES,
      default: DISCOVERY_PATH.AI_DISCOVERY,
      required: true
    },
    domain: textField('domain'),
    interests: listField(),
    skills: listField(),
    targetUsers: listField(),
    region: textField('region'),
    budget: textField('budget'),
    resources: listField(),
    constraints: listField(),
    skippedFields: {
      type: [{ type: String, enum: OPTIONAL_FIELDS }],
      default: []
    },
    messages: {
      type: [messageSchema],
      default: [],
      validate: {
        validator: (messages) => messages.length <= DISCOVERY_LIMITS.maxMessages,
        message: `A conversation can hold at most ${DISCOVERY_LIMITS.maxMessages} messages`
      }
    },
    activeTurnId: { type: String, default: null, maxlength: 64 },
    activeJobId: { type: Schema.Types.ObjectId, ref: 'AiJob', default: null },
    confirmedAt: { type: Date, default: null }
  },
  {
    timestamps: true,
    minimize: false,
    toJSON: { virtuals: false, versionKey: false },
    toObject: { versionKey: false }
  }
);

export const DiscoveryProfile =
  mongoose.models.DiscoveryProfile ?? mongoose.model('DiscoveryProfile', discoveryProfileSchema);
