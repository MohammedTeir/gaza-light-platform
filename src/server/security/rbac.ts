import type { AdminRole } from '../db/schema';

export const PERMISSIONS = {
  'content:read': ['super_admin', 'editor', 'finance', 'viewer'],
  'content:write': ['super_admin', 'editor'],
  'reports:write': ['super_admin', 'finance'],
  'status:write': ['super_admin'],
  'donations:toggle': ['super_admin'],
  'networks:write': ['super_admin', 'finance'],
  'crypto:verify': ['super_admin', 'finance'],
  'waitlist:read': ['super_admin'],
  'waitlist:export': ['super_admin'],
  'waitlist:delete': ['super_admin'],
  'audit:read': ['super_admin', 'finance', 'viewer'],
  'users:manage': ['super_admin'],
} as const satisfies Record<string, readonly AdminRole[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: AdminRole, perm: Permission): boolean {
  return (PERMISSIONS[perm] as readonly AdminRole[]).includes(role);
}
