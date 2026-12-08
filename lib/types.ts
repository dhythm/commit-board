export const TAGS = Object.freeze([
  '運動',
  '学習',
  '仕事',
  '生活',
  '健康',
  '創作',
  '家族',
  'その他',
] as const);
export type Tag = (typeof TAGS)[number];
export type Visibility = 'public' | 'limited' | 'private';
export type Provider = 'line' | 'google';
export interface SessionUser {
  id: string;
  name: string;
  email: string;
}
export interface MockUser extends Omit<SessionUser, 'email'> {
  providers: Provider[];
}
export type Cadence = 'daily' | 'weekly' | 'monthly';
export type GoalType = 'streak' | 'total';
export interface Goal {
  type: GoalType;
  value: number;
}
export interface PledgeInput {
  supporter: string;
  amount: number;
  comment?: string;
}
export interface Pledge extends Omit<PledgeInput, 'comment'> {
  comment: string | null;
  at: string;
}
export interface WitnessInput {
  witness?: string | null;
}
export interface CreateDeclarationInput extends WitnessInput {
  teamId?: string;
  predecessorId?: string;
  relayFromId?: string;
  draft?: boolean;
  requiresApproval?: boolean;
  visibility?: Visibility;
  text: string;
  cadence: Cadence;
  target?: number;
  tags?: Tag[];
  goalType?: GoalType;
  goalValue?: number;
  deadline?: string;
  pledgeGoal?: number;
}
interface ReportComment {
  id: number;
  author: string;
  body: string;
  at: string;
}
export interface ProgressReport {
  id: number;
  body: string;
  at: string;
  comments: ReportComment[];
}
export interface ReservedMessage {
  supporter: string;
  body: string;
  at: string;
}
export interface DeclarationQuestion {
  id: number;
  asker: string;
  body: string;
  at: string;
  answer: string | null;
  answeredAt: string | null;
}
export interface UnansweredQuestion extends DeclarationQuestion {
  declarationId: string;
  declarationText: string;
}
export const pauseLimits = { duration: 14, count: 2, days: 30 } as const;
export type PauseStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export interface PauseRecord {
  id: number;
  from: string;
  to: string;
  reason: string;
  status: PauseStatus;
  requestedAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
}
export interface DeclarationRecord {
  pauses: PauseRecord[];
  hadWitnessAtCreation: boolean;
  teamId: string | null;
  teamName: string | null;
  predecessorId: string | null;
  relayId: string | null;
  relayOrder: number | null;
  draft: boolean;
  userId: string | null;
  visibility: Visibility;
  id: string;
  author: string;
  text: string;
  cadence: Cadence;
  target: number;
  createdAt: string;
  deadline: string | null;
  pledgeGoal: number | null;
  checkins: string[];
  cheers: number;
  tags: Tag[];
  witness: string | null;
  requiresApproval: boolean;
  approvedAt: string | null;
  witnessCheers: number;
  goal: Goal;
  pledges: Pledge[];
  reports: ProgressReport[];
  reservedMessages: ReservedMessage[];
  questions: (DeclarationQuestion & { askerUserId: string })[];
}
export interface HistoryCell {
  key: string;
  count: number;
  partial: boolean;
  done: boolean;
  isCurrent: boolean;
}
export interface Badge {
  id: string;
  label: string;
}
export interface DeclarationSummary extends Omit<
  DeclarationRecord,
  'pledges' | 'reports' | 'questions' | 'reservedMessages' | 'pauses'
> {
  pauseState: 'none' | 'pending' | 'active';
  approvedPauseCount: number;
  approvedPauseDays: number;
  reservedCount: number;
  goalProgress: number;
  goalAchieved: boolean;
  verified: boolean;
  confirmed: boolean;
  goalAchievedAt: string | null;
  daysLeft: number | null;
  deadlinePassed: boolean;
  rewardState: 'received' | 'escrow';
  pledgeTotal: number;
  pledgeGoalReached: boolean;
  pledgeCount: number;
  supporterCount: number;
  currentPeriodKey: string;
  currentPeriodCount: number;
  currentPeriodDone: boolean;
  streak: number;
  total: number;
  history: HistoryCell[];
  longestStreak: number;
  achievementRate: number;
  badges: Badge[];
}
export interface DeclarationDetail extends DeclarationSummary {
  confirmedDate: string | null;
  pauses: PauseRecord[];
  relayLegs: {
    id: string;
    text: string;
    name: string;
    order: number;
    confirmed: boolean;
  }[];
  predecessor: Pick<DeclarationRecord, 'id' | 'text'> | null;
  sequels: Pick<DeclarationRecord, 'id' | 'text'>[];
  reservedMessages: ReservedMessage[] | null;
  witnessComments: { witness: string; comment: string; at: string }[];
  watching: boolean;
  watcherCount: number;
  fullHistory: HistoryCell[];
  questions: DeclarationQuestion[];
  pledges: Pledge[];
  reports: ProgressReport[];
}
export interface TeamSummary {
  id: string;
  name: string;
  ownerId: string;
  memberCount: number;
  members: { id: string; name: string }[];
}
export type TeamDetail = TeamSummary & {
  declarations: DeclarationSummary[];
  totalCheckins: number;
  achievedCount: number;
  isMember: boolean;
};
export interface UserProfile {
  user: Pick<SessionUser, 'id' | 'name'>;
  declarationCount: number;
  achievedCount: number;
  activeCount: number;
  longestStreak: number;
  totalPledged: number;
  badges: Badge[];
  declarations: DeclarationSummary[];
}
export interface DeclarationList {
  now: string;
  availableTags: readonly Tag[];
  declarations: DeclarationSummary[];
}
export type ActivityEvent =
  | { type: 'pause-requested' }
  | { type: 'pause-decided'; approved: boolean }
  | { type: 'relay'; fromName: string; sourceText: string }
  | { type: 'sequel'; predecessorText: string }
  | { type: 'created' | 'goal' }
  | { type: 'reserve'; supporter: string }
  | { type: 'approved'; witness: string }
  | { type: 'report'; body: string }
  | { type: 'checkin'; completed: boolean }
  | ({ type: 'pledge' } & Omit<Pledge, 'at'>)
  | { type: 'witness'; witness: string; comment: string | null };
export type ActivityEntry = ActivityEvent & {
  at: string;
  seq: number;
  declarationId: string;
  author: string;
  text: string;
};
export interface MonthlyReview {
  month: string;
  totalCheckins: number;
  activeDeclarations: number;
  achieved: { id: string; text: string; at: string }[];
  perDeclaration: { id: string; text: string; count: number }[];
  ongoingAtMonthEnd: number;
}
export interface Stats {
  now: string;
  totalDeclarations: number;
  currentPeriodDone: number;
  currentPeriodRate: number;
  activeStreaks: number;
  topStreak: Pick<
    DeclarationSummary,
    'author' | 'text' | 'streak' | 'cadence'
  > | null;
  totalCheckins: number;
  totalCheers: number;
  totalPledged: number;
  achievedCount: number;
  streakDistribution: { label: string; count: number }[];
  perfectThisWeek: number;
  perfectThisMonth: number;
}
