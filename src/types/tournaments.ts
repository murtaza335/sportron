import type { Profile, Sport } from './index';

export type TournamentStatus = 'draft' | 'published' | 'completed' | 'cancelled';
export type ModuleStatus = 'draft' | 'open' | 'seeding' | 'in_progress' | 'completed' | 'cancelled';
export type TournamentRole = 'tournament_admin' | 'module_admin' | 'scorer' | 'entrant' | null;

/** One row of the "To score" list (`get_my_scoring_matches`). Names, time and place only. */
export type ScoringMatch = {
  match_id: string;
  module_id: string;
  tournament_id: string;
  tournament_name: string;
  module_name: string;
  sport: Sport;
  custom_sport_name: string | null;
  round_name: string | null;
  a_name: string;
  b_name: string;
  scheduled_at: string | null;
  venue: string | null;
  court: string | null;
  live_state: 'live' | 'break' | null;
  live_updated_at: string | null;
  scorer_name: string | null;
  /** True when this user is the one scoring it right now. */
  mine: boolean;
  my_role: 'scorer' | 'manager';
};

export type ScoringWelcomeTournament = { id: string; name: string; enabled: boolean };
export type ScoringQueue = { matches: ScoringMatch[]; welcomeTournaments: ScoringWelcomeTournament[] };

export type MatchScorer = { recorded_by: string | null; scoring_now: string | null };
export type EntryFieldType = 'text' | 'email' | 'phone' | 'number' | 'select';
export type TournamentMatchStatus =
  | 'pending'
  | 'scheduled'
  | 'completed'
  | 'walkover'
  | 'bye'
  | 'cancelled';
export type TournamentScope = 'live' | 'upcoming' | 'past' | 'mine' | 'all';
export type SeedingMethod = 'manual' | 'random';
export type StandingStatus = 'champion' | 'alive' | 'eliminated' | 'withdrawn';
export type ParticipantType = 'individual' | 'team';
export type TournamentFormat =
  | 'single_elimination'
  | 'round_robin'
  | 'groups_knockout'
  | 'double_elimination';
export type BracketSide = 'main' | 'winners' | 'losers' | 'grand_final' | 'league' | 'group';

export type ProfileLite = Pick<Profile, 'id' | 'username' | 'avatar_url'>;

export type Tournament = {
  id: string;
  name: string;
  description: string | null;
  organization: string | null;
  location: string | null;
  image_url: string | null;
  starts_at: string | null;
  ends_at: string | null;
  status: TournamentStatus;
  community_id: string | null;
  created_at: string;
  updated_at: string;
};

export type TournamentListItem = Tournament & {
  module_count: number;
  sports: Sport[];
  live_module_count: number;
  my_role: TournamentRole;
};

export type TournamentEntryField = {
  id: string;
  tournament_id: string;
  key: string;
  label: string;
  field_type: EntryFieldType;
  options: string[] | null;
  placeholder: string | null;
  is_required: boolean;
  is_public: boolean;
  is_core: boolean;
  sort_order: number;
  archived_at: string | null;
};

export type TournamentModule = {
  id: string;
  tournament_id: string;
  name: string;
  sport: Sport;
  /** A4 (migration 126): exact name for Other / More sports, key of the More-list entry, how a match is won. */
  custom_sport_name?: string | null;
  sport_key?: string | null;
  scoring_mode?: ScoringMode | null;
  /** Live scoring rules saved for this module (migration 133): `{family, preset, …overrides}`; null = sport default. */
  live_rules?: Record<string, unknown> | null;
  description: string | null;
  rules_text: string | null;
  venue: string | null;
  starts_at: string | null;
  format: TournamentFormat;
  participant_type: ParticipantType;
  roster_min: number | null;
  roster_max: number | null;
  lineup_size: number | null;
  status: ModuleStatus;
  third_place_match: boolean;
  seeding_method: SeedingMethod;
  max_entries: number | null;
  bracket_generated_at: string | null;
  champion_entry_id: string | null;
  runner_up_entry_id: string | null;
  third_place_entry_id: string | null;
  sort_order: number;
  // v2 settings (migration 093)
  allow_draws: boolean;
  points_win: number;
  points_draw: number;
  points_loss: number;
  rr_legs: 1 | 2;
  group_count: number | null;
  advance_per_group: number | null;
  grand_final_reset: boolean;
  current_stage: 1 | 2;
};

