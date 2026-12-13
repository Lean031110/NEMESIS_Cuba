import type { ApiResult } from '../api/client';
import { apiClient } from '../api/defaultClient';

const ADMIN_CSRF_COOKIE = '__Host-nemesis_admin_csrf';

export interface AdminIdentity {
  readonly id: string;
  readonly username: string;
  readonly role: 'superadmin' | 'moderator' | 'editor' | 'auditor';
  readonly permissions: readonly string[];
}

export interface AdminSessionView {
  readonly admin: AdminIdentity;
  readonly expiresAt: string;
}

function readAdminCsrf(): string {
  for (const part of document.cookie.split(';')) {
    const separator = part.indexOf('=');
    if (separator !== -1 && part.slice(0, separator).trim() === ADMIN_CSRF_COOKIE) {
      return decodeURIComponent(part.slice(separator + 1).trim());
    }
  }
  return '';
}

export class AdminApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super(code);
    this.name = 'AdminApiError';
    this.status = status;
    this.code = code;
  }
}

async function call<T>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PATCH'; body?: unknown } = {},
): Promise<T> {
  const result: ApiResult<T> = await apiClient.request<T>(path, {
    method: options.method ?? 'GET',
    ...(options.body === undefined ? {} : { body: options.body }),
    headers: { 'x-admin-csrf-token': readAdminCsrf() },
  });
  if (!result.ok) throw new AdminApiError(result.status, result.error);
  return result.data;
}

export const adminApi = {
  login(input: {
    username: string;
    password: string;
    totp?: string;
    recoveryCode?: string;
  }): Promise<AdminSessionView> {
    return call('/admin/auth/login', { method: 'POST', body: input });
  },
  session(): Promise<AdminSessionView> {
    return call('/admin/auth/session');
  },
  logout(): Promise<void> {
    return call('/admin/auth/logout', { method: 'POST' });
  },
  overview(): Promise<Record<string, unknown>> {
    return call('/admin/overview');
  },
  audit(page = 1): Promise<{ items: readonly Record<string, unknown>[]; hasMore: boolean }> {
    return call(`/admin/audit?page=${page}`);
  },
  reports(status = ''): Promise<{ items: readonly AdminReport[]; hasMore: boolean }> {
    return call(`/admin/reports${status === '' ? '' : `?status=${encodeURIComponent(status)}`}`);
  },
  updateReport(
    code: string,
    input: { status?: string; resolution?: string | null },
  ): Promise<Record<string, unknown>> {
    return call(`/admin/reports/${encodeURIComponent(code)}`, { method: 'PATCH', body: input });
  },
  addReportNote(code: string, body: string): Promise<Record<string, unknown>> {
    return call(`/admin/reports/${encodeURIComponent(code)}/notes`, {
      method: 'POST',
      body: { body },
    });
  },
  suggestions(): Promise<{ items: readonly AdminSuggestion[]; hasMore: boolean }> {
    return call('/admin/suggestions');
  },
  updateSuggestion(id: string, status: string): Promise<Record<string, unknown>> {
    return call(`/admin/suggestions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: { status },
    });
  },
  debates(): Promise<{ items: readonly AdminDebate[]; hasMore: boolean }> {
    return call('/admin/debates');
  },
  moderateDebate(
    slug: string,
    action: string,
    reason: string | null,
  ): Promise<Record<string, unknown>> {
    return call(`/admin/debates/${encodeURIComponent(slug)}/moderate`, {
      method: 'POST',
      body: { action, reason },
    });
  },
  content(): Promise<{ items: readonly AdminContent[]; hasMore: boolean }> {
    return call('/admin/content');
  },
  contentEntry(
    id: string,
  ): Promise<{ entry: AdminContent; revisions: readonly Record<string, unknown>[] }> {
    return call(`/admin/content/${encodeURIComponent(id)}`);
  },
  createContent(kind: string, input: Record<string, unknown>): Promise<{ entry: AdminContent }> {
    return call(`/admin/content/${kind}`, { method: 'POST', body: input });
  },
  updateContent(id: string, input: Record<string, unknown>): Promise<{ entry: AdminContent }> {
    return call(`/admin/content/${encodeURIComponent(id)}`, { method: 'PATCH', body: input });
  },
  setContentStatus(id: string, status: string, version: number): Promise<{ entry: AdminContent }> {
    return call(`/admin/content/${encodeURIComponent(id)}/status`, {
      method: 'POST',
      body: { status, version },
    });
  },
};

export interface AdminReport {
  readonly trackingCode: string;
  readonly category: string;
  readonly title: string;
  readonly description: string;
  readonly status: 'open' | 'triaged' | 'resolved' | 'closed';
  readonly resolution: string | null;
  readonly reporter: string;
  readonly notes: number;
  readonly createdAt: string;
}

export interface AdminSuggestion {
  readonly id: string;
  readonly category: string;
  readonly title: string;
  readonly body: string;
  readonly status: 'review' | 'accepted' | 'rejected' | 'implemented';
  readonly consentPublic: boolean;
  readonly voteCount: number;
  readonly author: string;
  readonly createdAt: string;
}

export interface AdminDebate {
  readonly slug: string;
  readonly title: string;
  readonly category: string;
  readonly status: string;
  readonly pinned: boolean;
  readonly replyCount: number;
  readonly author: string;
  readonly lastActivityAt: string;
}

export interface AdminContent {
  readonly id: string;
  readonly kind: 'news' | 'announcement' | 'event' | 'release';
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly bodyMarkdown: string;
  readonly category: string;
  readonly tags: readonly string[];
  readonly coverImageUrl: string | null;
  readonly author: string;
  readonly status: 'draft' | 'scheduled' | 'published' | 'archived';
  readonly publishedAt: string | null;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly version: number;
  readonly updatedAt: string;
}
