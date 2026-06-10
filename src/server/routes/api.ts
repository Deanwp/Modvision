import { Hono } from 'hono';
import { redis, reddit, context, settings } from '@devvit/web/server';
import { calcHealthScore, 
  calcCrisisPrediction, 
  detectKeywordSpikes, 
  detectGoldenHours, 
  analyzeRuleEffectiveness, 
  generateModBriefing ,
  detectDomainSpikes  
} from '../core/healthCalc';
import type {
  DecrementResponse,
  IncrementResponse,
  InitResponse,
  HealthResponse,
  RefreshResponse,
  SubredditHealth,
  AlertFlag,
  ModActivity,
} from '../../shared/api';


type ErrorResponse = {
  status: 'error';
  message: string;
};

async function sendDmAlerts(alerts: AlertFlag[], subredditName: string): Promise<void> {
  const highAlerts = alerts.filter(a => a.severity === 'high');
  if (!highAlerts.length) {
    // console.log('[ModVision] DM: no high alerts');
    return;
  }

  const lastDmRaw = await redis.get('modvision:lastDmAt');
  const lastDm = lastDmRaw ? parseInt(lastDmRaw) : 0;
  if (Date.now() - lastDm < 2 * 60 * 60 * 1000) {
    // console.log('[ModVision] DM: throttled, skip');
    return;
  }

  try {
    // ← FIX: iterate async iterator
    const modUsernames: string[] = [];
    const modsIter = (reddit as any).getModerators({ subredditName });
    for await (const mod of modsIter) {
      modUsernames.push(mod.username);
      if (modUsernames.length >= 5) break;
    }
    // console.log('[ModVision] DM: mods found:', modUsernames);

    const subject = `[ModVision] Critical Alert — r/${subredditName}`;
    const body = [
      `Your subreddit needs attention:`,
      '',
      ...highAlerts.map(a => `• ${a.message}`),
      '',
      `View dashboard: https://www.reddit.com/r/${subredditName}`,
      '',
      `— ModVision`,
    ].join('\n');

    for (const username of modUsernames) {
      try {
        // console.log('[ModVision] DM: sending to', username);
        await (reddit as any).sendPrivateMessage({
          to: username,
          subject,
          text: body,
        });
        // console.log('[ModVision] DM: sent to', username);
      } catch (err) {
        console.error('[ModVision] DM per-mod error:', username, err);
      }
    }

    await redis.set('modvision:lastDmAt', Date.now().toString());
  } catch (err) {
    console.error('[ModVision] DM alert error:', err);
  }
}

export const api = new Hono();

api.get('/init', async (c) => {
  const { postId } = context;

  if (!postId) {
    console.error('API Init Error: postId not found in devvit context');
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required but missing from context',
      },
      400
    );
  }

  try {
    const [count, username] = await Promise.all([
      redis.get('count'),
      reddit.getCurrentUsername(),
    ]);

    return c.json<InitResponse>({
      type: 'init',
      postId: postId,
      count: count ? parseInt(count) : 0,
      username: username ?? 'anonymous',
    });
  } catch (error) {
    console.error(`API Init Error for post ${postId}:`, error);
    let errorMessage = 'Unknown error during initialization';
    if (error instanceof Error) {
      errorMessage = `Initialization failed: ${error.message}`;
    }
    return c.json<ErrorResponse>(
      { status: 'error', message: errorMessage },
      400
    );
  }
});

api.post('/increment', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required',
      },
      400
    );
  }

  const count = await redis.incrBy('count', 1);
  return c.json<IncrementResponse>({
    count,
    postId,
    type: 'increment',
  });
});

api.post('/decrement', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required',
      },
      400
    );
  }

  const count = await redis.incrBy('count', -1);
  return c.json<DecrementResponse>({
    count,
    postId,
    type: 'decrement',
  });
});

// ── GET /api/health ──────────────────────────────────────────
api.get('/health', async (c) => {
  const accessSetting = await settings.get('dashboardAccess') ?? 'everyone';

  if (accessSetting === 'mods_only') {
    const mods = await (reddit as any).getModerators({ subredditName: context.subredditName });
    const isMod = mods.some((m: any) => m.username === context.username);
    if (!isMod) {
      return c.json({ status: 'error', message: 'This dashboard is for moderators only' }, 403);
    }
  }
  try {
    const raw = await redis.get('modvision:health');
    const health = raw ? JSON.parse(raw) as SubredditHealth : null;
    return c.json<HealthResponse>({ type: 'health', health });
  } catch (error) {
    console.error('Health fetch error:', error);
    return c.json({ status: 'error', message: 'Failed to fetch health' }, 400);
  }
});

