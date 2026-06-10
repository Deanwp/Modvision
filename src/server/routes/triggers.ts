import { Hono } from 'hono';
import type { OnAppInstallRequest, TriggerResponse } from '@devvit/web/shared';
import { context, redis, reddit } from '@devvit/web/server';
import { createPost } from '../core/post';
import type { SubredditHealth, DailyStats, ModActivity, AlertFlag } from '../../shared/api';
import { 
  calcHealthScore, 
  calcCrisisPrediction,
  detectKeywordSpikes,
  detectGoldenHours,
  analyzeRuleEffectiveness,
  generateModBriefing
} from '../core/healthCalc';


export const triggers = new Hono();

triggers.post('/on-app-install', async (c) => {
  try {
    const post = await createPost();
    const input = await c.req.json<OnAppInstallRequest>();

    return c.json<TriggerResponse>(
      {
        status: 'success',
        message: `Post created in subreddit ${context.subredditName} with id ${post.id} (trigger: ${input.type})`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<TriggerResponse>(
      {
        status: 'error',
        message: 'Failed to create post',
      },
      400
    );
  }
});

triggers.post('/scheduler/collect-stats', async (c) => {
  try {
    const subredditName = context.subredditName ?? '';
    if (!subredditName) {
      return c.json<TriggerResponse>({ status: 'error', message: 'No subreddit' }, 400);
    }

    const today = new Date().toISOString().slice(0, 10);
    const raw = await redis.get('modvision:health');
    const existing: SubredditHealth = raw ? JSON.parse(raw) : {
      subredditId: context.subredditId ?? '',
      subredditName,
      lastUpdated: Date.now(),
      weeklyStats: [],
      modActivity: [],
      pendingQueueCount: 0,
      alertFlags: [],
    };

    let stats: DailyStats = existing.weeklyStats.find(s => s.date === today) ?? {
      date: today,
      totalRemovals: 0,
      totalBans: 0,
      totalApprovals: 0,
      ruleViolations: {},
      hourlyActivity: Array(24).fill(0),
    };

    // Collect mod log
    const actions: any[] = [];
    try {
      const modLog = (reddit as any).getModerationLog({ subredditName, limit: 100 });
      for await (const action of modLog) actions.push(action);
    } catch (err) {
      console.error('[ModVision] Scheduler getModerationLog error:', err);
    }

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
          }
        }
        if (action.action === 'banuser') stats.totalBans += 1;
        if (action.action === 'approvelink' || action.action === 'approvecomment') stats.totalApprovals += 1;
      }

      if (actionDate === today) {
        const name = action.moderatorName || action.moderator || 'unknown';
        const mod = modMap.get(name) ?? { username: name, actionsToday: 0, lastActionAt: 0 };
        mod.actionsToday += 1;
        mod.lastActionAt = Math.max(mod.lastActionAt, action.createdAt);
        modMap.set(name, mod);
      }
    }

    // Queue count
    let pendingCount = 0;
    try {
      const queue = (reddit as any).getModQueue({ subredditName, limit: 100 });
      for await (const _ of queue) pendingCount++;
    } catch { /* silent */ }

    // Alerts
    const alerts: AlertFlag[] = [];
    if (pendingCount > 20) alerts.push({ id: `queue-${Date.now()}`, severity: 'high', message: `⚠️ Mod queue has ${pendingCount} pending items`, createdAt: Date.now() });
    if (stats.totalBans > 5) alerts.push({ id: `bans-${Date.now()}`, severity: 'medium', message: `🚨 Ban spike: ${stats.totalBans} bans today`, createdAt: Date.now() });
    for (const mod of modMap.values()) {
      if (mod.actionsToday >= 50) alerts.push({ id: `burnout-${mod.username}`, severity: 'low', message: `💛 u/${mod.username} has ${mod.actionsToday} actions today`, createdAt: Date.now() });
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
    const crisisPrediction = health.weeklyStats?.length
      ? calcCrisisPrediction(health) : undefined;
    const keywordSpikes = health.weeklyStats?.length >= 2
      ? detectKeywordSpikes(health) : [];
    const goldenHours = detectGoldenHours(health);
    const ruleInsights = health.weeklyStats?.length >= 2
      ? analyzeRuleEffectiveness(health) : [];
    const modBriefing = generateModBriefing({ ...health, healthScore });

    const healthWithScore: SubredditHealth = {
      ...health, healthScore, healthLabel, crisisPrediction,
      keywordSpikes, goldenHours, ruleInsights, modBriefing
    };

    // DM alerts for high severity
    const highAlerts = alerts.filter(a => a.severity === 'high');
    if (highAlerts.length) {
      const lastDmRaw = await redis.get('modvision:lastDmAt');
      const lastDm = lastDmRaw ? parseInt(lastDmRaw) : 0;
      if (Date.now() - lastDm >= 2 * 60 * 60 * 1000) {
        try {
          const mods = await (reddit as any).getModerators({ subredditName });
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
          for (const mod of mods.slice(0, 5)) {
            try {
              await (reddit as any).sendPrivateMessage({ to: mod.username, subject, text: body });
            } catch { /* silent */ }
          }
          await redis.set('modvision:lastDmAt', Date.now().toString());
        } catch (err) {
          console.error('[ModVision] DM alert error:', err);
        }
      }
    }
    await redis.set('modvision:health', JSON.stringify(healthWithScore));

    return c.json<TriggerResponse>({
      status: 'success',
      message: `Stats collected for r/${subredditName}`,
    }, 200);

  } catch (err) {
    console.error('[ModVision] Scheduler error:', err);
    return c.json<TriggerResponse>({ status: 'error', message: 'Collection failed' }, 400);
  }
});