/** Public, cached reads for pillars / projects / field updates / reports. */
import { and, asc, desc, eq, lte } from 'drizzle-orm';
import { boardMembers, fieldUpdates, financialReports, pillars, projectMilestones, projects, type BoardMember, type FieldUpdate, type FinancialReport, type Pillar, type Project, type ProjectMilestone } from '../db/schema';
import { cached, CACHE_KEYS } from '../cache/kv';
import type { AppContext } from '../context';
import { publicMediaFor, type PublicMedia } from './media';

export type PublicProject = Omit<Project, 'objectivesEn'> & {
  objectivesEn: string[];
  milestones: ProjectMilestone[];
  pillarSlug: string;
  /** Ready, privacy-confirmed photos and video (the file route re-checks visibility). */
  media: PublicMedia[];
};

export type PublicFieldUpdate = FieldUpdate & { media: PublicMedia[] };

const parseList = (s: string): string[] => {
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

/** Published directors, in board order (KV, 1 h). */
export function listBoard(ctx: AppContext): Promise<BoardMember[]> {
  return cached(ctx.kv, CACHE_KEYS.board, 3600, () =>
    ctx.db.select().from(boardMembers).where(eq(boardMembers.published, true)).orderBy(asc(boardMembers.sortOrder), asc(boardMembers.name)),
  );
}

export function listPillars(ctx: AppContext): Promise<Pillar[]> {
  return cached(ctx.kv, CACHE_KEYS.pillars, 3600, () =>
    ctx.db.select().from(pillars).where(eq(pillars.published, true)).orderBy(asc(pillars.sortOrder)),
  );
}

export function listProjects(ctx: AppContext): Promise<PublicProject[]> {
  return cached(ctx.kv, CACHE_KEYS.projects, 900, async () => {
    const [rows, ms, ps] = await Promise.all([
      ctx.db.select().from(projects).where(eq(projects.published, true)).orderBy(desc(projects.updatedAt)),
      ctx.db.select().from(projectMilestones).orderBy(asc(projectMilestones.sortOrder)),
      ctx.db.select({ id: pillars.id, slug: pillars.slug }).from(pillars),
    ]);
    const pillarSlug = new Map(ps.map((p) => [p.id, p.slug]));
    const media = await publicMediaFor(ctx, 'project', rows.map((p) => p.id));
    return rows.map((p) => ({
      ...p,
      objectivesEn: parseList(p.objectivesEn),
      milestones: ms.filter((m) => m.projectId === p.id),
      pillarSlug: pillarSlug.get(p.pillarId) ?? '',
      media: media.get(p.id) ?? [],
    }));
  });
}

/**
 * Published field updates whose event is older than the publication delay.
 * The delay is re-applied at read time, so a cached list can never leak an
 * event that is still inside the operational-safety window.
 */
export async function listFieldUpdates(ctx: AppContext): Promise<PublicFieldUpdate[]> {
  const delayH = Number(ctx.env.FIELD_PUBLISH_DELAY_HOURS ?? '72') || 72;
  const rows = await cached(ctx.kv, CACHE_KEYS.updates, 600, async () => {
    const list = await ctx.db
      .select()
      .from(fieldUpdates)
      .where(and(eq(fieldUpdates.status, 'published'), lte(fieldUpdates.publishedAt, new Date().toISOString())))
      .orderBy(desc(fieldUpdates.eventDate))
      .limit(100);
    const media = await publicMediaFor(ctx, 'field_update', list.map((u) => u.id));
    return list.map((u) => ({ ...u, media: media.get(u.id) ?? [] }));
  });
  const cutoff = Date.now() - delayH * 3600_000;
  return rows.filter((u) => Date.parse(`${u.eventDate}T00:00:00Z`) <= cutoff).map((u) => ({ ...u, piiFlags: '[]', createdBy: null }));
}

export function listReports(ctx: AppContext): Promise<FinancialReport[]> {
  return cached(ctx.kv, CACHE_KEYS.reports, 3600, () =>
    ctx.db.select().from(financialReports).where(eq(financialReports.status, 'published')).orderBy(desc(financialReports.periodEnd)),
  );
}
