export const AI_CONFIG_KEY = 'default';

export const AI_CONFIG_LIMITS = Object.freeze({
  numCtx: Object.freeze({ min: 512, max: 8192 }),
  temperature: Object.freeze({ min: 0, max: 1 }),
  maxConcurrentGenerations: Object.freeze({ min: 1, max: 8 }),
  chunkSize: Object.freeze({ min: 200, max: 2000 }),
  chunkOverlapPercent: Object.freeze({ min: 0, max: 50 }),
  topK: Object.freeze({ min: 1, max: 20 }),
  minRelevanceScore: Object.freeze({ min: 0, max: 1 }),
  domains: 50
});

export const AI_CONFIG_DEFAULTS = Object.freeze({
  ollamaBaseUrl: 'http://127.0.0.1:11434',
  modelName: 'llama3.2:3b',
  isEnabled: true,
  parameters: Object.freeze({
    numCtx: 4096,
    temperatureStructured: 0.2,
    temperatureConversation: 0.6,
    keepAlive: '30m',
    maxConcurrentGenerations: 1
  }),
  rag: Object.freeze({
    enabled: true,
    embeddingModel: 'nomic-embed-text',
    chunkSize: 800,
    chunkOverlapPercent: 15,
    topK: 6,
    minRelevanceScore: 0.3,
    allowedDomains: Object.freeze([]),
    deniedDomains: Object.freeze([])
  })
});

export const SYSTEM_SETTINGS_KEY = 'default';

export const SYSTEM_SETTINGS_DEFAULTS = Object.freeze({
  supervisorApprovalRequired: false,
  notifications: Object.freeze({
    emailEnabled: false
  })
});
