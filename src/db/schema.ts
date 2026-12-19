import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigserial,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/** A firm using the platform. MVP runs with a single tenant, but every row carries tenant_id. */
export const tenants = pgTable("tenants", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  /** Hostname(s) for later multi-tenant routing. */
  domain: text("domain"),
  defaultBookingUrl: text("default_booking_url"),
  senderName: text("sender_name"),
  senderEmail: text("sender_email"),
  replyToEmail: text("reply_to_email"),
  /** Legal info for Impressum / Datenschutz pages. */
  legal: jsonb("legal").$type<LegalInfo>().notNull().default({}),
  /** Default email templates (all seminars), keyed "{locale}:{kind}". Missing keys use the built-in template. */
  emailTemplates: jsonb("email_templates").$type<EmailTemplates>().notNull().default({}),
  /** Where every link goes once a seminar's booking window is over (seminar setting wins). */
  whatsappChannelUrl: text("whatsapp_channel_url"),
  /**
   * Stage 4 default: where every link goes once a seminar's booking window is over (seminar setting wins).
   * A phone number becomes a WhatsApp chat (wa.me) with a prefilled message naming the seminar and consultant; a URL is used as is.
   */
  afterRedirect: text("after_redirect"),
  /** Default reminder schedule for all seminars; null = built-in 5 days / 3 days / 1 day / 1 hour. */
  reminderSteps: jsonb("reminder_steps").$type<ReminderStepRow[]>(),
  /** Inbox: where mail to the sender address (info@) is forwarded, comma-separated. Must be verified in CF Email Routing. */
  inboundForwardTo: text("inbound_forward_to"),
  createdAt: createdAt(),
});

/** One email: subject line and HTML body with {placeholders}. Layout and legal footer are added around it. */
/** One automatic reminder: email kind and how many minutes before the start it goes out. */
export type ReminderStepRow = { kind: string; beforeMin: number };

export type EmailTemplate = { subject?: string; html?: string; /** Optional emails only: don't send this kind. */ off?: boolean };
export type EmailTemplates = Record<string, EmailTemplate>;

export type LegalInfo = {
  companyName?: string;
  address?: string;
  representative?: string;
  email?: string;
  phone?: string;
  register?: string;
  vatId?: string;
  dpoContact?: string;
  /** Trade permits (e.g. §34c/§34d/§34f GewO) incl. authority and register number. */
  permits?: string;
  disputeResolution?: string;
  /** Competent data protection supervisory authority. */
  dataAuthority?: string;
  /** Who may contact registrants after sign-up (optional consent), e.g. "Max Muster und sein Team". */
  contactTeam?: string;
  /** Statusbezogene Erstinformation (§ 15 VersVermV, § 13 ImmVermV). Empty = generated from the fields above. */
  erstinformation?: string;
};

export const adminUsers = pgTable("admin_users", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  email: text("email").notNull().unique(),
  name: text("name"),
  passwordHash: text("password_hash").notNull(),
  role: text("role").$type<"superadmin" | "admin">().notNull().default("admin"),
  active: boolean("active").notNull().default(true),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  /** TOTP 2FA (RFC 6238). Secret is set while setting up; 2FA is on only once totpEnabledAt is set. */
  totpSecret: text("totp_secret"),
  totpEnabledAt: timestamp("totp_enabled_at", { withTimezone: true }),
  /** SHA-256 hex of each unused recovery code. */
  totpRecoveryHashes: jsonb("totp_recovery_hashes").$type<string[]>(),
  /** Last accepted 30-second step, so a code cannot be used twice. */
  totpLastStep: integer("totp_last_step"),
  totpFailedCount: integer("totp_failed_count").notNull().default(0),
  totpLockedUntil: timestamp("totp_locked_until", { withTimezone: true }),
  createdAt: createdAt(),
});

export const consultants = pgTable(
  "consultants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    email: text("email"),
    phone: text("phone"),
    /** Short public code used in referral links: /s/{seminar}/{code} */
    code: text("code").notNull(),
    bookingUrl: text("booking_url"),
    active: boolean("active").notNull().default(true),
    /** Relative share of pool registrations (1 = normal, 2 = twice as many). */
    weight: integer("weight").notNull().default(1),
    /** Soft delete: hidden from the panel and links, kept for past registrations and stats. */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("consultants_tenant_code_uq").on(t.tenantId, t.code)],
);

export type FormField = {
  key: string;
  label: string;
  type: "text" | "textarea" | "tel" | "number" | "select" | "checkbox";
  required: boolean;
  options?: string[];
};

