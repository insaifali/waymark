import { z } from 'zod';

const id = z.string().min(1).max(64);
const email = z.email().max(254);
/** No CR/LF in anything that ends up in an email header (prevents header injection). */
const headerSafe = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((v) => !/[\r\n]/.test(v), 'Line breaks are not allowed.');

// ───────── Company mail settings ─────────
export const mailProviderSchema = z.enum(['SMTP', 'GOOGLE_OAUTH2', 'MICROSOFT_OAUTH2']);
export const MAIL_PORTS = [25, 465, 587, 2525] as const;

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
    port: z.coerce
      .number()
      .int()
      .refine(
        (p) => (MAIL_PORTS as readonly number[]).includes(p),
        'Use port 465, 587, 25 or 2525.',
      ),
    secureMode: z.enum(['TLS', 'STARTTLS']),
    username: headerSafe(254),
    /** Empty/undefined = keep the saved secret. Never sent back to the browser. */
    secret: z.string().max(4096).optional(),
    fromName: headerSafe(100),
    fromAddress: email,
    replyTo: email.optional().or(z.literal('').transform(() => undefined)),
  })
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

export const createIssueSchema = z.object({
  projectId: id,
  type: issueTypeSchema.default('task'),
  title: z.string().trim().min(1).max(200),
  description: z.string().max(20000).optional(),
  priority: prioritySchema.default('medium'),
  assigneeId: id.nullable().optional(),
  storyPoints: z.number().int().min(0).max(100).nullable().optional(),
  dueDate: z.iso.date().nullable().optional(),
  parentId: id.nullable().optional(),
});

/** Moving a card: the client sends neighbours, NEVER a rank. The server computes the rank. */
export const moveIssueSchema = z.object({
  toStatusId: id,
  beforeId: id.nullable(),
  afterId: id.nullable(),
  version: z.number().int().min(1),
  sprintId: id.nullable().optional(),
});

// ───────── Chat ─────────
export const chatSendSchema = z.object({
  channelId: id,
  body: z.string().min(1).max(4000),
  replyToId: id.nullable().optional(),
  clientMessageId: z.uuid(),
});
export const chatReceiptSchema = z.object({ channelId: id, messageId: id });
export const chatHistoryQuerySchema = z.object({
  before: id.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

// ───────── Invites ─────────
export const inviteSchema = z.object({
  email,
  role: z.enum(['admin', 'member', 'viewer']),
});
