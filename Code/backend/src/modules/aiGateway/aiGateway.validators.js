import { z } from 'zod';

const OBJECT_ID = /^[0-9a-f]{24}$/i;

export const aiJobIdParamSchema = z
  .object({
    id: z.string().regex(OBJECT_ID, 'AI job id is not valid')
  })
  .strict();
