import { supabase } from './supabase';
import { toAdminError } from './errors';

export type PlatformRole = 'super_admin' | 'tournament_manager' | 'moderator';
export type TournamentStatus = 'draft' | 'published' | 'completed' | 'cancelled';

async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw toAdminError(error);
  return data as T;
}

// ── Types ────────────────────────────────────────────────────────────────────
export interface Overview {
  role: PlatformRole;
  tournaments_draft: number;
  tournaments_published: number;
  tournaments_completed: number;
  tournaments_cancelled: number;
  maintenance_enabled: boolean;
  min_app_version: string | null;
}
export interface ProfileHit {
  id: string;
  username: string;
  avatar_url: string | null;
  platform_role: PlatformRole | null;
}
export interface StaffRow {
  profile_id: string;
  username: string;
  avatar_url: string | null;
  role: PlatformRole;
  granted_by: string | null;
  granted_by_username: string | null;
  granted_at: string;
}
export interface SiteConfigRow {
  key: 'maintenance' | 'min_app_version' | 'recommended_app_version';
  value: Record<string, unknown>;
  updated_at: string | null;
}
export interface TournamentListRow {
  id: string;
  name: string;
  status: TournamentStatus;
  organization: string | null;
  location: string | null;
  image_url: string | null;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
  module_count: number;
  admin_count: number;
  total_count: number;
}
export interface TournamentRow {
  id: string;
  name: string;
  description: string | null;
  organization: string | null;
  location: string | null;
  image_url: string | null;
  starts_at: string | null;
  ends_at: string | null;
  status: TournamentStatus;
  created_by: string | null;
  created_by_username: string | null;
  created_at: string;
  updated_at: string;
}
export interface ModuleRow {
  id: string;
  name: string;
  sport: string;
  format: string;
  status: string;
  sort_order: number;
  active_entries: number;
  champion_name: string | null;
}
export interface TournamentAdminRow {
  profile_id: string;
  username: string;
  avatar_url: string | null;
  added_at: string;
}
export type OrgRole = 'admin' | 'organizer';
export type EntryFieldMode = 'required' | 'optional' | 'off';
export interface OrgSettings {
  promos_enabled: boolean;
  brand_locked: boolean;
  entry_fields: Record<'cms_id' | 'school' | 'phone' | 'email', EntryFieldMode>;
}
export interface OrgListRow {
  id: string;
  name: string;
  short_name: string | null;
  status: 'active' | 'suspended';
  admin_count: number;
  organizer_count: number;
  tournament_count: number;
  created_at: string;
}
export interface OrgMember {
  profile_id: string;
  username: string;
  avatar_url: string | null;
  role: OrgRole;
  added_at: string;
}
export interface OrgDetail {
  id: string;
  name: string;
  short_name: string | null;
  status: 'active' | 'suspended';
  suspended_at: string | null;
  suspended_reason: string | null;
  settings: OrgSettings;
  created_at: string;
  members: OrgMember[];
  tournaments: { id: string; name: string; status: TournamentStatus; hidden: boolean }[];
}
export interface TournamentOrg {
  organization_id: string | null;
  organization_name: string | null;
  hidden: boolean;
}
export interface TournamentPatch {
  /** Only used when creating (super admin). */
  organization_id?: string | null;
  name?: string;
  description?: string | null;
  organization?: string | null;
  location?: string | null;
  image_url?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
}

export interface FeatureFlagRow {
  key: string;
  enabled: boolean;
  description: string | null;
  min_app_version: string | null;
  rollout_percent: number;
  platforms: string[];
  updated_at: string;
}
export interface RemoteConfigRow {
  key: string;
  value: unknown;
  updated_at: string;
}

