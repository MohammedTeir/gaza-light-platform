import { zValidator } from '@hono/zod-validator';
import type { ZodType } from 'zod';

/** JSON body validator that surfaces Zod issues in a consistent 400 shape. */
export const json = <T extends ZodType>(schema: T) =>
  zValidator('json', schema, (result, c) => {
    if (!result.success) {
      return c.json({ error: 'VALIDATION', issues: result.error.issues.map((i) => ({ path: i.path.join('.'), code: i.code, message: i.message })) }, 400);
    }
  });
