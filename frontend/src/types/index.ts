export type NavRoute =
  | 'dashboard'
  | 'contacts'
  | 'resumes'
  | 'top-matches'
  | 'companies'
  | 'pipeline'
  | 'follow-ups'
  | 'templates'
  | 'sent'
  | 'replies'
  | 'analytics'
  | 'settings';

export type OutreachStatus =
  | 'DRAFT'
  | 'READY_TO_SEND'
  | 'SENT'
  | 'FOLLOW_UP_1'
  | 'FOLLOW_UP_2'
  | 'REPLIED'
  | 'INTERVIEW'
  | 'REJECTED'
  | 'NO_RESPONSE'
  | 'CLOSED';

export interface CandidateProfile {
  fullName: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
  targetRole: string | null;
  education: string[];
  technicalSkills: string[];
  programmingLanguages: string[];
  frameworksTools: string[];
  experience: string[];
  internships: string[];
  projects: string[];
  certifications: string[];
  achievements: string[];
  keywords: string[];
}

export interface Resume {
  id: string;
  name: string;
  fileName: string;
  filePath: string;
  mimeType: string;
  sizeBytes: number | null;
  version: string | null;
  targetRole: string | null;
  isDefault: boolean;
  notes: string | null;
  rawText?: string | null;
  profile?: CandidateProfile | null;
  createdAt: string;
  updatedAt: string;
  _count?: { outreaches: number; matches?: number };
}

export interface ContactMatchRow {
  id: string;
  resumeId: string;
  contactId: string;
  rank: number | null;
  score: number;
  category: 'STRONG' | 'GOOD' | 'MODERATE' | 'WEAK';
  excluded: boolean;
  reasons: string[];
  matchedSkills: string[];
  uncertainties: string[];
  breakdown: {
    hiringResponsibility: number;
    roleRelevance: number;
    skillAlignment: number;
    experienceAlignment: number;
    industryRelevance: number;
  };
  computedAt: string;
  emailStatus: string;
  latestOutreach: {
    id: string;
    status: string;
    emailSubject: string | null;
    emailBody: string | null;
    sentAt: string | null;
    repliedAt: string | null;
  } | null;
  contact: {
    id: string;
    firstName: string;
    lastName: string | null;
    email: string;
    title: string | null;
    department: string | null;
    industry: string | null;
    company: { id: string; name: string; industry: string | null } | null;
  };
}

export interface OutreachActivity {
  id: string;
  outreachId: string;
  contactId: string;
  type:
    | 'OUTREACH_CREATED'
    | 'EMAIL_DRAFTED'
    | 'EMAIL_SENT'
    | 'STATUS_CHANGED'
    | 'NOTES_UPDATED'
    | 'RESUME_CHANGED'
    | 'DETAILS_UPDATED'
    | 'EMAIL_RECEIVED';
  source: 'MANUAL' | 'SYSTEM' | 'GMAIL_SYNC';
  fromStatus: string | null;
  toStatus: string | null;
  title: string;
  description: string | null;
  externalRef: string | null;
  createdAt: string;
}

export interface Company {
  id: string;
  name: string;
  domain: string | null;
  website: string | null;
  industry: string | null;
  size: string | null;
  location: string | null;
  linkedinUrl: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  _count?: {
    contacts: number;
    outreaches: number;
  };
}

export interface Contact {
  id: string;
  firstName: string;
  lastName: string | null;
  email: string;
  title: string | null;
  phone: string | null;
  linkedinUrl: string | null;
  location: string | null;
  source: string | null;
  notes: string | null;
  companyId: string | null;
  company?: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
  _count?: {
    outreaches: number;
    followUps: number;
    emailMessages: number;
  };
}

export interface EmailMessage {
  id: string;
  outreachId: string | null;
  contactId: string;
  direction: 'OUTBOUND' | 'INBOUND';
  status: string;
  fromEmail: string;
  toEmail: string;
  subject: string;
  bodyText: string;
  snippet: string | null;
  sentAt: string | null;
  receivedAt: string | null;
  createdAt: string;
}

export interface ContactDetail extends Contact {
  company: Company | null;
  outreaches: Outreach[];
  emailMessages: EmailMessage[];
  followUps: FollowUp[];
}

