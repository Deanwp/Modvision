export type InitResponse = {
  type: 'init';
  postId: string;
  count: number;
  username: string;
};

export interface RuleInsight {
  ruleName: string;
  totalViolations: number;
  weeklyTrend: 'rising' | 'stable' | 'dropping';
  suggestion: string;
}

export interface ModBriefing {
  generatedAt: number;
  topRules: string[];
  peakHour: number;
  currentHealthScore: number;
  weeklyActionCount: number;
  activeMods: number;
  summary: string;
}

export interface GoldenHour {
  hour: number;
  avgActivity: number;
  isCurrentlyUnstaffed: boolean;
  recommendation: string;
}

export interface KeywordSpike {
  keyword: string;
  count: number;
  normalCount: number;
  multiplier: number;
  detectedAt: number;
}

export interface DomainSpike {
  domain: string;
  count: number;
  normalCount: number;
  multiplier: number;
  detectedAt: number;
}

export type IncrementResponse = {
  type: 'increment';
  postId: string;
  count: number;
};

export type DecrementResponse = {
  type: 'decrement';
  postId: string;
  count: number;
};

export interface DailyStats {
  date: string;
  totalRemovals: number;
  totalBans: number;
  totalApprovals: number;
  ruleViolations: Record<string, number>;
  hourlyActivity: number[];
  domainViolations?: Record<string, number>;
}

export interface ModActivity {
  username: string;
  actionsToday: number;
  lastActionAt: number;
  removalsToday?: number;  
  bansToday?: number;      
  approvalsToday?: number; 
}

export interface AlertFlag {
  id: string;
  severity: 'low' | 'medium' | 'high';
  message: string;
  createdAt: number;
}

export interface CrisisPrediction {
  riskLevel: 'none' | 'low' | 'medium' | 'high';
  message: string;
  recommendation: string;
  predictedAt: number;
}

export interface SubredditHealth {
  subredditId: string;
  subredditName: string;
  lastUpdated: number;
  weeklyStats: DailyStats[];
  modActivity: ModActivity[];
  pendingQueueCount: number;
  alertFlags: AlertFlag[];
  healthScore?: number;
  healthLabel?: string;
  crisisPrediction?: CrisisPrediction;
  keywordSpikes?: KeywordSpike[];
  goldenHours?: GoldenHour[];
  ruleInsights?: RuleInsight[];
  modBriefing?: ModBriefing;
  domainSpikes?: DomainSpike[];
}

export type HealthResponse = {
  type: 'health';
  health: SubredditHealth | null;
};

export type RefreshResponse = {
  type: 'refresh';
  health: SubredditHealth;
};