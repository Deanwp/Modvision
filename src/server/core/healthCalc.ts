import type { SubredditHealth, CrisisPrediction, KeywordSpike, GoldenHour, RuleInsight, ModBriefing , DomainSpike} from '../../shared/api';


export function calcHealthScore(h: SubredditHealth): { score: number; label: string } {
  let score = 100;
  const queue = h.pendingQueueCount ?? 0;
  if (queue > 50) score -= 30;
  else if (queue > 20) score -= 25;
  else if (queue > 10) score -= 15;
  else if (queue > 5) score -= 5;

  const todayStats = h.weeklyStats[h.weeklyStats.length - 1];
  if (todayStats) {
    const total = todayStats.totalRemovals + todayStats.totalApprovals;
    if (total > 0) {
      const rate = todayStats.totalRemovals / total;
      if (rate > 0.8) score -= 25;
      else if (rate > 0.6) score -= 20;
      else if (rate > 0.4) score -= 15;
      else if (rate > 0.2) score -= 5;
    }
  }

  const totalBans = h.weeklyStats.reduce((s, d) => s + d.totalBans, 0);
  if (totalBans > 10) score -= 20;
  else if (totalBans > 5) score -= 10;
  else if (totalBans > 2) score -= 5;

  if (h.modActivity.length === 0) score -= 15;

  if (h.weeklyStats.length >= 3) {
    const vals = h.weeklyStats.map(d => d.totalRemovals + d.totalBans);
    const recent = vals.slice(-3).reduce((a, b) => a + b, 0);
    const prev = vals.slice(0, -3).reduce((a, b) => a + b, 0);
    if (recent > prev * 1.2) score -= 10;
    else if (recent > prev * 1.05) score -= 3;
  }

  score = Math.max(0, Math.min(100, score));
  const label = score >= 80 ? '🟢 Healthy'
    : score >= 60 ? '🟡 Fair'
    : score >= 40 ? '🟠 Stressed'
    : '🔴 Critical';

  return { score, label };
}

export function calcCrisisPrediction(h: SubredditHealth): CrisisPrediction {
  const queue = h.pendingQueueCount ?? 0;
  const weekly = h.weeklyStats ?? [];
  const activeMods = (h.modActivity ?? []).filter(m => m.actionsToday > 0).length;

  const vals = weekly.map(d => d.totalRemovals + d.totalBans);
  const recent3 = vals.slice(-3).reduce((a, b) => a + b, 0) / Math.max(vals.slice(-3).length, 1);
  const prev = vals.slice(0, -3).reduce((a, b) => a + b, 0) / Math.max(vals.slice(0, -3).length, 1);
  const growthRate = prev > 0 ? (recent3 - prev) / prev : 0;

  const todayStats = weekly[weekly.length - 1];
  const currentHour = new Date().getHours();
  const recentHourly = todayStats?.hourlyActivity?.slice(Math.max(0, currentHour - 3), currentHour) ?? [];
  const avgHourly = recentHourly.length > 0
    ? recentHourly.reduce((a, b) => a + b, 0) / recentHourly.length : 1;

  let riskLevel: CrisisPrediction['riskLevel'] = 'none';
  let message = '';
  let recommendation = '';

  if (queue > 50 || growthRate > 0.5) {
    riskLevel = 'high';
    const hoursEst = Math.min(Math.round((100 - queue) / Math.max(avgHourly, 1)), 24);
    message = `🚨 High crisis risk — queue at ${queue}, violations up ${Math.round(growthRate * 100)}% vs last week`;
    recommendation = `Add mod coverage now. Queue may overflow in ~${hoursEst}h`;
  } else if (queue > 20 || growthRate > 0.2) {
    riskLevel = 'medium';
    message = `⚠️ Elevated activity — ${queue} items pending, trend rising`;
    recommendation = `Schedule extra mod shifts in the next 12 hours`;
  } else if (queue > 10 || activeMods === 0) {
    riskLevel = 'low';
    message = activeMods === 0 ? `💡 No active mods detected today` : `💡 Slight uptick — ${queue} items in queue`;
    recommendation = activeMods === 0 ? `Assign at least one mod to check the queue` : `Monitor queue — no immediate action needed`;
  } else {
    riskLevel = 'none';
    message = `✅ No crisis predicted in the next 24 hours`;
    recommendation = `Community is within normal parameters`;
  }

  return { riskLevel, message, recommendation, predictedAt: Date.now() };
}

