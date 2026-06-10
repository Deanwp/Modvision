import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context,redis } from '@devvit/web/server';
import { createPost } from '../core/post';

export const menu = new Hono();

menu.post('/post-create', async (c) => {
  try {
    const post = await createPost();
    await redis.set('modvision:subredditName', context.subredditName ?? '');

    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<UiResponse>(
      {
        showToast: 'Failed to create post',
      },
      400
    );
  }
});

menu.post('/inject-demo', async (c) => {
  // const today = new Date().toISOString().slice(0, 10); 
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() - (6 - i) * 86400000);
    return d.toISOString().slice(0, 10);
  });

  await redis.set('modvision:health', JSON.stringify({
    subredditId: '',
    subredditName: context.subredditName ?? '',
    lastUpdated: Date.now(),
    pendingQueueCount: 8,
    healthScore: 65,
    healthLabel: '🟡 Fair',
    crisisPrediction: {
      riskLevel: 'medium',
      message: '⚠️ Elevated activity — 8 items pending, trend rising',
      recommendation: 'Schedule extra mod shifts in the next 12 hours',
      predictedAt: Date.now(),
    },
    goldenHours: [
      { hour: 20, avgActivity: 18.5, isCurrentlyUnstaffed: false, recommendation: 'Typically busy period' },
      { hour: 14, avgActivity: 12.0, isCurrentlyUnstaffed: false, recommendation: 'Typically busy period' },
    ],
    ruleInsights: [
      { ruleName: 'spam', totalViolations: 16, weeklyTrend: 'rising', suggestion: 'Violations increasing — users may be unaware of this rule' },
      { ruleName: 'self-promotion', totalViolations: 6, weeklyTrend: 'stable', suggestion: 'Monitor for continued violations' },
    ],
    modBriefing: {
      generatedAt: Date.now(),
      topRules: ['spam', 'self-promotion'],
      peakHour: 20,
      currentHealthScore: 65,
      weeklyActionCount: 48,
      activeMods: 2,
      summary: `r/${context.subredditName} is currently fair (65/100). This week: 48 mod actions by 2 mods. Peak activity: 20:00–21:00. Most violated rule: "spam".`,
    },
    keywordSpikes: [
      { keyword: 'spam', count: 12, normalCount: 2, multiplier: 6, detectedAt: Date.now() },
    ],
    domainSpikes: [
      { domain: 'spamsite.com', count: 8, normalCount: 1, multiplier: 8, detectedAt: Date.now() },
    ],
    modActivity: [
      { username: 'dwata12', actionsToday: 28, lastActionAt: Date.now() - 300000, removalsToday: 18, bansToday: 4, approvalsToday: 6 },
      { username: 'helper_mod', actionsToday: 12, lastActionAt: Date.now() - 900000, removalsToday: 8, bansToday: 1, approvalsToday: 3 },
    ],
    alertFlags: [
      { id: `bans-${Date.now()}`, severity: 'medium', message: '🚨 Ban spike: 5 bans today', createdAt: Date.now() },
    ],
    weeklyStats: days.map((date, i) => ({
      date,
      totalRemovals: [3, 4, 5, 8, 10, 14, 20][i] ?? 5,
      totalBans: [0, 1, 1, 2, 3, 4, 5][i] ?? 1,
      totalApprovals: [2, 2, 3, 3, 4, 5, 6][i] ?? 3,
      ruleViolations: i >= 5 ? { 'spam': [4, 12][i - 5] ?? 4, 'self-promotion': 2 } : { 'spam': 2 },
      domainViolations: i >= 5 ? { 'spamsite.com': [1, 8][i - 5] ?? 1 } : {},
      hourlyActivity: Array(24).fill(0).map((_, h) =>
        h === 20 ? [5, 6, 7, 9, 12, 16, 18][i] ?? 5 : h === 14 ? 8 : 0
      ),
    })),
  }));

  return c.json<UiResponse>({ showToast: '✅ Demo data ready!' }, 200);
});

// menu.post('/inject-full-test', async (c) => {
//   const today = new Date().toISOString().slice(0, 10);
//   const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

//   const testHealth = {
//     subredditId: '',
//     subredditName: context.subredditName ?? '',
//     lastUpdated: Date.now(),
//     pendingQueueCount: 5,
//     modActivity: [
//       {
//         username: 'dwata12',
//         actionsToday: 24,
//         lastActionAt: Date.now() - 10000,
//         removalsToday: 15,   // ← mod action breakdown
//         bansToday: 3,
//         approvalsToday: 6,
//       },
//       {
//         username: 'test_mod',
//         actionsToday: 8,
//         lastActionAt: Date.now() - 60000,
//         removalsToday: 5,
//         bansToday: 1,
//         approvalsToday: 2,
//       }
//     ],
//     alertFlags: [],
//     domainSpikes: [
//       { 
//         domain: 'spamsite.com', 
//         count: 8, 
//         normalCount: 1, 
//         multiplier: 8, 
//         detectedAt: Date.now() 
//       }
//     ],
//     weeklyStats: [
//       {
//         date: yesterday,
//         totalRemovals: 5, totalBans: 1, totalApprovals: 2,
//         ruleViolations: { 'spam': 2 },
//         domainViolations: { 'spamsite.com': 1, 'promo.io': 1 },  // ← domain baseline
//         hourlyActivity: Array(24).fill(0).map((_,i) => i === 9 ? 5 : 0),
//       },
//       {
//         date: today,
//         totalRemovals: 20, totalBans: 3, totalApprovals: 5,
//         ruleViolations: { 'spam': 12 },
//         domainViolations: { 'spamsite.com': 8, 'promo.io': 1 },  // ← spamsite spike 8x!
//         hourlyActivity: Array(24).fill(0).map((_,i) => i === 9 ? 15 : 0),
//       },
//     ],
//   };

//   await redis.set('modvision:health', JSON.stringify(testHealth));
//   return c.json<UiResponse>({ showToast: '✅ Full test data injected!' }, 200);
// });

// menu.post('/inject-dm-test', async (c) => {
//   // Clear last DM timer dulu
//   await redis.del('modvision:lastDmAt');

//   const today = new Date().toISOString().slice(0, 10);
//   const testHealth = {
//     subredditId: '',
//     subredditName: context.subredditName ?? '',
//     lastUpdated: Date.now(),
//     pendingQueueCount: 25, // ← HIGH alert trigger
//     modActivity: [],
//     alertFlags: [],
//     weeklyStats: [{
//       date: today,
//       totalRemovals: 5, totalBans: 1, totalApprovals: 2,
//       ruleViolations: {},
//       hourlyActivity: Array(24).fill(0),
//     }],
//   };

//   await redis.set('modvision:health', JSON.stringify(testHealth));
//   return c.json<UiResponse>({ showToast: '✅ DM test data ready!' }, 200);
// });