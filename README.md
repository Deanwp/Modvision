# 📊 ModVision
### Real-time Community Health Dashboard for Reddit Moderators

Reddit's built-in tools tell you what happened. ModVision tells you **what's about to happen**.

Stop flying blind. ModVision gives your mod team instant visibility, intelligent alerts, and predictive insights — all inside Reddit, zero configuration needed.

---

## What ModVision Shows You

### 📈 Health Tab

**Community Health Score**
A single number from 0–100 summarising your subreddit's overall health. Like a credit score for your community — calculated from queue depth, removal rate, ban frequency, mod coverage, and weekly trend.

| Score | Status |
|-------|--------|
| 80–100 | 🟢 Healthy |
| 60–79 | 🟡 Fair |
| 40–59 | 🟠 Stressed |
| 0–39 | 🔴 Critical |

**Crisis Prediction**
ModVision analyses the last 7 days of activity and predicts whether your community is heading toward a moderation crisis in the next 24 hours — before it happens.

**Daily Summary**
At-a-glance card showing today's removals, bans, violation trend, crisis risk level, and team response rate — all in two lines.

**7-Day Violation Trend**
Visual bar chart showing the week's removal and ban activity with a trend indicator (Rising / Dropping / Stable).

**Golden Hours**
Identifies the specific hours of the day when your community is most active but least staffed — so you know exactly when to schedule mod coverage.

**Rule Effectiveness Analyzer**
Shows which rules are being broken most, how violations are trending week over week, and flags rules that may need rewording.

**Team Response Rate**
Progress bar showing what percentage of incoming reports have been actioned by the mod team.

---

### 👥 Workload Tab

**New Mod Briefing**
Automatically generated onboarding summary for new moderators — health score, peak hours, most violated rules, weekly action count, and active mods. New mods get up to speed instantly.

**Mod of the Day**
Highlights the most active moderator for the day with gold, silver, and bronze rankings.

**Today's Leaderboard**
Ranked list of all mods with:
- Total actions and percentage of team workload
- Per-mod breakdown: removals · bans · approvals
- Last active timestamp
- Burnout warning 🔥 when a mod hits 50+ actions

---

### 🚨 Alerts Tab

**Keyword Spike Detection**
Alerts when a rule violation keyword appears 3× or more times compared to the daily average. Catches coordinated spam or rule-breaking campaigns early.

**Domain Spike Detection**
Tracks which external domains appear most in removal reasons. Flags spam domains that are suddenly appearing at abnormal rates.

**Active Alerts**
- 🔴 Queue overflow (20+ pending items)
- 🟡 Unusual ban spike
- 🔵 Mod burnout signal

---

## Smart Notifications

ModVision can send a Reddit DM to all moderators when a critical alert fires — even when no one is actively watching the dashboard. Configurable in settings.

---

## Export

Tap **📥 CSV** to copy the full weekly dataset to your clipboard — weekly stats, mod activity, and active alerts — ready to paste into a spreadsheet.

---

## How to Install

1. Go to [ModVision on Reddit Apps](https://developers.reddit.com/apps/modvision)
2. Click **"Add to community"** → select your subreddit
3. Go to your subreddit → click **⋯** → **"📊 Create ModVision Dashboard"**
4. Open the post → tap **"Open Dashboard"**
5. Tap **"🔄 Refresh Now"** to load your first snapshot

Data refreshes automatically every hour in the background.

---

## Configuration

After installing, moderators can configure ModVision at:
```
reddit.com/r/your-subreddit/about/apps/modvision
```

| Setting | Options | Default |
|---------|---------|---------|
| Who can view the dashboard | Everyone / Moderators only | Everyone |
| Send DM alerts for critical alerts | On / Off | On |

---

## FAQ

**Does it work on any subreddit?**
Yes. Any size, any topic.

**Do I need to configure anything?**
No. Install and go. Settings are optional.

**How often does data refresh?**
Automatically every hour. Force a refresh anytime from the dashboard.

**Is my data private?**
Yes. All data stays within Reddit's own infrastructure via Devvit's built-in Redis storage. Nothing leaves Reddit.

**Will this slow down my subreddit?**
No. Data collection runs invisibly in the background via a scheduled job.

**Can I restrict the dashboard to moderators only?**
Yes — configure it in the Install Settings page after installing.

**Will I be notified if something goes wrong?**
Yes — if DM alerts are enabled, all moderators receive a Reddit DM when a critical alert fires.

---

## Built With

- [Devvit Web SDK](https://developers.reddit.com) — Reddit's Developer Platform
- React + TypeScript
- Hono (server routing)
- Redis (Devvit KV Store)
- Tailwind CSS

---