export type TournamentRound = {
  id: string;
  module_id: string;
  round_number: number;
  is_third_place: boolean;
  name: string;
  best_of: 1 | 3 | 5 | 7;
  rules_text: string | null;
  scheduled_start: string | null;
};

export type TournamentEntryMember = {
  id: string;
  name: string;
  is_captain: boolean;
  squad_number: number | null;
  profile: ProfileLite | null;
  fields: Record<string, string>;
};

export type TournamentEntry = {
  id: string;
  name: string;
  seed: number | null;
  status: 'active' | 'withdrawn';
  eliminated_round: number | null;
  final_rank: number | null;
  profile: ProfileLite | null;
  fields: Record<string, string>;
  /** Team modules only (individual modules: 0 / []). */
  member_count: number;
  members: TournamentEntryMember[];
};

export type BracketEntryRef = {
  id: string;
  name: string;
  seed: number | null;
  profile_id: string | null;
  /** Linked app users of this entry (the entry's own profile + its members). */
  profile_ids: string[];
};

export type ScoreDetailRow = { a: number; b: number };

export type TournamentMatch = {
  id: string;
  module_id: string;
  round_id: string;
  round_number: number;
  match_number: number;
  is_third_place: boolean;
  entry_a: BracketEntryRef | null;
  entry_b: BracketEntryRef | null;
  next_match_id: string | null;
  next_slot: 'a' | 'b' | null;
  status: TournamentMatchStatus;
  scheduled_at: string | null;
  venue: string | null;
  court: string | null;
  score_a: number | null;
  score_b: number | null;
  score_detail: ScoreDetailRow[] | null;
  winner_entry_id: string | null;
  result_note: string | null;
  completed_at: string | null;
  round_name: string;
  best_of: number;
  // v2 structure (get_module_matches)
  stage_number: number;
  bracket_side: BracketSide;
  group_id: string | null;
  group_letter: string | null;
  code: string | null;
  entry_a_label: string | null;
  entry_b_label: string | null;
  loser_next_match_id: string | null;
  loser_next_slot: 'a' | 'b' | null;
  is_draw: boolean;
  auto_bye: boolean;
  can_draw: boolean;
};

/** One row of `get_tournament_schedule` (migration 132): a scheduled match + its module. */
export type TournamentScheduleMatch = {
  module_id: string;
  module_name: string;
  module_sport: Sport;
  module_custom_sport_name: string | null;
  module_sort_order: number;
  id: string;
  round_number: number;
  match_number: number;
  is_third_place: boolean;
  round_name: string;
  group_letter: string | null;
  code: string | null;
  bracket_side: BracketSide;
  entry_a: BracketEntryRef | null;
  entry_b: BracketEntryRef | null;
  entry_a_label: string | null;
  entry_b_label: string | null;
  status: TournamentMatchStatus;
  scheduled_at: string;
  venue: string | null;
  court: string | null;
  score_a: number | null;
  score_b: number | null;
  winner_entry_id: string | null;
  is_draw: boolean;
};

export type TournamentStanding = {
  rank: number;
  rank_label: string;
  entry_id: string;
  name: string;
  seed: number | null;
  profile_id: string | null;
  played: number;
  won: number;
  lost: number;
  score_for: number;
  score_against: number;
  score_diff: number;
  reached_round: number | null;
  reached_label: string | null;
  status: StandingStatus;
  eliminated_by: string | null;
  eliminated_side?: BracketSide | null;
  /** Double elimination: 0 / 1 / 2. */
  losses?: number;
};

export type ChampionRef = { id: string; name: string };

export type TournamentChampion = {
  module_id: string;
  module_name: string;
  sport: Sport;
  champion: ChampionRef | null;
  runner_up: ChampionRef | null;
  third: ChampionRef | null;
};

export type ScoringMode = 'games' | 'score';

export type TournamentModuleSummary = {
  id: string;
  name: string;
  sport: Sport;
  custom_sport_name?: string | null;
  sport_key?: string | null;
  scoring_mode?: ScoringMode | null;
  status: ModuleStatus;
  entry_count: number;
  starts_at: string | null;
  venue: string | null;
  sort_order: number;
  current_round_name: string | null;
  my_role: TournamentRole;
};

export type OrgRole = 'admin' | 'organizer';

export type TournamentDetail = {
  tournament: Tournament & {
    /** Organization fields (migration 140). Absent on an older server. */
    organization_id?: string | null;
    organization_name?: string | null;
    organization_suspended?: boolean;
    hidden?: boolean;
  };
  /** My role in the tournament's organization (null for Sportron-run tournaments). */
  my_org_role?: OrgRole | null;
  admins: ProfileLite[];
  my_role: TournamentRole;
  champions: TournamentChampion[];
  modules: TournamentModuleSummary[];
};

