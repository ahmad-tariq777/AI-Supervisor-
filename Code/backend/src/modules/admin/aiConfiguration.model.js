import mongoose from 'mongoose';
import {
  AI_CONFIG_DEFAULTS,
  AI_CONFIG_KEY,
  AI_CONFIG_LIMITS
} from '../../shared/constants/aiConfig.js';

const { Schema } = mongoose;

const MODEL_NAME_MAX_LENGTH = 100;
const DOMAIN_MAX_LENGTH = 253;

const domainList = () => ({
  type: [{ type: String, trim: true, lowercase: true, maxlength: DOMAIN_MAX_LENGTH }],
  default: [],
  validate: {
    validator: (domains) => domains.length <= AI_CONFIG_LIMITS.domains,
    message: `At most ${AI_CONFIG_LIMITS.domains} domains are allowed`
  }
});

const parametersSchema = new Schema(
  {
    numCtx: {
      type: Number,
      default: AI_CONFIG_DEFAULTS.parameters.numCtx,
      min: AI_CONFIG_LIMITS.numCtx.min,
      max: AI_CONFIG_LIMITS.numCtx.max
    },
    temperatureStructured: {
      type: Number,
      default: AI_CONFIG_DEFAULTS.parameters.temperatureStructured,
      min: AI_CONFIG_LIMITS.temperature.min,
      max: AI_CONFIG_LIMITS.temperature.max
    },
    temperatureConversation: {
      type: Number,
      default: AI_CONFIG_DEFAULTS.parameters.temperatureConversation,
      min: AI_CONFIG_LIMITS.temperature.min,
      max: AI_CONFIG_LIMITS.temperature.max
    },
    keepAlive: {
      type: String,
      default: AI_CONFIG_DEFAULTS.parameters.keepAlive,
      trim: true,
      maxlength: 10
    },
    maxConcurrentGenerations: {
      type: Number,
      default: AI_CONFIG_DEFAULTS.parameters.maxConcurrentGenerations,
      min: AI_CONFIG_LIMITS.maxConcurrentGenerations.min,
      max: AI_CONFIG_LIMITS.maxConcurrentGenerations.max
    }
  },
  { _id: false }
);

const ragSchema = new Schema(
  {
    enabled: { type: Boolean, default: AI_CONFIG_DEFAULTS.rag.enabled },
    embeddingModel: {
      type: String,
      default: AI_CONFIG_DEFAULTS.rag.embeddingModel,
      trim: true,
      maxlength: MODEL_NAME_MAX_LENGTH
    },
    chunkSize: {
      type: Number,
      default: AI_CONFIG_DEFAULTS.rag.chunkSize,
      min: AI_CONFIG_LIMITS.chunkSize.min,
      max: AI_CONFIG_LIMITS.chunkSize.max
    },
    chunkOverlapPercent: {
      type: Number,
      default: AI_CONFIG_DEFAULTS.rag.chunkOverlapPercent,
      min: AI_CONFIG_LIMITS.chunkOverlapPercent.min,
      max: AI_CONFIG_LIMITS.chunkOverlapPercent.max
    },
    topK: {
      type: Number,
      default: AI_CONFIG_DEFAULTS.rag.topK,
      min: AI_CONFIG_LIMITS.topK.min,
      max: AI_CONFIG_LIMITS.topK.max
    },
    minRelevanceScore: {
      type: Number,
      default: AI_CONFIG_DEFAULTS.rag.minRelevanceScore,
      min: AI_CONFIG_LIMITS.minRelevanceScore.min,
      max: AI_CONFIG_LIMITS.minRelevanceScore.max
    },
    allowedDomains: domainList(),
    deniedDomains: domainList()
  },
  { _id: false }
);

const aiConfigurationSchema = new Schema(
  {
    key: {
      type: String,
      default: AI_CONFIG_KEY,
      required: true,
      unique: true,
      immutable: true
    },
    ollamaBaseUrl: {
      type: String,
      default: AI_CONFIG_DEFAULTS.ollamaBaseUrl,
      required: true,
      trim: true,
      maxlength: 200
    },
    modelName: {
      type: String,
      default: AI_CONFIG_DEFAULTS.modelName,
      required: true,
      trim: true,
      maxlength: MODEL_NAME_MAX_LENGTH
    },
    isEnabled: {
      type: Boolean,
      default: AI_CONFIG_DEFAULTS.isEnabled,
      required: true
    },
    parameters: {
      type: parametersSchema,
      default: () => ({})
    },
    rag: {
      type: ragSchema,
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

export const AiConfiguration =
  mongoose.models.AiConfiguration ?? mongoose.model('AiConfiguration', aiConfigurationSchema);
