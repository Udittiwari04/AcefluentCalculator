/* AceFluent calculator page. All cost maths lives in model.js (window.ACE). */
(function () {
  "use strict";
  const A = window.ACE, KEY = "acefluent-calc-v7";
  const clone = o => JSON.parse(JSON.stringify(o));
  const UI0 = { mode: "team", cutMode: "auto", manual: {}, cN: 1000, cPlan: "core", cPay: "year", cCurrent: "" };
  let S = clone(A.DEFAULTS), ui = clone(UI0);
  try {
    const sv = JSON.parse(localStorage.getItem(KEY) || "null");
    if (sv) {
      const d = clone(A.DEFAULTS);
      S = { ...d, ...sv.S, team: { ...d.team, ...(sv.S || {}).team }, over: { ...d.over, ...(sv.S || {}).over }, prices: { ...d.prices, ...(sv.S || {}).prices }, use: { ...d.use, ...(sv.S || {}).use } };
      ui = { ...ui, ...sv.ui };
    }
  } catch (e) { /* bad saved data: start fresh */ }
  const locked = location.hash === "#college";
  if (locked) ui.mode = "college";
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ S, ui })); } catch (e) { /* storage off */ } };

  // ---- Formatting ----
  const $ = id => document.getElementById(id);
  const num = n => Math.round(n).toLocaleString("en-IN");
  const inr = x => (x < 0 ? "−" : "") + "₹" + num(Math.abs(x));
  const inr2 = x => (x < 0 ? "−" : "") + "₹" + Math.abs(x).toFixed(2);
  const inrS = x => { const a = Math.abs(x), s = x < 0 ? "−" : ""; return a >= 1e7 ? `${s}₹${(a / 1e7).toFixed(2)} Cr` : a >= 1e5 ? `${s}₹${(a / 1e5).toFixed(1)} L` : a >= 1e3 ? `${s}₹${(a / 1e3).toFixed(0)}k` : inr(x); };
  const pct = (a, b) => b ? Math.round(a / b * 100) + "%" : "–";
  const plural = (n, w) => `${num(n)} ${w}${Math.round(n) === 1 ? "" : "s"}`;
  const when = m => !isFinite(m) ? "not at this pace" : m <= 0 ? "already there" : m <= 12 ? `month ${m}` : `month ${m} (about ${(m / 12).toFixed(1)} years)`;
  const GCOL = { platform: "var(--g-platform)", team: "var(--g-team)", mkt: "var(--g-mkt)", support: "var(--g-support)", safety: "var(--g-safety)" };

  // ---- Small builders ----
  function seg(id, items, cur, set) {
    const host = $(id);
    host.innerHTML = items.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${cur == v}">${l}</button>`).join("");
    host.querySelectorAll("button").forEach(b => b.onclick = () => { set(b.dataset.v); render(); });
  }
  function chips(id, vals, cur, set, fmt = num) {
    const host = $(id);
    host.innerHTML = vals.map(v => `<button type="button" class="chip" data-v="${v}" aria-pressed="${cur == v}">${fmt(v)}</button>`).join("");
    host.querySelectorAll(".chip").forEach(b => b.onclick = () => { set(+b.dataset.v); sync(); render(); });
  }
  const val = (v, min = 0, max = Infinity) => { const x = parseFloat(v); return isFinite(x) ? Math.min(max, Math.max(min, x)) : null; };
  function bind(id, get, set, min, max) {
    const el = $(id); if (!el) return;
    el.addEventListener("input", () => { const x = val(el.value, min, max); if (x !== null) { set(x); render(); } });
    el.addEventListener("change", () => { el.value = get(); });
    binds.push(() => { if (document.activeElement !== el) el.value = get(); });
  }
  const binds = [];
  const sync = () => binds.forEach(f => f());
  const moneyRow = (id, title, small) => `<div class="row"><div><b>${title}</b><small>${small}</small><small class="share" id="sh-${id}"></small></div><label class="money"><span>₹</span><input id="${id}" type="number" min="0" step="500" inputmode="numeric" aria-label="${title} per month"></label></div>`;

  // ---- Build the inputs once (so typing never loses focus) ----
  $("teamTbl").innerHTML = A.TEAM.map(t => moneyRow("t-" + t.id, t.role, t.does)).join("") + `<div class="row total"><div>Team pay a month</div><div class="v" id="teamTotal"></div></div>`;
  A.TEAM.forEach(t => bind("t-" + t.id, () => S.team[t.id], v => S.team[t.id] = v, 0));
  $("overTbl").innerHTML = A.OVERHEAD.map(o => moneyRow("o-" + o.id, o.label, o.does)).join("") + `<div class="row total"><div>Office and tools a month</div><div class="v" id="overTotal"></div></div>`;
  A.OVERHEAD.forEach(o => bind("o-" + o.id, () => S.over[o.id], v => S.over[o.id] = v, 0));
  const field = (host, list) => {
    $(host).innerHTML = list.map(([k, l, s]) => `<div><label for="f-${k}">${l}</label><input id="f-${k}" type="number" min="0" inputmode="decimal">${s ? `<small>${s}</small>` : ""}<small class="share" id="sh-f-${k}"></small></div>`).join("");
    list.forEach(([k, , , min = 0, max = Infinity, get, set]) => bind("f-" + k, get || (() => S[k]), set || (v => S[k] = v), min, max));
  };
  field("mktInputs", [
    ["brand", "Brand marketing a month (₹)", "Social ads, content, webinars"],
    ["cac", "Cost to win one college (₹)", "Campus visits, travel, demo day, brochures"],
    ["stayYears", "Years a college stays", "The cost to win a college is spread over these years", 1, 10],
    ["comm", "Sales commission (% of price)", "Paid to whoever closes the deal", 0, 50],
    ["support", "Support per college a month (₹)", "Faculty training, onboarding visits, helpdesk"],
    ["reserve", "Late-payment reserve (% of price)", "Kept aside for unpaid invoices", 0, 50]
  ]);
  field("advInputs", [
    ["pLite", "Lite price per student a year (₹)", "", 0, Infinity, () => S.prices.lite, v => S.prices.lite = v],
    ["pCore", "Core price per student a year (₹)", "", 0, Infinity, () => S.prices.core, v => S.prices.core = v],
    ["pPro", "Pro price per student a year (₹)", "", 0, Infinity, () => S.prices.pro, v => S.prices.pro = v],
    ["spare", "Retake tests per student each semester", "Spare tests for failed or interrupted attempts", 0, 10],
    ["yearlyDisc", "Discount for yearly upfront payment (%)", "0 to switch off", 0, 50],
    ["minFee", "Minimum fee per college a year (₹)", "Small colleges pay at least this; 0 to switch off"],
    ["targetProfit", "Target profit (% of price)", "Used for the suggested price in the plan table", 0, 90],
    ["fx", "Rupees per US dollar", "Cloud bills are in dollars", 1, 500],
    ["cloudGst", "GST on AWS and AssemblyAI bills (%)", "18% is charged. Set 0 if the company claims it back as input tax credit", 0, 50]
  ]);
  bind("newStudents", () => S.newStudents, v => S.newStudents = Math.round(v), 0, 200000);
  bind("newStudentsR", () => Math.min(30000, S.newStudents), v => S.newStudents = Math.round(v), 0, 200000);
  bind("collegeSize", () => S.collegeSize, v => S.collegeSize = Math.max(50, Math.round(v)), 1, 20000);
  bind("startStudents", () => S.startStudents, v => S.startStudents = Math.round(v), 0, 200000);
  bind("planPriceQuick", () => S.prices[S.plan], v => S.prices[S.plan] = Math.round(v), 0, 100000);
  bind("costTarget", () => S.costTarget, v => S.costTarget = v, 1, 100000);
  bind("fxQuick", () => S.fx, v => { S.fx = v; $("fxNote").textContent = ""; }, 1, 500);
  $("fxLive").onclick = async () => {
    $("fxNote").textContent = "Fetching live USD to INR rate…";
    try {
      const res = await fetch("https://open.er-api.com/v6/latest/USD");
      const data = await res.json();
      const rate = data && data.rates && data.rates.INR;
      if (isFinite(rate) && rate > 1) {
        S.fx = Math.round(rate * 100) / 100;
        $("fxNote").textContent = `Updated to live market rate: $1 = ₹${S.fx}`;
        sync(); render();
      } else throw new Error("Missing INR rate");
    } catch {
      $("fxNote").textContent = "Could not reach live FX API (offline or blocked) — enter the rate manually.";
    }
  };
  bind("cN", () => ui.cN, v => ui.cN = Math.max(50, Math.round(v)), 1, 20000);
  bind("cNR", () => Math.min(5000, ui.cN), v => ui.cN = Math.round(v), 50, 20000);
  $("cCurrent").addEventListener("input", e => { ui.cCurrent = e.target.value; render(); });

  // Cut table: rows built once so the sliders can be dragged smoothly.
  $("cutTbl").innerHTML = `<thead><tr><th>Area</th><th>Today<br>per student a year</th><th>Cut</th><th>Adjust</th><th>After</th><th style="text-align:left">How to do it</th></tr></thead><tbody>` +
    A.ITEMS.map(it => `<tr><td><b>${it.label}</b></td><td id="cb-${it.id}"></td><td class="pct" id="cp-${it.id}"></td><td class="sl"><input type="range" id="cr-${it.id}" min="0" max="${it.cap}" step="1" aria-label="Cut ${it.label}, up to ${it.cap}%"></td><td id="ca-${it.id}"></td><td class="how">${it.how}<br><small>Realistic limit: ${it.cap}%</small></td></tr>`).join("") +
    `</tbody><tfoot><tr><td>Total</td><td id="cbT"></td><td class="pct" id="cpT"></td><td></td><td id="caT"></td><td></td></tr></tfoot>`;
  A.ITEMS.forEach(it => $("cr-" + it.id).addEventListener("input", e => {
    if (ui.cutMode === "auto") { ui.manual = { ...currentCuts() }; ui.cutMode = "manual"; }
    ui.manual[it.id] = +e.target.value / 100; render();
  }));

  $("reset").onclick = () => { S = clone(A.DEFAULTS); ui = { ...clone(UI0), mode: ui.mode }; $("cCurrent").value = ""; sync(); render(); };

  // ---- Shared calculations ----
  const N = () => Math.max(A.endStudents(S), 1);
  function currentCuts() {
    if (ui.cutMode === "manual") return ui.manual;
    return A.autoCuts(S.plan, S, N(), S.costTarget).cuts;
  }
  const anyCut = c => Object.values(c).some(v => v > 0);

  // ---- Render ----
  function render() {
    if (locked) $("modeSeg").hidden = true;
    else seg("modeSeg", [["team", "Team view (internal)"], ["college", "College view"]], ui.mode, v => ui.mode = v);
    $("teamView").hidden = ui.mode !== "team";
    $("collegeView").hidden = ui.mode !== "college";
    if (ui.mode === "team") renderTeam(); else renderCollege();
    sync(); save();
  }

  function renderTeam() {
    if (![50, 60, 70, 80, 90, 100].includes(S.active)) S.active = 100;
    S.use = { ...A.USAGE.full.use }; S.usage = S.active === 100 ? "full" : "custom";
    const n = N(), p = S.plan, P = A.plan(p), b = A.breakdown(p, S, n), be = A.breakEven(p, S);
    seg("planSeg", A.PLANS.map(x => [x.id, `${x.name} ₹${num(S.prices[x.id])}`]), p, v => S.plan = v);
    $("planPriceLabel").textContent = `${P.name} selling price (₹/student/yr)`;
    chips("planPriceChips", [299, 399, 499, 599, 799, 999], S.prices[p], v => S.prices[p] = v, v => "₹" + num(v));
    const pAdj = [b.off ? `${b.off}% offer` : "", b.yr ? `${b.yr}% yearly discount` : "", b.topup > 0 ? "minimum college fee" : ""].filter(Boolean);
    $("planPriceNote").textContent = b.price !== S.prices[p]
      ? `Effective selling price after ${pAdj.join(" + ")}: ${inr(b.price)}/student/yr.`
      : `Editable for each plan (${P.name} price: ${inr(S.prices[p])}/student/yr).`;
    seg("usageSeg", [[50, "50%"], [60, "60%"], [70, "70%"], [80, "80%"], [90, "90%"], [100, "100% (worst case)"]], S.active, v => { S.active = +v; S.use = { ...A.USAGE.full.use }; S.usage = S.active === 100 ? "full" : "custom"; });
    const act = S.active / 100;
    $("usageLine").innerHTML = S.active === 100
      ? "<b>100% (worst case):</b> every student is active and uses 100% of every quota (tests, retakes, practice, quizzes, GD, Story Relay)."
      : `<b>${S.active}% website usage:</b> ${S.active}% of onboarded students use 100% of the website (${S.active}% server load &amp; ${S.active}% of full AI cost). Colleges still pay for all students.`;
    const aiCur = Object.values(A.aiYear(p, S)).reduce((a, c) => a + c, 0), aiMax = Object.values(A.aiFull(p, S)).reduce((a, c) => a + c, 0);
    $("useNote").innerHTML = `<div class="info">${S.active}% usage AI cost per paying student a year on ${P.name}: <b>${inr(aiCur)}</b>${S.active < 100 ? ` (against ${inr(aiMax)} at 100% worst case)` : ""}.</div>`;
    seg("offerSeg", A.OFFERS.map(o => [o.id, o.off ? `${o.name} −${o.off}%` : o.name]), S.offer, v => S.offer = v);
    seg("srvSeg", Object.entries(A.SERVERS).map(([k, v]) => [k, v.name]), S.servers, v => S.servers = v);
    seg("modelSeg", Object.entries(A.MODELS).map(([k, v]) => [k, v.name]), S.model, v => S.model = v);
    seg("teamSeg", [["on", "Included (On)"], ["off", "Excluded (Off)"]], S.includeTeam === false ? "off" : "on", v => S.includeTeam = v === "on");
    seg("paySeg", [["year", S.yearlyDisc > 0 ? `Yearly upfront (−${S.yearlyDisc}%)` : "Yearly upfront"], ["sem", "Each semester"]], S.pay, v => S.pay = v);
    seg("cutSeg", [["auto", "Automatic plan"], ["manual", "My own cuts"]], ui.cutMode, v => { if (v === "manual" && !anyCut(ui.manual)) ui.manual = { ...A.autoCuts(S.plan, S, N(), S.costTarget).cuts }; ui.cutMode = v; });
    chips("newChips", [2000, 5000, 10000, 20000], S.newStudents, v => S.newStudents = v);
    chips("sizeChips", [250, 500, 1000, 2000], S.collegeSize, v => S.collegeSize = v);
    chips("fxChips", [85, 90, 93, 95], S.fx, v => { S.fx = v; $("fxNote").textContent = ""; }, v => "₹" + v);
    chips("targetChips", [199, 249, 299, 349], S.costTarget, v => S.costTarget = v, v => "₹" + v);

    // Step 1: pace and the answer
    const colleges = S.newStudents / S.collegeSize, perMonth = S.newStudents / 12;
    $("pace").innerHTML = S.newStudents > 0
      ? `That is <b>${plural(Math.ceil(colleges), "new college")}</b> this year: about one every <b>${Math.max(1, Math.round(52 / colleges))} weeks</b>, or <b>${num(perMonth)} students a month</b>. By the end of the year <b>${num(n)} students</b> will be on AceFluent, and about <b>${num(n * act)}</b> of them will actually use it.`
      : `No new students this year: ${num(n)} students stay on AceFluent.`;
    const pc = pct(b.profit, b.price);
    $("answer").innerHTML = b.profit >= 0
      ? `At ${num(n)} students, one student costs us ${inr(b.cost)} a year. We charge ${inr(b.price)}. We keep <span class="pos">${inr(b.profit)}</span> (${pc}).` + `<span class="lede" style="display:block;font:500 15px Inter,sans-serif;margin:8px 0 0">That is per paying student. Per student who actually uses AceFluent, cost is ${inr(b.cost / Math.max(act, 0.01))} a year.</span>`
      : `At ${num(n)} students, one student costs us ${inr(b.cost)} a year but we charge only ${inr(b.price)}. We <span class="neg">lose ${inr(-b.profit)}</span> per student.`;
    $("kCost").textContent = inr(b.cost);
    $("kProfit").textContent = inr(b.profit);
    $("kProfitL").textContent = `profit per student a year (${pc})`;
    $("kYear").textContent = inrS(b.profit * n);
    $("kYearL").textContent = `profit a year once ${num(n)} students are on`;
    $("kBE").textContent = isFinite(be) ? num(be) : "None";
    $("kBEL").textContent = isFinite(be) ? `students to break even (${plural(Math.ceil(be / S.collegeSize), "college")}, ${when(A.monthsTo(be, S))})` : "break-even not reachable at this price";

    // Where the price goes
    const groups = Object.keys(A.GROUPS).map(g => ({ g, v: b.items.filter(i => i.group === g).reduce((t, i) => t + i.value, 0) }));
    const whole = Math.max(b.price, b.cost) || 1;
    $("stackTitle").textContent = `Where each ${inr(b.price)} goes`;
    $("stack").innerHTML = groups.map(x => `<i style="width:${x.v / whole * 100}%;background:${GCOL[x.g]}" title="${A.GROUPS[x.g]} ${inr(x.v)}"></i>`).join("") + (b.profit > 0 ? `<i style="width:${b.profit / whole * 100}%;background:var(--g-profit)" title="Profit ${inr(b.profit)}"></i>` : "");
    $("stack").setAttribute("aria-label", groups.map(x => `${A.GROUPS[x.g]} ${inr(x.v)}`).join(", ") + `, profit ${inr(b.profit)}`);
    $("stackLegend").innerHTML = groups.map(x => `<span><i style="background:${GCOL[x.g]}"></i>${A.GROUPS[x.g]} <b>${inr(x.v)}</b></span>`).join("") + `<span><i style="background:${b.profit < 0 ? "var(--loss)" : "var(--g-profit)"}"></i>Profit <b>${inr(b.profit)}</b></span>`;
    let h = "", g = "";
    b.items.forEach(i => {
      if (i.group !== g) { g = i.group; const gv = groups.find(x => x.g === g).v; h += `<div class="grp"><span>${A.GROUPS[g]}</span><span>${inr(gv)} (${pct(gv, b.price)})</span></div>`; }
      h += `<div class="rc"><div class="n">${i.label}<span class="d">${i.what}</span></div><div class="t"><i style="width:${b.price > 0 ? Math.min(100, i.value / b.price * 100) : 0}%;background:${GCOL[i.group]}"></i></div><div class="a">${i.value < 10 ? inr2(i.value) : inr(i.value)}<small>${b.price > 0 ? (i.value / b.price * 100).toFixed(1) : "0.0"}% of price</small></div></div>`;
    });
    $("receipt").innerHTML = h;
    let note = "";
    if (b.topup > 0) note += `<div class="info">The minimum fee applies: a ${num(S.collegeSize)}-student college pays at least ${inr(S.minFee)} a year, so the price per student rises to ${inr(b.price)}.</div>`;
    if (b.profit < 0 && b.off) { const atList = A.breakdown(p, { ...S, offer: "list" }, n); note += `<div class="warn">The ${b.off}% discount turns this into a loss. At list price we would keep ${inr(atList.profit)} per student. Give extra value (a free first semester, free faculty training) instead of a lower price.</div>`; }
    else if (b.profit < 0) note += `<div class="warn">We lose money at ${num(n)} students. ${isFinite(be) ? `We break even at ${num(be)} students (${when(A.monthsTo(be, S))}). ` : ""}Use the cost target planner below to see what to cut.</div>`;
    if (S.servers !== "large") {
      const bHA = A.breakdown(p, { ...S, servers: "large" }, n), beHA = A.breakEven(p, { ...S, servers: "large" });
      note += `<div class="info"><b>Production-grade Multi-AZ comparison (${S.active}% usage):</b> Cost is <b>${inr(bHA.cost)}/yr</b> (${bHA.profit >= 0 ? `+${inr(bHA.profit)}` : `−${inr(-bHA.profit)}`} profit, break-even ${isFinite(beHA) ? num(beHA) : "none"} students).</div>`;
    }
    $("dealNote").innerHTML = note;

    // Step 2: budget totals and cloud
    const tm = A.teamMonth(S), om = A.overMonth(S), fm = A.fixedMonth(S);
    // Share of our total cost per student, for every amount in Step 2.
    const share = v => `${inr(v)} per student a year · <b>${(b.cost > 0 ? v / b.cost * 100 : 0).toFixed(1)}%</b> of our cost`;
    const item = id => b.items.find(i => i.id === id).value;
    const teamOn = S.includeTeam !== false;
    $("teamTbl").style.opacity = teamOn ? "" : "0.45";
    A.TEAM.forEach(t => $("sh-t-" + t.id).innerHTML = teamOn ? share(S.team[t.id] * 12 / n) : "Excluded (₹0 in total)");
    A.OVERHEAD.forEach(o => $("sh-o-" + o.id).innerHTML = share(S.over[o.id] * 12 / n));
    ["brand", "cac", "comm", "support", "reserve"].forEach(k => $("sh-f-" + k).innerHTML = share(item(k)));
    $("sh-f-stayYears").innerHTML = `Winning a college: ${inr(S.cac / Math.max(1, S.stayYears))} a year per college`;
    $("teamTotal").innerHTML = `${inr(tm)} <small>(${teamOn ? `${pct(tm * 12 / n, b.cost)} of cost` : "excluded"})</small>`;
    $("overTotal").innerHTML = `${inr(om)} <small>(${pct(om * 12 / n, b.cost)} of cost)</small>`;
    $("fixedLine").innerHTML = `<b>${inr(fm)} a month, ${inrS(fm * 12)} a year</b>Fixed spending before cloud and per-college costs: team ${inr(tm)}, office and tools ${inr(om)}, brand marketing ${inr(S.brand)}. At ${num(n)} students that is ${inr(fm * 12 / n)} per student a year: <strong>${pct(fm * 12 / n, b.cost)} of our cost</strong> and <strong>${pct(fm * 12 / n, b.price)} of the price</strong>.`;
    const sm = A.serversMonth(n, S), aiY = A.aiYear(p, S), aiT = Object.values(aiY).reduce((a, c) => a + c, 0);
    $("cloudSub").textContent = `At ${num(n)} students (end of this year), ${P.name} plan, ${A.SERVERS[S.servers].name.toLowerCase()} servers, ${A.MODELS[S.model].name}.`;
    $("cloudTiles").innerHTML = [["Servers a month", inr(sm), `${A.SERVERS[S.servers].name}, 15% buffer included`], ["Servers per student", inr(sm * 12 / n), "a year, shared by all students"], ["AI per student", inr(aiT), `a year on the ${P.name} plan`], ["Platform per student", inr(sm * 12 / n + aiT), `a year, ${pct(sm * 12 / n + aiT, b.price)} of the price`]]
      .map(([a, v, d]) => `<div><span>${a}</span><b>${v}</b><span>${d}</span></div>`).join("");
    const u = A.units(S), e = A.entitlements(p, S), R = A.R;
    $("aiTbl").innerHTML = [["Full CEFR test", u.test, `${e.tests} tests + ${e.retakes} retakes a year`, aiY.tests], ["Speaking practice", u.sp, `${e.speaking} a year`, null], ["Writing practice", u.wr, `${e.writing} a year`, null], ["Level-up quiz", u.lu, `${e.levelUp} a year`, null], ["Class test", u.ct, `${e.classTests} a year`, null], ["Group discussion window", u.gd, `${e.gd} a year`, aiY.gd], ["Story Relay window", u.sr, `${e.relay} a year`, aiY.relay]]
      .map(([l, c, d]) => `<div class="row"><div><b>${l}</b><small>${d}</small></div><div class="v">${inr2(c * R)} each</div></div>`).join("") +
      `<div class="row total"><div>AI for one student a year</div><div class="v">${inr(aiT)}</div></div>`;

    renderArch(n);
    renderGrowth(p, P, n, b, be);
    renderPlanner(p, n, b, be);
  }

  // Servers needed by student count, priced from AWS Mumbai rates, checked against the real bill.
  const WASTE = [
    ["Move the database and RTC server to Graviton (t4g)", "Same performance class, lower hourly price", 7.3, "Short maintenance window"],
    ["Make the database private (closes public DB IPv4)", "Saves $3.65/mo public IPv4 on DB and improves security (already deleted stopped backup DB & idle RTC EIP)", 3.65, "Low"],
    ["Run the API on ARM (Graviton) Fargate", "About 20% cheaper per vCPU and GB", 7.6, "Rebuild the Docker image for ARM"],
    ["Switch Redis to Valkey", "Same API, 20% cheaper node", 2.9, "Low"],
    ["Start the RTC server only for scheduled group discussions", "It is a full server; it costs money every hour it runs", 3.6, "Needs a start/stop schedule"]
  ];
  function renderArch(n) {
    const k = A.gstK(S), fx = S.fx, load = A.loadOf(n, S), t = A.tierFor(load, S.servers), r = x => inr(x * fx);
    $("archTitle").textContent = t.from ? `Servers at ${num(n)} students: ${Math.round(t.frac * 100)}% of the way from the "${t.from}" to the "${t.name}" setup` : `Servers at ${num(n)} students: "${t.name}" setup`;
    $("archTbl").innerHTML = t.lines.map(l => `<div class="row"><div><b>${l.label}</b><small>${l.detail}</small></div><div class="v">${r(l.usd)}<small class="share">a month</small></div></div>`).join("") +
      `<div class="row total"><div>AWS bill a month, before GST<small class="share">With 15% exam-day buffer${S.cloudGst ? ` and ${S.cloudGst}% GST` : ""}: ${r(t.total * A.BUF * k)}</small></div><div class="v">${r(t.total)}</div></div>`;
    const M = A.MEASURED, model = A.tierCost(A.TIERS[0], false).total;
    $("measured").innerHTML = `<div class="ok"><b>Checked against the real bill.</b> ${M.month}: AWS charged $${M.usd.toFixed(2)} + $${M.gst.toFixed(2)} GST for ${num(M.students)} real students plus ${M.demo} demo accounts (${r(M.usd)} a month, ${inr(M.usd * fx * 12 / M.students)} per student a year before GST). This calculator's "Pilot" setup gives $${model.toFixed(2)}, within ${Math.abs(Math.round((model - M.usd) / M.usd * 100))}%.</div>`;
    $("tierSub").textContent = `${A.SERVERS[S.servers].name}. Monthly AWS bill for each size (${S.active}% of students active), in rupees at ₹${fx} per dollar. The last two columns include the 15% exam-day buffer${S.cloudGst ? ` and ${S.cloudGst}% GST` : ""}.`;
    $("tierTbl").innerHTML = `<thead><tr><th>Students up to</th><th>Setup</th><th>API servers</th><th>AI workers</th><th>Database</th><th>Redis</th><th>GD server</th><th>Other</th><th>Bill a month<br>before GST</th><th>All-in<br>a month</th><th>Per student<br>a year</th></tr></thead><tbody>` +
      A.TIERS.map(T => { const c = A.tierCost(T, S.servers === "large"), L = i => r(c.lines[i].usd), all = c.total * A.BUF * k * fx;
        const others = c.lines[4].usd + c.lines[5].usd + c.lines[7].usd, cur = (A.TIERS.find(x => load <= x.upTo) || {}).upTo === T.upTo;
        return `<tr class="${cur ? "me" : ""}"><td>${num(T.upTo)}</td><td style="text-align:left">${T.name}</td><td>${L(0)}</td><td>${L(1)}</td><td>${L(2)}<br><small>${T.db[0].replace("db.", "")}</small></td><td>${L(3)}</td><td>${L(6)}</td><td>${r(others)}</td><td>${r(c.total)}</td><td><b>${inr(all)}</b></td><td>${inr(all * 12 / T.upTo)}</td></tr>`; }).join("") + "</tbody>";
    const tot = WASTE.reduce((a, w) => a + w[2], 0);
    $("wasteTbl").innerHTML = `<thead><tr><th>Change</th><th style="text-align:left">Why</th><th>Saves a month</th><th style="text-align:left">Risk</th></tr></thead><tbody>` +
      WASTE.map(([a, why, usd, risk]) => `<tr><td style="white-space:normal"><b>${a}</b></td><td style="text-align:left;white-space:normal;color:var(--mute)">${why}</td><td>${r(usd * k)}</td><td style="text-align:left;white-space:normal">${risk}</td></tr>`).join("") +
      `</tbody><tfoot><tr><td><b>Total</b></td><td style="text-align:left">${Math.round(tot / M.usd * 100)}% of today's AWS bill</td><td><b>${r(tot * k)}</b></td><td>${r(tot * k * 12)} a year</td></tr></tfoot>`;
  }

  function renderGrowth(p, P, n, b, be) {
    drawChart(p, n, b, be);
    const y = A.yearOne(p, S), perMonth = S.newStudents / 12;
    $("yearSub").textContent = `${P.name} plan, ${num(S.newStudents)} new students joining evenly (${num(perMonth)} a month), starting from ${num(S.startStudents)} at ${S.active}% usage. Spending includes team, office, marketing, support and cloud.`;
    $("yearTiles").innerHTML = [["Money earned", inrS(y.earned), "for the months students are served"], ["Total spending", inrS(y.spend), "everything, all 12 months"], ["Profit in year one", inrS(y.profit), y.profit >= 0 ? "after every cost" : "loss in year one"], ["Cash collected", inrS(y.cash), S.pay === "year" ? "colleges pay the year upfront" : "colleges pay each semester"], ["First month in profit", isFinite(y.firstProfitMonth) ? `Month ${y.firstProfitMonth}` : "Not in year one", "monthly earnings beat monthly spending"]]
      .map(([a, v, d]) => `<div><span>${a}</span><b>${v}</b><span>${d}</span></div>`).join("");
    $("yearTbl").innerHTML = `<thead><tr><th>Month</th><th>Students</th><th>Colleges</th><th>Earned</th><th>Spent</th><th>Profit</th><th>Running total</th></tr></thead><tbody>` +
      y.rows.map(r => `<tr class="${r.m === y.firstProfitMonth ? "me" : ""}"><td>Month ${r.m}</td><td>${num(r.active)}</td><td>${r.colleges.toFixed(1)}</td><td>${inr(r.earned)}</td><td>${inr(r.spend)}</td><td class="${r.profit < 0 ? "neg" : "pos"}">${inr(r.profit)}</td><td class="${r.cum < 0 ? "neg" : ""}">${inr(r.cum)}</td></tr>`).join("") + "</tbody>";
    $("planSub").textContent = `At ${num(n)} students on AceFluent (${S.active}% usage), colleges of ${num(S.collegeSize)}, ${(A.OFFERS.find(o => o.id === S.offer) || A.OFFERS[0]).name.toLowerCase()}. Suggested price gives ${S.targetProfit}% profit.`;
    $("planTbl").innerHTML = `<thead><tr><th>Plan</th><th>Price</th><th>Our cost<br>(${S.active}% use)</th><th>Profit per<br>student</th><th>Profit %</th><th>Profit a year<br>at ${num(n)}</th><th>Break-even<br>students</th><th>Reached</th><th>Suggested<br>price</th></tr></thead><tbody>` +
      A.PLANS.map(x => {
        const y2 = A.breakdown(x.id, S, n), b2 = A.breakEven(x.id, S), sug = suggest(x.id, n);
        return `<tr class="${x.id === p ? "me" : ""}"><td>${x.name}</td><td>${inr(y2.price)}</td><td>${inr(y2.cost)}</td><td class="${y2.profit < 0 ? "neg" : "pos"}">${inr(y2.profit)}</td><td>${pct(y2.profit, y2.price)}</td><td class="${y2.profit < 0 ? "neg" : ""}">${inrS(y2.profit * n)}</td><td>${isFinite(b2) ? num(b2) : "–"}</td><td>${isFinite(b2) ? when(A.monthsTo(b2, S)) : "–"}</td><td>${isFinite(sug) ? inr(sug) : "–"}</td></tr>`;
      }).join("") + "</tbody>";
  }
  // Lowest list price (ending in 9) that gives the target profit at n students.
  function suggest(id, n) {
    for (let L = 99; L <= 100000; L += 10) { const s2 = { ...S, prices: { ...S.prices, [id]: L } }, y = A.breakdown(id, s2, n); if (y.profit >= y.price * S.targetProfit / 100 && y.price > 0) return L; }
    return NaN;
  }

  function renderPlanner(p, n, b, be) {
    const T = S.costTarget, floor = A.costFloor(p, S), g = A.growTo(p, S, T);
    let a = `<h3>Path A: grow into it</h3><p class="muted">Keep today's spending and onboard more students, so shared costs are split more ways.</p>`;
    if (b.cost <= T) a += `<div class="big">Already there</div><p>At ${num(n)} students our cost is ${inr(b.cost)}, below your ${inr(T)} target.${isFinite(g) ? ` We first reach it at ${num(g)} students.` : ""}</p>`;
    else if (isFinite(g)) a += `<div class="big">${num(g)} students</div><p>That is <b>${plural(Math.ceil(g / S.collegeSize), "college")}</b> of ${num(S.collegeSize)}, ${num(g - n)} more than this year's target. At this year's pace we get there in <b>${when(A.monthsTo(g, S))}</b>.</p>`;
    else a += `<div class="big">Not by growth alone</div><p>Even with 2 lakh students our cost stays at about ${inr(floor)}, because AI marking, support, commission and the reserve grow with every student. Cut costs to go lower.</p>`;
    $("pathA").innerHTML = a;

    const cuts = currentCuts(), after = A.breakdown(p, S, n, cuts), beAfter = A.breakEven(p, S, cuts);
    const need = Math.max(0, b.cost - T), reached = after.cost <= T + 0.5;
    let c = `<h3>Path B: cut costs at ${num(n)} students</h3><p class="muted">Reach the target at this year's student count by spending less.</p>`;
    if (need <= 0) c += `<div class="big">No cut needed</div><p>Our cost is already ${inr(T - b.cost)} below the target.</p>`;
    else {
      c += `<div class="big">Cut ${pct(need, b.cost)} of costs</div><p>${inr(b.cost)} down to ${inr(T)}: ${inr(need)} less per student a year, or <b>${inrS(need * n)}</b> less a year in total.</p>`;
      if (!reached) {
        const all = Object.fromEntries(A.ITEMS.map(i => [i.id, i.cap / 100])), gAll = A.growTo(p, S, T, all);
        c += `<p>${ui.cutMode === "auto" ? "Even with every area at its limit" : "With your cuts"} we are ${inr(after.cost - T)} short. ${isFinite(gAll) ? `With every area cut to its limit, the target is reached at <b>${num(gAll)} students</b> (${when(A.monthsTo(gAll, S))}): grow and cut together.` : ""}</p>`;
      }
    }
    $("pathB").innerHTML = c;

    $("cutSub").textContent = ui.cutMode === "auto"
      ? "Automatic plan: the easiest and least harmful cuts first (startup credits, servers, AI), team pay last. Each area stops at a realistic limit. Drag any slider to make your own plan."
      : "Your own plan: drag the sliders. Each slider stops at the realistic limit for that area.";
    A.ITEMS.forEach(it => {
      const row = after.items.find(i => i.id === it.id), r = $("cr-" + it.id);
      $("cb-" + it.id).textContent = inr(row.before);
      $("cp-" + it.id).textContent = row.cut ? Math.round(row.cut * 100) + "%" : "–";
      $("ca-" + it.id).textContent = inr(row.value);
      if (document.activeElement !== r) r.value = Math.round(row.cut * 100);
    });
    $("cbT").textContent = inr(b.cost);
    $("cpT").textContent = pct(b.cost - after.cost, b.cost);
    $("caT").textContent = inr(after.cost);
    const saved = b.cost - after.cost;
    $("cutResult").innerHTML = !anyCut(cuts) ? "" : `<div class="${reached ? "ok" : "warn"}">${reached ? `Target met: cost per student falls to <b>${inr(after.cost)}</b>.` : `Cost per student falls to <b>${inr(after.cost)}</b>, ${inr(after.cost - T)} above the target.`} Profit per student rises from ${inr(b.profit)} to <b>${inr(after.profit)}</b> (${inrS(saved * n)} more a year at ${num(n)} students). Break-even moves from ${isFinite(be) ? num(be) : "never"} to <b>${isFinite(beAfter) ? num(beAfter) : "never"} students</b>.</div>`;
  }

  function drawChart(p, n, b, be) {
    const W = 680, H = 300, ml = 60, mr = 90, mt = 16, mb = 38;
    const cuts = currentCuts(), showCut = anyCut(cuts);
    const x0 = Math.max(100, Math.min(500, S.collegeSize)), x1 = Math.min(200000, Math.max(20000, n * 1.6, isFinite(be) ? be * 1.3 : 0));
    const K = 90, xs = Array.from({ length: K + 1 }, (_, i) => Math.round(x0 + (x1 - x0) * i / K));
    const cost = xs.map(x => A.breakdown(p, S, x).cost), cut = showCut ? xs.map(x => A.breakdown(p, S, x, cuts).cost) : [];
    const T = S.costTarget, price = b.price;
    const y1 = Math.max(price * 1.8, T * 1.4, b.cost * 1.5), y0 = 0;
    const sx = x => ml + (x - x0) / (x1 - x0) * (W - ml - mr), sy = v => mt + (y1 - Math.min(v, y1 * 1.02)) / (y1 - y0) * (H - mt - mb);
    const nice = (a, z, k) => { const st = Math.pow(10, Math.floor(Math.log10((z - a) / k))), m = [1, 2, 2.5, 5, 10].find(m => (z - a) / (st * m) <= k) * st, out = []; for (let v = Math.ceil(a / m) * m; v <= z; v += m) out.push(v); return out; };
    const path = arr => arr.map((v, i) => `${i ? "L" : "M"}${sx(xs[i]).toFixed(1)} ${sy(v).toFixed(1)}`).join("");
    let s = `<defs><clipPath id="clip"><rect x="${ml}" y="${mt - 2}" width="${W - ml - mr}" height="${H - mt - mb + 2}"/></clipPath></defs><g font-size="12" fill="var(--mute)" font-family="Inter,sans-serif">`;
    nice(y0, y1, 5).forEach(v => { s += `<line x1="${ml}" x2="${W - mr}" y1="${sy(v)}" y2="${sy(v)}" stroke="var(--line)"/><text x="${ml - 8}" y="${sy(v) + 4}" text-anchor="end">₹${num(v)}</text>`; });
    nice(x0, x1, 5).forEach(v => { if (v >= x0) s += `<text x="${sx(v)}" y="${H - mb + 20}" text-anchor="middle">${num(v)}</text>`; });
    s += `<text x="${W - mr}" y="${H - 2}" text-anchor="end">students on AceFluent</text></g>`;
    const lab = (y, txt, col) => `<text x="${W - mr + 8}" y="${y + 4}" font-size="12" font-weight="600" fill="${col}" font-family="Inter,sans-serif">${txt}</text>`;
    s += `<line x1="${ml}" x2="${W - mr}" y1="${sy(T)}" y2="${sy(T)}" stroke="var(--mute)" stroke-width="1.5" stroke-dasharray="5 4"/>`;
    s += `<line x1="${ml}" x2="${W - mr}" y1="${sy(price)}" y2="${sy(price)}" stroke="var(--good)" stroke-width="2.5"/>`;
    if (n >= x0 && n <= x1) s += `<line x1="${sx(n)}" x2="${sx(n)}" y1="${mt}" y2="${H - mb}" stroke="var(--mute)"/><text x="${sx(n) + 4}" y="${mt + 10}" font-size="12" fill="var(--mute)">end of this year</text>`;
    s += `<g clip-path="url(#clip)"><path d="${path(cost)}" fill="none" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round"/>`;
    if (showCut) s += `<path d="${path(cut)}" fill="none" stroke="var(--cut)" stroke-width="2.5" stroke-linejoin="round"/>`;
    s += `</g>`;
    if (isFinite(be) && be >= x0 && be <= x1) s += `<circle cx="${sx(be)}" cy="${sy(price)}" r="5" fill="var(--good)" stroke="var(--bg)" stroke-width="2"/><text x="${sx(be)}" y="${sy(price) - 10}" font-size="12" font-weight="600" text-anchor="middle" fill="var(--ink)">Break-even ${num(be)}</text>`;
    const ends = [{ y: sy(price), t: `Price ${inr(price)}`, c: "var(--good)" }, { y: sy(T), t: `Target ${inr(T)}`, c: "var(--mute)" }, { y: sy(cost[K]), t: "Our cost", c: "var(--ink)" }];
    if (showCut) ends.push({ y: sy(cut[K]), t: "With cuts", c: "var(--cut)" });
    ends.sort((a, c) => a.y - c.y); for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
    ends.forEach(e => s += lab(e.y, e.t, e.c));
    s += `<line id="cross" x1="0" x2="0" y1="${mt}" y2="${H - mb}" stroke="var(--ink)" visibility="hidden"/><rect id="hit" x="${ml}" y="${mt}" width="${W - ml - mr}" height="${H - mt - mb}" fill="transparent"/>`;
    const svg = $("chart"); svg.innerHTML = s;
    $("chartSub").textContent = `Our cost for one student (${A.plan(p).name} plan) falls as more students join, because servers, team and office are shared. Where the black cost line drops below the green price line, we break even.`;
    $("chartLegend").innerHTML = `<span><i class="ln" style="border-color:var(--ink)"></i>Our cost per student</span><span><i class="ln" style="border-color:var(--good)"></i>Price</span><span><i class="ln" style="border-color:var(--mute);border-top-style:dashed"></i>Your target cost</span>` + (showCut ? `<span><i class="ln" style="border-color:var(--cut)"></i>Cost with the planner's cuts</span>` : "");
    const tip = $("tip"), hit = svg.querySelector("#hit"), cross = svg.querySelector("#cross");
    hit.addEventListener("pointermove", e => {
      const bb = svg.getBoundingClientRect(), px = (e.clientX - bb.left) / bb.width * W, i = Math.max(0, Math.min(K, Math.round((px - ml) / (W - ml - mr) * K)));
      cross.setAttribute("x1", sx(xs[i])); cross.setAttribute("x2", sx(xs[i])); cross.setAttribute("visibility", "visible");
      tip.hidden = false;
      tip.innerHTML = `<b>${num(xs[i])} students</b>Our cost: ${inr(cost[i])}${showCut ? `<br>With cuts: ${inr(cut[i])}` : ""}<br>Profit per student: ${inr(price - cost[i])}`;
      const left = sx(xs[i]) / W * bb.width; tip.style.left = Math.max(0, Math.min(left + 12, bb.width - tip.offsetWidth - 4)) + "px"; tip.style.top = "8px";
    });
    hit.addEventListener("pointerleave", () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); });
  }

  // ---- College view: price and value only, no internal costs ----
  function renderCollege() {
    const sc = { ...S, pay: ui.cPay }, n = ui.cN, P = A.plan(ui.cPlan), pr = A.price(ui.cPlan, sc, n), e = A.entitlements(ui.cPlan, sc);
    seg("cPlanSeg", A.PLANS.map(x => [x.id, x.name]), ui.cPlan, v => ui.cPlan = v);
    seg("cPaySeg", [["year", S.yearlyDisc > 0 ? `Yearly (save ${S.yearlyDisc}%)` : "Yearly"], ["sem", "Each semester"]], ui.cPay, v => ui.cPay = v);
    chips("cChips", [250, 500, 1000, 2000], n, v => ui.cN = v);
    const marked = e.tests + e.speaking + e.writing + e.gd + e.relay + e.levelUp + e.classTests, total = pr.price * n;
    $("cTitle").textContent = `${P.name} plan for ${num(n)} students`;
    $("cAnswer").textContent = `${inr(pr.price)} per student a year. That is ${inr(pr.price / 12)} a month, less than ${inr2(Math.ceil(pr.price / 365 * 100) / 100)} a day.`;
    $("cK1").textContent = inr(pr.price);
    $("cK2").textContent = inr2(pr.price / 365);
    $("cK3").textContent = inrS(ui.cPay === "sem" ? total / 2 : total);
    $("cK3L").textContent = ui.cPay === "sem" ? "for your college each semester" : "for your college a year";
    $("cK4").textContent = inr2(pr.price / marked);
    const notes = [];
    if (pr.off) notes.push(`Includes the ${(A.OFFERS.find(o => o.id === S.offer) || {}).name.toLowerCase()}: list price ${inr(pr.list)}, you pay ${pr.off}% less.`);
    if (pr.yr) notes.push(`Paying for the year upfront saves ${pr.yr}%.`);
    if (pr.topup > 0) notes.push(`Minimum fee of ${inr(S.minFee)} a year applies to colleges with fewer than ${num(Math.ceil(S.minFee / Math.max(1, pr.disc)))} students.`);
    notes.push("Prices exclude GST (18%).");
    $("cOffer").innerHTML = `<div class="info">${notes.join(" ")}</div>`;
    const cur = parseFloat(ui.cCurrent);
    $("cSave").innerHTML = !(cur > 0) ? "" : cur > pr.price
      ? `<div class="ok">You save <b>${inr(cur - pr.price)} per student</b> (${pct(cur - pr.price, cur)} less), or <b>${inrS((cur - pr.price) * n)}</b> a year for ${num(n)} students, and every student gets AI-marked speaking and writing practice.</div>`
      : `<div class="info">AceFluent costs ${inr(pr.price - cur)} more per student a year, and adds ${num(marked)} AI-marked activities and a CEFR certificate for every student.</div>`;
    $("cEntSub").textContent = `${P.name} plan, per student. Every speaking and writing answer is marked by AI with feedback.`;
    $("cEnt").innerHTML = [[e.tests, "CEFR assessment tests", `plus ${e.retakes} retakes if an attempt fails`], [e.speaking, "Speaking practices", "AI-marked, with feedback"], [e.writing, "Writing practices", "AI-marked, with feedback"], [e.gd, "Group discussions", "live, AI-marked"], [e.relay, "Story Relay sessions", "team speaking game"], [e.levelUp + e.classTests, "Quizzes and class tests", `${e.levelUp} level-up, ${e.classTests} class tests`], ["Unlimited", "Courses", "Reading, listening, grammar, vocabulary"], ["Included", "Certificates and analytics", "CEFR certificate, faculty dashboards"]]
      .map(([v, a, d]) => `<div><b>${typeof v === "number" ? num(v) : v}</b><span>${a}</span><span>${d}</span></div>`).join("");
    $("cPlans").innerHTML = A.PLANS.map(x => {
      const y = A.price(x.id, sc, n), q = A.entitlements(x.id, sc);
      return `<button type="button" class="plan${x.id === ui.cPlan ? " on" : ""}" data-v="${x.id}" aria-pressed="${x.id === ui.cPlan}"><h3>${x.name}</h3><div class="tag">${x.tag}</div><ul><li>${q.tests} CEFR tests a year (+${q.retakes} retakes)</li><li>${q.speaking} speaking + ${q.writing} writing practices a year</li><li>${q.gd} group discussions, ${q.relay} Story Relay sessions</li><li>${q.levelUp + q.classTests} quizzes and class tests</li><li>All courses, certificates and analytics</li></ul><div class="pr">${inr(y.price)}</div>${y.price < y.list ? `<div class="was">${inr(y.list)} list</div>` : ""}<div class="tag">per student a year, ${inr2(y.price / 365)} a day${y.topup > 0 ? " (min college fee)" : ""}</div></button>`;
    }).join("");
    $("cPlans").querySelectorAll(".plan").forEach(el => el.onclick = () => { ui.cPlan = el.dataset.v; render(); });
  }

  render();
})();
