import { passwordChecks, editableEvents } from '@waymark/core';
import { z } from 'zod';

const id = z
  .string()
  .max(64)
  .regex(/^[a-zA-Z0-9_-]+$/);
const integerInput = z
  .union([z.number(), z.string().regex(/^\d+$/)])
  .transform(Number)
  .pipe(z.int());
const email = z.email().max(254);
/** No CR/LF in anything that ends up in an email header (prevents header injection). */
const headerSafe = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((v) => !/[\r\n]/.test(v), 'Line breaks are not allowed.');

// Accounts and company onboarding
const password = z
  .string()
  .max(128)
  .refine(
    (value) => passwordChecks(value).every((check) => check.met),
    'Meet all password requirements.',
  );
export const signUpSchema = z.object({ name: headerSafe(100), email, password });
export const signInSchema = z.object({ email, password: z.string().min(1).max(128) });
export const forgotPasswordSchema = z.object({ email });
export const resetPasswordSchema = z.object({
  token: z.string().trim().min(1).max(2048),
  newPassword: password,
});
export const resetPasswordFormSchema = resetPasswordSchema
  .extend({ confirmPassword: z.string().max(128) })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match.',
  })
  .transform(({ token, newPassword }) => ({ token, newPassword }));
export const createCompanySchema = z.object({
  name: headerSafe(100),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(63)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use letters, numbers and single hyphens.'),
});

// ───────── Company mail settings ─────────
export const mailProviderSchema = z.enum(['SMTP', 'GOOGLE_OAUTH2', 'MICROSOFT_OAUTH2']);
export const MAIL_PORTS = [25, 465, 587, 2525] as const;

export const oauthHosts = {
  GOOGLE_OAUTH2: 'smtp.gmail.com',
  MICROSOFT_OAUTH2: 'smtp.office365.com',
} as const;
export const mailConfigInputSchema = z
  .object({
    provider: mailProviderSchema,
    host: z
      .string()
      .trim()
      .toLowerCase()
      .min(3)
      .max(253)
      .regex(/^[a-z0-9.-]+$/, 'Enter a host name like smtp.yourcompany.com'),
    port: integerInput.refine(
      (p) => p === 1025 || (MAIL_PORTS as readonly number[]).includes(p),
      'Use port 465, 587, 25 or 2525.',
    ),
    secureMode: z.enum(['TLS', 'STARTTLS']),
    username: headerSafe(254).or(z.literal('')),
    /** Empty/undefined = keep the saved secret. Never sent back to the browser. */
    secret: z.string().max(4096).optional(),
    fromName: headerSafe(100),
    fromAddress: email,
    replyTo: email.optional().or(z.literal('').transform(() => undefined)),
  })
  .refine(
    (v) =>
      v.port === 1025
        ? v.provider === 'SMTP' &&
          v.host === 'localhost' &&
          v.secureMode === 'STARTTLS' &&
          !v.secret
        : !!v.username,
    { message: 'Enter your SMTP username. Port 1025 is reserved for local Mailpit.' },
  )
  .refine(
    (v) =>
      v.provider === 'SMTP' ||
      (v.host === oauthHosts[v.provider] &&
        v.port === 587 &&
        v.secureMode === 'STARTTLS' &&
        !v.secret &&
        email.safeParse(v.username).success),
    { message: 'Use your provider’s SMTP settings and authorize your mailbox.' },
  )
  .refine((v) => !(v.port === 465 && v.secureMode !== 'TLS'), {
    message: 'Port 465 uses SSL/TLS.',
    path: ['secureMode'],
  });
export type MailConfigInput = z.infer<typeof mailConfigInputSchema>;

/** What the API returns for mail settings — note: no secret fields at all. */
export interface MailConfigView {
  provider: z.infer<typeof mailProviderSchema>;
  host: string;
  port: number;
  secureMode: 'TLS' | 'STARTTLS';
  username: string;
  hasSecret: boolean;
  fromName: string;
  fromAddress: string;
  replyTo: string | null;
  status: 'UNVERIFIED' | 'VERIFIED' | 'FAILING';
  lastVerifiedAt: string | null;
  lastErrorCode: string | null;
}

// ───────── Projects / issues ─────────
export const createProjectSchema = z.object({
  name: z.string().trim().min(2).max(80),
  key: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9]{1,9}$/, '2–10 letters or numbers, starting with a letter.'),
  description: z.string().trim().max(2000).optional(),
});