export type AnnouncementPlacement = 'app_open_modal' | 'home_banner' | 'tournaments_banner' | 'sessions_banner';
export interface AnnouncementRow {
  id: string;
  title: string;
  body: string | null;
  image_url: string | null;
  cta_label: string | null;
  cta_url: string | null;
  placement: AnnouncementPlacement;
  platforms: string[];
  min_app_version: string | null;
  max_app_version: string | null;
  sport_interests: string[];
  audience: 'all' | 'new_users';
  starts_at: string;
  ends_at: string | null;
  priority: number;
  dismissible: boolean;
  max_shows: number | null;
  is_active: boolean;
  created_at: string;
  views: number;
  clicks: number;
  dismissals: number;
}
export type AnnouncementPatch = Partial<
  Omit<AnnouncementRow, 'id' | 'created_at' | 'views' | 'clicks' | 'dismissals'>
>;

// ── Calls ────────────────────────────────────────────────────────────────────

// ── Usage analytics (migrations 135-137) ─────────────────────────────────────
export type UsageRange = { from: string; to: string };
export interface UsageOverview {
  range: UsageRange;
  tracking_enabled: boolean;
  tiles: { dau: number; wau: number; mau: number; online_now: number; new_users_7d: number; total_users: number };
  series: { day: string; dau: number; new_users: number; messages: number; posts: number; matches: number; views: number }[];
  heatmap: { dow: number; hour: number; users: number }[];
  platforms: Record<string, number>;
  top_communities: { id: string; name: string; sport: string | null; score: number; views: number; messages: number; posts: number }[];
  top_chats: { type: 'community' | 'session'; id: string; name: string; messages: number; senders: number }[];
}
export interface UsageCommunityRow {
  id: string; name: string; sport: string | null; visibility: string; created_at: string; members: number;
  views: number; viewer_days: number; messages: number; chatter_days: number; posts: number; reactions: number;
  matches: number; pings: number; joins: number; score: number; prev_score: number; last_activity: string | null; dead: boolean;
}
export interface UsageCommunityDetail {
  community: { id: string; name: string; sport: string | null; visibility: string; created_at: string; members: number };
  range: UsageRange;
  series: { day: string; views: number; viewers: number; messages: number; chatters: number; posts: number; reactions: number; matches: number; pings: number; joins: number }[];
  chat_hours: { hour: number; messages: number }[];
  top_chatters: { username: string; messages: number }[];
}
export interface UsageChat {
  range: UsageRange;
  totals: { messages: number; community: number; session: number; active_chats: number; replies: number };
  series: { day: string; community: number; session: number; chatters: number }[];
  hours: { hour: number; messages: number }[];
  busiest: { type: 'community' | 'session'; id: string; name: string; messages: number; peak_senders: number; replies: number }[];
  edited: number;
}
export interface UsageScreens {
  range: UsageRange;
  retention_days: number;
  screens: { view: string; hits: number; viewers: number; guest_hits: number; native_hits: number; web_hits: number }[];
  daily: { day: string; view: string; hits: number }[];
}
export interface UsageRetention {
  range: UsageRange;
  funnel: { signed_up: number; joined_community: number; did_action: number; came_back: number };
  cohorts: { week: string; size: number; active: number[] }[];
  push: { users: number; with_token: number; notifications: number; notifications_read: number };
  streaks: { ge_1: number; ge_3: number; ge_7: number; ge_30: number };
  per_user: { median_active_days: number; users: number };
}
export interface UsageSessionsTournaments {
  range: UsageRange;
  sessions_series: { day: string; created: number; applications: number }[];
  sessions_by_sport: { purpose: string; created: number; filled: number }[];
  feedback: { showed_up: number; no_show: number };
  tournament_series: { day: string; views: number; live: number }[];
  top_tournaments: { id: string; name: string; views: number; viewers: number; live_views: number }[];
}
export interface UsageStatus {
  enabled: boolean; timezone: string; last_view_hour: string | null; last_seen: string | null; first_day: string | null;
  rows: Record<string, number>;
}

export interface PushPause {
  active: boolean;
  until: string | null;
}

