// Run with: node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../js/model.js");
const fresh = () => JSON.parse(JSON.stringify(A.DEFAULTS));

test("cost lines add up to the total and profit = price - cost", () => {
  const s = fresh(), b = A.breakdown("core", s, 10500);
  const sum = b.items.reduce((t, i) => t + i.value, 0);
  assert.ok(Math.abs(sum - b.cost) < 1e-9);
  assert.ok(Math.abs(b.price - b.cost - b.profit) < 1e-9);
  assert.equal(b.price, 499);
});

test("shared costs fall per student as students grow", () => {
  const s = fresh();
  const small = A.breakdown("core", s, 2000), big = A.breakdown("core", s, 20000);
  assert.ok(big.cost < small.cost);
  const team = (b) => b.items.find(i => i.id === "team").value;
  assert.ok(Math.abs(team(small) / team(big) - 10) < 1e-9, "team pay per student is inversely proportional to students");
});

test("break-even is the first student count with profit >= 0", () => {
  const s = fresh(), be = A.breakEven("core", s);
  assert.ok(isFinite(be));
  assert.ok(A.breakdown("core", s, be).profit >= 0);
  assert.ok(A.breakdown("core", s, be - 50).profit < 0);
});

test("higher plans break even sooner", () => {
  const s = fresh();
  assert.ok(A.breakEven("pro", s) < A.breakEven("core", s));
  assert.ok(A.breakEven("core", s) < A.breakEven("lite", s));
});

test("discounts reduce profit one-for-one; costs that are not a % of price do not move", () => {
  const s = { ...fresh(), minFee: 0 }, list = A.breakdown("core", s, 10500);
  const pilot = A.breakdown("core", { ...s, offer: "pilot", minFee: 0 }, 10500); // min fee off: it would lift 299.40 to 300
  assert.ok(Math.abs(pilot.price - 499 * 0.6) < 1e-9);
  const fixed = b => b.items.filter(i => !["comm", "reserve"].includes(i.id)).reduce((t, i) => t + i.value, 0);
  assert.ok(Math.abs(fixed(list) - fixed(pilot)) < 1e-9);
});

test("minimum fee tops up small colleges", () => {
  const s = { ...fresh(), collegeSize: 500 };
  const p = A.price("core", s);
  assert.equal(p.price, 600); // 3,00,000 / 500
  assert.equal(A.price("core", { ...s, minFee: 0 }).price, 499);
});

test("auto cuts reach the target, stay within caps, and are 0 when no cut is needed", () => {
  const s = fresh(), N = 10500;
  const { cuts, reachable } = A.autoCuts("core", s, N, 299);
  assert.ok(reachable);
  assert.ok(A.breakdown("core", s, N, cuts).cost <= 299 + 1e-6);
  for (const it of A.ITEMS) assert.ok((cuts[it.id] || 0) <= it.cap / 100 + 1e-12, it.id);
  assert.deepEqual(A.autoCuts("core", s, N, 10000).cuts, {});
});

test("an impossible target is reported as not reachable", () => {
  const s = fresh(), r = A.autoCuts("core", s, 10500, 50);
  assert.equal(r.reachable, false);
  assert.ok(r.short > 0);
  assert.ok(Number.isNaN(A.growTo("core", s, 50)));
});

test("year one: running total equals the sum of monthly profit, earned = students x price", () => {
  const s = fresh(), y = A.yearOne("core", s);
  assert.equal(y.rows.length, 12);
  assert.ok(Math.abs(y.rows[11].cum - y.profit) < 1e-6);
  assert.ok(Math.abs(y.rows[11].active - (s.startStudents + s.newStudents)) < 1e-9);
  const earned = y.rows.reduce((t, r) => t + r.active * 499 / 12, 0);
  assert.ok(Math.abs(earned - y.earned) < 1e-6);
  // yearly upfront collects more cash in year one than per-semester billing
  assert.ok(y.cash > A.yearOne("core", { ...s, pay: "sem" }).cash);
});

test("months to reach a student count at this year's pace", () => {
  const s = { ...fresh(), startStudents: 500 };
  assert.equal(A.monthsTo(500, s), 0);
  assert.equal(A.monthsTo(10500, s), 12);
  assert.equal(A.monthsTo(1334, s), 2);
  assert.equal(A.monthsTo(20000, { ...s, newStudents: 0 }), Infinity);
});

test("server tiers: today's setup reproduces the measured November 2026 bill within 5%", () => {
  const t = A.tierCost(A.TIERS[0], false);
  assert.ok(Math.abs(t.total - A.MEASURED.usd) / A.MEASURED.usd < 0.05, `tier ${t.total} vs bill ${A.MEASURED.usd}`);
});