export const issueTypeSchema = z.enum(['epic', 'story', 'task', 'bug', 'subtask']);
export const prioritySchema = z.enum(['lowest', 'low', 'medium', 'high', 'highest']);

const issueFields = z.object({
  type: issueTypeSchema,
  title: z.string().trim().min(1).max(200),
  description: z.string().max(20000).optional(),
  priority: prioritySchema,
  assigneeId: id.nullable().optional(),
  storyPoints: z.number().int().min(0).max(100).nullable().optional(),
  dueDate: z.iso.date().nullable().optional(),
  parentId: id.nullable().optional(),
});

export const createIssueSchema = issueFields.extend({
  projectId: id,
  type: issueTypeSchema.default('task'),
  priority: prioritySchema.default('medium'),
});
const version = z.number().int().min(1).max(2147483647);
export const updateIssueSchema = issueFields
  .partial()
  .extend({ version })
  .refine(
    (value) =>
      Object.entries(value).some(([key, field]) => key !== 'version' && field !== undefined),
    'Change at least one issue field.',
  );

/** Moving a card: the client sends neighbours, NEVER a rank. The server computes the rank. */
export const moveIssueSchema = z
  .object({
    toStatusId: id,
    beforeId: id.nullable(),
    afterId: id.nullable(),
    version,
    sprintId: id.nullable().optional(),
  })
  .refine((v) => v.beforeId === null || v.beforeId !== v.afterId, {
    path: ['afterId'],
    message: 'Choose different neighbours.',
  });

const bodyText = (max: number) =>
  z
    .string()
    .max(max)
    .refine((value) => /[^\s\p{Cc}]/u.test(value), 'Enter a message.');
export const editCommentSchema = z.object({
  body: bodyText(10000).transform((value) => value.trim()),
});
// A pasted recipient mention must not count as the handoff instructions.
export function handoffNote(text: string, name: string) {
  const prefix = '@' + name;
  const trimmed = text.trim();
  const note =
    trimmed.startsWith(prefix) && !/[\p{L}\p{N}_]/u.test(trimmed[prefix.length] ?? '')
      ? trimmed.slice(prefix.length).replace(/^[\s,:]+/u, '')
      : trimmed;
  return /[^\s\p{Cc}\p{Cf}]/u.test(note) ? note : '';
}
export const createCommentSchema = editCommentSchema.extend({ issueId: id });

const dates = { startDate: z.iso.date(), endDate: z.iso.date() };
const orderedDates = ({ startDate, endDate }: { startDate?: string; endDate?: string }) =>
  startDate === undefined ? endDate === undefined : endDate !== undefined && startDate <= endDate;
const dateError = {
  path: ['endDate'],
  message: 'Provide both dates with the end on or after the start.',
};
export const createSprintSchema = z
  .object({
    projectId: id,
    name: headerSafe(100),
    goal: z.string().trim().max(2000).optional(),
    startDate: dates.startDate.optional(),
    endDate: dates.endDate.optional(),
  })
  .refine(orderedDates, dateError);
export const startSprintSchema = z.object(dates).refine(orderedDates, dateError);
// null sends unfinished work back to the backlog.
export const completeSprintSchema = z.object({ destinationSprintId: id.nullable() });

// ───────── Chat ─────────
export const chatEditSchema = z.object({ body: bodyText(4000) });
export const chatSearchSchema = z.object({ query: z.string().trim().min(1).max(200) });
export const chatSendSchema = chatEditSchema.extend({
  channelId: id,
  replyToId: id.nullable().optional(),
  clientMessageId: z.uuid(),
});
export const chatFileSchema = chatSendSchema.omit({ channelId: true }).extend({
  name: z
    .string()
    .max(140)
    .regex(/^[\p{L}\p{N} _().-]+$/u),
  content: z.base64().max(2796204),
});
export const chatReceiptSchema = z.object({ channelId: id, messageId: id });
export const chatHistoryQuerySchema = z.object({
  before: id.optional(),
  limit: integerInput.pipe(z.number().min(1).max(100)).default(50),
});

// ───────── Invites ─────────
export const inviteSchema = z.object({
  email,
  role: z.enum(['admin', 'member', 'viewer']),
});

export const verifyEmailSchema = resetPasswordSchema.pick({ token: true });