export const rpc = {
  usageStatus: () => call<UsageStatus>('admin_usage_status'),
  usageSetTracking: (enabled: boolean, note?: string) => call<void>('admin_set_usage_tracking', { p_enabled: enabled, p_note: note ?? null }),
  usageBackfill: (from: string) => call<number>('admin_usage_backfill', { p_from: from }),
  usageOverview: (r: UsageRange) => call<UsageOverview>('admin_usage_overview', { p_from: r.from, p_to: r.to }),
  usageCommunities: (r: UsageRange) => call<UsageCommunityRow[]>('admin_usage_communities', { p_from: r.from, p_to: r.to }),
  usageCommunity: (id: string, r: UsageRange) => call<UsageCommunityDetail>('admin_usage_community', { p_id: id, p_from: r.from, p_to: r.to }),
  usageChat: (r: UsageRange) => call<UsageChat>('admin_usage_chat', { p_from: r.from, p_to: r.to }),
  usageScreens: (r: UsageRange) => call<UsageScreens>('admin_usage_screens', { p_from: r.from, p_to: r.to }),
  usageRetention: (r: UsageRange, weeks = 8) => call<UsageRetention>('admin_usage_retention', { p_weeks: weeks, p_from: r.from, p_to: r.to }),
  usageSessionsTournaments: (r: UsageRange) => call<UsageSessionsTournaments>('admin_usage_sessions_tournaments', { p_from: r.from, p_to: r.to }),
  myRole: () => call<PlatformRole | null>('get_my_platform_role'),
  overview: async () => (await call<Overview[]>('admin_get_overview'))[0],
  searchProfiles: (query: string, limit = 10) =>
    call<ProfileHit[]>('admin_search_profiles', { p_query: query, p_limit: limit }),

  listStaff: () => call<StaffRow[]>('admin_list_platform_admins'),
  grantRole: (profile: string, role: PlatformRole) =>
    call<void>('admin_grant_platform_role', { p_profile: profile, p_role: role }),
  revokeRole: (profile: string) => call<void>('admin_revoke_platform_role', { p_profile: profile }),

  getSiteConfig: () => call<SiteConfigRow[]>('admin_get_site_config'),
  setMaintenance: (enabled: boolean, message: string, note?: string) =>
    call<void>('admin_set_maintenance', { p_enabled: enabled, p_message: message, p_note: note || null }),
  getPushPause: () => call<PushPause>('admin_get_push_pause'),
  setPushPause: (paused: boolean, minutes: number | null, note?: string) =>
    call<PushPause>('admin_set_push_pause', { p_paused: paused, p_minutes: minutes, p_note: note || null }),
  getGuestMode: () => call<{ enabled: boolean }>('admin_get_guest_mode'),
  setGuestMode: (enabled: boolean, note?: string) =>
    call<void>('admin_set_guest_mode', { p_enabled: enabled, p_note: note || null }),
  setMinAppVersion: (minVersion: string, storeUrl: string, message: string, note?: string) =>
    call<void>('admin_set_min_app_version', {
      p_min_version: minVersion,
      p_store_url: storeUrl,
      p_message: message,
      p_note: note || null,
    }),

  listFlags: () => call<FeatureFlagRow[]>('admin_list_feature_flags'),
  upsertFlag: (f: { key: string; enabled: boolean; rollout: number; minVersion: string; platforms: string[]; description: string }) =>
    call<void>('admin_upsert_feature_flag', {
      p_key: f.key, p_enabled: f.enabled, p_rollout_percent: f.rollout,
      p_min_app_version: f.minVersion || null, p_platforms: f.platforms, p_description: f.description || null,
    }),
  deleteFlag: (key: string) => call<void>('admin_delete_feature_flag', { p_key: key }),
  getRemoteConfig: () => call<RemoteConfigRow[]>('admin_get_remote_config'),
  setRemoteConfig: (key: string, value: unknown, note?: string) =>
    call<void>('admin_set_remote_config', { p_key: key, p_value: value, p_note: note || null }),
  setRecommendedVersion: (version: string, storeUrl: string, message: string, note?: string) =>
    call<void>('admin_set_recommended_app_version', {
      p_version: version, p_store_url: storeUrl, p_message: message, p_note: note || null,
    }),

  listAnnouncements: () => call<AnnouncementRow[]>('admin_list_announcements'),
  createAnnouncement: (data: AnnouncementPatch) => call<string>('admin_create_announcement', { p_data: data }),
  updateAnnouncement: (id: string, data: AnnouncementPatch) =>
    call<string>('admin_update_announcement', { p_id: id, p_data: data }),
  endAnnouncement: (id: string) => call<void>('admin_end_announcement', { p_id: id }),

  listOrganizations: () => call<OrgListRow[]>('admin_list_organizations'),
  getOrganization: (id: string) => call<OrgDetail>('admin_get_organization', { p_org: id }),
  createOrganization: (name: string, shortName: string | null) =>
    call<string>('admin_create_organization', { p_name: name, p_short_name: shortName }),
  updateOrganization: (
    id: string,
    set: { name?: string; short_name?: string | null; settings?: Partial<OrgSettings> },
    note?: string,
  ) => call<void>('admin_update_organization', { p_org: id, p_set: set, p_note: note || null }),
  setOrganizationStatus: (id: string, status: 'active' | 'suspended', reason?: string) =>
    call<void>('admin_set_organization_status', { p_org: id, p_status: status, p_reason: reason || null }),
  addOrgMember: (id: string, profile: string, role: OrgRole) =>
    call<void>('admin_add_org_member', { p_org: id, p_profile: profile, p_role: role }),
  removeOrgMember: (id: string, profile: string, note?: string) =>
    call<number>('admin_remove_org_member', { p_org: id, p_profile: profile, p_note: note || null }),
  getTournamentOrg: (id: string) => call<TournamentOrg>('admin_get_tournament_organization', { p_tournament: id }),
  setTournamentOrg: (id: string, org: string | null, note?: string) =>
    call<void>('admin_set_tournament_organization', { p_tournament: id, p_org: org, p_note: note || null }),
  setTournamentHidden: (id: string, hidden: boolean, note?: string) =>
    call<void>('admin_set_tournament_hidden', { p_tournament: id, p_hidden: hidden, p_note: note || null }),
  listTournaments: (args: { status?: TournamentStatus | null; search?: string; limit?: number; offset?: number }) =>
    call<TournamentListRow[]>('admin_list_tournaments', {
      p_status: args.status ?? null,
      p_search: args.search ?? null,
      p_limit: args.limit ?? 25,
      p_offset: args.offset ?? 0,
    }),
  getTournament: async (id: string) => (await call<TournamentRow[]>('admin_get_tournament', { p_tournament: id }))[0],
  listModules: (id: string) => call<ModuleRow[]>('admin_list_tournament_modules', { p_tournament: id }),
  listTournamentAdmins: (id: string) => call<TournamentAdminRow[]>('admin_list_tournament_admins', { p_tournament: id }),
  createTournament: (set: TournamentPatch, note?: string) =>
    call<string>('admin_create_tournament', { p_set: set, p_note: note || null }),
  updateTournament: (id: string, set: TournamentPatch, note?: string) =>
    call<void>('admin_update_tournament', { p_tournament: id, p_set: set, p_note: note || null }),
  setTournamentStatus: (id: string, status: TournamentStatus, note?: string) =>
    call<void>('admin_set_tournament_status', { p_tournament: id, p_status: status, p_note: note || null }),
  addTournamentAdmin: (id: string, profile: string, note?: string) =>
    call<void>('admin_add_tournament_admin', { p_tournament: id, p_profile: profile, p_note: note || null }),
  removeTournamentAdmin: (id: string, profile: string, note?: string) =>
    call<void>('admin_remove_tournament_admin', { p_tournament: id, p_profile: profile, p_note: note || null }),
  reopenModule: (moduleId: string, clearResults: boolean, note?: string) =>
    call<void>('admin_reopen_module', { p_module: moduleId, p_clear_results: clearResults, p_note: note || null }),
  deleteTournament: (id: string, confirmName: string, note?: string) =>
    call<void>('admin_delete_tournament', { p_tournament: id, p_confirm_name: confirmName, p_note: note || null }),
  countBroadcastAudience: (a: BroadcastAudience) =>
    call<number>('admin_count_broadcast_audience', { p_audience: a.audience, p_sport: a.sport ?? null, p_community: a.community ?? null }),
  sendBroadcast: (b: BroadcastInput) =>
    call<number>('admin_send_broadcast', {
      p_title: b.title, p_body: b.body, p_audience: b.audience, p_sport: b.sport ?? null,
      p_community: b.community ?? null, p_cta_url: b.cta_url ?? null, p_note: b.note ?? null,
    }),
  listBroadcasts: () => call<BroadcastRow[]>('admin_list_broadcasts', { p_limit: 25 }),
  listReports: (args: { status?: ReportStatus; targetType?: string | null; before?: string | null; limit?: number }) =>
    call<ReportQueueRow[]>('admin_list_reports', {
      p_status: args.status ?? 'open',
      p_target_type: args.targetType ?? null,
      p_limit: args.limit ?? 50,
      p_before: args.before ?? null,
    }),
  getReportTarget: (type: string, id: string) =>
    call<ReportTargetDetail>('admin_get_report_target', { p_target_type: type, p_target_id: id }),
  resolveReports: (type: string, id: string, status: 'actioned' | 'dismissed', action: ReportAction | null, note?: string) =>
    call<number>('admin_resolve_reports', {
      p_target_type: type, p_target_id: id, p_status: status, p_action: action, p_note: note || null,
    }),
  removeReportedContent: (type: string, id: string, note?: string) =>
    call<number>('admin_remove_reported_content', { p_target_type: type, p_target_id: id, p_note: note || null }),
  reportStats: async () => (await call<ReportStats[]>('admin_report_stats'))[0],
  listPromos: (id: string) => call<PromoRow[]>('admin_list_tournament_promos', { p_tournament: id }),
  createPromo: (id: string, set: PromoSet, note?: string) =>
    call<string>('admin_upsert_tournament_promo', { p_tournament: id, p_promo: null, p_set: set, p_note: note || null }),
  endPromo: (promoId: string, note?: string) =>
    call<void>('admin_end_tournament_promo', { p_promo: promoId, p_note: note || null }),
};

