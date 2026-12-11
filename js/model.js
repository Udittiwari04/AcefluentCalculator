/* AceFluent cost model. Pure functions, no page code, so it can be tested with Node.
   Every money amount is in rupees, without GST. "Per student" amounts are per student per YEAR. */
(function (root) {
  "use strict";

  // ---- Measured facts: AWS bill (Cost Explorer) Oct-Dec 2026, AWS Pricing API (Mumbai), AssemblyAI account, production DB counts. See EVIDENCE.md. ----
  const R = 1.08;   // +8% on AI jobs. The measured unit costs below already include real retries; this is extra headroom.
  const BUF = 1.15; // +15% on servers for exam-day bursts (Dec 1 2026 cost 2.4x a normal day)

  // AWS Mumbai unit prices in USD (Fargate rates from our own bill; the rest from the AWS Pricing API, on-demand).
  const P = {
    H: 730, fgCpu: 0.04256, fgGb: 0.00466, spotCpu: 0.01328, spotGb: 0.00146, // Fargate x86 per vCPU-hour / GB-hour
    alb: 0.0239, lcu: 0.008, ipv4: 0.005, gp3: 0.131, ebs: 0.091,
    rdsProxy: 0.018, natHr: 0.045, natGb: 0.045, wafBase: 9.0, kms: 1.0,
    egressGb: 0.109, egressFreeGb: 100, cognitoMau: 0.015, cognitoFreeMau: 10000,
    dbVcpu: { "db.t3.micro": 2, "db.t4g.small": 2, "db.t4g.medium": 2, "db.t4g.large": 2, "db.r6g.large": 2, "db.r6g.xlarge": 4 },
    rds: { "db.t3.micro": 0.026, "db.t4g.small": 0.042, "db.t4g.medium": 0.084, "db.t4g.large": 0.167, "db.r6g.large": 0.256, "db.r6g.xlarge": 0.512 },
    redis: { "cache.t4g.micro": 0.02, "cache.t4g.small": 0.041, "cache.t4g.medium": 0.081, "cache.m6g.large": 0.155 },
    ec2: { "t4g.medium": 0.0224, "c6g.large": 0.0426, "t3.medium": 0.0448 }
  };
  // Architecture needed for each size of AceFluent. Peak load measured: 10% of onboarded students start a test in the same hour.
  // node/ai = average tasks running (autoscaling adds tasks on exam days); rtc = group discussion media server, hours a month.
  const TIERS = [
    { upTo: 2500, name: "Pilot", node: [1.2, 1, 2], ai: [1, 0.5, 1], db: ["db.t4g.small", 0, 20, 0], proxy: 0, redis: "cache.t4g.micro", lcu: 1, ips: 4, natGb: 10, egressGb: 50, logsHa: 10, rtc: ["t4g.medium", 1, 80], misc: 5 },
    { upTo: 5000, name: "Growing", node: [2, 1, 2], ai: [2, 0.5, 1], db: ["db.t4g.medium", 0, 40, 0], proxy: 1, redis: "cache.t4g.small", lcu: 2, ips: 7, natGb: 25, egressGb: 120, logsHa: 15, rtc: ["t4g.medium", 1, 160], misc: 10 },
    { upTo: 10000, name: "10 colleges", node: [3, 1, 2], ai: [3, 1, 2], db: ["db.t4g.medium", 1, 60, 0], proxy: 1, redis: "cache.t4g.small", lcu: 4, ips: 9, natGb: 50, egressGb: 250, logsHa: 25, rtc: ["c6g.large", 1, 300], misc: 18 },
    { upTo: 20000, name: "20 colleges", node: [5, 1, 2], ai: [5, 1, 2], db: ["db.t4g.large", 1, 100, 0], proxy: 1, redis: "cache.t4g.medium", lcu: 8, ips: 14, natGb: 100, egressGb: 500, logsHa: 45, rtc: ["c6g.large", 2, 300], misc: 30 },
    { upTo: 50000, name: "Regional", node: [10, 1, 2], ai: [10, 1, 2], db: ["db.r6g.large", 1, 200, 1], proxy: 1, redis: "cache.m6g.large", lcu: 20, ips: 26, natGb: 250, egressGb: 1200, logsHa: 90, rtc: ["c6g.large", 4, 300], misc: 55 },
    { upTo: 100000, name: "National", node: [18, 1, 2], ai: [18, 1, 2], db: ["db.r6g.xlarge", 1, 400, 1], proxy: 1, redis: "cache.m6g.large", lcu: 40, ips: 46, natGb: 500, egressGb: 2400, logsHa: 160, rtc: ["c6g.large", 8, 300], misc: 100 }
  ];
  // ha = "Production-grade": Multi-AZ DB & Redis, 2 NAT Gateways (private ECS), Regional WAF, Flow Logs/Container Insights, KMS, RDS Proxy, 2+ API tasks, On-Demand AI.
  function tierCost(t, ha) {
    const H = P.H, [nn, nc, ng] = t.node, [an, ac, ag] = t.ai, [cls, maz0, gb, rep] = t.db, maz = ha ? 1 : maz0;
    const node = Math.max(nn, ha ? 2 : 0), cpuA = ha ? P.fgCpu : P.spotCpu, gbA = ha ? P.fgGb : P.spotGb;
    const rNodes = ha ? 2 : 1, useProxy = ha || t.proxy;
    const proxyUsd = useProxy ? (P.dbVcpu[cls] || 2) * P.rdsProxy * H * (1 + rep) : 0;
    const netLabel = ha ? "NAT Gateways & Public IPs" : "Public IP addresses";
    const netDetail = ha ? `2 NAT GWs (${t.natGb} GB/mo) + 4 IPv4` : `${t.ips} IPv4 (ALB, ECS, RTC, DB)`;
    const netUsd = ha ? (2 * P.natHr * H + t.natGb * P.natGb + 4 * P.ipv4 * H) : (t.ips * P.ipv4 * H);
    const activeMau = Math.round(t.upTo * 0.704);
    const cognitoUsd = Math.max(0, activeMau - P.cognitoFreeMau) * P.cognitoMau;
    const egressUsd = Math.max(0, t.egressGb - P.egressFreeGb) * P.egressGb;
    const otherUsd = t.misc + egressUsd + cognitoUsd + (ha ? (P.wafBase + P.kms + t.logsHa) : 0);
    const lines = [
      ["API servers", `${node} x (${nc} vCPU, ${ng} GB) Fargate, on average`, node * (nc * P.fgCpu + ng * P.fgGb) * H],
      ["AI workers", `${an} x (${ac} vCPU, ${ag} GB) Fargate${ha ? "" : " Spot"}`, an * (ac * cpuA + ag * gbA) * H],
      ["Database", `${cls}${maz ? " Multi-AZ" : ""}${rep ? " + 1 read replica" : ""}${useProxy ? " + RDS Proxy" : ""}, ${gb} GB`, (P.rds[cls] * (1 + maz + rep)) * H + gb * P.gp3 * (1 + maz + rep) + proxyUsd],
      ["Redis cache", `${t.redis}${ha ? " (Multi-AZ, 2 nodes)" : ""}`, P.redis[t.redis] * H * rNodes],
      ["Load balancer", `ALB, ${t.lcu} LCU`, (P.alb + t.lcu * P.lcu) * H],
      [netLabel, netDetail, netUsd],
      ["Group discussion server", `${t.rtc[1]} x ${t.rtc[0]}, ${t.rtc[2]} h a month + 30 GB disk`, t.rtc[1] * (P.ec2[t.rtc[0]] * t.rtc[2] + 30 * P.ebs)],
      ["Other AWS", `${ha ? "WAF, Flow Logs, KMS, " : ""}${egressUsd > 0 ? "Egress, " : ""}${cognitoUsd > 0 ? "Cognito, " : ""}SQS, S3, R53, Secrets`, otherUsd]
    ].map(([label, detail, usd]) => ({ label, detail, usd }));
    return { name: t.name, upTo: t.upTo, lines, total: lines.reduce((a, l) => a + l.usd, 0) };
  }
  const curve = ha => [[50, tierCost(TIERS[0], ha).total], ...TIERS.map(t => [t.upTo, tierCost(t, ha).total])];
  // Monthly server bill in USD by students on AceFluent, before the buffer and GST.
  const SERVERS = {
    small: { name: "Lean (today's setup, scaled)", pts: curve(false) },
    large: { name: "Production-grade (Multi-AZ)", pts: curve(true) }
  };
  // Setup at N students: each cost line is blended between the smaller and the bigger setup, matching the cost curve.
  function tierFor(N, key) {
    const ha = key === "large", i = TIERS.findIndex(x => N <= x.upTo);
    if (i <= 0) { const c = tierCost(TIERS[i === 0 ? 0 : TIERS.length - 1], ha); return { ...c, from: null, frac: 1 }; }
    const lo = tierCost(TIERS[i - 1], ha), hi = tierCost(TIERS[i], ha), f = (N - lo.upTo) / (hi.upTo - lo.upTo);
    const lines = hi.lines.map((l, j) => ({ ...l, usd: lo.lines[j].usd + (hi.lines[j].usd - lo.lines[j].usd) * f }));
    return { name: hi.name, from: lo.name, frac: f, upTo: hi.upTo, lines, total: lines.reduce((a, l) => a + l.usd, 0) };
  }
  // Measured: November 2026 AWS bill, 1,480 students onboarded, before GST.
  const MEASURED = { month: "November 2026", students: 1465, demo: 23, usd: 144.54, gst: 26.02 };

  // AI and transcription cost in USD per activity.
  // test: measured Dec 2026 = Bedrock $2.81 / 189 tests + AssemblyAI 5 answers x 36.6 s x $0.21/h = $0.0256 (stored /R).
  // gd: measured Nov 2026 = Nova Lite $3.13 / 33 GD sessions, about 5 students each = $0.019 per student (stored /R).
  const MODELS = {
    nova2: { name: "Nova 2 Lite (current)", u: { test: 0.0237, sp: 0.002894, wr: 0.00263, lu: 0.018599, ct: 0.0062 } },
    lite: { name: "Nova Lite v1 (cheaper)", u: { test: 0.0123, sp: 0.000686, wr: 0.000419, lu: 0.009663, ct: 0.003221 } }
  };
  const GDU = { gd: 0.0176, sr: 0.0176 }; // Story Relay not yet measured (1 session); assumed equal to GD

  // Quotas: tests, lu, ct, gd, sr per semester; sp, wr per month.
  const PLANS = [
    { id: "lite", name: "Lite", tag: "Entry plan", q: { tests: 3, sp: 2, wr: 2, gd: 3, sr: 4, lu: 1, ct: 1 } },
    { id: "core", name: "Core", tag: "Recommended for most colleges", q: { tests: 3, sp: 4, wr: 4, gd: 5, sr: 8, lu: 1, ct: 2 } },
    { id: "pro", name: "Pro", tag: "Placement focus, most practice", q: { tests: 3, sp: 6, wr: 6, gd: 8, sr: 12, lu: 2, ct: 3 } }
  ];
  const OFFERS = [
    { id: "list", name: "List price", off: 0 },
    { id: "launch", name: "Launch offer", off: 20 },
    { id: "pilot", name: "Pilot college", off: 40 }
  ];

  // ---- The 6-person student team (stipend level, India 2026) and running costs ----
  const TEAM = [
    { id: "ceo", role: "Founder and CEO", does: "College deals, partnerships, funding", pay: 15000 },
    { id: "cto", role: "Co-founder and CTO", does: "Platform, cloud, security", pay: 15000 },
    { id: "dev", role: "Full-stack developer", does: "Student and college portals", pay: 12000 },
    { id: "ai", role: "AI and content engineer", does: "AI marking, CEFR content", pay: 12000 },
    { id: "sales", role: "Sales executive", does: "Campus demos, follow-ups, renewals", pay: 10000 },
    { id: "mkt", role: "Marketing and student success", does: "Social media, onboarding, helpdesk", pay: 10000 }
  ];
  const OVERHEAD = [
    { id: "tools", label: "Software and AI tools", does: "Workspace email, GitHub, design, AI coding tools, CRM", amt: 8000 },
    { id: "office", label: "Office or incubator desk", does: "Shared desk or college incubator", amt: 5000 },
    { id: "phone", label: "Phones and internet", does: "For 6 people", amt: 3000 },
    { id: "legal", label: "Accountant and compliance", does: "CA, GST returns, company filings", amt: 4000 }
  ];

  // Cost lines, in the order they are shown. cap = most you can realistically cut; how = the way to do it.
  const ITEMS = [
    { id: "servers", group: "platform", label: "Servers and database", what: "AWS servers, database, storage. Shared by every student.", cap: 40, how: "1-year AWS Savings Plan (about 30% off), right-size servers, switch off test servers at night" },
    { id: "ai", group: "platform", label: "AI marking", what: "AI checks speaking and writing, transcribes audio", cap: 50, how: "Move to Nova Lite v1 after a quality check (about 6 times cheaper), more Chrome transcription" },
    { id: "team", group: "team", label: "Team pay", what: "Stipends for the 6-person team. Shared by every student.", cap: 30, how: "Pay part of stipends as equity (ESOP), add campus interns instead of hires" },
    { id: "overhead", group: "team", label: "Office, tools and compliance", what: "Software, desk, phones, accountant", cap: 50, how: "Startup credits (AWS Activate, Google for Startups), free incubator desk" },
    { id: "brand", group: "mkt", label: "Brand marketing", what: "Social ads, content, webinars. Shared by every student.", cap: 50, how: "Student ambassadors, KIET case study, LinkedIn posts instead of paid ads" },
    { id: "cac", group: "mkt", label: "Winning each college", what: "Campus visits, travel, demo day, brochures", cap: 50, how: "Referrals from happy colleges, online demos, one demo day for several colleges" },
    { id: "comm", group: "mkt", label: "Sales commission", what: "% of each deal paid to the person who closed it", cap: 50, how: "Pay commission on new colleges only, not on renewals" },
    { id: "support", group: "support", label: "College support", what: "Faculty training, onboarding visits, helpdesk", cap: 50, how: "Self-serve onboarding videos, one trained faculty champion per college" },
    { id: "reserve", group: "safety", label: "Late-payment reserve", what: "Money kept aside for unpaid or late invoices", cap: 60, how: "Ask for yearly payment upfront, start access after the advance" }
  ];
  const GROUPS = { platform: "Platform (cloud)", team: "Team and office", mkt: "Marketing and sales", support: "Support", safety: "Safety reserve" };
  // Order the automatic plan cuts in: easiest and least harmful first, team pay last.
  const CUT_ORDER = ["overhead", "servers", "ai", "support", "cac", "brand", "reserve", "comm", "team"];

  // How much students really use AceFluent. Measured Jul-Dec 2026 (production DB, read-only), REAL students only:
  // 1,465 @kiet.edu students (23 demo/internal accounts excluded: @acefluent.io, @test.com, gmail, demo/test names).
  // 1,032 used it (70.4%): 624 engaged (6+ actions), 107 some (3-5), 301 light (1-2, mostly just the CEFR test), 433 none.
  // Per active student per semester: 1.66 test attempts (quota 3 + 1 retake = 41%), 5.1 speaking + writing practices (Core 48 = 11%).
  // GD and Story Relay: 0 real-student use so far (all sessions were demo/internal). Level-up and class tests not measured; assumed = tests.
  // Colleges pay for every onboarded student; AI and servers cost only for students who use it.
  const USAGE = {
    measured: { name: "Measured use (this semester)", active: 70.4, use: { tests: 41, practice: 11, quizzes: 41, gd: 0, relay: 0 } },
    full: { name: "Full use (worst case)", active: 100, use: { tests: 100, practice: 100, quizzes: 100, gd: 100, relay: 100 } }
  };
  const USE_LABELS = { tests: "CEFR tests and retakes", practice: "Speaking and writing practice", quizzes: "Level-up quizzes and class tests", gd: "Group discussions", relay: "Story Relay" };
  const ACTIVE_AT_CALIBRATION = 70.4; // server TIERS are sized for this share of onboarded students being active

  const DEFAULTS = {
    plan: "core", offer: "list", prices: { lite: 399, core: 499, pro: 599 },
    newStudents: 10000, startStudents: 1465, collegeSize: 1000,
    team: Object.fromEntries(TEAM.map(t => [t.id, t.pay])),
    includeTeam: true,
    over: Object.fromEntries(OVERHEAD.map(o => [o.id, o.amt])),
    brand: 15000, cac: 25000, stayYears: 2, comm: 5, support: 1500, reserve: 5,
    servers: "small", model: "nova2", spare: 1, pay: "year", yearlyDisc: 0, minFee: 300000,
    targetProfit: 20, costTarget: 299, fx: 93, cloudGst: 18,
    active: USAGE.full.active, use: { ...USAGE.full.use }, usage: "full"
  };

  // ---- Helpers ----
  const lerp = (pts, n) => {
    if (n <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (n <= pts[i][0]) { const [a, b] = pts[i - 1], [c, d] = pts[i]; return b + (d - b) * (n - a) / (c - a); }
    const [a, b] = pts[pts.length - 2], [c, d] = pts[pts.length - 1];
    return d + (d - b) * (n - c) / (c - a); // past the last point, keep the last slope
  };
  const sum = o => Object.values(o).reduce((a, b) => a + (+b || 0), 0);
  const plan = id => PLANS.find(p => p.id === id) || PLANS[1];

  function units(s) {
    const m = MODELS[s.model].u, f = s.fx * gstK(s);
    return { test: m.test * f, sp: m.sp * f, wr: m.wr * f, lu: m.lu * f, ct: m.ct * f, gd: GDU.gd * f, sr: GDU.sr * f };
  }
  // AI cost per student per year if the student used the whole plan, by activity.
  function aiFull(planId, s) {
    const q = plan(planId).q, u = units(s);
    return {
      tests: 2 * (q.tests + s.spare) * u.test * R,
      practice: 12 * (q.sp * u.sp + q.wr * u.wr) * R,
      quizzes: 2 * (q.lu * u.lu + q.ct * u.ct) * R,
      gd: 2 * q.gd * u.gd * R,
      relay: 2 * q.sr * u.sr * R
    };
  }
  // AI cost per ONBOARDED (paying) student per year, at real usage: only active students, only the share of the plan they use.
  function aiYear(planId, s) {
    const f = aiFull(planId, s), a = (s.active ?? 100) / 100, use = s.use || {};
    return Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v * a * (use[k] ?? 100) / 100]));
  }
  // GST on the AWS and AssemblyAI bills (18%). Set 0 if the company claims it back as input tax credit.
  const gstK = s => 1 + (+s.cloudGst || 0) / 100;
  // Server size follows ACTIVE students: N onboarded students load the servers like N x active / 70.5% at the measured pattern.
  const loadOf = (N, s) => N * (s.active ?? ACTIVE_AT_CALIBRATION) / ACTIVE_AT_CALIBRATION;
  const serversMonth = (N, s) => lerp(SERVERS[s.servers].pts, loadOf(N, s)) * BUF * s.fx * gstK(s);
  const teamMonth = s => s.includeTeam === false ? 0 : sum(s.team);
  const overMonth = s => sum(s.over);
  const fixedMonth = s => teamMonth(s) + overMonth(s) + s.brand; // spent every month whatever the student count

  // Price one student pays per year at a college of n students.
  function price(planId, s, n = s.collegeSize) {
    const list = +s.prices[planId] || 0;
    const off = (OFFERS.find(o => o.id === s.offer) || OFFERS[0]).off;
    const yr = s.pay === "year" ? s.yearlyDisc : 0;
    const disc = list * (1 - off / 100) * (1 - yr / 100);
    const minPer = s.minFee > 0 ? s.minFee / n : 0;
    const topup = Math.max(0, minPer - disc);
    return { list, off, yr, disc, topup, price: disc + topup };
  }

  // Cost of one student for a year when N students are on AceFluent. cuts = {itemId: 0..1}.
  function breakdown(planId, s, N, cuts = {}) {
    const n = Math.max(1, s.collegeSize); N = Math.max(N, 1);
    const p = price(planId, s, n), a = aiYear(planId, s);
    const raw = {
      servers: serversMonth(N, s) * 12 / N,
      ai: sum(a),
      team: teamMonth(s) * 12 / N,
      overhead: overMonth(s) * 12 / N,
      brand: s.brand * 12 / N,
      cac: s.cac / (n * Math.max(1, s.stayYears)),
      comm: p.price * s.comm / 100,
      support: s.support * 12 / n,
      reserve: p.price * s.reserve / 100
    };
    const items = ITEMS.map(it => ({ ...it, before: raw[it.id], cut: cuts[it.id] || 0, value: raw[it.id] * (1 - (cuts[it.id] || 0)) }));
    const cost = items.reduce((t, i) => t + i.value, 0);
    return { ...p, N, ai: a, items, cost, profit: p.price - cost };
  }

  // Smallest number of students on AceFluent (from `from` up to 2 lakh) that passes test.
  function findStudents(test, from = 50) {
    let prev = NaN;
    for (let T = Math.max(50, Math.ceil(from / 50) * 50); T <= 200000; T += T < 5000 ? 50 : T < 20000 ? 250 : 1000) {
      if (test(T)) { // coarse hit: step back to the nearest 50 students
        if (isFinite(prev)) for (let t = prev + 50; t < T; t += 50) if (test(t)) return t;
        return T;
      }
      prev = T;
    }
    return NaN;
  }
  const breakEven = (planId, s, cuts) => findStudents(T => breakdown(planId, s, T, cuts).profit >= 0, s.collegeSize);
  const growTo = (planId, s, target, cuts) => findStudents(T => breakdown(planId, s, T, cuts).cost <= target, s.collegeSize);
  const costFloor = (planId, s, cuts) => breakdown(planId, s, 200000, cuts).cost;
  const endStudents = s => s.startStudents + s.newStudents;
  // Months from today to reach T students at this year's onboarding pace.
  function monthsTo(T, s) {
    if (!isFinite(T)) return NaN;
    if (T <= s.startStudents) return 0;
    const perMonth = s.newStudents / 12;
    return perMonth > 0 ? Math.ceil((T - s.startStudents) / perMonth) : Infinity;
  }

  // Cuts needed to bring cost per student down to target at N students, easiest first, each within its cap.
  function autoCuts(planId, s, N, target) {
    const b = breakdown(planId, s, N), cuts = {};
    let gap = b.cost - target;
    for (const id of CUT_ORDER) {
      if (gap <= 1e-6) break;
      const it = b.items.find(i => i.id === id), cap = it.cap / 100;
      if (it.before <= 0) continue;
      const c = Math.min(cap, gap / it.before);
      cuts[id] = c; gap -= c * it.before;
    }
    return { cuts, reachable: gap <= 0.005, short: Math.max(0, gap) };
  }

  // Year one, month by month. Students join evenly through the year; profit is counted on money earned per month served.
  function yearOne(planId, s, cuts = {}) {
    const n = Math.max(1, s.collegeSize), per = s.newStudents / 12, p = price(planId, s, n);
    const k = id => 1 - (cuts[id] || 0);
    const aiMonth = sum(aiYear(planId, s)) / 12;
    const rows = []; let cum = 0;
    for (let m = 1; m <= 12; m++) {
      const active = s.startStudents + per * m, colleges = active / n;
      const earned = active * p.price / 12;
      const cost = {
        servers: serversMonth(active, s) * k("servers"),
        ai: active * aiMonth * k("ai"),
        team: teamMonth(s) * k("team"),
        overhead: overMonth(s) * k("overhead"),
        brand: s.brand * k("brand"),
        cac: (per / n) * s.cac * k("cac"),
        comm: earned * s.comm / 100 * k("comm"),
        support: colleges * s.support * k("support"),
        reserve: earned * s.reserve / 100 * k("reserve")
      };
      const spend = sum(cost), profit = earned - spend; cum += profit;
      rows.push({ m, active, colleges, earned, cost, spend, profit, cum });
    }
    // Cash in the bank: yearly upfront collects the full fee when a college joins; per semester collects half now, half after 6 months.
    let cash = s.startStudents * p.price;
    for (let m = 1; m <= 12; m++) cash += per * p.price * (s.pay === "year" || m <= 6 ? 1 : 0.5);
    const firstProfit = rows.find(r => r.profit >= 0);
    return { rows, earned: sum(rows.map(r => r.earned)), spend: sum(rows.map(r => r.spend)), profit: cum, cash, firstProfitMonth: firstProfit ? firstProfit.m : NaN };
  }

  // What one student gets in a year on a plan (shown to colleges).
  function entitlements(planId, s) {
    const q = plan(planId).q;
    return { tests: 2 * q.tests, retakes: 2 * s.spare, speaking: 12 * q.sp, writing: 12 * q.wr, gd: 2 * q.gd, relay: 2 * q.sr, levelUp: 2 * q.lu, classTests: 2 * q.ct };
  }

  const API = { R, BUF, P, TIERS, tierCost, tierFor, MEASURED, gstK, USAGE, USE_LABELS, aiFull, loadOf, SERVERS, MODELS, PLANS, OFFERS, TEAM, OVERHEAD, ITEMS, GROUPS, CUT_ORDER, DEFAULTS,
    lerp, units, aiYear, serversMonth, teamMonth, overMonth, fixedMonth, price, breakdown, findStudents,
    breakEven, growTo, costFloor, endStudents, monthsTo, autoCuts, yearOne, entitlements, plan };
  if (typeof module === "object" && module.exports) module.exports = API; else root.ACE = API;
})(typeof window !== "undefined" ? window : globalThis);