export const membershipSchema = z.strictObject({ membershipId: id });
export const changeRoleSchema = z.strictObject({
  role: z.enum(['owner', 'admin', 'member', 'viewer']),
});
export interface CompanyChoice {
  membershipId: string;
  name: string;
  slug: string;
  active: boolean;
}
export interface MemberView {
  id: string;
  name: string;
  role: z.infer<typeof changeRoleSchema>['role'];
  self: boolean;
}

export interface MailSettings {
  config: MailConfigView | null;
  reminder: boolean;
  local: boolean;
  oauth: Record<keyof typeof oauthHosts, boolean>;
}
export const mailTestIdSchema = z.object({ id });

export const preferenceChange = z.strictObject({
  event: z.enum(editableEvents),
  channel: z.enum(['email', 'inApp']),
  enabled: z.boolean(),
});
export type PreferenceChange = z.infer<typeof preferenceChange>;
export type PreferenceRow = { event: PreferenceChange['event']; email: boolean; inApp: boolean };
export const unsubscribeBody = z.strictObject({
  token: z
    .string()
    .max(1024)
    .regex(/^[\w-]+\.[\w-]+$/),
});
export const unsubscribeClaims = z.strictObject({
  userId: id,
  event: z.enum(editableEvents),
  expires: z.number().int(),
});
export const companyJob = z.strictObject({
  id: z.uuid(),
  organizationId: id,
  recipientUserId: id.nullable(),
  template: z.enum([...editableEvents, 'org.invited']),
  queuedAt: z.iso.datetime(),
  data: z.strictObject({
    link: z.string().max(2048),
    projectId: id.optional(),
    channelId: id.optional(),
    invitationId: id.optional(),
    summary: z.string().max(8000).optional(),
    actorName: z.string().max(160).optional(),
    issueKey: z.string().max(64).optional(),
    issueTitle: z.string().max(500).optional(),
  }),
});
export type CompanyJob = z.infer<typeof companyJob>;

export const invitationParams = z.strictObject({ id });
export const inviteToken = z.strictObject({
  token: z.string().regex(/^[\w-]{1,64}\.[\w-]{1,64}\.[\w-]{43}$/),
});
export type InvitationSummary = { company: string; role: z.infer<typeof inviteSchema>['role'] };
export type PendingInvites = {
  verified: boolean;
  invitations: Array<z.infer<typeof inviteSchema> & { id: string; expiresAt: string }>;
};

// Read-only navigation and previews. Full work lists come with the dashboard.
export interface WorkspaceProject {
  id: string;
  key: string;
  name: string;
  chat: boolean;
  channelId: string | null;
  unread: number;
  members: string[];
  sprint: null | {
    name: string;
    goal: string | null;
    start: string | null;
    end: string | null;
    done: number;
    total: number;
  };
  issues: WorkspaceIssue[];
}
export interface WorkspaceIssue {
  updated: string;
  priority: string;
  points: number | null;
  watching: boolean;
  watchers: number;

  key: string;
  title: string;
  type: string;
  status: string;
  category: 'todo' | 'in_progress' | 'done';
  assigned: boolean;
  assignee: string | null;
  due: string | null;
  comments: number;
  attachments: number;
}

export const projectSettingsSchema = createProjectSchema.omit({ key: true }).strict();
export const projectParams = membershipSchema.extend({ projectId: id });
export const projectMemberSchema = z.strictObject({ memberId: id });
export const projectArchiveSchema = z.strictObject({ archived: z.boolean() });
export type ProjectDirectoryEntry = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  archived: boolean;
  members: { memberId: string; name: string; role: 'lead' | 'member' | 'viewer' }[];
};

