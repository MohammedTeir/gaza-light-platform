import type { AppContext } from '../context';
import type { Session } from '../services/auth';

export type AppEnv = {
  Bindings: CloudflareEnv;
  Variables: { ctx: AppContext; session: Session | null; ipHash: string | null; clientIp: string | null };
};