export type ReportStatus = 'open' | 'actioned' | 'dismissed';
export type ReportAction = 'none' | 'content_removed' | 'warned' | 'other';
export interface ReportQueueRow {
  target_type: string;
  target_id: string;
  report_count: number;
  reporter_count: number;
  top_reason: string;
  first_reported: string;
  last_reported: string;
  snapshot: Record<string, unknown> | null;
  owner_id: string | null;
  owner_username: string | null;
  community_id: string | null;
  session_id: string | null;
}
export interface ReportItem {
  id: string;
  reporter_id: string;
  reporter_username: string | null;
  reason: string;
  details: string | null;
  status: ReportStatus;
  action_taken: ReportAction | null;
  resolution_note: string | null;
  created_at: string;
  resolved_at: string | null;
}
export interface ReportTargetDetail {
  target_type: string;
  target_id: string;
  reports: ReportItem[];
  snapshot: Record<string, unknown> | null;
  live: { deleted: boolean; content: Record<string, unknown> | null };
  owner: { id: string; username: string | null; avatar_url: string | null; deleted: boolean; created_at: string } | null;
  owner_history: { open: number; actioned: number; dismissed: number } | null;
}
export interface ReportStats {
  open_count: number;
  opened_last_24h: number;
  oldest_open: string | null;
}

export type PromoRow = {
  id: string;
  tournament_id: string;
  code: string;
  title: string;
  description: string | null;
  partner_name: string | null;
  cta_url: string | null;
  display_mode: 'visible' | 'reveal' | 'hidden';
  starts_at: string | null;
  ends_at: string | null;
  is_active: boolean;
  reveal_count: number;
  created_at: string;
};

export type PromoSet = Partial<Pick<PromoRow, 'code' | 'title' | 'description' | 'partner_name' | 'cta_url' | 'display_mode'>>;

export type BroadcastAudience = { audience: 'all' | 'sport' | 'community'; sport?: string | null; community?: string | null };
export type BroadcastInput = BroadcastAudience & { title: string; body: string; cta_url?: string | null; note?: string | null };
export type BroadcastRow = {
  id: string; title: string; body: string; cta_url: string | null; audience: string; sport: string | null;
  community_id: string | null; recipient_count: number; created_by_username: string | null; created_at: string;
};