export const issuePath = membershipSchema.extend({
  key: z.string().regex(/^[A-Z][A-Z0-9]{1,9}$/),
  number: z
    .string()
    .regex(/^(0|[1-9]\d{0,8})$/)
    .transform(Number),
});
const labels = z.array(z.string().trim().min(1).max(32)).max(10);
export const issueImageLimit = 6;
export const issueFileBytes = 2 * 1024 * 1024;
const issueFile = z.strictObject({
  name: z
    .string()
    .max(140)
    .regex(/^[\p{L}\p{N} _().-]+$/u),
  content: z.base64().max(2796204),
});
const referenceImages = z.array(issueFile).max(issueImageLimit).optional();
export const issueCommand = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('deleteAttachment'), version, attachmentId: id }),
  z.strictObject({
    action: z.literal('create'),
    fields: createIssueSchema.strict(),
    labels,
    images: referenceImages,
  }),
  z.strictObject({
    action: z.literal('edit'),
    fields: updateIssueSchema.strict(),
    labels,
    images: referenceImages,
  }),
  z.strictObject({ action: z.literal('comment'), version, ...editCommentSchema.shape }),
  z.strictObject({
    action: z.literal('handoff'),
    version,
    assigneeId: id,
    statusId: id,
    note: editCommentSchema.shape.body,
  }),
  z.strictObject({ action: z.literal('status'), version, statusId: id }),
  z.strictObject({
    action: z.literal('link'),
    version,
    target: id,
    type: z.enum(['blocks', 'duplicates', 'relates_to']),
  }),
  z.strictObject({
    action: z.literal('attach'),
    version,
    ...issueFile.shape,
  }),
]);
export type IssueCommand = z.infer<typeof issueCommand>;
type Person = { id: string; name: string };
type Summary = {
  id: string;
  number: number;
  title: string;
  type: string;
  status: { name: string; category: string };
};
export type ProjectIssueRow = Pick<
  WorkspaceIssue,
  'key' | 'title' | 'type' | 'status' | 'category' | 'assignee' | 'due'
> & {
  id: string;
  parentId: string | null;
};
export type IssuePageData = {
  projectId: string;
  editable: boolean;
  people: Person[];
  statuses: (Person & { category: string; color: z.infer<typeof statusColor> })[];
  options: Summary[];
  issue:
    | null
    | (Summary & {
        version: number;
        createdAt: string;
        updatedAt: string;
        description: string | null;
        priority: string;
        storyPoints: number | null;
        dueDate: string | null;
        parentId: string | null;
        assigneeId: string | null;
        handedOff: boolean;
        mine: boolean;
        handoffRecipients: Person[];
        reporter: { name: string };
        statusId: string;
        labels: string[];
        children: Summary[];
        links: { type: string; other: Summary }[];
        attachments: {
          id: string;
          canDelete: boolean;
          fileName: string;
          sizeBytes: number;
          mimeType: string;
        }[];
        comments: {
          id: string;
          createdAt: string;
          mine: boolean;
          author: { name: string };
          body: string;
          mentions: string[];
        }[];
        activities: {
          id: string;
          createdAt: string;
          actor: { name: string };
          type: string;
          field: string | null;
          fromValue: string | null;
          toValue: string | null;
        }[];
      });
};

export const issueViewerSchema = z.strictObject({ issueId: id, membershipId: id });

export const workflowPath = membershipSchema.extend({
  key: z.string().regex(/^[A-Z][A-Z0-9]{1,9}$/),
});
export const statusColor = z.enum(['slate', 'purple', 'blue', 'green', 'orange', 'pink']);
export const statusFields = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .regex(/^[^\p{Cc}]+$/u),
  category: z.enum(['todo', 'in_progress', 'done']),
  color: statusColor,
  wipLimit: z.number().int().min(1).max(9999).nullable(),
});
export const transitionFields = z.strictObject({
  fromStatusId: id,
  toStatusId: id,
  onlyAssignee: z.boolean(),
  requireAssignee: z.boolean(),
  requireEstimate: z.boolean(),
  allowedOrgRoles: z.array(z.enum(['owner', 'admin', 'member'])).max(3),
});
const revision = z.string().regex(/^[a-f0-9]{64}$/);
export const workflowCommand = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('save'),
    revision,
    statusId: id.nullable(),
    fields: statusFields,
  }),
  z.strictObject({
    action: z.literal('reorder'),
    revision,
    statusId: id,
    direction: z.enum(['up', 'down']),
  }),
  z.strictObject({
    action: z.literal('remove'),
    revision,
    statusId: id,
    destination: id.nullable(),
  }),
  z.strictObject({
    action: z.literal('rule'),
    revision,
    enabled: z.boolean(),
    rule: transitionFields,
  }),
]);
export type WorkflowCommand = z.infer<typeof workflowCommand>;
export type WorkflowView = {
  revision: string;
  statuses: (z.infer<typeof statusFields> & { id: string; count: number })[];
  transitions: z.infer<typeof transitionFields>[];
};