export function detectKeywordSpikes(h: SubredditHealth): KeywordSpike[] {
  const spikes: KeywordSpike[] = [];
  if (h.weeklyStats.length < 2) return spikes;

  const today = h.weeklyStats[h.weeklyStats.length - 1];
  const prevDays = h.weeklyStats.slice(0, -1);

  // Average per keyword from previous days
  const avgMap: Record<string, number> = {};
  for (const day of prevDays) {
    for (const [kw, count] of Object.entries(day.ruleViolations ?? {})) {
      avgMap[kw] = (avgMap[kw] ?? 0) + count;
    }
  }
  for (const kw of Object.keys(avgMap)) {
    avgMap[kw] = (avgMap[kw] ?? 0) / prevDays.length;
  }

  // Detect spikes in today's keywords
  for (const [kw, count] of Object.entries(today?.ruleViolations ?? {})) {
    const avg = avgMap[kw] ?? 0;
    const multiplier = avg > 0 ? count / avg : count >= 3 ? count : 0;
    if (multiplier >= 3 || (avg === 0 && count >= 3)) {
      spikes.push({
        keyword: kw,
        count,
        normalCount: Math.round(avg * 10) / 10,
        multiplier: Math.round(multiplier * 10) / 10,
        detectedAt: Date.now(),
      });
    }
  }

  return spikes.sort((a, b) => b.multiplier - a.multiplier).slice(0, 5);
}

export function detectGoldenHours(h: SubredditHealth): GoldenHour[] {
  if (!h.weeklyStats.length) return [];

  const hourTotals = Array(24).fill(0) as number[];
  for (const day of h.weeklyStats)
    (day.hourlyActivity ?? []).forEach((c: number, hr: number) => {
      hourTotals[hr] = (hourTotals[hr] ?? 0) + c;
    });

  const avgTotals = hourTotals.map(t => t / Math.max(h.weeklyStats.length, 1));
  const maxAvg = Math.max(...avgTotals, 1);
  const threshold = maxAvg * 0.6;

  const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
  const activeMods = h.modActivity.filter(m => m.lastActionAt > twoHoursAgo).length;
  const currentHour = new Date().getHours();

  const result: GoldenHour[] = [];
  for (let hour = 0; hour < 24; hour++) {
    const avg = avgTotals[hour] ?? 0;
    if (avg < threshold || avg === 0) continue;
    const isUpcoming = hour >= currentHour && hour <= currentHour + 3;
    const isCurrentlyUnstaffed = isUpcoming && activeMods === 0;
    result.push({
      hour,
      avgActivity: Math.round(avg * 10) / 10,
      isCurrentlyUnstaffed,
      recommendation: isCurrentlyUnstaffed
        ? `No mods active — consider coverage for ${hour}:00–${hour + 1}:00`
        : `Typically busy period`,
    });
  }

  return result.sort((a, b) => b.avgActivity - a.avgActivity).slice(0, 3);
}