test("server tiers grow with students, production-grade costs more than lean, and per-student cost falls", () => {
  let prev = 0, prevPer = Infinity;
  for (const t of A.TIERS) {
    const lean = A.tierCost(t, false).total, ha = A.tierCost(t, true).total;
    assert.ok(lean > prev && ha > lean, t.name);
    assert.ok(lean / t.upTo < prevPer, `per-student falls at ${t.name}`);
    prev = lean; prevPer = lean / t.upTo;
  }
});

test("GST on cloud bills raises servers and AI by exactly 18%", () => {
  const s = fresh(), z = { ...s, cloudGst: 0 };
  assert.ok(Math.abs(A.serversMonth(10000, s) / A.serversMonth(10000, z) - 1.18) < 1e-9);
  const ai = x => Object.values(A.aiYear("core", x)).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(ai(s) / ai(z) - 1.18) < 1e-9);
});

test("usage: AI cost scales with active share and quota use; servers follow active students", () => {
  const full = fresh(), meas = { ...full, active: A.USAGE.measured.active, use: { ...A.USAGE.measured.use }, usage: "measured" };
  assert.equal(full.usage, "full");
  assert.equal(full.active, 100);
  const ai = x => Object.values(A.aiYear("core", x)).reduce((a, b) => a + b, 0);
  const aiAll = Object.values(A.aiFull("core", full)).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(ai(full) - aiAll) < 1e-9, "full use = whole plan");
  const half = { ...full, active: 50 };
  assert.ok(Math.abs(ai(half) - aiAll / 2) < 1e-9, "half the students active = half the AI cost");
  assert.ok(ai(meas) < ai(full) / 5, "measured use is far below full use");
  assert.equal(A.loadOf(1465, meas), 1465, "servers calibrated at measured activity");
  assert.ok(A.serversMonth(10000, full) > A.serversMonth(10000, meas), "more active students need more servers");
  assert.ok(A.breakEven("core", meas) < A.breakEven("core", full));
});

test("HA tier includes Multi-AZ Redis, NAT/WAF, RDS Proxy, and matches replica class at 100k", () => {
  const lean100k = A.tierCost(A.TIERS[5], false);
  const ha100k = A.tierCost(A.TIERS[5], true);
  assert.ok(ha100k.lines[3].usd === lean100k.lines[3].usd * 2, "HA Redis uses 2 nodes");
  const rdsDiff = ha100k.lines[2].usd - lean100k.lines[2].usd;
  // In ha100k vs lean100k, DB already has maz=1 and rep=1 and proxy=1, so RDS line should reflect db.r6g.xlarge replica!
  assert.ok(ha100k.lines[2].usd > (3 * A.P.rds["db.r6g.xlarge"] * A.P.H));
  assert.ok(ha100k.lines[5].usd > lean100k.lines[5].usd || ha100k.lines[7].usd > lean100k.lines[7].usd);
  assert.equal(rdsDiff, 0);
});

test("default FX reflects present market rate (93) and scales cloud costs proportionally", () => {
  const s = fresh(), s85 = { ...s, fx: 85 };
  assert.equal(s.fx, 93);
  const ratio = A.serversMonth(10000, s) / A.serversMonth(10000, s85);
  assert.ok(Math.abs(ratio - 93 / 85) < 1e-9);
});

test("Cognito Essentials overage and egress are included above free tiers", () => {
  const t10k = A.tierCost(A.TIERS[2], false);
  const t50k = A.tierCost(A.TIERS[4], false);
  const expected50kCognito = (Math.round(50000 * 0.704) - 10000) * 0.015;
  assert.ok(t10k.lines[7].usd < 40);
  assert.ok(t50k.lines[7].usd > expected50kCognito + 100);
});

test("includeTeam toggle zeroes team pay in monthly, fixed, and breakdown totals while preserving inputs", () => {
  const on = fresh(), off = { ...fresh(), includeTeam: false };
  assert.ok(A.teamMonth(on) > 0);
  assert.equal(A.teamMonth(off), 0);
  assert.equal(A.fixedMonth(on) - A.fixedMonth(off), A.teamMonth(on));
  const bOn = A.breakdown("core", on, 10000), bOff = A.breakdown("core", off, 10000);
  assert.equal(bOff.items.find(i => i.id === "team").value, 0);
  assert.ok(Math.abs((bOn.cost - bOff.cost) - bOn.items.find(i => i.id === "team").value) < 1e-9);
  assert.equal(off.team.ceo, on.team.ceo);
});