export const planningCommand = z.discriminatedUnion('action', [
  z
    .strictObject({
      action: z.literal('create'),
      revision,
      name: z.string().trim().min(1).max(100),
      goal: z.string().trim().max(500),
      start: z.iso.date(),
      end: z.iso.date(),
    })
    .refine((v) => v.end >= v.start, 'End date must follow the start date.'),
  z.strictObject({ action: z.literal('start'), revision, id }),
  z.strictObject({ action: z.literal('complete'), revision, id, target: id.nullable() }),
  z.strictObject({
    action: z.literal('move'),
    revision,
    id,
    target: id.nullable(),
    before: id.nullable(),
  }),
]);
export type PlanningCommand = z.infer<typeof planningCommand>;
export interface PlanningData {
  revision: string;
  manage: boolean;
  sprints: {
    id: string;
    name: string;
    goal: string | null;
    state: 'planned' | 'active' | 'completed';
    startDate: string | null;
    endDate: string | null;
    committedPoints: number | null;
  }[];
  issues: {
    id: string;
    number: number;
    title: string;
    type: string;
    parentId: string | null;
    status: { name: string; category: string; color: z.infer<typeof statusColor> };
    storyPoints: number | null;
    sprintId: string | null;
    assignee: { name: string } | null;
  }[];
}

export const boardMovePath = z.object({ id });
export type BoardData = {
  canMove: boolean;
  statuses: {
    id: string;
    name: string;
    category: string;
    color: z.infer<typeof statusColor>;
    wipLimit: number | null;
  }[];
  cards: {
    id: string;
    number: number;
    type: z.infer<typeof issueTypeSchema>;
    title: string;
    description: string | null;
    statusId: string;
    version: number;
    parentId: string | null;
    assignee: { name: string } | null;
    _count: { comments: number; attachments: number };
  }[];
};

export const liveRoomSchema = z.strictObject({
  room: z.string().regex(/^(org|user|board|issue|chat):[a-zA-Z0-9_-]{1,64}$/),
});

export const channelPath = z.strictObject({ channelId: id });
export const chatPageQuery = chatHistoryQuerySchema
  .extend({ query: chatSearchSchema.shape.query.optional() })
  .strict();
export type OutgoingChat = z.infer<typeof chatSendSchema>;
type Pointer = { id: string; createdAt: string };
export type ChatPerson = {
  userId: string;
  name: string;
  handle: string;
  read: Pointer | null;
  delivered: Pointer | null;
};
export type ChatRow = import('./socketEvents').ChatMessagePayload & {
  fileName: string | null;
  fileSize: number | null;
  sender: { name: string } | null;
  replyTo: {
    id: string;
    body: string;
    deletedAt: string | null;
    sender: { name: string } | null;
  } | null;
};
export interface ChatPage {
  me: string;
  people: ChatPerson[];
  messages: ChatRow[];
  before: string | null;
  firstUnread: string | null;
}

export const markNotifications = z.union([
  z.strictObject({ id }),
  z.strictObject({ all: z.literal(true) }),
]);
export type Inbox = {
  unread: number;
  items: {
    id: string;
    title: string;
    event: string;
    link: string;
    createdAt: string;
    readAt: string | null;
  }[];
};

export const workspaceQuery = z.object({ full: z.literal('1').optional() });
export interface ProjectReport {
  flow: ReturnType<typeof import('@waymark/core').flow>;
  velocity: number;
  sprints: {
    id: string;
    name: string;
    active: boolean;
    committed: number;
    completed: number;
    burn: import('@waymark/core').BurndownPoint[];
  }[];
}

export const profileTheme = z.strictObject({ theme: z.enum(['light', 'dark', 'system']) });
export const retentionChange = z.strictObject({
  days: z.union([z.literal(90), z.literal(365), z.null()]),
});
const currentPassword = z.string().min(1).max(256);
export const changePasswordSchema = z
  .strictObject({
    currentPassword: signInSchema.shape.password,
    newPassword: password,
  })
  .refine((data) => data.currentPassword !== data.newPassword, 'Choose a different new password.');
export const deleteAccount = z.strictObject({
  confirmation: z.literal('DELETE'),
  password: currentPassword,
});
export const deleteCompany = z.strictObject({
  confirmation: z.string().min(1).max(200),
  password: currentPassword,
});
export interface PrivacyInfo {
  theme: 'light' | 'dark' | 'system' | null;
  owned: string[];
  company: null | {
    name: string;
    membershipId: string;
    days: number | null;
    deleteAfter: string | null;
  };
}
export interface AuditEntry {
  id: string;
  action: string;
  actor: string;
  targetType: string | null;
  createdAt: string;
}