export function analyzeRuleEffectiveness(h: SubredditHealth): RuleInsight[] {
  if (h.weeklyStats.length < 2) return [];

  const ruleMap: Record<string, number[]> = {};
  for (const day of h.weeklyStats) {
    for (const [rule, count] of Object.entries(day.ruleViolations ?? {})) {
      if (!ruleMap[rule]) ruleMap[rule] = [];
      ruleMap[rule].push(count);
    }
  }

  const insights: RuleInsight[] = [];
  for (const [rule, counts] of Object.entries(ruleMap)) {
    const total = counts.reduce((a, b) => a + b, 0);
    if (total < 3) continue;

    const mid = Math.floor(counts.length / 2);
    const recent = counts.slice(mid).reduce((a, b) => a + b, 0);
    const earlier = counts.slice(0, mid).reduce((a, b) => a + b, 0);
    const weeklyTrend: RuleInsight['weeklyTrend'] =
      recent > earlier * 1.1 ? 'rising' :
      recent < earlier * 0.9 ? 'dropping' : 'stable';

    const suggestion = total >= 20
      ? `High violations — consider reviewing rule wording for clarity`
      : weeklyTrend === 'rising'
      ? `Violations increasing — users may be unaware of this rule`
      : `Monitor for continued violations`;

    insights.push({ ruleName: rule, totalViolations: total, weeklyTrend, suggestion });
  }

  return insights.sort((a, b) => b.totalViolations - a.totalViolations).slice(0, 3);
}

export function generateModBriefing(h: SubredditHealth): ModBriefing {
  const ruleMap: Record<string, number> = {};
  for (const day of h.weeklyStats)
    for (const [rule, count] of Object.entries(day.ruleViolations ?? {}))
      ruleMap[rule] = (ruleMap[rule] ?? 0) + count;
  const topRules = Object.entries(ruleMap).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([r]) => r);

  const hourTotals = Array(24).fill(0) as number[];
  for (const day of h.weeklyStats)
    (day.hourlyActivity ?? []).forEach((c: number, hr: number) => { hourTotals[hr] = (hourTotals[hr] ?? 0) + c; });
  const peakHour = hourTotals.indexOf(Math.max(...hourTotals));

  const weeklyActionCount = h.weeklyStats.reduce((s, d) => s + d.totalRemovals + d.totalBans + d.totalApprovals, 0);
  const activeMods = h.modActivity.length;
  const score = h.healthScore ?? 0;
  const healthStatus = score >= 80 ? 'healthy' : score >= 60 ? 'fair' : score >= 40 ? 'stressed' : 'critical';

  const summary = `r/${h.subredditName} is currently ${healthStatus} (${score}/100). ` +
    `This week: ${weeklyActionCount} mod actions by ${activeMods} mod${activeMods !== 1 ? 's' : ''}. ` +
    `Peak activity: ${peakHour}:00–${peakHour + 1}:00. ` +
    (topRules.length > 0 ? `Most violated rule: "${topRules[0]}".` : 'No violations recorded yet.');

  return { generatedAt: Date.now(), topRules, peakHour, currentHealthScore: score, weeklyActionCount, activeMods, summary };
}

export function detectDomainSpikes(h: SubredditHealth): DomainSpike[] {
  const spikes: DomainSpike[] = [];
  if (h.weeklyStats.length < 2) return spikes;

  const today = h.weeklyStats[h.weeklyStats.length - 1];
  const prevDays = h.weeklyStats.slice(0, -1);

  const avgMap: Record<string, number> = {};
  for (const day of prevDays) {
    for (const [domain, count] of Object.entries(day.domainViolations ?? {})) {
      avgMap[domain] = (avgMap[domain] ?? 0) + count;
    }
  }
  for (const domain of Object.keys(avgMap)) {
    avgMap[domain] = (avgMap[domain] ?? 0) / prevDays.length;
  }

  for (const [domain, count] of Object.entries(today?.domainViolations ?? {})) {
    const avg = avgMap[domain] ?? 0;
    const multiplier = avg > 0 ? count / avg : count >= 3 ? count : 0;
    if (multiplier >= 3 || (avg === 0 && count >= 3)) {
      spikes.push({
        domain,
        count,
        normalCount: Math.round(avg * 10) / 10,
        multiplier: Math.round(multiplier * 10) / 10,
        detectedAt: Date.now(),
      });
    }
  }

  return spikes.sort((a, b) => b.multiplier - a.multiplier).slice(0, 5);
}