export const seminars = pgTable(
  "seminars",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    locale: text("locale").notNull().default("tr"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    /** IANA zone the seminar is announced in (base: Europe/Berlin). */
    timezone: text("timezone").notNull().default("Europe/Berlin"),
    durationMinutes: integer("duration_minutes").notNull().default(90),
    meetingUrl: text("meeting_url").notNull().default(""),
    /** Links switch to the meeting this many minutes before start. */
    meetingOpensBeforeMin: integer("meeting_opens_before_min").notNull().default(15),
    /** Links switch to booking this many minutes after start. */
    bookingSwitchAfterMin: integer("booking_switch_after_min").notNull().default(45),
    /** Overrides tenant default booking link. */
    defaultBookingUrl: text("default_booking_url"),
    /** Optional custom share image (WhatsApp/Facebook preview). Fallback: generated image. */
    ogImageUrl: text("og_image_url"),
    /** Show on the public home page (date + countdown). Off by default: links work without announcing the date. */
    listed: boolean("listed").notNull().default(false),
    /** auto: pool registrations are spread fairly; manual: they stay unassigned until an admin assigns them. */
    distributionMode: text("distribution_mode").$type<"auto" | "manual">().notNull().default("auto"),
    /** Booking redirect for registrants without a consultant (e.g. a coordinator's WhatsApp link). */
    poolFallbackUrl: text("pool_fallback_url"),
    /** "We're waiting for you" email this many minutes after start to registrants who have not joined. null = off. */
    waitingEmailAfterMin: integer("waiting_email_after_min").default(10),
    /** After the seminar: "you missed it" email with the booking link to registrants who never joined. */
    missedEmailEnabled: boolean("missed_email_enabled").notNull().default(true),
    /** "HH:MM": send the "missed" email the day after the seminar at this time (seminar's time zone). null = when it ends. */
    missedEmailNextDayAt: text("missed_email_next_day_at"),
    /** WhatsApp channel promoted in the confirmation email; also where links go after the booking window. */
    whatsappChannelUrl: text("whatsapp_channel_url"),
    /** After the seminar ends, links keep sending to the consultant's booking link for this many minutes. */
    bookingKeepMinutes: integer("booking_keep_minutes").notNull().default(1800),
    /** Stage 4 for this seminar: WhatsApp number or URL every link goes to after the booking window. null = tenant default. */
    afterRedirect: text("after_redirect"),
    /** Seminar-specific email templates, keyed by kind. Missing kinds use the tenant default, then the built-in one. */
    emailTemplates: jsonb("email_templates").$type<EmailTemplates>().notNull().default({}),
    /** This seminar's own reminder schedule; null = the tenant default. */
    reminderSteps: jsonb("reminder_steps").$type<ReminderStepRow[]>(),
    askPhone: boolean("ask_phone").notNull().default(true),
    phoneRequired: boolean("phone_required").notNull().default(false),
    formFields: jsonb("form_fields").$type<FormField[]>().notNull().default([]),
    /** "deleted" = in the panel's "Silinenler" (trash): links off, no reminders, hidden from lists; can be restored. */
    status: text("status").$type<"draft" | "published" | "archived" | "deleted">().notNull().default("draft"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("seminars_tenant_slug_uq").on(t.tenantId, t.slug)],
);

/** Which consultants take part in a seminar, and pool fairness state. */
export const seminarConsultants = pgTable(
  "seminar_consultants",
  {
    seminarId: uuid("seminar_id").notNull().references(() => seminars.id, { onDelete: "cascade" }),
    consultantId: uuid("consultant_id")
      .notNull()
      .references(() => consultants.id, { onDelete: "cascade" }),
    /** Receives pool registrations. Own-link registrations always go to the consultant. */
    inPool: boolean("in_pool").notNull().default(true),
    /** Max registrations (incl. own link) before pool skips this consultant. null = unlimited. */
    capacity: integer("capacity"),
    /** Booking link for this consultant in this seminar only. Wins over consultants.booking_url. null = use the default. */
    bookingUrl: text("booking_url"),
    lastPoolAssignedAt: timestamp("last_pool_assigned_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.seminarId, t.consultantId] })],
);

export const registrations = pgTable(
  "registrations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    seminarId: uuid("seminar_id").notNull().references(() => seminars.id, { onDelete: "cascade" }),
    consultantId: uuid("consultant_id").references(() => consultants.id, { onDelete: "set null" }),
    source: text("source").$type<"consultant_link" | "pool" | "admin">().notNull(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    email: text("email").notNull(),
    emailNormalized: text("email_normalized").notNull(),
    phone: text("phone"),
    answers: jsonb("answers").$type<Record<string, string | boolean>>().notNull().default({}),
    /** Viewer's IANA time zone detected in the browser. */
    timezone: text("timezone"),
    /** Secret for the personal link /j/{token}. */
    token: text("token").notNull().unique(),
    consentPrivacyAt: timestamp("consent_privacy_at", { withTimezone: true }).notNull(),
    consentVersion: text("consent_version").notNull(),
    marketingConsent: boolean("marketing_consent").notNull().default(false),
    /** Opt-in for reminders via WhatsApp to the given phone number (DSGVO: separate, optional consent). */
    whatsappConsent: boolean("whatsapp_consent").notNull().default(false),
    /** Optional consent: the firm's team may contact the registrant (e-mail, phone, WhatsApp) after sign-up. */
    contactConsent: boolean("contact_consent").notNull().default(false),
    lastEmailSentAt: timestamp("last_email_sent_at", { withTimezone: true }),
    /**
     * Cancelled (reversible, data kept): no more reminders, not counted in stats. Set by an admin, or
     * automatically when the registrant declines the calendar invite ("Abgesagt"/"Declined" reply to info@).
     */
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelSource: text("cancel_source").$type<"calendar" | "admin">(),
    /** Traffic source of the visit that led to this registration (lib/channel.ts). null = before tracking. */
    channel: text("channel"),
    /**
     * Short public code of this registrant's own invite link /d/{code}, which they can forward to friends.
     * Separate from `token` (the personal page is not meant to be shared). null = rows from before the column.
     */
    inviteCode: text("invite_code").unique(),
    /**
     * Registrant whose invite link brought this person (multi-level chain). The consultant is inherited
     * from the inviter (unless the inviter came via the pool), so the original consultant keeps the whole circle.
     */
    invitedByRegistrationId: uuid("invited_by_registration_id").references((): AnyPgColumn => registrations.id, { onDelete: "set null" }),
    /**
     * Appointment actually booked in Calendly (webhook invitee.created, lib/calendly.ts), as opposed to a
     * click on the booking link (link_clicks action 'booking'). appointmentStartsAt = appointment time.
     * A cancel (not a reschedule) sets appointmentCancelledAt; a new booking clears it.
     */
    appointmentBookedAt: timestamp("appointment_booked_at", { withTimezone: true }),
    appointmentStartsAt: timestamp("appointment_starts_at", { withTimezone: true }),
    appointmentCancelledAt: timestamp("appointment_cancelled_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("registrations_seminar_email_uq").on(t.seminarId, t.emailNormalized),
    index("registrations_seminar_consultant_idx").on(t.seminarId, t.consultantId),
    index("registrations_invited_by_idx").on(t.invitedByRegistrationId),
  ],
);

/** One row per link visit. No IP or user agent is stored (data minimisation), only the derived channel. */
export const linkClicks = pgTable(
  "link_clicks",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    seminarId: uuid("seminar_id").notNull().references(() => seminars.id, { onDelete: "cascade" }),
    consultantId: uuid("consultant_id").references(() => consultants.id, { onDelete: "set null" }),
    registrationId: uuid("registration_id").references(() => registrations.id, { onDelete: "set null" }),
    linkType: text("link_type").$type<"default" | "consultant" | "personal">().notNull(),
    phase: text("phase").notNull(),
    action: text("action").notNull(),
    /** Traffic source derived from the request (lib/channel.ts). null = before tracking started. */
    channel: text("channel"),
    createdAt: createdAt(),
  },
  (t) => [index("link_clicks_seminar_idx").on(t.seminarId, t.consultantId)],
);

export const emailMessages = pgTable(
  "email_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    registrationId: uuid("registration_id")
      .notNull()
      .references(() => registrations.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"confirmation" | "resend" | "reminder_5d" | "reminder_3d" | "reminder_24h" | "reminder_1h" | `reminder_x${string}` | "starting_now" | "reminder_waiting" | "reminder_missed" | "consultant_notice">().notNull(),
    providerMessageId: text("provider_message_id"),
    status: text("status").notNull().default("queued"),
    error: text("error"),
    /** What was sent, for the admin "Gönderilen e-postalar" screen (body purged with the registration). */
    toEmail: text("to_email"),
    subject: text("subject"),
    bodyHtml: text("body_html"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    openedAt: timestamp("opened_at", { withTimezone: true }),
    clickedAt: timestamp("clicked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("email_messages_provider_idx").on(t.providerMessageId),
    uniqueIndex("email_messages_reminder_uq")
      .on(t.registrationId, t.kind)
      .where(sql`kind like 'reminder_%'`),
  ],
);

/**
 * Admin inbox: mail received at the sender address (Cloudflare Email Routing -> worker.ts) and the
 * replies admins sent from the panel. `threadId` = id of the first message of the conversation.
 */
export const inboxMessages = pgTable(
  "inbox_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    threadId: uuid("thread_id").notNull(),
    direction: text("direction").$type<"in" | "out">().notNull(),
    /** RFC 5322 Message-ID (without <>), used for threading and In-Reply-To of replies. */
    messageId: text("message_id"),
    inReplyTo: text("in_reply_to"),
    references: text("references"),
    fromEmail: text("from_email").notNull(),
    fromName: text("from_name"),
    toEmail: text("to_email").notNull(),
    /** Incoming Reply-To (replies go there instead of From when set). */
    replyTo: text("reply_to"),
    cc: text("cc"),
    subject: text("subject"),
    textBody: text("text_body"),
    htmlBody: text("html_body"),
    attachments: jsonb("attachments").$type<InboxAttachment[]>().notNull().default([]),
    /** Incoming: addresses the mail was forwarded to / why forwarding failed. */
    forwardedTo: text("forwarded_to"),
    forwardError: text("forward_error"),
    /** Outgoing: admin who replied, Brevo status. */
    sentBy: uuid("sent_by").references(() => adminUsers.id, { onDelete: "set null" }),
    status: text("status"),
    error: text("error"),
    readAt: timestamp("read_at", { withTimezone: true }),
    /** Incoming calendar answer to our invite (ICS METHOD:REPLY or "Abgesagt:" subject): declined / accepted / tentative. */
    calendarReply: text("calendar_reply").$type<"declined" | "accepted" | "tentative">(),
    createdAt: createdAt(),
  },
  (t) => [index("inbox_messages_tenant_idx").on(t.tenantId, t.createdAt), index("inbox_messages_thread_idx").on(t.threadId), index("inbox_messages_msgid_idx").on(t.messageId)],
);
export type InboxAttachment = { filename: string | null; mimeType: string; size: number };

/**
 * Email opt-outs per address (DSGVO / RFC 8058 one-click). `unsubscribed` holds categories
 * ("reminders", "followup", "updates") or "all". Applies to every seminar of the tenant.
 */
export const emailPreferences = pgTable(
  "email_preferences",
  {
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    emailNormalized: text("email_normalized").notNull(),
    unsubscribed: jsonb("unsubscribed").$type<string[]>().notNull().default([]),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.emailNormalized] })],
);

/**
 * Audit trail: who did what, when. DSGVO: no plain personal data here.
 * Emails are masked, IPs are stored only as a keyed hash; rows are purged after 12 months.
 */
export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    tenantId: uuid("tenant_id"),
    /** admin | public | system | webhook */
    actorType: text("actor_type").$type<"admin" | "public" | "system" | "webhook">().notNull(),
    actorId: uuid("actor_id"),
    /** Admin email for staff accounts (not a data subject of the seminar), otherwise empty. */
    actorLabel: text("actor_label"),
    /** e.g. auth.login, seminar.update, registration.delete, export.csv, system.error */
    action: text("action").notNull(),
    level: text("level").$type<"info" | "warn" | "error">().notNull().default("info"),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
    ipHash: text("ip_hash"),
    country: text("country"),
    requestId: text("request_id"),
    createdAt: createdAt(),
  },
  (t) => [
    index("audit_log_created_idx").on(t.createdAt),
    index("audit_log_action_idx").on(t.action, t.createdAt),
    index("audit_log_entity_idx").on(t.entityType, t.entityId),
  ],
);

