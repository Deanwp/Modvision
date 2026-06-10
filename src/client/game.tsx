import './index.css';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useHealth } from './hooks/useHealth';
import type { SubredditHealth } from '../shared/api';

type Tab = 'health' | 'workload' | 'alerts';

const App = () => {
  const { health, loading, refreshing, refresh } = useHealth();
  const [tab, setTab] = useState<Tab>('health');
  const [exportMsg, setExportMsg] = useState('');

  const alertCount = health?.alertFlags?.length ?? 0;
  const lastUpdated = health?.lastUpdated
    ? new Date(health.lastUpdated).toLocaleTimeString()
    : 'Never';
  
  const handleExport = async () => {
    if (!health) return;
    const csv = exportCSV(health);
    try {
      await navigator.clipboard.writeText(csv);
      setExportMsg('✅ Copied!');
    } catch {
      // Fallback: try download
      try {
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `modvision-${health.subredditName}-${new Date().toISOString().slice(0,10)}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        setExportMsg('✅ Downloaded!');
      } catch {
        setExportMsg('❌ Failed');
      }
    }
    setTimeout(() => setExportMsg(''), 2000);
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-[#0f1116] gap-3">
        <span className="text-4xl">📊</span>
        <h1 className="text-[#ff4500] text-xl font-bold">ModVision</h1>
        <p className="text-[#818384] text-sm">Loading community data...</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen bg-[#0f1116] text-[#d7dadc] overflow-hidden">

      {/* Header */}
      <div className="flex justify-between items-center px-4 py-3 border-b border-[#272729]">
        <span className="text-[#ff4500] text-lg font-bold">📊 ModVision</span>
        <div className="flex flex-col items-end gap-1">
          {alertCount > 0
            ? <span className="text-[#ff4500] text-xs font-bold">⚠️ {alertCount} alert{alertCount > 1 ? 's' : ''}</span>
            : <span className="text-[#46d160] text-xs">✅ All clear</span>
          }
          <span className="text-[#545452] text-xs">Updated {lastUpdated}</span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 px-4 py-2 border-b border-[#272729]">
        {(['health', 'workload', 'alerts'] as Tab[]).map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-3 py-1 rounded-full text-xs border transition-colors ${
              tab === t
                ? 'bg-[#ff4500] border-[#ff4500] text-white'
                : 'bg-transparent border-[#343536] text-[#818384]'
            }`}
          >
            {t === 'health' && '📈 Health'}
            {t === 'workload' && '👥 Workload'}
            {t === 'alerts' && `🚨 Alerts${alertCount > 0 ? ` (${alertCount})` : ''}`}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-3">
        {tab === 'health' && <HealthTab health={health} />}
        {tab === 'workload' && <WorkloadTab health={health} />}
        {tab === 'alerts' && <AlertsTab health={health} />}
      </div>

      {/* Refresh */}
      <div className="p-3 border-t border-[#272729] flex gap-2">
        <button
          onClick={refresh}
          disabled={refreshing}
          className="flex-1 py-2 bg-[#272729] text-[#d7dadc] rounded-lg text-sm hover:bg-[#343536] transition-colors disabled:opacity-50"
        >
          {refreshing ? '⏳ Refreshing...' : '🔄 Refresh Now'}
        </button>
        {health && (
          <button
            onClick={handleExport}
            className="px-3 py-2 bg-[#272729] text-[#818384] rounded-lg text-xs hover:bg-[#343536] transition-colors"
          >
            {exportMsg || '📥 CSV'}
          </button>
        )}
      </div>
    </div>
  );
};

function CrisisPredictionCard({ health }: { health: SubredditHealth }) {
  const pred = health.crisisPrediction;
  if (!pred) return null;

  const config = {
    none:   { bg: 'bg-[#0d1f14]', border: 'border-[#46d160]' },
    low:    { bg: 'bg-[#1a1a2d]', border: 'border-[#5b8dd9]' },
    medium: { bg: 'bg-[#2d2010]', border: 'border-[#ff9800]' },
    high:   { bg: 'bg-[#2d1a1a]', border: 'border-[#ff585b]' },
  }[pred.riskLevel];

  return (
    <div className={`${config.bg} border-l-4 ${config.border} p-2 rounded-r-lg`}>
      <p className="text-[#818384] text-[10px] font-bold tracking-wide mb-1">CRISIS PREDICTION</p>
      <p className="text-xs text-[#d7dadc]">{pred.message}</p>
      <p className="text-[10px] text-[#a8b3c0] mt-1">{pred.recommendation}</p>
    </div>
  );
}

function HealthTab({ health }: { health: SubredditHealth | null }) {
  if (!health?.weeklyStats?.length) {
    return (
      <div className="flex flex-col items-center justify-center h-40 gap-2">
        <span className="text-3xl">📭</span>
        <p className="text-[#818384]">No data yet</p>
        <p className="text-[#545452] text-sm">Tap Refresh Now to load first snapshot</p>
      </div>
    );
  }

  const weekly = health.weeklyStats;
  const totalRemovals = weekly.reduce((s, d) => s + d.totalRemovals, 0);
  const totalBans = weekly.reduce((s, d) => s + d.totalBans, 0);
  const totalApprovals = weekly.reduce((s, d) => s + d.totalApprovals, 0);

  const ruleMap: Record<string, number> = {};
  for (const day of weekly)
    for (const [rule, count] of Object.entries(day.ruleViolations ?? {}))
      ruleMap[rule] = (ruleMap[rule] ?? 0) + count;
  const topRules = Object.entries(ruleMap).sort((a, b) => b[1] - a[1]).slice(0, 2);

  const hourTotals = Array(24).fill(0);
  for (const day of weekly)
    (day.hourlyActivity ?? []).forEach((c: number, h: number) => { hourTotals[h] += c; });
  const peakHour = hourTotals.indexOf(Math.max(...hourTotals));
  const hasActivity = hourTotals.some(h => h > 0);

  const Divider = () => <div className="border-t border-[#272729] my-1" />;

  return (
    <div className="flex flex-col gap-2">

      {/* Section 1: Overview */}
      <DailySummaryCard health={health} />
      <HealthScoreCard health={health} />
      <CrisisPredictionCard health={health} />

      <Divider />

      {/* Section 2: Activity */}
      <div className="grid grid-cols-3 gap-1.5">
        {[
          { emoji: '🗑️', value: totalRemovals, label: 'Removals', color: 'text-[#ff585b]' },
          { emoji: '🔨', value: totalBans, label: 'Bans', color: 'text-[#ff4500]' },
          { emoji: '✅', value: totalApprovals, label: 'Approved', color: 'text-[#46d160]' },
        ].map(({ emoji, value, label, color }) => (
          <div key={label} className="bg-[#1a1a1b] rounded-lg p-1.5 flex flex-col items-center gap-0.5">
            <span className="text-base">{emoji}</span>
            <span className={`text-xl font-bold ${color}`}>{value}</span>
            <span className="text-[#818384] text-[10px]">{label}</span>
          </div>
        ))}
      </div>
      <TrendChart weekly={weekly} />

      <Divider />

      {/* Section 3: Intelligence */}
      <GoldenHoursCard health={health} />
      <div className="flex flex-col gap-1">
        <p className="text-[#818384] text-[10px] font-bold tracking-wide">TOP VIOLATED RULES</p>
        {topRules.length === 0
          ? <p className="text-[#818384] text-xs">No violations this week</p>
          : topRules.map(([rule, count], i) => (
            <div key={rule} className="flex items-center gap-2">
              <span className="text-[#ff4500] text-xs">{i + 1}.</span>
              <span className="flex-1 text-xs truncate">{rule}</span>
              <span className="text-[#ff585b] text-xs font-bold">{count}x</span>
            </div>
          ))
        }
      </div>
      {health && <RuleInsightsCard health={health} />}

      <Divider />

      {/* Section 4: Quick stats */}
      <div className="flex justify-between">
        <span className="text-[#818384] text-xs">
          ⏰ Peak: <span className={`font-bold ${hasActivity ? 'text-[#ff4500]' : 'text-[#818384]'}`}>
            {hasActivity ? `${peakHour}:00–${peakHour + 1}:00` : 'No data'}
          </span>
        </span>
        <span className="text-[#818384] text-xs">
          📋 Queue: <span className={`font-bold ${(health.pendingQueueCount ?? 0) > 20 ? 'text-[#ff585b]' : 'text-[#46d160]'}`}>
            {health.pendingQueueCount ?? 0}
          </span>
        </span>
      </div>

    </div>
  );
}

function DailySummaryCard({ health }: { health: SubredditHealth }) {
  const today = health.weeklyStats?.[health.weeklyStats.length - 1];
  const vals = health.weeklyStats?.map(d => d.totalRemovals + d.totalBans) ?? [];
  const recent = vals.slice(-3).reduce((a, b) => a + b, 0);
  const prev = vals.slice(0, -3).reduce((a, b) => a + b, 0);
  const trend = recent > prev ? '↑ Rising' : recent < prev ? '↓ Dropping' : '→ Stable';
  const risk = health.crisisPrediction?.riskLevel ?? 'none';
  const riskText = { none: '✅ No crisis risk', low: '💡 Low risk', medium: '⚠️ Medium risk', high: '🚨 High risk' }[risk];
  const actioned = (health.weeklyStats ?? []).reduce((s, d) => s + d.totalRemovals + d.totalBans + d.totalApprovals, 0);
  const pending = health.pendingQueueCount ?? 0;
  const ratio = (actioned + pending) > 0 ? Math.round((actioned / (actioned + pending)) * 100) : 100;
  const ratioColor = ratio >= 90 ? '#46d160' : ratio >= 75 ? '#ffd635' : ratio >= 50 ? '#ff9800' : '#ff585b';

  return (
    <div className="bg-[#1a1a1b] rounded-lg px-3 py-2">
      <p className="text-[#818384] text-[10px] font-bold tracking-wide mb-1">TODAY AT A GLANCE</p>
      <p className="text-xs text-[#d7dadc]">{today?.totalRemovals ?? 0} removals · {today?.totalBans ?? 0} bans · {trend}</p>
      <p className="text-xs text-[#a8b3c0] mt-0.5">{riskText}</p>
      <div className="flex items-center gap-2 mt-1.5">
        <div className="flex-1 h-1 bg-[#272729] rounded-full overflow-hidden">
          <div className="h-full rounded-full" style={{ width: `${ratio}%`, background: ratioColor }} />
        </div>
        <span className="text-[10px] font-bold shrink-0" style={{ color: ratioColor }}>{ratio}% response</span>
      </div>
    </div>
  );
}

function HealthScoreCard({ health }: { health: SubredditHealth }) {
  const score = health.healthScore ?? 0;
  const label = health.healthLabel ?? '⚪ Unknown';
  const color = score >= 80 ? '#46d160' : score >= 60 ? '#ffd635' : score >= 40 ? '#ff9800' : '#ff585b';
  const r = 26; const circ = 2 * Math.PI * r;
  const offset = circ - (score / 100) * circ;
  return (
    <div className="bg-[#1a1a1b] rounded-lg px-3 py-1.5 flex items-center gap-3">
      <div className="relative w-14 h-14 shrink-0">
        <svg viewBox="0 0 64 64" className="w-full h-full -rotate-90">
          <circle cx="32" cy="32" r={r} fill="none" stroke="#272729" strokeWidth="6" />
          <circle cx="32" cy="32" r={r} fill="none" stroke={color} strokeWidth="6"
            strokeDasharray={circ} strokeDashoffset={offset} strokeLinecap="round" />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-base font-bold" style={{ color }}>{score}</span>
          <span className="text-[#818384] text-[8px]">/100</span>
        </div>
      </div>
      <div>
        <p className="text-[#818384] text-[10px] font-bold tracking-wide">HEALTH SCORE</p>
        <p className="text-base font-bold text-[#d7dadc]">{label}</p>
        <p className="text-[#545452] text-xs">r/{health.subredditName}</p>
      </div>
    </div>
  );
}

function RuleInsightsCard({ health }: { health: SubredditHealth }) {
  const insights = health.ruleInsights ?? [];
  if (!insights.length) return null;

  const trendIcon = { rising: '↑', stable: '→', dropping: '↓' };
  const trendColor = { rising: 'text-[#ff585b]', stable: 'text-[#818384]', dropping: 'text-[#46d160]' };

  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[#818384] text-[10px] font-bold tracking-wide">📋 RULE EFFECTIVENESS</p>
      {insights.map(insight => (
        <div key={insight.ruleName} className="bg-[#1a1a1b] rounded-lg px-3 py-2">
          <div className="flex justify-between items-center">
            <span className="text-xs font-bold text-[#d7dadc] truncate flex-1">{insight.ruleName}</span>
            <span className={`text-xs font-bold ml-2 shrink-0 ${trendColor[insight.weeklyTrend]}`}>
              {trendIcon[insight.weeklyTrend]} {insight.totalViolations}x
            </span>
          </div>
          <p className="text-[#818384] text-[10px] mt-0.5">{insight.suggestion}</p>
        </div>
      ))}
    </div>
  );
}

function GoldenHoursCard({ health }: { health: SubredditHealth }) {
  const hours = health.goldenHours ?? [];
  if (!hours.length) return null;
  const unstaffed = hours.find(h => h.isCurrentlyUnstaffed);

  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[#818384] text-[10px] font-bold tracking-wide">⏰ GOLDEN HOURS</p>
      {hours.map(h => (
        <div key={h.hour} className={`flex items-center justify-between px-3 py-2 rounded-lg ${h.isCurrentlyUnstaffed ? 'bg-[#2d1a1a] border border-[#ff585b]/20' : 'bg-[#1a1a1b]'}`}>
          <div className="flex items-center gap-2">
            <span className={`text-sm font-bold ${h.isCurrentlyUnstaffed ? 'text-[#ff585b]' : 'text-[#d7dadc]'}`}>
              {h.hour}:00–{h.hour + 1}:00
            </span>
            {h.isCurrentlyUnstaffed && <span className="text-[#ff585b] text-[10px]">⚠️ Unstaffed</span>}
          </div>
          <span className="text-[#818384] text-xs">{h.avgActivity} avg/hr</span>
        </div>
      ))}
      {unstaffed && <p className="text-[#ff9800] text-xs">{unstaffed.recommendation}</p>}
    </div>
  );
}

function ModBriefingCard({ health }: { health: SubredditHealth }) {
  const briefing = health.modBriefing;
  if (!briefing) return null;

  return (
    <div className="bg-[#1a1a2d] border-l-4 border-[#5b8dd9] p-3 rounded-r-lg">
      <p className="text-[#818384] text-[10px] font-bold tracking-wide mb-1">📖 NEW MOD BRIEFING</p>
      <p className="text-xs text-[#d7dadc] leading-relaxed">{briefing.summary}</p>
      {briefing.topRules.length > 0 && (
        <p className="text-[#818384] text-[10px] mt-1.5">
          Top rules to know: {briefing.topRules.map(r => `"${r}"`).join(', ')}
        </p>
      )}
    </div>
  );
}

function WorkloadTab({ health }: { health: SubredditHealth | null }) {
  const mods = [...(health?.modActivity ?? [])].sort((a, b) => b.actionsToday - a.actionsToday);
  const totalActions = mods.reduce((s, m) => s + m.actionsToday, 0);

  if (!mods.length) {
    return (
      <div className="flex flex-col items-center justify-center h-40 gap-2">
        <span className="text-3xl">👥</span>
        <p className="text-[#818384]">No mod activity today yet</p>
        <p className="text-[#545452] text-sm">Tap Refresh Now to load activity</p>
      </div>
    );
  }

  const medals = ['🥇', '🥈', '🥉'];
  const topMod = mods[0];
  if (!topMod) return null;

  return (
    <div className="flex flex-col gap-3">
      {health && <ModBriefingCard health={health} />}
      {/* Mod of the Day */}
      <div className="bg-[#1a1a1b] rounded-lg p-3 flex items-center gap-3 border border-[#ffd635]/20">
        <span className="text-3xl">🥇</span>
        <div className="flex-1 min-w-0">
          <p className="text-[#818384] text-[10px] font-bold tracking-wide">MOD OF THE DAY</p>
          <p className="text-base font-bold text-[#ffd635] truncate">u/{topMod.username}</p>
          <p className="text-[#818384] text-xs">
            {topMod.actionsToday} actions · {Math.round((topMod.actionsToday / Math.max(totalActions, 1)) * 100)}% of all activity
          </p>
        </div>
        {topMod.actionsToday >= 50 && <span className="text-xl">🔥</span>}
      </div>

      {/* Leaderboard */}
      <p className="text-[#818384] text-[10px] font-bold tracking-wide">TODAY'S LEADERBOARD</p>
      {mods.map((mod, i) => {
        const pct = Math.round((mod.actionsToday / Math.max(totalActions, 1)) * 100);
        const isOverloaded = mod.actionsToday >= 50;
        const barColor = isOverloaded
          ? 'bg-[#ff4500]'
          : i === 0 ? 'bg-[#ffd635]'
          : i === 1 ? 'bg-[#9ca3af]'
          : i === 2 ? 'bg-[#cd7f32]'
          : 'bg-[#ff585b]';

        return (
          <div key={mod.username} className="flex flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <span className="text-sm w-5 text-center shrink-0">
                {medals[i] ?? <span className="text-[#545452]">{i + 1}</span>}
              </span>
              <div className="flex-1 min-w-0">
                <div className="flex justify-between items-center">
                  <span className={`text-sm font-bold truncate ${isOverloaded ? 'text-[#ff4500]' : 'text-[#d7dadc]'}`}>
                    u/{mod.username} {isOverloaded && '🔥'}
                  </span>
                  <span className="text-[#818384] text-xs ml-2 shrink-0">{mod.actionsToday} ({pct}%)</span>
                </div>
                <div className="h-1.5 bg-[#272729] rounded-full overflow-hidden mt-0.5">
                  <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            </div>
            <span className="text-[#545452] text-[10px] ml-7">
              Last active: {mod.lastActionAt ? new Date(mod.lastActionAt).toLocaleTimeString() : 'N/A'}
            </span>
            {((mod.removalsToday ?? 0) > 0 || (mod.bansToday ?? 0) > 0 || (mod.approvalsToday ?? 0) > 0) && (
              <div className="flex gap-3 ml-7">
                {(mod.removalsToday ?? 0) > 0 && (
                  <span className="text-[#ff585b] text-[10px]">🗑️ {mod.removalsToday} removed</span>
                )}
                {(mod.bansToday ?? 0) > 0 && (
                  <span className="text-[#ff4500] text-[10px]">🔨 {mod.bansToday} banned</span>
                )}
                {(mod.approvalsToday ?? 0) > 0 && (
                  <span className="text-[#46d160] text-[10px]">✅ {mod.approvalsToday} approved</span>
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* Summary footer */}
      <div className="bg-[#1a1a1b] rounded-lg px-3 py-2 flex justify-between items-center">
        <span className="text-[#818384] text-xs">Total today</span>
        <span className="text-[#d7dadc] text-xs font-bold">
          {totalActions} actions · {mods.length} mod{mods.length > 1 ? 's' : ''}
        </span>
      </div>
    </div>
  );
}

function TrendChart({ weekly }: { weekly: import('../shared/api').DailyStats[] }) {
  if (weekly.length < 2) return (
    <div className="flex flex-col gap-1">
      <p className="text-[#818384] text-[10px] font-bold tracking-wide">7-DAY TREND</p>
      <p className="text-[#545452] text-xs">Need more data — check back tomorrow</p>
    </div>
  );

  const days = weekly.slice(-7);
  const values = days.map(d => d.totalRemovals + d.totalBans);
  const maxVal = Math.max(...values, 1);
  const recent = values.slice(-3).reduce((a, b) => a + b, 0);
  const previous = values.slice(0, -3).reduce((a, b) => a + b, 0);
  const trend = recent > previous ? '📈 Rising' : recent < previous ? '📉 Dropping' : '➡️ Stable';
  const trendColor = recent > previous ? 'text-[#ff585b]' : recent < previous ? 'text-[#46d160]' : 'text-[#818384]';

  return (
    <div className="flex flex-col gap-2">
      <div className="flex justify-between items-center">
        <p className="text-[#818384] text-[10px] font-bold tracking-wide">7-DAY TREND</p>
        <span className={`text-[10px] font-bold ${trendColor}`}>{trend}</span>
      </div>
      <div className="flex items-end gap-1 h-12 bg-[#1a1a1b] rounded-lg px-2 py-1.5">
        {days.map((day, i) => {
          const height = Math.max(((values[i] ?? 0) / maxVal) * 100, 4);
          const isLatest = i === days.length - 1;
          const dayLabel = new Date(day.date).toLocaleDateString('en', { weekday: 'short' });
          return (
            <div key={day.date} className="flex flex-col items-center gap-0.5 flex-1">
              <div className="w-full flex items-end" style={{ height: '32px' }}>
                <div className={`w-full rounded-sm ${isLatest ? 'bg-[#ff4500]' : 'bg-[#545452]'}`}
                  style={{ height: `${height}%` }} />
              </div>
              <span className="text-[#545452] text-[8px]">{dayLabel}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function KeywordSpikesCard({ health }: { health: SubredditHealth | null }) {
  const spikes = health?.keywordSpikes ?? [];
  if (!spikes.length) return null;

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[#818384] text-xs font-bold tracking-wide">🔍 KEYWORD SPIKES</p>
      {spikes.map(spike => (
        <div key={spike.keyword} className="bg-[#2d1a2d] border-l-4 border-[#ff585b] p-2.5 rounded-r-lg">
          <div className="flex justify-between items-center">
            <span className="text-sm font-bold text-[#d7dadc]">"{spike.keyword}"</span>
            <span className="text-[#ff585b] text-xs font-bold">{spike.multiplier}x normal</span>
          </div>
          <p className="text-[#818384] text-xs mt-0.5">
            {spike.count} reports today · avg {spike.normalCount}/day
          </p>
        </div>
      ))}
    </div>
  );
}

function DomainSpikesCard({ health }: { health: SubredditHealth | null }) {
  const spikes = health?.domainSpikes ?? [];
  if (!spikes.length) return null;

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[#818384] text-xs font-bold tracking-wide">🌐 DOMAIN SPIKES</p>
      {spikes.map(spike => (
        <div key={spike.domain} className="bg-[#1a2d1a] border-l-4 border-[#ff9800] p-2.5 rounded-r-lg">
          <div className="flex justify-between items-center">
            <span className="text-sm font-bold text-[#d7dadc]">{spike.domain}</span>
            <span className="text-[#ff9800] text-xs font-bold">{spike.multiplier}x normal</span>
          </div>
          <p className="text-[#818384] text-xs mt-0.5">
            {spike.count} reports today · avg {spike.normalCount}/day
          </p>
        </div>
      ))}
    </div>
  );
}

function AlertsTab({ health }: { health: SubredditHealth | null }) {
  const alerts = [...(health?.alertFlags ?? [])].sort((a, b) => {
    const order = { high: 0, medium: 1, low: 2 };
    return order[a.severity] - order[b.severity];
  });

  const hasSpikes = (health?.keywordSpikes?.length ?? 0) > 0 || 
                    (health?.domainSpikes?.length ?? 0) > 0;
  if (!alerts.length && !hasSpikes) {
    return (
      <div className="flex flex-col items-center justify-center h-40 gap-2">
        <span className="text-3xl">✅</span>
        <p className="text-[#46d160]">All clear — no active alerts</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <KeywordSpikesCard health={health} />
      <DomainSpikesCard health={health} />
      {alerts.length > 0 && (
        <p className="text-[#818384] text-xs font-bold tracking-wide">ACTIVE ALERTS</p>
      )}
      {alerts.map(alert => {
        const config = {
          high: { bg: 'bg-[#2d1a1a]', border: 'border-l-[#ff585b]', dot: '🔴' },
          medium: { bg: 'bg-[#2d2010]', border: 'border-l-[#ff9800]', dot: '🟡' },
          low: { bg: 'bg-[#1a1f2d]', border: 'border-l-[#5b8dd9]', dot: '🔵' },
        }[alert.severity];

        return (
          <div key={alert.id} className={`${config.bg} border-l-4 ${config.border} p-3 rounded-r-lg`}>
            <p className="text-sm">{config.dot} {alert.message}</p>
            <p className="text-[#545452] text-xs mt-1">{new Date(alert.createdAt).toLocaleTimeString()}</p>
          </div>
        );
      })}
    </div>
  );
}

function exportCSV(health: SubredditHealth): string {
  const rows: string[] = [];
  rows.push(`MODVISION EXPORT — r/${health.subredditName}`);
  rows.push(`Generated: ${new Date().toLocaleString()}`);
  rows.push(`Health Score: ${health.healthScore ?? 0}/100 (${health.healthLabel ?? 'Unknown'})`);
  rows.push('');
  rows.push('WEEKLY STATS');
  rows.push('Date,Removals,Bans,Approvals,Top Rule');
  for (const day of health.weeklyStats) {
    const topRule = Object.entries(day.ruleViolations ?? {})
      .sort((a, b) => b[1] - a[1])[0];
    rows.push([
      day.date,
      day.totalRemovals,
      day.totalBans,
      day.totalApprovals,
      topRule ? `"${topRule[0]} (${topRule[1]}x)"` : 'none',
    ].join(','));
  }
  rows.push('');
  rows.push('MOD ACTIVITY TODAY');
  rows.push('Username,Actions Today,Last Active');
  for (const mod of health.modActivity) {
    rows.push([
      mod.username,
      mod.actionsToday,
      mod.lastActionAt ? new Date(mod.lastActionAt).toLocaleTimeString() : 'N/A',
    ].join(','));
  }
  rows.push('');
  rows.push('ACTIVE ALERTS');
  rows.push('Severity,Message,Time');
  for (const alert of health.alertFlags) {
    rows.push([alert.severity, `"${alert.message}"`, new Date(alert.createdAt).toLocaleTimeString()].join(','));
  }
  return rows.join('\n');
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);