export interface PaginatedContactsResponse {
  items: Contact[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  filterOptions: {
    designations: string[];
    locations: string[];
  };
}

export interface CsvImportErrorRow {
  rowNumber: number;
  email: string;
  name: string;
  reason: string;
  type: 'validation' | 'duplicate_in_file' | 'duplicate_existing' | 'error';
}

export interface CsvImportResult {
  totalRows: number;
  importedCount: number;
  skippedDuplicatesCount: number;
  failedCount: number;
  importedIds: string[];
  errors: CsvImportErrorRow[];
}

export interface CompanyDetail extends Company {
  contacts: Contact[];
  outreaches: Outreach[];
}

export interface Outreach {
  id: string;
  contactId: string;
  companyId: string | null;
  resumeId: string | null;
  roleTitle: string | null;
  jobUrl: string | null;
  status: OutreachStatus;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  channel: 'EMAIL' | 'LINKEDIN' | 'REFERRAL' | 'PORTAL';
  outreachDate: string | null;
  emailSubject: string | null;
  emailBody: string | null;
  sentAt: string | null;
  repliedAt: string | null;
  lastActivityAt: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  contact: {
    id: string;
    firstName: string;
    lastName: string | null;
    email: string;
    title?: string | null;
    phone?: string | null;
    location?: string | null;
    linkedinUrl?: string | null;
  };
  company?: { id: string; name: string; domain?: string | null; industry?: string | null; location?: string | null } | null;
  resume?: { id: string; name: string; version: string | null; fileName?: string } | null;
  _count?: {
    emailMessages: number;
    followUps: number;
    activities: number;
  };
}

export interface OutreachDetail extends Outreach {
  emailMessages: EmailMessage[];
  followUps: FollowUp[];
  activities: OutreachActivity[];
}

export type FollowUpBucket = 'DUE_TODAY' | 'OVERDUE' | 'UPCOMING' | 'COMPLETED' | 'CANCELLED';

export interface FollowUp {
  id: string;
  contactId: string;
  outreachId: string | null;
  sequenceNumber: number;
  title: string;
  note: string | null;
  dueAt: string;
  isManuallyEdited: boolean;
  completedAt: string | null;
  status: 'PENDING' | 'COMPLETED' | 'CANCELLED' | 'SNOOZED';
  type: 'EMAIL' | 'LINKEDIN' | 'CALL' | 'APPLICATION_CHECK' | 'OTHER';
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  createdAt: string;
  updatedAt: string;
  bucket?: FollowUpBucket;
  lastEmailDate?: string | null;
  contact: {
    id: string;
    firstName: string;
    lastName: string | null;
    email: string;
    company?: { id?: string; name: string } | null;
  };
  outreach?: {
    id: string;
    roleTitle: string | null;
    status: string;
    sentAt?: string | null;
    company?: { id?: string; name: string } | null;
  } | null;
}

export interface FollowUpSuggestion {
  isAllowed: boolean;
  reason: string | null;
  sequenceNumber: number;
  intervalDays?: number;
  suggestedDueAt: string | null;
  lastEmailDate: string | null;
  timezone: string;
  activeFollowUpId?: string;
}

export type TemplateCategory =
  | 'JOB_INQUIRY'
  | 'INTERNSHIP'
  | 'REFERRAL'
  | 'APPLICATION_FOLLOW_UP'
  | 'RECRUITER_FOLLOW_UP'
  | 'THANK_YOU'
  | 'CUSTOM';

export interface EmailTemplate {
  id: string;
  name: string;
  category: TemplateCategory;
  description: string | null;
  subject: string;
  body: string;
  variables: string | null;
  isFavorite: boolean;
  usageCount: number;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardSummary {
  metrics: {
    totalContacts: number;
    totalCompanies: number;
    emailsSent: number;
    repliesReceived: number;
    pendingResponses: number;
    followUpsDue: number;
    followUpsDueToday: number;
    overdueFollowUps: number;
    upcomingFollowUpsCount: number;
    completedFollowUpsCount: number;
  };
  timezone: string;
  pipelineBreakdown: Array<{ status: string; count: number }>;
  activitySeries: Array<{ date: string; sent: number; replies: number }>;
  recentActivity: Outreach[];
  upcomingFollowUps: FollowUp[];
}

export interface AnalyticsOverview {
  range?: {
    key: string;
    label: string;
    from: string | null;
    to: string | null;
    timezone: string;
  };
  kpis?: {
    uniqueContactsApproached: number;
    uniqueCompaniesApproached: number;
    totalOpportunities: number;
    emailsSent: number;
    repliesReceived: number;
    interviewsScheduled: number;
    rejections: number;
    completedFollowUps: number;
    pendingResponses: number;
  };
  totals: {
    totalOpportunities: number;
    uniqueContactsInPipeline: number;
    activeOutreach: number;
    outreachesSent: number;
    uniqueContactsSent: number;
    repliedOutreaches: number;
    uniqueContactsReplied: number;
    interviews: number;
    rejections: number;
    emailsSent: number;
    repliesReceived: number;
    responseRate: number;
    uniqueContactResponseRate: number;
    replyRate: number;
    templates: number;
    resumes: number;
  };
  funnel?: Array<{
    stage: string;
    count: number;
    conversionFromPrevious: number | null;
  }>;
  companyPerformance?: Array<{
    companyId: string;
    companyName: string;
    opportunities: number;
    emailsSent: number;
    repliesReceived: number;
    responseRate: number | null;
    interviews: number;
    interviewConversionRate: number;
    lastInteraction: string | null;
  }>;
  templatePerformance?: Array<{
    templateId: string;
    templateName: string;
    category: string;
    usageCount: number;
    emailsSent: number;
    repliesAssociated: number;
    responseRate: number | null;
    avgHoursToFirstReply: number | null;
  }>;
  followUpEffectiveness?: {
    scheduled: number;
    completed: number;
    overdue: number;
    repliesAfterFollowUp: number;
    avgHoursFollowUpToReply: number | null;
  };
  insights?: Array<{
    id: string;
    title: string;
    detail: string;
    basis: string;
  }>;
  activitySeries?: Array<{ date: string; sent: number; replies: number }>;
  byStatus: Array<{ status: string; count: number }>;
  byChannel: Array<{ channel: string; count: number }>;
  followUpsByStatus: Array<{ status: string; count: number }>;
}

export interface FollowUpRulesConfig {
  followUpFirstDays: number;
  followUpSecondDays: number;
  followUpThirdDays: number;
  timezone: string;
}

export interface PersonalizationConfig {
  senderFullName: string | null;
  senderEmail: string | null;
  defaultSignature: string | null;
  defaultResumeId: string | null;
}

export interface GmailConnectionStatus {
  configured: boolean;
  connected: boolean;
  hasReadPermission?: boolean;
  needsScopeUpgrade?: boolean;
  accountEmail: string | null;
  syncStatus: string;
  lastCheckedAt: string | null;
  lastSyncAt?: string | null;
  lastError: string | null;
  redirectUri: string;
}

export interface GmailSyncStatus extends GmailConnectionStatus {
  syncEnabled: boolean;
  messagesSynced: number;
  repliesDetected: number;
  historyIdPresent: boolean;
  lastAttemptAt: string | null;
}

export interface ReplyRecord {
  id: string;
  outreachId: string | null;
  contactId: string;
  gmailMessageId: string | null;
  gmailThreadId: string | null;
  direction: 'INBOUND' | 'OUTBOUND';
  status: string;
  fromEmail: string;
  toEmail: string;
  subject: string;
  bodyText: string;
  snippet: string | null;
  isRead: boolean;
  receivedAt: string | null;
  sentAt: string | null;
  createdAt: string;
  contact: {
    id: string;
    firstName: string;
    lastName: string | null;
    email: string;
    company?: { id: string; name: string } | null;
  };
  outreach?: {
    id: string;
    roleTitle: string | null;
    status: string;
    company?: { id: string; name: string } | null;
  } | null;
}

export interface PaginatedRepliesResponse {
  items: ReplyRecord[];
  total: number;
  unreadCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ConversationThread {
  threadId: string;
  gmailUrl: string;
  messages: ReplyRecord[];
}

export interface SentEmailRecord {
  id: string;
  outreachId: string | null;
  contactId: string;
  gmailMessageId: string | null;
  gmailThreadId: string | null;
  status: string;
  fromEmail: string;
  toEmail: string;
  subject: string;
  snippet: string | null;
  hasAttachments: boolean;
  errorMessage: string | null;
  sentAt: string | null;
  createdAt: string;
  contact: {
    id: string;
    firstName: string;
    lastName: string | null;
    email: string;
    company?: { id: string; name: string } | null;
  };
  outreach?: {
    id: string;
    roleTitle: string | null;
    status: string;
    company?: { id: string; name: string } | null;
  } | null;
}

export interface PaginatedSentEmailsResponse {
  items: SentEmailRecord[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface SettingsInfo {
  environment: string;
  storage: {
    engine: string;
    databaseUrl: string;
    resumeStorageDir: string;
  };
  followUpRules: FollowUpRulesConfig;
  personalization: PersonalizationConfig;
  aiPersonalization?: {
    enabled: boolean;
    provider: string;
  };
  gmailIntegration: {
    available: boolean;
    phase: string;
    accounts: Array<{
      id: string;
      accountEmail: string;
      syncStatus: string;
      lastSyncAt: string | null;
      messagesSynced: number;
    }>;
  };
  databaseCounts: Record<string, number>;
}