/** Small key/value store for ops state: alert de-duplication, cron heartbeats, last backup. */
export const opsState = pgTable("ops_state", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Follow-up of a lead (one per e-mail address, like the Leadler list): where the team stands with this
 * person and when to contact them next. Removed by the retention cron once no registration of the
 * address is left (lib/lead-followup.ts).
 */
export const leadFollowups = pgTable(
  "lead_followups",
  {
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    emailNormalized: text("email_normalized").notNull(),
    status: text("status").$type<"new" | "contacted" | "unreachable" | "appointment" | "customer" | "not_interested">().notNull().default("new"),
    /** Day to contact the lead again (Berlin calendar day); null = nothing planned. */
    followUpOn: date("follow_up_on", { mode: "string" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: uuid("updated_by").references(() => adminUsers.id, { onDelete: "set null" }),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.emailNormalized] }), index("lead_followups_due_idx").on(t.tenantId, t.followUpOn)],
);

/** Internal notes on a lead (calls, WhatsApp chats, what was agreed). Never shown to the lead. */
export const leadNotes = pgTable(
  "lead_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    emailNormalized: text("email_normalized").notNull(),
    body: text("body").notNull(),
    adminId: uuid("admin_id").references(() => adminUsers.id, { onDelete: "set null" }),
    /** Author e-mail at the time of writing (kept if the admin account is removed). */
    authorLabel: text("author_label"),
    createdAt: createdAt(),
  },
  (t) => [index("lead_notes_lead_idx").on(t.tenantId, t.emailNormalized, t.createdAt)],
);
