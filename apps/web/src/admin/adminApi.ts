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
  reports(
    status = '',
    page = 1,
  ): Promise<{ items: readonly AdminReport[]; page?: number; hasMore: boolean }> {
    const params = new URLSearchParams();
    if (status !== '') params.set('status', status);
    params.set('page', String(page));
    return call(`/admin/reports?${params.toString()}`);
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
  suggestions(page = 1): Promise<{ items: readonly AdminSuggestion[]; hasMore: boolean }> {
    return call(`/admin/suggestions?page=${page}`);
  },
  updateSuggestion(id: string, status: string): Promise<Record<string, unknown>> {
    return call(`/admin/suggestions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: { status },
    });
  },
  debates(page = 1): Promise<{ items: readonly AdminDebate[]; hasMore: boolean }> {
    return call(`/admin/debates?page=${page}`);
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
  content(page = 1): Promise<{ items: readonly AdminContent[]; page?: number; hasMore: boolean }> {
    return call(`/admin/content?page=${page}`);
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
  chatOverview(): Promise<AdminChatOverview> {
    return call('/admin/chat/overview');
  },
  chatReports(
    query: {
      status?: string;
      q?: string;
      from?: string;
      to?: string;
      page?: number;
    } = {},
  ): Promise<AdminChatReportPage> {
    const params = new URLSearchParams();
    if (query.status !== undefined && query.status !== '') params.set('status', query.status);
    if (query.q !== undefined && query.q.trim() !== '') params.set('q', query.q.trim());
    if (query.from !== undefined && query.from !== '') params.set('from', query.from);
    if (query.to !== undefined && query.to !== '') params.set('to', query.to);
    params.set('page', String(query.page ?? 1));
    return call(`/admin/chat/reports?${params.toString()}`);
  },
  chatReport(reportId: string): Promise<AdminChatReportDetail> {
    return call(`/admin/chat/reports/${encodeURIComponent(reportId)}`);
  },
  resolveChatReport(
    reportId: string,
    input: { status: 'reviewed' | 'dismissed' | 'actioned'; resolution: string },
  ): Promise<{ report: AdminChatReport }> {
    return call(`/admin/chat/reports/${encodeURIComponent(reportId)}/resolve`, {
      method: 'POST',
      body: input,
    });
  },
  moderateChat(input: {
    action: AdminChatModerationAction;
    reason: string;
    conversationId?: string | null;
    targetCharacterId?: string | null;
    messageId?: string | null;
    untilMinutes?: number;
  }): Promise<{ moderation: AdminChatModeration }> {
    return call('/admin/chat/moderation', { method: 'POST', body: input });
  },
  chatHistory(query: { page?: number; action?: string } = {}): Promise<AdminChatHistoryPage> {
    const params = new URLSearchParams();
    params.set('page', String(query.page ?? 1));
    if (query.action !== undefined && query.action !== '') params.set('action', query.action);
    return call(`/admin/chat/history?${params.toString()}`);
  },
  chatMembers(conversationId: string): Promise<{ items: readonly AdminChatMember[] }> {
    return call(`/admin/chat/conversations/${encodeURIComponent(conversationId)}/members`);
  },
  worldStatus(): Promise<AdminWorldStatus> {
    return call('/admin/status');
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

export type AdminChatReportStatus = 'open' | 'reviewed' | 'dismissed' | 'actioned';
export type AdminChatModerationAction =
  'mute' | 'unmute' | 'remove_message' | 'disable_conversation' | 'warn';

export interface AdminChatReport {
  readonly reportId: string;
  readonly conversationId: string;
  readonly messageId: string;
  readonly reason: string;
  readonly status: AdminChatReportStatus;
  readonly createdAt: string;
  readonly reviewedAt: string | null;
  readonly reviewedBy: string | null;
  readonly resolution: string | null;
  readonly reporter: { readonly id: string; readonly name: string };
  readonly message: {
    readonly id: string;
    readonly seq: number;
    readonly body: string;
    readonly senderId: string | null;
    readonly senderName: string | null;
    readonly createdAt: string;
    readonly deleted: boolean;
  };
  readonly conversation: {
    readonly id: string;
    readonly kind: string;
    readonly title: string | null;
    readonly status: string;
  };
}

export interface AdminChatReportPage {
  readonly items: readonly AdminChatReport[];
  readonly page: number;
  readonly pageSize: number;
  readonly hasMore: boolean;
}

export interface AdminChatReportDetail extends AdminChatReport {
  readonly relatedModeration: readonly {
    readonly id: string;
    readonly action: string;
    readonly reason: string;
    readonly createdAt: string;
    readonly targetName: string | null;
    readonly actor: string;
  }[];
}

export interface AdminChatModeration {
  readonly actionId: string;
  readonly worldId: string;
  readonly conversationId: string | null;
  readonly targetCharacterId: string | null;
  readonly adminId: string;
  readonly action: AdminChatModerationAction;
  readonly reason: string;
  readonly createdAt: string;
}

export interface AdminChatOverview {
  readonly updatedAt: string;
  readonly worldId: string;
  readonly conversations: number;
  readonly privateConversations: number;
  readonly messages24h: number;
  readonly openReports: number;
  readonly mutedMembers: number;
  readonly reports: {
    readonly open: number;
    readonly reviewed: number;
    readonly dismissed: number;
    readonly actioned: number;
    readonly total: number;
  };
  readonly moderation: { readonly total: number; readonly last24h: number };
  readonly recentModeration: readonly {
    readonly actionId: string;
    readonly action: AdminChatModerationAction;
    readonly reason: string;
    readonly createdAt: string;
    readonly conversationId: string | null;
    readonly targetCharacterId: string | null;
    readonly targetName: string | null;
    readonly actor: string;
    readonly actorRole: string | null;
  }[];
  readonly recentReports: readonly {
    readonly reportId: string;
    readonly reason: string;
    readonly status: AdminChatReportStatus;
    readonly createdAt: string;
    readonly reporter: string;
  }[];
}

export interface AdminChatHistoryItem {
  readonly id: string;
  readonly kind: 'moderation' | 'report';
  readonly action: string;
  readonly reason: string;
  readonly createdAt: string;
  readonly conversationId: string | null;
  readonly conversationTitle: string | null;
  readonly targetCharacterId: string | null;
  readonly targetName: string | null;
  readonly actor: string;
  readonly actorRole: string | null;
  readonly outcome: string;
}

export interface AdminChatHistoryPage {
  readonly items: readonly AdminChatHistoryItem[];
  readonly page: number;
  readonly pageSize: number;
  readonly hasMore: boolean;
}

export interface AdminChatMember {
  readonly characterId: string;
  readonly name: string;
  readonly role: string;
  readonly joinedAt: string;
  readonly mutedUntil: string | null;
  readonly lastReadSeq: number;
}

export interface AdminWorldStatus {
  readonly updatedAt: string;
  readonly api: {
    readonly status: string;
    readonly version: string;
    readonly uptimeSeconds: number;
  };
  readonly readiness: {
    readonly database: 'ok' | 'unavailable';
    readonly migrations: string;
    readonly applied: number;
    readonly expected: number;
    readonly kernel: {
      readonly state: string;
      readonly modules: number;
      readonly notReady: readonly {
        readonly id: string;
        readonly kind: string;
        readonly status: string;
      }[];
    } | null;
  };
  readonly services: readonly {
    readonly id: string;
    readonly name: string;
    readonly status: string;
    readonly detail: string;
  }[];
  readonly modules: readonly {
    readonly id: string;
    readonly status: string;
    readonly kind: string;
    readonly version: string;
    readonly health: string | null;
    readonly detail: string | null;
  }[];
  readonly database: { readonly connected: boolean; readonly probeLatencyMs: number };
  readonly population: {
    readonly accounts: number;
    readonly characters: number;
    readonly sessionsActive: number;
    readonly playersOnline: number;
    readonly active24h: number;
    readonly active7d: number;
  };
  readonly community: {
    readonly threads: number;
    readonly replies: number;
    readonly reportsOpen: number;
    readonly suggestionsInReview: number;
    readonly hiddenThreads: number;
  };
  readonly economy: {
    readonly moneySupply?: Readonly<Record<string, number>>;
    readonly treasury?: { readonly cashMinor: number; readonly taxIncomeMinor: number };
    readonly stateMarket?: { readonly products: number; readonly stockUnits: number };
    readonly revolico?: { readonly activeListings: number };
    readonly cadeca?: { readonly activeRateVersion: number; readonly conversionsTotal: number };
    readonly journals?: { readonly total: number; readonly driftAccounts: number };
    readonly suspicious?: readonly {
      readonly journalId: string;
      readonly operation: string;
      readonly amountMinor: number;
      readonly createdAt: string;
    }[];
  } | null;
  readonly chat: {
    readonly conversations: number;
    readonly privateConversations: number;
    readonly messages24h: number;
    readonly openReports: number;
    readonly mutedMembers: number;
  } | null;
  readonly recentAdminActions: readonly {
    readonly id: string;
    readonly actorId: string;
    readonly actorRole: string;
    readonly action: string;
    readonly targetType: string;
    readonly targetId: string;
    readonly reason: string | null;
    readonly createdAt: string;
  }[];
  readonly unavailable: readonly {
    readonly id: string;
    readonly label: string;
    readonly reason: string;
  }[];
}