export type ModuleDetail = {
  module: TournamentModule;
  tournament: { id: string; name: string; status: TournamentStatus };
  rounds: TournamentRound[];
  admins: ProfileLite[];
  my_role: TournamentRole;
  counts: {
    entries: number;
    withdrawn: number;
    matches: number;
    matches_decided: number;
    /** Groups + knockout: every group match decided. */
    groups_finished: boolean;
    /** Team modules: active teams with fewer than roster_min players. */
    rosters_incomplete: number;
  };
};

export type ModuleFormInput = {
  name: string;
  sport: Sport;
  custom_sport_name?: string | null;
  sport_key?: string | null;
  description: string | null;
  rules_text: string | null;
  venue: string | null;
  starts_at: string | null;
  max_entries: number | null;
  third_place_match: boolean;
  seeding_method: SeedingMethod;
};

export type EntryFieldInput = {
  id: string | null;
  key: string;
  label: string;
  field_type: EntryFieldType;
  options: string[] | null;
  placeholder: string | null;
  is_required: boolean;
  is_public: boolean;
  sort_order: number | null;
};

/** Player payload for `upsert_team_entry` (the whole roster is sent every time). */
export type TeamMemberInput = {
  id?: string;
  name: string;
  profile_id: string | null;
  field_values: Record<string, string>;
  is_captain: boolean;
  squad_number: number | null;
};

export type LeagueRow = {
  rank: number;
  entry_id: string;
  name: string;
  seed: number | null;
  profile_ids: string[];
  played: number;
  won: number;
  drawn: number;
  lost: number;
  score_for: number;
  score_against: number;
  score_diff: number;
  points: number;
  form: ('W' | 'D' | 'L')[];
  status: 'active' | 'withdrawn';
  qualified?: boolean | null;
  final_position?: number | null;
};

export type StandingsGroup = {
  id: string;
  letter: string;
  name: string;
  advance: number;
  table: LeagueRow[];
};

export type StandingsV2 = {
  kind: 'knockout' | 'league' | 'groups';
  rows?: TournamentStanding[];
  table?: LeagueRow[];
  groups?: StandingsGroup[];
  knockout?: TournamentStanding[];
  final?: { rank: number; rank_label: string; entry_id: string; name: string }[];
};

export type ModuleGroup = {
  id: string;
  letter: string;
  name: string;
  entries: { entry_id: string; name: string; seed: number | null }[];
};

export type KnockoutQualifier = {
  entry_id: string;
  name: string;
  group_letter: string;
  position: number;
  label: string;
  suggested_seed: number;
};

/** Patch for `update_tournament_module_settings` (only the keys present are changed). */
export type ModuleSettingsPatch = Partial<
  Pick<
    TournamentModule,
    | 'participant_type'
    | 'roster_min'
    | 'roster_max'
    | 'lineup_size'
    | 'format'
    | 'allow_draws'
    | 'points_win'
    | 'points_draw'
    | 'points_loss'
    | 'rr_legs'
    | 'group_count'
    | 'advance_per_group'
    | 'grand_final_reset'
    | 'scoring_mode'
  >
>;

// ─── Discount codes (A8, migration 128) ─────────────────────────────────────

export type PromoDisplayMode = 'visible' | 'reveal' | 'hidden';

/** Player view. `code` is null until revealed (unless display_mode is 'visible'). */
export interface TournamentPromo {
  id: string;
  tournament_id: string;
  title: string;
  description: string | null;
  partner_name: string | null;
  cta_url: string | null;
  display_mode: PromoDisplayMode;
  ends_at: string | null;
  revealed: boolean;
  code: string | null;
}

/** Admin view (manage screen): includes the code, schedule, state and reveal count. */
export interface TournamentPromoAdmin {
  id: string;
  tournament_id: string;
  code: string;
  title: string;
  description: string | null;
  partner_name: string | null;
  cta_url: string | null;
  display_mode: PromoDisplayMode;
  starts_at: string | null;
  ends_at: string | null;
  is_active: boolean;
  reveal_count: number;
  created_at: string;
}

export interface TournamentPromoInput {
  code?: string;
  title?: string;
  description?: string | null;
  partner_name?: string | null;
  cta_url?: string | null;
  display_mode?: PromoDisplayMode;
  starts_at?: string | null;
  ends_at?: string | null;
}
