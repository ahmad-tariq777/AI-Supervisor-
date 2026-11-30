import { z } from 'zod';

const OBJECT_ID = /^[0-9a-f]{24}$/i;

export const notificationIdParamSchema = z
  .object({
    id: z.string().regex(OBJECT_ID, 'Notification id is not valid')
  })
  .strict();

export const listNotificationsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1, 'Page must be at least 1').default(1),
    limit: z.coerce
      .number()
      .int()
      .min(1, 'Limit must be at least 1')
      .max(50, 'Limit must be at most 50')
      .default(20),
    status: z.enum(['all', 'unread']).default('all')
  })
  .strict();