// ── POST /api/refresh ─────────────────────────────────────────
api.post('/refresh', async (c) => {
  const accessSetting = await settings.get('dashboardAccess') ?? 'everyone';

  if (accessSetting === 'mods_only') {
    const mods = await (reddit as any).getModerators({ subredditName: context.subredditName });
    const isMod = mods.some((m: any) => m.username === context.username);
    if (!isMod) {
      return c.json({ status: 'error', message: 'This dashboard is for moderators only' }, 403);
    }
  }
  try {
    const subredditName = context.subredditName ?? await redis.get('modvision:subredditName') ?? '';
    const today = new Date().toISOString().slice(0, 10);

    // Fetch existing health or create empty
    const raw = await redis.get('modvision:health');
    const existing: SubredditHealth = raw ? JSON.parse(raw) : {
      subredditId: '',
      subredditName,
      lastUpdated: Date.now(),
      weeklyStats: [],
      modActivity: [],
      pendingQueueCount: 0,
      alertFlags: [],
    };

    // Collect mod log
    const actions: any[] = [];
    try {
      const modLog = (reddit as any).getModerationLog({ 
        subredditName: context.subredditName, 
        limit: 100 
      });
      for await (const action of modLog) actions.push(action);
    } catch (err) {
      console.error('getModerationLog error:', err);
    }

    // Build stats
    let stats = existing.weeklyStats.find(s => s.date === today) ?? {
      date: today,
      totalRemovals: 0,
      totalBans: 0,
      totalApprovals: 0,
      ruleViolations: {},
      hourlyActivity: Array(24).fill(0),
      domainViolations: {},
    };

    const currentHour = new Date().getHours();
    const modMap = new Map<string, ModActivity>();

    for (const action of actions) {
      const actionDate = new Date(action.createdAt).toISOString().slice(0, 10);
      const actionHour = new Date(action.createdAt).getHours();

      if (actionHour === currentHour) {
        stats.hourlyActivity[actionHour] = (stats.hourlyActivity[actionHour] ?? 0) + 1;
        if (action.action === 'removelink' || action.action === 'removecomment') {
          stats.totalRemovals += 1;
          if (action.details) {
            const rv = stats.ruleViolations as Record<string, number>;
            rv[action.details] = (rv[action.details] ?? 0) + 1;
            stats.ruleViolations = rv;
          }
        }
        if ((action.action === 'removelink' || action.action === 'removecomment') && action.details) {
          const domainRegex = /(?:https?:\/\/)?(?:www\.)?([a-zA-Z0-9-]+\.[a-zA-Z]{2,})/g;
          let match;
          while ((match = domainRegex.exec(action.details)) !== null) {
            const domain = match[1]?.toLowerCase();
            if (domain && !['reddit.com', 'redd.it', 'imgur.com'].includes(domain)) {
              const dv = (stats.domainViolations ?? {}) as Record<string, number>;
              dv[domain] = (dv[domain] ?? 0) + 1;
              stats.domainViolations = dv;
            }
          }
        }
        if (action.action === 'banuser') stats.totalBans += 1;
        if (action.action === 'approvelink' || action.action === 'approvecomment') stats.totalApprovals += 1;
      }

      if (actionDate === today) {
        const name = action.moderatorName || action.moderator || 'unknown';
        const mod = modMap.get(name) ?? { 
          username: name, 
          actionsToday: 0, 
          lastActionAt: 0,
          removalsToday: 0,   
          bansToday: 0,       
          approvalsToday: 0,  
        };
        mod.actionsToday += 1;
        mod.lastActionAt = Math.max(mod.lastActionAt, action.createdAt);

        if (action.action === 'removelink' || action.action === 'removecomment')
          mod.removalsToday = (mod.removalsToday ?? 0) + 1;
        if (action.action === 'banuser')
          mod.bansToday = (mod.bansToday ?? 0) + 1;
        if (action.action === 'approvelink' || action.action === 'approvecomment')
          mod.approvalsToday = (mod.approvalsToday ?? 0) + 1;

        modMap.set(name, mod);
      }
    }

    // Queue count
    let pendingCount = 0;
    try {
      const queue = (reddit as any).getModQueue({ 
        subredditName: context.subredditName, 
        limit: 100 
      });
      for await (const _ of queue) pendingCount++;
    } catch { /* silent */ }

    // Alerts
    const alerts: AlertFlag[] = [];
    if (pendingCount > 20) alerts.push({ id: `queue-${Date.now()}`, severity: 'high', message: `⚠️ Mod queue has ${pendingCount} pending items`, createdAt: Date.now() });
    if (stats.totalBans > 5) alerts.push({ id: `bans-${Date.now()}`, severity: 'medium', message: `🚨 Ban spike: ${stats.totalBans} bans today`, createdAt: Date.now() });
    for (const mod of modMap.values()) {
      if (mod.actionsToday >= 50) alerts.push({ id: `burnout-${mod.username}`, severity: 'low', message: `💛 u/${mod.username} has ${mod.actionsToday} actions today`, createdAt: Date.now() });
    }

    const dmEnabled = await settings.get('dmAlerts') ?? true;
    if (dmEnabled) {
      await sendDmAlerts(alerts, subredditName);
    }

    const weeklyStats = [...existing.weeklyStats.filter(s => s.date !== today), stats]
      .sort((a, b) => a.date.localeCompare(b.date)).slice(-7);

    const health: SubredditHealth = {
      ...existing,
      lastUpdated: Date.now(),
      weeklyStats,
      modActivity: Array.from(modMap.values()),
      pendingQueueCount: pendingCount,
      alertFlags: alerts,
    };

    const { score: healthScore, label: healthLabel } = calcHealthScore(health);
    const crisisPrediction = calcCrisisPrediction(health);
    const keywordSpikes = health.weeklyStats?.length >= 2 ? detectKeywordSpikes(health) : [];
    const goldenHours = detectGoldenHours(health);
    const ruleInsights = health.weeklyStats?.length >= 2 ? analyzeRuleEffectiveness(health) : [];
    const modBriefing = generateModBriefing({ ...health, healthScore });
    const domainSpikes = health.weeklyStats?.length >= 2 ? detectDomainSpikes(health) : [];
    const healthWithScore: SubredditHealth = {
      ...health, healthScore, healthLabel, crisisPrediction,
      keywordSpikes, goldenHours, ruleInsights, modBriefing, domainSpikes  
    };
    await redis.set('modvision:health', JSON.stringify(healthWithScore));
    return c.json<RefreshResponse>({ type: 'refresh', health: healthWithScore });

  } catch (error) {
    console.error('Refresh error:', error);
    return c.json({ status: 'error', message: 'Failed to refresh' }, 400);
  }
});
