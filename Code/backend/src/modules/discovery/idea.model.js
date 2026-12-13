import mongoose from 'mongoose';
import {
  IDEA_CRITERIA,
  IDEA_LIMITS,
  IDEA_SOURCE,
  IDEA_SOURCE_VALUES
} from '../../shared/constants/ideas.js';

const { Schema } = mongoose;

const longText = (max = IDEA_LIMITS.longTextMax) => ({
  type: String,
  trim: true,
  maxlength: max,
  default: ''
});

const textList = () => ({
  type: [{ type: String, trim: true, maxlength: IDEA_LIMITS.listItemMax }],
  default: [],
  validate: {
    validator: (items) => items.length <= IDEA_LIMITS.listMaxItems,
    message: `A list can hold at most ${IDEA_LIMITS.listMaxItems} items`
  }
});

const referenceSchema = new Schema(
  {
    title: { type: String, trim: true, maxlength: IDEA_LIMITS.referenceTitleMax, required: true },
    url: { type: String, trim: true, maxlength: IDEA_LIMITS.referenceUrlMax, default: '' },
    year: { type: Number, min: 1000, max: 3000, default: null },
    retrievedAt: { type: Date, default: null }
  },
  { _id: false }
);

const scoresShape = Object.fromEntries(
  IDEA_CRITERIA.map((criterion) => [criterion, { type: Number, default: null }])
);

const ideaSchema = new Schema(
  {
    projectId: {
      type: Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
      index: true
    },
    source: {
      type: String,
      enum: IDEA_SOURCE_VALUES,
      required: true
    },
    submittedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    jobId: { type: Schema.Types.ObjectId, ref: 'AiJob', default: null },
    rank: { type: Number, min: 1, default: null },
    scores: { type: new Schema(scoresShape, { _id: false }), default: () => ({}) },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: IDEA_LIMITS.titleMin,
      maxlength: IDEA_LIMITS.titleMax
    },
    problemStatement: {
      type: String,
      required: true,
      trim: true,
      minlength: IDEA_LIMITS.problemMin,
      maxlength: IDEA_LIMITS.problemMax
    },
    targetUsers: {
      type: String,
      required: true,
      trim: true,
      minlength: IDEA_LIMITS.targetUsersMin,
      maxlength: IDEA_LIMITS.targetUsersMax
    },
    proposedSolution: {
      type: String,
      required: true,
      trim: true,
      minlength: IDEA_LIMITS.solutionMin,
      maxlength: IDEA_LIMITS.solutionMax
    },
    existingAlternatives: longText(),
    innovationAndUniqueness: longText(),
    requiredTechnologies: textList(),
    requiredResources: textList(),
    feasibilityAnalysis: longText(),
    expectedOutcomes: longText(),
    risksAndChallenges: longText(),
    references: { type: [referenceSchema], default: [] },
    isSelected: { type: Boolean, default: false }
  },
  {
    timestamps: true,
    minimize: false,
    toJSON: { virtuals: false, versionKey: false },
    toObject: { versionKey: false }
  }
);

ideaSchema.index({ projectId: 1, rank: 1 });
ideaSchema.index(
  { projectId: 1, source: 1 },
  { unique: true, partialFilterExpression: { source: IDEA_SOURCE.STUDENT } }
);

export const Idea = mongoose.models.Idea ?? mongoose.model('Idea', ideaSchema);
