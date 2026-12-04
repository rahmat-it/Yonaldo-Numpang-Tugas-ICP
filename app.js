"use strict";
// =====================================================================
// 0. DISCIPLINES (from the assignment slides 27-33)
// =====================================================================
const DISC = [
  { id: "overview", name: "Overview", c: "--brand-2" },
  { id: "civil", name: "Civil Eng.", full: "Civil Engineering", slide: 27, c: "--civil", focus: "Structural & Building Integration",
    tasks: [["Design BIPV placement on roof & facade", "civPlace"], ["Analyze structural loads (dead, wind)", "windCalc"],
            ["Analyze material replacement (tiles, glass, cladding)", "civMat"], ["Ensure waterproofing, durability, safety", "civCheck"],
            ["Output: section detail of BIPV integration", "civCheck"], ["Output: material comparison analysis", "civBars"]] },
  { id: "elec", name: "Electrical Eng.", full: "Electrical Engineering", slide: 28, c: "--elec", focus: "PV System Design",
    tasks: [["Calculate daily energy demand", "elSizing"], ["Calculate required PV capacity (kWp)", "elSizing"],
            ["Determine number of modules & inverter sizing", "elInv"], ["Design grid-connected / hybrid system", "strings"],
            ["Basic wiring diagram", "strings"], ["Output: energy production estimation", "elProd"]] },
  { id: "mech", name: "Mechanical Eng.", full: "Mechanical Engineering", slide: 29, c: "--mech", focus: "Thermal & Mechanical Performance",
    tasks: [["Analyze temperature effects on PV efficiency", "cTemp"], ["Design cooling or ventilation system", "mechRec"],
            ["Evaluate heat transfer in facade/roof", "heatSvg"], ["Output: thermal analysis", "mechCalc"],
            ["Output: efficiency improvement proposal", "mechRec"]] },
  { id: "arch", name: "Architecture", full: "Architecture", slide: 30, c: "--arch", focus: "Aesthetic & Functional Design",
    tasks: [["Design building concept with BIPV", "archSvg"], ["Ensure visual aesthetics & daylighting", "archTiles"],
            ["Select colour, transparency, layout", "archLayout"], ["Output: facade visualization", "archSvg"],
            ["Output: concept explanation", "archConcept"]] },
  { id: "ind", name: "Industrial Eng.", full: "Industrial Engineering", slide: 31, c: "--ind", focus: "Economic & Feasibility Analysis",
    tasks: [["Calculate LCOE, payback period, NPV", "indTable"], ["Analyze cost vs benefit & lifecycle cost", "indBars"],
            ["Propose cost optimization strategy", "indRec"], ["Output: financial feasibility conclusion", "indTiles"]] },
  { id: "inf", name: "Informatics Eng.", full: "Informatics Engineering", slide: 32, c: "--inf", focus: "Smart Integration System",
    tasks: [["Design Energy Management System (EMS)", "relays"], ["Design IoT-based monitoring", "mqtt"],
            ["Develop simple simulation / dashboard", "kpi"], ["Integrate PV + battery + load control", "relays"],
            ["Output: control logic explanation", "log"]] },
  { id: "bio", name: "Biology", full: "Biology", slide: 33, c: "--bio", focus: "Ecological Impact, Microclimate & Bio-Integration",
    tasks: [["Analyze shading & thermal effects on urban microclimate", "bioMicro"], ["Analyze impact on birds, pollinators, vegetation", "bioMicro"],
            ["Evaluate biosolar roofs", "bioBiosolar"], ["Evaluate bird-collision mitigation", "bioMicro"],
            ["Assess life-cycle benefits vs toxicity/recycling", "bioBars"]] },
];

// =====================================================================
// 1. SHARED BUILDING + EMS MODEL (same as ems_simulation.py)
// =====================================================================
const DEFAULTS = { pv: 20, bat: 30 };
const P = { E_DAY: 71.8, H: 4.5, PR: 0.85, INV: 20, SOC_MIN: 0.20, SOC_MAX: 0.95, P_BAT: 10, ETA: 0.95,
            BUY: 0.12, SELL: 0.05, PV: DEFAULTS.pv, BAT: DEFAULTS.bat };
const MOD = { wp: 400, area: 1.94, vmp: 37.0, imp: 10.81, voc: 45.0, isc: 11.4, bVoc: -0.0028, gamma: -0.0035 };
const TASKS = [
  { name: "Water pump & tank filling", power: 2.0, duration: 2, defaultStart: 18, earliest: 8, deadline: 20 },
  { name: "EV / e-bike charging",      power: 3.0, duration: 2, defaultStart: 19, earliest: 9, deadline: 22 },
  { name: "Laundry & dishwasher",      power: 2.4, duration: 1, defaultStart: 20, earliest: 9, deadline: 21 },
];
const SHAPE = [1.6,1.5,1.5,1.5,1.6,2.0,2.6,3.2,3.6,3.8,3.9,4.0,3.9,3.9,3.8,3.6,3.4,3.6,4.0,4.2,3.8,3.0,2.3,1.8];
const HOURS = [...Array(24).keys()];
const sum = a => a.reduce((x, y) => x + y, 0);

function irradiance() {                     // kWh/m2 in each hour (= mean kW/m2)
  const g = HOURS.map(h => Math.max(0, Math.sin(Math.PI * (h + 0.5 - 6) / 12)));
  const gs = sum(g); return g.map(v => v / gs * P.H);
}
const pvProfile = () => irradiance().map(v => Math.min(P.PV * v * P.PR, P.INV));
function baseLoad() {
  const deferE = sum(TASKS.map(t => t.power * t.duration)), s = sum(SHAPE);
  return SHAPE.map(v => v / s * (P.E_DAY - deferE));
}
const ambient = h => 27.5 + 4.5 * Math.cos(2 * Math.PI * (h - 15) / 24);   // Medan typical 23-32 °C

function scheduleTasks(pv, base) {
  const surplus = pv.map((v, h) => v - base[h]), sched = {};
  [...TASKS].sort((a, b) => b.power - a.power).forEach(t => {
    let best = t.earliest, bestV = -1e9;
    for (let s = t.earliest; s <= t.deadline - t.duration; s++) {
      let v = 0; for (let k = 0; k < t.duration; k++) v += Math.min(surplus[s + k], t.power);
      if (v > bestV) { best = s; bestV = v; }
    }
    sched[t.name] = best; for (let k = 0; k < t.duration; k++) surplus[best + k] -= t.power;
  });
  return sched;
}
const running = (t, h, sched) => sched[t.name] <= h && h < sched[t.name] + t.duration;

function emsStep(pPv, pLoad, soc) {
  const r = { charge: 0, discharge: 0, imp: 0, exp: 0, mode: "" }, net = pPv - pLoad;
  if (net >= 0) {
    const room = (P.SOC_MAX * P.BAT - soc) / P.ETA;
    r.charge = Math.min(net, P.P_BAT, Math.max(room, 0)); soc += r.charge * P.ETA; r.exp = net - r.charge;
    r.mode = r.charge > 1e-9 ? "SURPLUS-CHARGE" : "SURPLUS-EXPORT";
  } else {
    const need = -net, avail = (soc - P.SOC_MIN * P.BAT) * P.ETA;
    r.discharge = Math.min(need, P.P_BAT, Math.max(avail, 0)); soc -= r.discharge / P.ETA; r.imp = need - r.discharge;
    r.mode = r.discharge > 1e-9 ? "DEFICIT-BATTERY" : "DEFICIT-GRID";
  }
  r.soc = soc; return r;
}
function simulate(useEms, soc0 = 0.5) {
  const pv = pvProfile(), base = baseLoad();
  const sched = useEms ? scheduleTasks(pv, base) : Object.fromEntries(TASKS.map(t => [t.name, t.defaultStart]));
  let soc = soc0 * P.BAT;
  const rows = HOURS.map(h => {
    const defer = sum(TASKS.filter(t => running(t, h, sched)).map(t => t.power)), load = base[h] + defer;
    let st;
    if (useEms && P.BAT > 0) { st = emsStep(pv[h], load, soc); soc = st.soc; }
    else { const net = pv[h] - load;
      st = { charge: 0, discharge: 0, imp: Math.max(-net, 0), exp: Math.max(net, 0),
             mode: useEms ? (net >= 0 ? "SURPLUS-EXPORT" : "DEFICIT-GRID") : "NO-EMS" }; }
    return { hour: h, pv: pv[h], load, defer, charge: st.charge, discharge: st.discharge,
             imp: st.imp, exp: st.exp, soc: P.BAT > 0 ? soc / P.BAT * 100 : 0, mode: st.mode };
  });
  return { rows, sched };
}
function steadyState() { let soc = 0.5, res; for (let i = 0; i < 10; i++) { res = simulate(true, soc); soc = res.rows[23].soc / 100; } return res; }
function kpi(rows) {
  const pv = sum(rows.map(r => r.pv)), load = sum(rows.map(r => r.load)), imp = sum(rows.map(r => r.imp)), exp = sum(rows.map(r => r.exp));
  return { pv, load, imp, exp, sc: (pv - exp) / pv * 100, ss: (load - imp) / load * 100,
           peak: Math.max(...rows.map(r => r.imp)), cost: imp * P.BUY - exp * P.SELL };
}

// =====================================================================
// 2. DISCIPLINE MODELS
// =====================================================================
const S = { emsOn: true, hour: 12, tab: "overview", timer: null, windV: 30, vent: true, bioRoof: false,
            layout: "rf", color: "navy", transp: 0.2,
            eco: { pv: 1.2, bat: 350, price: 0.12, rate: 5, repl: true }, ef: 0.8, lc: 40 };
let RES = {};

function layoutSplit() {          // modules on roof / facade / canopy
  const n = Math.round(P.PV * 1000 / MOD.wp);
  if (S.layout === "roof") return { n, roof: n, fac: 0, can: 0 };
  if (S.layout === "rfc") { const fac = Math.round(n * 0.24), can = Math.round(n * 0.16); return { n, roof: n - fac - can, fac, can }; }
  const fac = Math.round(n * 0.4); return { n, roof: n - fac, fac, can: 0 };
}

function thermal() {
  const g = irradiance();
  const nRoof = 45, nFac = S.vent ? 47 : 58, dRoof = S.bioRoof ? 2.5 : 0;
  const rows = HOURS.map(h => {
    const G = g[h] * 1000, Ta = ambient(h);
    const roof = Ta - dRoof + (nRoof - 20) / 800 * G, fac = Ta + (nFac - 20) / 800 * G;
    return { Ta, G, roof, fac };
  });
  const sp = layoutSplit();
  const wRoof = (sp.roof + sp.can) / sp.n, wFac = sp.fac / sp.n;
  const factor = key => sum(rows.map(r => r.G * (1 + MOD.gamma * (r[key] - 25)))) / sum(rows.map(r => r.G));
  const fRoof = factor("roof"), fFac = factor("fac");
  const fTot = wRoof * fRoof + wFac * fFac;
  return { rows, fRoof, fFac, fTot, wRoof, wFac, nFac };
}
function thermalFor(vent, bio) { const a = S.vent, b = S.bioRoof; S.vent = vent; S.bioRoof = bio; const t = thermal(); S.vent = a; S.bioRoof = b; return t; }

function economics() {
  const e = S.eco, n = 20, r = e.rate / 100, AF = (1 - Math.pow(1 + r, -n)) / r;
  const sp = layoutSplit();
  const pvKWhYear = sum(RES.with.rows.map(x => x.pv)) * 365;
  const loadYear = sum(RES.with.rows.map(x => x.load)) * 365;
  const costYear = rows => { const k = kpi(rows); return (k.imp * e.price - k.exp * P.SELL) * 365; };
  const base = loadYear * e.price;
  const savA = base - costYear(RES.no.rows), savB = base - costYear(RES.with.rows);
  const pvCost = e.pv * P.PV * 1000;
  const credit = sp.roof * MOD.area * 40 + (sp.fac + sp.can) * MOD.area * 100;   // replaced tiles $40/m2, glass/cladding $100/m2
  const batCost = e.bat * P.BAT, ems = P.BAT > 0 ? 800 : 0, om = 0.01 * pvCost;
  const replF = e.repl && P.BAT > 0 ? 0.6 / Math.pow(1 + r, 12) : 0;
  const invA = pvCost - credit, invB = invA + batCost + ems;
  const mk = (inv, sav, extraPV, extraNom) => ({
    inv, sav, net: sav - om,
    lcoe: (inv + om * n + extraNom) / (pvKWhYear * n),
    payback: inv / Math.max(sav - om, 1e-9),
    npv: (sav - om) * AF - inv - extraPV,
    life: inv + om * n + extraNom,
  });
  const A = mk(invA, savA, 0, 0);
  const B = mk(invB, savB, batCost * replF, e.repl && P.BAT > 0 ? batCost * 0.6 : 0);
  const cash = (o, extraYear12) => { let c = -o.inv, out = [c];
    for (let y = 1; y <= n; y++) { c += o.net / Math.pow(1 + r, y); if (y === 12) c -= extraYear12 / Math.pow(1 + r, 12); out.push(c); } return out; };
  const beBat = P.BAT > 0 ? ((savB - savA) * AF - ems) / (P.BAT * (1 + replF)) : 0;
  return { A, B, AF, n, r, pvCost, credit, batCost, ems, om, base, pvKWhYear,
           cashA: cash(A, 0), cashB: cash(B, e.repl && P.BAT > 0 ? batCost * 0.6 : 0), beBat };
}

// =====================================================================
// 3. HELPERS
// =====================================================================
const $ = id => document.getElementById(id);
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const f = (v, d = 1) => Number(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const usd = v => (v < 0 ? "-$" : "$") + f(Math.abs(v), 0);
const hh = h => String(h).padStart(2, "0") + ":00";
const tile = (k, v, s, c) => `<div class="tile" style="--c:var(${c})"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`;
const hbar = (label, val, max, color, txt) =>
  `<div class="hbar" style="--c:${color}"><span>${label}</span><div><div class="bar" style="width:${Math.max(0, val) / max * 100}%"></div></div><b>${txt}</b></div>`;

function setupCanvas(cv) {
  // keep the design height in data-h: cv.height below is in device pixels and must never be read back as CSS height
  if (!cv.dataset.h) cv.dataset.h = cv.getAttribute("height");
  const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = +cv.dataset.h;
  cv.width = w * dpr; cv.height = h * dpr; cv.style.height = h + "px";
  const ctx = cv.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.font = "12px Segoe UI, system-ui, sans-serif";
  return { ctx, w, h };
}
function niceStep(range) { const raw = range / 5, p = Math.pow(10, Math.floor(Math.log10(raw))); const m = raw / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; }
// generic chart frame: n slots on x, y range [y0,y1]
function frame(ctx, w, h, pad, n, y0, y1, yLabel, xLabel, every = 2, fmtX = i => String(i).padStart(2, "0")) {
  const step = niceStep(y1 - y0), lo = Math.floor(y0 / step) * step, hi = Math.ceil(y1 / step) * step;
  ctx.strokeStyle = css("--line"); ctx.fillStyle = css("--muted"); ctx.lineWidth = 1;
  const Y = v => pad.t + (h - pad.t - pad.b) * (1 - (v - lo) / (hi - lo));
  for (let v = lo; v <= hi + 1e-9; v += step) {
    ctx.beginPath(); ctx.moveTo(pad.l, Y(v)); ctx.lineTo(w - pad.r, Y(v)); ctx.stroke();
    ctx.textAlign = "right"; ctx.fillText(Math.abs(v) >= 1000 ? f(v / 1000, 0) + "k" : f(v, step < 1 ? 1 : 0), pad.l - 6, Y(v) + 4);
  }
  const cw = (w - pad.l - pad.r) / n; ctx.textAlign = "center";
  for (let i = 0; i < n; i += every) ctx.fillText(fmtX(i), pad.l + cw * (i + 0.5), h - pad.b + 16);
  ctx.save(); ctx.translate(12, pad.t + (h - pad.t - pad.b) / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = "center"; ctx.fillText(yLabel, 0, 0); ctx.restore();
  if (xLabel) { ctx.textAlign = "right"; ctx.fillText(xLabel, w - pad.r, h - 2); }
  return { Y, cw, lo, hi };
}
function hourCursor(ctx, pad, h, cw) {
  const x = pad.l + cw * (S.hour + 0.5);
  ctx.strokeStyle = css("--brand"); ctx.setLineDash([4, 4]); ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x, pad.t); ctx.lineTo(x, h - pad.b); ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1;
}
function line(ctx, data, X, Y, color, width = 2.5, dash) {
  ctx.strokeStyle = color; ctx.lineWidth = width; if (dash) ctx.setLineDash(dash);
  ctx.beginPath(); data.forEach((v, i) => i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v))); ctx.stroke();
  ctx.setLineDash([]); ctx.lineWidth = 1;
}

// =====================================================================
// 4. RENDER
// =====================================================================
const cur = () => (S.emsOn ? RES.with : RES.no);

function recompute() { RES.with = steadyState(); RES.no = simulate(false); render(); }

function render() {
  const { rows } = cur(), r = rows[S.hour];
  $("clock").textContent = hh(S.hour); $("hourVal").textContent = hh(S.hour); $("hour").value = S.hour;
  const b = $("modeBadge"); b.textContent = r.mode;
  b.className = "badge " + (r.mode === "NO-EMS" ? "noems" : r.mode.startsWith("SURPLUS") ? "surplus" : r.mode === "DEFICIT-BATTERY" ? "battery" : "grid");
  ({ overview: renderOverview, civil: renderCivil, elec: renderElec, mech: renderMech, arch: renderArch,
     ind: renderInd, inf: renderInf, bio: renderBio })[S.tab]();
  renderInsights(); updatePresBar(); writeHash();
}

// ---------- INSIGHTS: rule-based warnings + what to do ----------
// level: bad (act now) | warn (watch) | ok (good, use it) | info
function insights() {
  const out = [], add = (lv, d, title, action) => out.push({ lv, d, title, action });
  const { rows } = cur(), r = rows[S.hour], th = thermal(), t = th.rows[S.hour], hasBat = S.emsOn && P.BAT > 0;
  const kW = kpi(RES.with.rows), kN = kpi(RES.no.rows);
  const lossFac = -MOD.gamma * 100 * (t.fac - 25);
  // --- thermal (Mechanical; the EMS drives the fan) ---
  if (t.G > 0 && t.fac > 55) add("bad", "mech", `Facade module ${f(t.fac, 0)} °C - overheating`,
    `<b>Switch on the cavity fan</b> and check that the bottom inlet / top outlet vents are not blocked. Output is down about ${f(lossFac, 0)} % at this hour.`);
  else if (t.G > 0 && t.fac > 45) add("warn", "mech", `Module temperature rising: facade ${f(t.fac, 0)} °C, roof ${f(t.roof, 0)} °C`,
    S.vent ? `Losing about ${f(lossFac, 0)} % power to heat. Keep vents clear; if it passes 55 °C the EMS starts the fan.`
           : `<b>Open the ventilation cavity</b> - the closed cavity costs about ${f(-MOD.gamma * 100 * (58 - 47) / 800 * t.G, 1)} % extra output now.`);
  if (!S.vent) add("warn", "mech", "Facade cavity is closed", `Use the <b>Ventilated</b> option: lower module temperature and less heat passed into the room.`);
  if (t.G > 500 && !S.bioRoof) add("info", "bio", `Exposed roof would reach about ${f(t.Ta + 0.045 * t.G, 0)} °C now`,
    `Plants under the roof PV (biosolar roof) keep the roof near ${f(t.Ta + 1, 0)} °C and cool the modules - tick <b>Biosolar green roof</b> in the Mechanical view.`);
  // --- energy / EMS (Informatics, Electrical) ---
  if (!S.emsOn) add("bad", "inf", "EMS is OFF - loads run at fixed times",
    `Grid import ${f(kN.imp)} kWh/day instead of ${f(kW.imp)}. <b>Turn EMS ON</b> to save about $${f(kN.cost - kW.cost, 2)}/day ($${f((kN.cost - kW.cost) * 365, 0)}/yr).`);
  if (r.imp > 8) add("bad", "inf", `Grid import peak ${f(r.imp, 1)} kW (> 8 kW limit)`,
    `<b>Shed the air conditioner</b> for this hour and postpone deferrable loads; consider a larger battery.`);
  else if (r.imp > 0.5 && r.pv > 0.5) add("warn", "inf", `Buying ${f(r.imp, 1)} kW from the grid in daylight`,
    `Load exceeds PV now. Move flexible loads to the surplus hours (about 10:00-14:00).`);
  if (hasBat && r.soc <= 25) add("warn", "inf", `Battery low - SOC ${f(r.soc, 0)} %`,
    `Battery stops at 20 % to protect its life. <b>Avoid starting heavy loads</b> until the sun recharges it (from about 08:00).`);
  if (hasBat && r.soc >= 94 && r.exp > 0.5) add("ok", "inf", `Battery full and ${f(r.exp, 1)} kW exported at $${P.SELL}/kWh`,
    `Selling is cheap. <b>Use the surplus now</b>: pre-cool the building, fill the water tank, charge vehicles.`);
  else if (r.exp > 0.5) add("ok", "elec", `PV surplus ${f(r.exp, 1)} kW going to the grid`,
    hasBat ? `Battery is charging at its limit; run extra flexible loads now.` : `No battery: <b>run deferrable loads now</b> or add storage to keep this energy.`);
  if (r.pv < 0.05 && hasBat && r.discharge > 0) add("info", "inf", `Night: battery supplying ${f(r.discharge, 1)} kW`,
    `Normal operation. The EMS keeps the battery above 20 %; the grid covers the rest.`);
  if (P.BAT === 0) add("warn", "elec", "No battery installed", `Self-sufficiency is ${f(kW.ss, 0)} %. A 30 kWh battery raises it to about 93 %.`);
  if (P.PV < 18) add("warn", "elec", `Array ${P.PV} kWp is below the 18-20 kWp sizing range`, `PV covers only ${f(kW.pv / P.E_DAY * 100, 0)} % of daily demand. Use at least 18 kWp.`);
  // --- structure (Civil) ---
  const w = windCalc();
  if (S.windV >= 40) add("bad", "civil", `Design wind ${S.windV} m/s - uplift ${f(w.pRoof, 2)} kPa`,
    `${f(w.fClamp, 2)} kN per clamp. <b>Use 6 clamps per module</b> and check anchor pull-out on the purlins.`);
  else if (w.pRoof > 0.17) add("info", "civil", `Wind uplift ${f(w.pRoof, 2)} kPa exceeds module self-weight`,
    `Modules must be mechanically fixed (no ballast-only mounting). Inspect clamps after storms.`);
  // --- design (Architecture) ---
  const sp = layoutSplit(), ao = archOut();
  if (sp.fac && S.transp === 0) add("warn", "arch", "Opaque PV facade - no daylight through it", `Choose 20 % transparency for daylight with little energy loss.`);
  if (sp.fac && S.transp >= 0.4) add("info", "arch", "40 % transparent glazing", `Bright interior but less output; check glare and solar heat gain on the west side.`);
  if (COLORS[S.color][1] < 1) add("info", "arch", `${COLORS[S.color][2]} modules lose about 12 % output`, `Use coloured modules only on visible facades; keep the roof blue-black.`);
  if (ao.rel < 0.75) add("warn", "arch", `Design reaches only ${f(ao.rel * 100, 0)} % of optimal output`, `Move more modules to the roof or canopy, where yield is higher.`);
  // --- economics (Industrial) ---
  const e = economics();
  if (e.B.npv < 0) add("bad", "ind", `NPV negative (${usd(e.B.npv)}) - not feasible`, `Lower cost, seek incentives, or start with PV + EMS and add the battery later.`);
  else add("ok", "ind", `Feasible: NPV ${usd(e.B.npv)}, payback ${f(e.B.payback, 1)} yr`, `Payback is within the 20-year life; keep O&amp;M and cleaning to protect yield.`);
  if (P.BAT > 0 && e.beBat < S.eco.bat) add("warn", "ind", `Battery price above break-even ($${f(Math.max(e.beBat, 0), 0)}/kWh)`, `The battery lowers NPV vs PV-only. Negotiate the price or delay the battery purchase.`);
  // --- ecology (Biology) ---
  add("ok", "bio", `${f(e.pvKWhYear * S.ef / 1000, 1)} t CO<sub>2</sub> avoided per year`, `Add native plants on the roof to multiply the ecological benefit.`);
  if (sp.fac && S.transp > 0) add("warn", "bio", "Transparent facade glass - bird collision risk", `Apply dot/line markings (max 5 x 10 cm spacing) or use matte anti-reflective glass.`);
  const order = { bad: 0, warn: 1, ok: 2, info: 3 };
  return out.sort((a, b) => order[a.lv] - order[b.lv]);
}
function renderInsights() {
  const all = insights();
  const html = list => list.length ? list.map(i => {
    const d = DISC.find(x => x.id === i.d);
    return `<div class="ins lv-${i.lv}"><span class="ic"></span><div class="tt"><span>${i.title}</span><span class="chip" style="--c:var(${d.c})">${d.name}</span></div><div class="ac">${i.action}</div></div>`;
  }).join("") : `<div class="ins lv-ok"><span class="ic"></span><div class="tt">All normal at this hour</div><div class="ac">No action needed.</div></div>`;
  document.querySelectorAll("[data-ins-hour]").forEach(x => x.textContent = "at " + hh(S.hour));
  if (S.tab === "overview") { $("insHourOv").textContent = "at " + hh(S.hour); $("insightsOv").innerHTML = html(all); return; }
  // a discipline view shows its own insights plus critical energy alerts that affect everyone
  const box = document.querySelector(`[data-ins="${S.tab}"]`);
  if (box) box.innerHTML = html(all.filter(i => i.d === S.tab || (i.lv === "bad" && i.d === "inf")));
}

// ---------- intro cards ----------
function renderIntros() {
  DISC.slice(1).forEach(d => {
    const el = $("intro" + d.id.charAt(0).toUpperCase() + d.id.slice(1));
    el.innerHTML = `<div class="who"><b>${d.full}</b><span class="badge">Assignment slide ${d.slide}</span><span class="muted">Focus: ${d.focus}</span></div>
      <ul class="tasks">${d.tasks.map(([t, a]) => `<li><a href="#${d.id}" data-scroll="${a}">${t}</a></li>`).join("")}</ul>`;
    el.insertAdjacentHTML("afterend", `<div class="card"><h2>Insights &amp; recommended actions - ${d.full} <span class="muted" data-ins-hour></span></h2><div data-ins="${d.id}"></div></div>`);
  });
}

// ---------- OVERVIEW ----------
function renderOverview() {
  const { rows } = cur(), r = rows[S.hour], k = kpi(rows), hasBat = S.emsOn && P.BAT > 0;
  $("ovTiles").innerHTML =
    tile("PV power now", f(r.pv, 2) + " kW", "Today " + f(k.pv) + " kWh", "--pv") +
    tile("Building load now", f(r.load, 2) + " kW", "Today " + f(k.load) + " kWh", "--load") +
    tile("Battery SOC", hasBat ? f(r.soc, 0) + " %" : "n/a", !hasBat ? "No battery in this scenario" : r.charge > 1e-9 ? "Charging " + f(r.charge, 2) + " kW" : r.discharge > 1e-9 ? "Discharging " + f(r.discharge, 2) + " kW" : "Idle", "--bat") +
    tile("Grid now", r.imp > 1e-9 ? "+" + f(r.imp, 2) + " kW" : r.exp > 1e-9 ? "-" + f(r.exp, 2) + " kW" : "0.00 kW", "Day import " + f(k.imp) + " kWh", "--grid") +
    tile("Self-sufficiency (day)", f(k.ss, 0) + " %", "Self-consumption " + f(k.sc, 0) + " %", "--brand-2");
  renderFlow(r, hasBat); drawPower(rows);
  // discipline summary cards
  const th = thermal(), eco = economics(), sp = layoutSplit();
  const co2 = eco.pvKWhYear * S.ef / 1000;
  const wind = windCalc();
  const cards = {
    civil: [f(0.5 - 0.17, 2) + " kN/m<sup>2</sup> lighter", `Roof dead load vs clay tiles | wind ${f(wind.pRoof, 2)} kPa`],
    elec: [`${sp.n} x 400 Wp`, `${f(P.PV, 0)} kWp | ${stringsOf(sp.n).ns} strings | ${f(eco.pvKWhYear / 1000, 1)} MWh/yr`],
    mech: [f(Math.max(...th.rows.map(x => x.fac)), 0) + " °C peak", `Facade module | thermal loss ${f((1 - th.fTot) * 100, 1)} %`],
    arch: [archOut().rel.toFixed(2) + "x output", `${({ roof: "Roof only", rf: "Roof + facade", rfc: "Roof + facade + canopy" })[S.layout]} | daylight ${f(S.transp * 90, 0)} %`],
    ind: [f(eco.B.payback, 1) + " yr payback", `NPV ${usd(eco.B.npv)} | LCOE $${f(eco.B.lcoe, 3)}/kWh`],
    inf: [r.mode, `Import ${f(RES.no ? kpi(RES.no.rows).imp : 0)} to ${f(kpi(RES.with.rows).imp)} kWh/day with EMS`],
    bio: [f(co2, 1) + " t CO<sub>2</sub>/yr", `avoided | about ${f(co2 * 1000 / 22, 0)} trees equivalent`],
  };
  $("dcards").innerHTML = DISC.slice(1).map(d => `<button class="dcard" style="--c:var(${d.c})" data-go="${d.id}">
      <div class="t">${d.full}</div><div class="m">${cards[d.id][0]}</div><div class="d">${cards[d.id][1]}</div>
      <div class="d" style="margin-top:6px">Focus: ${d.focus}</div></button>`).join("");
  document.querySelectorAll("[data-go]").forEach(btn => btn.onclick = () => go(btn.dataset.go));
}
function setFlow(id, kw, color, reverse) {
  const p = $(id);
  if (kw > 1e-6) { p.setAttribute("class", "live" + (reverse ? " rev" : "")); p.setAttribute("stroke", color); }
  else { p.setAttribute("class", ""); p.setAttribute("stroke", "none"); }
}
function renderFlow(r, hasBat) {
  $("nPv").textContent = f(r.pv, 2) + " kW"; $("nLoad").textContent = f(r.load, 2) + " kW";
  $("nBat").textContent = hasBat ? f(r.soc, 0) + " % | " + (r.charge > 1e-9 ? "+" + f(r.charge) : r.discharge > 1e-9 ? "-" + f(r.discharge) : "0.0") + " kW" : "not installed";
  $("nGrid").textContent = r.imp > 1e-9 ? "in " + f(r.imp, 2) + " kW" : r.exp > 1e-9 ? "out " + f(r.exp, 2) + " kW" : "0 kW";
  setFlow("fPv", r.pv, css("--pv"), false);
  setFlow("fBat", r.charge + r.discharge, css("--bat"), r.charge > 1e-9);
  setFlow("fGrid", r.imp + r.exp, r.imp > 1e-9 ? css("--grid") : css("--exp"), r.exp > 1e-9);
  setFlow("fLoad", r.load, css("--load"), false);
}
function drawPower(rows) {
  const { ctx, w, h } = setupCanvas($("cPower")), pad = { l: 44, r: 10, t: 10, b: 26 };
  const ymax = Math.max(10, ...rows.map(r => Math.max(r.pv, r.load, r.imp, r.exp)));
  const { Y, cw } = frame(ctx, w, h, pad, 24, 0, ymax, "Power (kW)");
  ctx.fillStyle = css("--pv") + "55"; ctx.strokeStyle = css("--pv"); ctx.beginPath(); ctx.moveTo(pad.l, Y(0));
  rows.forEach((r, i) => { ctx.lineTo(pad.l + cw * i, Y(r.pv)); ctx.lineTo(pad.l + cw * (i + 1), Y(r.pv)); });
  ctx.lineTo(pad.l + cw * 24, Y(0)); ctx.closePath(); ctx.fill(); ctx.stroke();
  rows.forEach((r, i) => { const x = pad.l + cw * i;
    if (r.imp > 1e-6) { ctx.fillStyle = css("--grid"); ctx.fillRect(x + cw * .12, Y(r.imp), cw * .36, Y(0) - Y(r.imp)); }
    if (r.exp > 1e-6) { ctx.fillStyle = css("--exp"); ctx.fillRect(x + cw * .52, Y(r.exp), cw * .36, Y(0) - Y(r.exp)); } });
  ctx.strokeStyle = css("--load"); ctx.lineWidth = 2.5; ctx.beginPath();
  rows.forEach((r, i) => { const x = pad.l + cw * i; i ? ctx.lineTo(x, Y(r.load)) : ctx.moveTo(x, Y(r.load)); ctx.lineTo(x + cw, Y(r.load)); });
  ctx.stroke(); ctx.lineWidth = 1; hourCursor(ctx, pad, h, cw);
}

// ---------- CIVIL ----------
function windCalc() {
  const q = 0.613 * 1.0 * 1.0 * 0.85 * S.windV * S.windV / 1000;      // kPa
  const pRoof = q * 1.2, pFac = q * 1.0;                              // roof suction GCp 1.2, facade 1.0
  return { q, pRoof, pFac, fMod: pRoof * MOD.area, fClamp: pRoof * MOD.area / 4 };
}
function renderCivil() {
  const sp = layoutSplit(), w = windCalc();
  const aRoof = sp.roof * MOD.area, aFac = sp.fac * MOD.area, aCan = sp.can * MOD.area;
  const saved = (0.50 - 0.17) * aRoof;
  $("civTiles").innerHTML =
    tile("BIPV area", f(aRoof + aFac + aCan, 0) + " m<sup>2</sup>", `${sp.n} modules x 1.94 m<sup>2</sup>`, "--civil") +
    tile("Roof dead load", "0.17 kN/m<sup>2</sup>", "BIPV + rails, vs 0.50 for clay tiles", "--civil") +
    tile("Roof load reduction", f(saved, 1) + " kN", `over ${f(aRoof, 0)} m<sup>2</sup> of roof`, "--ok") +
    tile("Wind uplift (roof)", f(w.pRoof, 2) + " kPa", `${f(w.fClamp, 2)} kN per clamp (4 per module)`, "--grid");
  $("civPlace").innerHTML = "<tr><th>Location</th><th>Modules</th><th>Area (m<sup>2</sup>)</th><th>kWp</th><th>Replaces</th></tr>" +
    [["Roof", sp.roof, "Clay tiles"], ["Facade glazing", sp.fac, "Glass curtain wall"], ["Shading canopy", sp.can, "Metal cladding / louvres"]]
      .filter(x => x[1] > 0).map(([n, m, rep]) => `<tr><td>${n}</td><td>${m}</td><td>${f(m * MOD.area, 1)}</td><td>${f(m * 0.4, 1)}</td><td>${rep}</td></tr>`).join("");
  $("windVal").textContent = S.windV + " m/s";
  $("windCalc").innerHTML = `<div class="f">q = 0.613 x 0.85 x ${S.windV}<sup>2</sup> = <b>${f(w.q, 3)} kPa</b></div>
    <div class="f">Roof suction p = q x 1.2 = <b>${f(w.pRoof, 3)} kPa</b>, so ${f(w.fMod, 2)} kN per module, ${f(w.fClamp, 2)} kN per clamp</div>
    <div class="f">Facade pressure p = q x 1.0 = <b>${f(w.pFac, 3)} kPa</b></div>
    <div class="f">Dead load of roof BIPV 0.17 kPa &lt; uplift ${f(w.pRoof, 2)} kPa, so <b>${w.pRoof > 0.17 ? "mechanical anchorage required" : "self-weight resists uplift"}</b></div>`;
  const mats = [["Clay roof tiles + battens", 0.50, "Roof", "Replaced by BIPV roof"], ["BIPV roof (glass-glass + rails)", 0.17, "Roof", "Generates electricity"],
                ["Glass curtain wall 12 mm + frame", 0.40, "Facade", "Replaced by BIPV glazing"], ["BIPV semi-transparent glazing", 0.30, "Facade", "Glass-glass laminate"],
                ["Aluminium composite cladding", 0.12, "Canopy", "Replaced by BIPV canopy"], ["BIPV canopy module", 0.15, "Canopy", "Shading + electricity"]];
  $("civBars").innerHTML = mats.map(m => hbar(m[0], m[1], 0.55, m[0].startsWith("BIPV") ? css("--civil") : "#b8c4bc", f(m[1], 2) + " kN/m<sup>2</sup>")).join("");
  $("civMat").innerHTML = "<tr><th>Material</th><th>Dead load</th><th>Element</th><th>Note</th></tr>" +
    mats.map(m => `<tr><td>${m[0]}</td><td>${f(m[1], 2)}</td><td>${m[2]}</td><td>${m[3]}</td></tr>`).join("") +
    `<tr><td colspan="4" class="muted">Typical values <span class="assume">assumption</span>; tiles per PPPURG 1987 (about 50 kg/m<sup>2</sup> incl. battens).</td></tr>`;
  $("civCheck").innerHTML = [
    ["Waterproofing", "good", "Continuous membrane below modules, EPDM gaskets between modules, overlap of at least 150 mm into gutter, sealed cable boots."],
    ["Drainage", "good", "Minimum roof slope 5° so water runs off glass; gutter sized for tropical rain (Medan) with leaf guard."],
    ["Durability", "good", "Glass-glass modules certified IEC 61215 (25-30 year life); aluminium rails anodised; stainless fixings against corrosion."],
    ["Safety - glass", "warnc", "Overhead and facade glazing must be tempered + laminated safety glass so broken glass stays in place."],
    ["Safety - fire & electrical", "warnc", "Modules certified IEC 61730; DC cables in metal conduit inside the building; rapid shutdown at the inverter."],
    ["Structural check", w.pRoof > 0.17 ? "warnc" : "good", `Purlins and anchors checked for dead 0.17 kPa + wind ${f(w.pRoof, 2)} kPa (load combination per SNI 1727).`],
  ].map(([t, c, d]) => `<li><span class="st ${c}">${c === "good" ? "✓ " : "! "}${t}</span><span>${d}</span></li>`).join("");
}

// ---------- ELECTRICAL ----------
function stringsOf(n) { for (const per of [10, 12, 9, 11, 8, 13, 14, 15]) if (n % per === 0) return { ns: n / per, per }; return { ns: Math.ceil(n / 10), per: 10 }; }
function renderElec() {
  const sp = layoutSplit(), st = stringsOf(sp.n), k = kpi(RES.with.rows);
  const pPeak = P.E_DAY / P.H;
  const vmpS = MOD.vmp * st.per, vocS = MOD.voc * st.per, vocCold = vocS * (1 + MOD.bVoc * (20 - 25));
  $("elTiles").innerHTML =
    tile("Daily demand", f(P.E_DAY) + " kWh", "Given (slide 4)", "--elec") +
    tile("Required peak power", f(pPeak, 2) + " kWp", "E / H = " + f(P.E_DAY) + " / " + f(P.H), "--elec") +
    tile("Installed array", f(P.PV, 0) + " kWp", `${sp.n} x 400 Wp | ${st.ns} strings x ${st.per}`, "--pv") +
    tile("Energy per year", f(k.pv * 365 / 1000, 1) + " MWh", f(k.pv) + " kWh/day | PR 0.85", "--ok");
  const pR = Math.round(pPeak), lo = pR * 1.15, hi = pR * 1.25, loK = Math.floor(lo), hiK = Math.round(hi);
  $("elSizing").innerHTML = `
    <div class="calc"><b>Step 1 - peak power</b><div class="f">P<sub>peak</sub> = E<sub>daily</sub> / H = ${f(P.E_DAY)} / ${f(P.H)} = ${f(pPeak, 2)}, rounded to <b>${pR} kWp</b></div></div>
    <div class="calc"><b>Step 2 - system losses</b><div class="f">15 %: ${pR} x 1.15 = ${f(lo, 1)} kWp | 25 %: ${pR} x 1.25 = ${f(hi, 1)} kWp, so <b>${loK}-${hiK} kWp</b></div></div>
    <div class="calc"><b>Step 3 - modules (400 Wp)</b><div class="f">N = ${f(loK * 1000, 0)} / 400 = ${loK * 1000 / 400} to ${f(hiK * 1000, 0)} / 400 = ${hiK * 1000 / 400}, so <b>${loK * 1000 / 400}-${hiK * 1000 / 400} modules</b></div></div>
    <div class="calc"><b>Selected</b><div class="f">${sp.n} modules = <b>${f(P.PV, 0)} kWp</b> (upper bound, margin for non-optimal BIPV orientation)</div></div>`;
  const ratio = P.PV / P.INV;
  $("elInv").innerHTML = "<tr><th>Item</th><th>Value</th><th>Check</th></tr>" + [
    ["Inverter (hybrid)", f(P.INV, 0) + " kW AC, 2 MPPT", `DC/AC ratio ${f(ratio, 2)}`, ratio >= 0.9 && ratio <= 1.3],
    ["String layout", `${st.ns} strings x ${st.per} modules`, `${Math.ceil(st.ns / 2)} strings on MPPT 1`, true],
    ["String V<sub>mp</sub>", f(vmpS, 0) + " V", "within MPPT 160-850 V", vmpS > 160 && vmpS < 850],
    ["String V<sub>oc</sub> at 20 °C", f(vocCold, 0) + " V", "< 1000 V max DC", vocCold < 1000],
    ["MPPT input current", f(MOD.isc * Math.ceil(st.ns / 2), 1) + " A", "max 40 A per MPPT (typical)", MOD.isc * Math.ceil(st.ns / 2) <= 40],
    ["Battery", f(P.BAT, 0) + " kWh LiFePO4", `${f(P.BAT * 0.75, 1)} kWh usable (20-95 %)`, true],
    ["Battery power", "10 kW", "about " + f(10 / Math.max(P.BAT, 1), 2) + " C", P.BAT === 0 || 10 / P.BAT <= 0.5],
  ].map(([a, b, c, ok]) => `<tr><td>${a}</td><td>${b}</td><td class="${ok ? "good" : "bad"}">${ok ? "✓" : "✗"} ${c}</td></tr>`).join("");
  // strings drawing
  let s = ""; for (let i = 0; i < Math.min(st.ns, 6); i++) {
    const y = 30 + i * (180 / Math.max(Math.min(st.ns, 6) - 1, 1));
    s += `<rect x="10" y="${y - 10}" width="90" height="20" rx="4" fill="#2c3e66"/><text x="55" y="${y + 4}" fill="#fff" font-size="10.5">String ${i + 1}: ${st.per}x400W</text><path d="M100 ${y} H150" stroke="#c98a00" stroke-width="2"/>`;
  }
  if (st.ns > 6) s += `<text x="55" y="250" font-size="11">+ ${st.ns - 6} more strings</text>`;
  $("strings").innerHTML = s;
  $("wInv").textContent = f(P.INV, 0) + " kW | 2 MPPT"; $("wBat").textContent = P.BAT > 0 ? "Battery " + f(P.BAT, 0) + " kWh" : "Battery (none)";
  const day = k.pv;
  $("elProd").innerHTML = "<tr><th>Period</th><th>PV energy</th><th>Building demand</th><th>Coverage</th></tr>" +
    [["Day", 1], ["Month (30 d)", 30], ["Year", 365]].map(([n, m]) =>
      `<tr><td>${n}</td><td>${f(day * m, 0)} kWh</td><td>${f(P.E_DAY * m, 0)} kWh</td><td class="good">${f(day / P.E_DAY * 100, 0)} %</td></tr>`).join("") +
    `<tr><td colspan="4" class="muted">E = ${f(P.PV, 0)} kWp x ${f(P.H)} h x PR 0.85. Self-consumed with EMS: ${f(k.sc, 0)} %.</td></tr>`;
  const r = cur().rows[S.hour], th = thermal().rows[S.hour];
  const vNow = vmpS * (1 + MOD.bVoc * (th.roof - 25)), pDc = r.pv / 0.97;
  $("elLive").innerHTML = "<tr><th>Quantity (" + hh(S.hour) + ")</th><th>Value</th></tr>" + [
    ["Irradiance", f(th.G, 0) + " W/m<sup>2</sup>"], ["DC power (array)", f(pDc, 2) + " kW"], ["String voltage (temp. corrected)", r.pv > 0 ? f(vNow, 0) + " V" : "0 V"],
    ["DC current (all strings)", r.pv > 0 ? f(pDc * 1000 / vNow, 1) + " A" : "0 A"], ["AC power (η 97 %)", f(r.pv, 2) + " kW"],
    ["Grid exchange", r.imp > 1e-9 ? "import " + f(r.imp, 2) + " kW" : "export " + f(r.exp, 2) + " kW"],
    ["Battery", S.emsOn && P.BAT > 0 ? f(r.soc, 0) + " % SOC" : "-"]].map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join("");
}

// ---------- MECHANICAL ----------
function renderMech() {
  const th = thermal(), tv = thermalFor(true, S.bioRoof), tc = thermalFor(false, S.bioRoof), tb = thermalFor(S.vent, true), t0 = thermalFor(S.vent, false);
  const dayPv = sum(RES.with.rows.map(r => r.pv));
  const gainVent = (tv.fTot - tc.fTot) / tc.fTot * dayPv * 365, gainBio = (tb.fTot - t0.fTot) / t0.fTot * dayPv * 365;
  const peakFac = Math.max(...th.rows.map(r => r.fac)), peakRoof = Math.max(...th.rows.map(r => r.roof));
  $("mechTiles").innerHTML =
    tile("Peak facade module", f(peakFac, 0) + " °C", S.vent ? "Ventilated cavity" : "Closed cavity (no airflow)", "--mech") +
    tile("Peak roof module", f(peakRoof, 0) + " °C", S.bioRoof ? "With green roof below" : "Rail-mounted, open gap", "--pv") +
    tile("Thermal power loss", f((1 - th.fTot) * 100, 1) + " %", "Energy-weighted vs 25 °C", "--grid") +
    tile("Gain from ventilation", "+" + f(gainVent, 0) + " kWh/yr", "about $" + f(gainVent * S.eco.price, 0) + " per year", "--ok");
  // chart
  const { ctx, w, h } = setupCanvas($("cTemp")), pad = { l: 44, r: 10, t: 10, b: 26 };
  const all = th.rows.flatMap(r => [r.Ta, r.roof, r.fac]);
  const { Y, cw } = frame(ctx, w, h, pad, 24, 20, Math.max(...all) + 2, "Temperature (°C)");
  const X = i => pad.l + cw * (i + 0.5);
  ctx.strokeStyle = "#6b7280"; ctx.setLineDash([2, 4]); ctx.beginPath(); ctx.moveTo(pad.l, Y(25)); ctx.lineTo(w - pad.r, Y(25)); ctx.stroke(); ctx.setLineDash([]);
  line(ctx, th.rows.map(r => r.Ta), X, Y, "#9aa3ad", 2, [6, 5]);
  line(ctx, th.rows.map(r => r.roof), X, Y, css("--pv"));
  line(ctx, th.rows.map(r => r.fac), X, Y, css("--mech"));
  hourCursor(ctx, pad, h, cw);
  const r = th.rows[S.hour];
  $("mechCalc").innerHTML = `<div class="f">At ${hh(S.hour)}: G = ${f(r.G, 0)} W/m<sup>2</sup>, T<sub>a</sub> = ${f(r.Ta, 1)} °C</div>
    <div class="f">Facade: T<sub>c</sub> = ${f(r.Ta, 1)} + (${th.nFac} - 20)/800 x ${f(r.G, 0)} = <b>${f(r.fac, 1)} °C</b>, so ${r.G > 0 ? f(-MOD.gamma * 100 * (r.fac - 25), 1) + " % power loss" : "no output"}</div>
    <div class="f">Roof: T<sub>c</sub> = <b>${f(r.roof, 1)} °C</b>, so ${r.G > 0 ? f(-MOD.gamma * 100 * (r.roof - 25), 1) + " % power loss" : "no output"}</div>
    <div class="f">Daily energy-weighted loss: roof ${f((1 - th.fRoof) * 100, 1)} %, facade ${f((1 - th.fFac) * 100, 1)} %</div>`;
  $("mechRec").innerHTML = [
    `<b>Ventilated facade cavity</b> 100-150 mm deep with insect-screened inlet at the bottom and outlet at the top; stack effect removes heat. Gain vs closed cavity: <b>+${f(gainVent, 0)} kWh/yr</b>.`,
    `<b>Roof air gap</b> on rails (at least 100 mm) - already in the section detail of the Civil view.`,
    `<b>Biosolar green roof</b> - evapotranspiration of plants under the roof modules lowers module temperature by about 2-3 °C: <b>+${f(gainBio, 0)} kWh/yr</b> (links to Biology view).`,
    `<b>Assisted ventilation</b> - a small DC fan powered by the PV itself switches on when the facade module exceeds 55 °C (control rule in the Informatics EMS).`,
    `<b>Light-coloured back sheet / frames</b> and keeping 50 mm distance from heat-storing concrete walls reduce heat build-up.`,
  ].map(x => `<li>${x}</li>`).join("");
  // heat sketch
  const hot = S.vent ? "#f4a261" : "#d0632b";
  $("heatSvg").innerHTML = `
    <text x="20" y="20" font-size="12" fill="#5d6e64">Outside</text><text x="236" y="60" font-size="12" fill="#5d6e64">Room 24 °C</text>
    <circle cx="20" cy="53" r="9" fill="#f2b705"/><path d="M36 60 L92 110" stroke="#e0a31a" stroke-width="3" marker-end="url(#ar)"/>
    <defs><marker id="ar" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8z" fill="#555"/></marker></defs>
    <rect x="96" y="30" width="16" height="210" fill="#2c3e66"/><text x="100" y="255" font-size="11" text-anchor="end">BIPV ${f(Math.max(...th.rows.map(r => r.fac)), 0)} °C</text>
    <rect x="112" y="30" width="60" height="210" fill="${S.vent ? "#e8f5ec" : "#fbe4d6"}" stroke="#cfe0d4"/>
    <text x="150" y="150" font-size="11" text-anchor="middle" fill="#5d6e64">${S.vent ? "air" : "closed"}</text>
    <text x="150" y="163" font-size="11" text-anchor="middle" fill="#5d6e64">${S.vent ? "gap" : "cavity"}</text>
    ${S.vent ? `<path d="M126 232 V44" stroke="#43a047" stroke-width="3" stroke-dasharray="6 5" marker-end="url(#ar)"/><text x="142" y="255" font-size="10.5" text-anchor="middle" fill="#1f7a4a">cool air in</text><text x="142" y="24" font-size="10.5" text-anchor="middle" fill="#1f7a4a">hot air out</text>` : ""}
    <rect x="172" y="30" width="22" height="210" fill="#d9d9d9"/><text x="183" y="255" font-size="11" text-anchor="middle">wall</text>
    <path d="M118 ${S.vent ? 190 : 120} H${S.vent ? 140 : 200}" stroke="${hot}" stroke-width="${S.vent ? 2 : 5}" marker-end="url(#ar)"/>
    <text x="205" y="${S.vent ? 196 : 124}" font-size="11" fill="${hot}">${S.vent ? "small heat flow" : "heat into room"}</text>`;
  $("ventOn").classList.toggle("on", S.vent); $("ventOff").classList.toggle("on", !S.vent); $("bioRoof").checked = S.bioRoof;
}

// ---------- ARCHITECTURE ----------
const COLORS = { navy: ["#1f2d4d", 1.0, "Classic blue-black"], black: ["#16181d", 1.0, "Full black"], terra: ["#b5603c", 0.88, "Terracotta"], green: ["#3f7d4e", 0.88, "Leaf green"] };
function archOut() {
  const sp = layoutSplit(), cf = COLORS[S.color][1];
  const rel = (sp.roof * 1.0 + sp.can * 0.85 + sp.fac * 0.60 * (1 - S.transp)) * cf / sp.n;
  return { sp, rel };
}
function renderArch() {
  const { sp, rel } = archOut(), [col, cf, cname] = COLORS[S.color];
  const daylight = sp.fac ? S.transp * 90 : 0;
  $("archTiles").innerHTML =
    tile("Relative PV output", f(rel * 100, 0) + " %", "vs all modules at optimal yield", "--arch") +
    tile("Daylight through PV glazing", sp.fac ? f(daylight, 0) + " %" : "-", sp.fac ? (S.transp >= 0.4 ? "Bright interior" : S.transp > 0 ? "Soft, glare-free light" : "No daylight - solid wall") : "No facade PV", "--pv") +
    tile("Modules roof / facade / canopy", `${sp.roof} / ${sp.fac} / ${sp.can}`, cname + " modules", "--brand-2");
  const parts = [];
  parts.push(`The building uses ${sp.roof} roof modules as the main generator, because a low-tilt roof near the equator receives the most sun.`);
  if (sp.fac) parts.push(`${sp.fac} facade modules replace the glass curtain wall; at ${f(S.transp * 100, 0)} % transparency they ${S.transp > 0 ? "let daylight in while cutting glare and heat gain" : "act as a solid, energy-producing wall"}.`);
  if (sp.can) parts.push(`A BIPV shading canopy over the windows (${sp.can} modules) blocks high sun, reduces cooling load and produces more than a vertical facade.`);
  parts.push(`${cname} modules ${cf < 1 ? "blend with the tropical streetscape but lose about 12 % output" : "give the highest output with a modern, uniform look"}. Overall the design delivers ${f(rel * 100, 0)} % of the optimal-yield design basis.`);
  $("archConcept").textContent = parts.join(" ");
  // elevation drawing
  const op = 1 - S.transp * 1.2;
  let s = `<rect x="0" y="0" width="600" height="380" fill="#eef5fb"/><rect x="0" y="330" width="600" height="50" fill="#cfe3c8"/>
    <circle cx="540" cy="50" r="22" fill="#f6c443"/><text x="540" y="92" font-size="11" text-anchor="middle" fill="#8a6a00">high tropical sun</text>
    <polygon points="90,120 175,58 425,58 510,120" fill="#8d8d8d"/>`;
  // roof modules: front roof plane (trapezoid) filled row by row, eave row widest
  const rRows = 3, nRoof = Math.min(sp.roof, 60), perRow = Math.ceil(nRoof / rRows);
  let placed = 0;
  for (let r = 0; r < rRows && placed < nRoof; r++) {
    const yTop = 64 + r * 18, yMid = yTop + 7, inset = (120 - yMid) / 62 * 85 + 6;
    const xl = 90 + inset, xr = 510 - inset, n = Math.min(perRow, nRoof - placed), wMod = (xr - xl) / perRow;
    const x0 = (xl + xr) / 2 - n * wMod / 2;
    for (let i = 0; i < n; i++) s += `<rect x="${x0 + i * wMod + 1}" y="${yTop}" width="${wMod - 2}" height="15" fill="${col}" stroke="#ffffff55" stroke-width=".8"/>`;
    placed += n;
  }
  s += `<rect x="110" y="120" width="380" height="210" fill="#f4f1ea" stroke="#9aa"/>`;
  // facade: 3 floors x 8 bays, PV glazing fills the first bays
  const fc = Math.min(sp.fac, 24);
  for (let i = 0; i < 24; i++) { const c = i % 8, r = Math.floor(i / 8), x = 130 + c * 44, y = 135 + r * 50;
    const isPv = i < fc;
    s += `<rect x="${x}" y="${y}" width="36" height="40" fill="${isPv ? col : "#bcd7ea"}" fill-opacity="${isPv ? Math.max(op, 0.35) : 1}" stroke="#8aa"/>`;
    if (isPv && S.transp > 0) for (let k = 0; k < 4; k++) s += `<line x1="${x + 4 + k * 9}" y1="${y}" x2="${x + 4 + k * 9}" y2="${y + 40}" stroke="#fff" stroke-opacity=".45" stroke-width="${S.transp * 6}"/>`; }
  if (sp.can) for (let r = 0; r < 3; r++) s += `<polygon points="122,${131 + r * 50} 478,${131 + r * 50} 488,${123 + r * 50} 112,${123 + r * 50}" fill="${col}"/>`;
  s += `<rect x="275" y="288" width="50" height="42" fill="#7a5c3e"/><text x="300" y="372" font-size="12" text-anchor="middle" fill="#2f4a2a">Ground | entrance</text>`;
  $("archSvg").innerHTML = s;
  $("archLayout").value = S.layout; $("archColor").value = S.color; $("archT").value = String(S.transp);
}

// ---------- INDUSTRIAL ----------
function renderInd() {
  const e = economics(), A = e.A, B = e.B;
  $("eqPvV").textContent = "$" + f(S.eco.pv, 1) + "/Wp"; $("eqBatV").textContent = "$" + S.eco.bat + "/kWh";
  $("eqPriceV").textContent = "$" + f(S.eco.price, 2) + "/kWh"; $("eqRateV").textContent = f(S.eco.rate, 1) + " %";
  const feasible = B.npv > 0;
  $("indTiles").innerHTML =
    tile("Net investment (B)", usd(B.inv), `PV ${usd(e.pvCost)} - material credit ${usd(e.credit)} + battery & EMS`, "--ind") +
    tile("Annual saving (B)", usd(B.sav), `vs ${usd(e.base)} bill without PV`, "--ok") +
    tile("Payback (B)", f(B.payback, 1) + " yr", "A: PV only " + f(A.payback, 1) + " yr", "--ind") +
    tile("NPV 20 yr (B)", usd(B.npv), feasible ? "Financially feasible" : "Not feasible without incentives", feasible ? "--ok" : "--bad");
  const row = (n, a, b, better) => `<tr><td>${n}</td><td>${a}</td><td class="${better ? "good" : ""}">${b}</td></tr>`;
  $("indTable").innerHTML = "<tr><th>Indicator</th><th>A: PV only</th><th>B: PV + battery + EMS</th></tr>" +
    row("Net investment", usd(A.inv), usd(B.inv), B.inv < A.inv) +
    row("Annual saving", usd(A.sav), usd(B.sav), B.sav > A.sav) +
    row("O&amp;M per year (1 % of PV)", usd(e.om), usd(e.om), false) +
    row("LCOE = lifetime cost / energy", "$" + f(A.lcoe, 3) + "/kWh", "$" + f(B.lcoe, 3) + "/kWh", B.lcoe < A.lcoe) +
    row("Payback = investment / net saving", f(A.payback, 1) + " yr", f(B.payback, 1) + " yr", B.payback < A.payback) +
    row(`NPV (${f(S.eco.rate, 1)} %, 20 yr, factor ${f(e.AF, 2)})`, usd(A.npv), usd(B.npv), B.npv > A.npv) +
    row("Lifecycle cost (20 yr, nominal)", usd(A.life), usd(B.life), B.life < A.life) +
    `<tr><td colspan="3" class="muted">Grid price $${f(S.eco.price, 2)} vs LCOE: BIPV energy is ${B.lcoe < S.eco.price ? "cheaper" : "more expensive"} than grid electricity. Material credit: tiles $40/m<sup>2</sup>, glass/cladding $100/m<sup>2</sup> <span class="assume">assumption</span></td></tr>`;
  // cash flow chart
  const { ctx, w, h } = setupCanvas($("cCash")), pad = { l: 52, r: 10, t: 10, b: 28 };
  const all = [...e.cashA, ...e.cashB];
  const { Y, cw } = frame(ctx, w, h, pad, e.n + 1, Math.min(...all), Math.max(...all, 0), "USD (discounted)", "year", 2, i => String(i));
  const X = i => pad.l + cw * (i + 0.5);
  ctx.strokeStyle = "#333"; ctx.beginPath(); ctx.moveTo(pad.l, Y(0)); ctx.lineTo(w - pad.r, Y(0)); ctx.stroke();
  line(ctx, e.cashA, X, Y, "#9aa3ad"); line(ctx, e.cashB, X, Y, css("--ind"));
  // bars
  const max = Math.max(B.life + e.credit, B.sav * e.n);
  $("indBars").innerHTML =
    hbar("BIPV modules + inverter", e.pvCost, max, css("--ind"), usd(e.pvCost)) +
    hbar("Battery (+ replacement)", e.batCost * (S.eco.repl && P.BAT > 0 ? 1.6 : 1), max, css("--bat"), usd(e.batCost * (S.eco.repl && P.BAT > 0 ? 1.6 : 1))) +
    hbar("EMS + IoT hardware", e.ems, max, css("--inf"), usd(e.ems)) +
    hbar("O&M over 20 years", e.om * e.n, max, "#9aa3ad", usd(e.om * e.n)) +
    hbar("Material credit (avoided)", e.credit, max, css("--civil"), "-" + usd(e.credit)) +
    hbar("Bill savings over 20 years", B.sav * e.n, max, css("--ok"), usd(B.sav * e.n)) +
    `<p class="muted">Benefit/cost ratio (discounted): <b>${f((B.net * e.AF) / (B.inv + e.batCost * (S.eco.repl && P.BAT > 0 ? 0.6 / Math.pow(1 + e.r, 12) : 0)), 2)}</b></p>`;
  const recs = [];
  recs.push(`<b>Count BIPV as a building material.</b> Replacing tiles and curtain wall saves ${usd(e.credit)} up front - always subtract this, as the course slides show.`);
  if (P.BAT > 0) recs.push(e.beBat >= S.eco.bat
    ? `<b>Battery pays off</b> at today's assumed price: break-even battery price is <b>$${f(e.beBat, 0)}/kWh</b>, above the assumed $${S.eco.bat}/kWh.`
    : `<b>Battery is not yet economic:</b> it pays only below <b>$${f(Math.max(e.beBat, 0), 0)}/kWh</b> (assumed $${S.eco.bat}/kWh). Start with PV + EMS load shifting (almost free) and add the battery later.`);
  recs.push(`<b>Load shifting first.</b> The EMS moves about 10 kWh/day of pumps, EV and laundry into sun hours at almost zero cost - the cheapest efficiency measure.`);
  recs.push(`<b>Tariff sensitivity.</b> If electricity rises to $${f(S.eco.price + 0.03, 2)}/kWh, annual saving grows by about ${usd(B.sav * 0.03 / S.eco.price)} and payback falls.`);
  if (!feasible) recs.push(`<b>Use incentives.</b> Green-building incentives, soft loans or a lower discount rate are needed to make NPV positive.`);
  recs.push(`<b>Keep panels cool and clean.</b> Ventilation (Mechanical view) and IoT soiling alarms (Informatics view) protect yearly yield, i.e. revenue.`);
  $("indRec").innerHTML = recs.map(x => `<li>${x}</li>`).join("");
}

// ---------- INFORMATICS ----------
function renderInf() {
  const { rows, sched } = cur(), r = rows[S.hour], hasBat = S.emsOn && P.BAT > 0;
  const { ctx, w, h } = setupCanvas($("cSoc")), pad = { l: 40, r: 10, t: 10, b: 26 };
  const { Y, cw } = frame(ctx, w, h, pad, 24, 0, 100, "SOC (%)", "", 4);
  if (!hasBat) { ctx.fillStyle = css("--muted"); ctx.textAlign = "center"; ctx.fillText("No battery in this scenario", w / 2, h / 2); }
  else {
    ctx.strokeStyle = "#9bb0a2"; ctx.setLineDash([5, 5]);
    [20, 95].forEach(v => { ctx.beginPath(); ctx.moveTo(pad.l, Y(v)); ctx.lineTo(w - pad.r, Y(v)); ctx.stroke(); }); ctx.setLineDash([]);
    line(ctx, rows.map(x => x.soc), i => pad.l + cw * (i + .5), Y, css("--bat"));
    ctx.fillStyle = css("--bat"); ctx.beginPath(); ctx.arc(pad.l + cw * (S.hour + .5), Y(r.soc), 5, 0, Math.PI * 2); ctx.fill();
    hourCursor(ctx, pad, h, cw);
  }
  const flexOn = r.imp <= 8;
  $("relays").innerHTML = `<div class="relay"><div><div class="name">Air conditioning (flexible)</div><div class="muted">Off only if grid import &gt; 8 kW</div></div><span class="dot ${flexOn ? "on" : ""}">${flexOn ? "ON" : "OFF"}</span></div>` +
    TASKS.map(t => { const on = running(t, S.hour, sched), s = sched[t.name];
      return `<div class="relay"><div><div class="name">${t.name}</div><div class="muted">${t.power} kW | ${t.duration} h | ${hh(s)}-${hh(s + t.duration)} ${S.emsOn ? "(EMS)" : "(fixed)"}</div></div><span class="dot ${on ? "on" : ""}">${on ? "ON" : "OFF"}</span></div>`; }).join("");
  // events
  const ev = [];
  rows.forEach((x, i) => { const p = rows[i - 1];
    if (!p || p.mode !== x.mode) ev.push([i, x.mode === "DEFICIT-GRID" ? "warn" : "", "EMS mode: " + x.mode]);
    TASKS.forEach(t => { if (sched[t.name] === i) ev.push([i, "ok", "Relay ON: " + t.name]); if (sched[t.name] + t.duration === i) ev.push([i, "", "Relay OFF: " + t.name]); });
    if (hasBat && p) { if (x.soc >= 94.95 && p.soc < 94.95) ev.push([i, "ok", "Battery full (95 %), exporting"]);
      if (x.soc <= 20.05 && p.soc > 20.05) ev.push([i, "warn", "ALARM LOW_SOC: battery at 20 %, importing from grid"]); }
    if (x.imp > 8) ev.push([i, "bad", "ALARM PEAK: import " + f(x.imp, 2) + " kW > 8 kW"]);
    const t = thermal().rows[i]; if (t.fac > 55 && (!i || thermal().rows[i - 1].fac <= 55)) ev.push([i, "warn", "Facade module > 55 °C, ventilation fan ON"]);
  });
  const shown = ev.filter(e => e[0] <= S.hour).reverse();
  $("log").innerHTML = shown.length ? shown.map(e => `<div><b>${hh(e[0])}</b><span class="${e[1]}">${e[2]}</span></div>`).join("") : "<div>No events yet.</div>";
  const th = thermal().rows[S.hour];
  $("mqtt").textContent = JSON.stringify({ ts: "2026-11-28T" + hh(S.hour) + ":00+07:00", pv_kw: +r.pv.toFixed(2), load_kw: +r.load.toFixed(2),
    grid_kw: +(r.imp - r.exp).toFixed(2), soc: hasBat ? +r.soc.toFixed(1) : null, module_temp: +th.fac.toFixed(1),
    irradiance: +th.G.toFixed(0), grid_ok: true, mode: r.mode, relay_defer: r.defer > 0, relay_flex: flexOn }, null, 2);
  const a = kpi(RES.no.rows), b = kpi(RES.with.rows);
  const L = [["PV generation (kWh)", a.pv, b.pv, 1, 0], ["Building load (kWh)", a.load, b.load, 1, 0], ["Grid import (kWh)", a.imp, b.imp, 2, -1],
             ["Grid export (kWh)", a.exp, b.exp, 2, -1], ["Self-consumption (%)", a.sc, b.sc, 1, 1], ["Self-sufficiency (%)", a.ss, b.ss, 1, 1],
             ["Peak grid import (kW)", a.peak, b.peak, 2, -1], ["Net cost (USD/day)", a.cost, b.cost, 2, -1]];
  $("kpi").innerHTML = "<tr><th>Indicator</th><th>Without EMS</th><th>With EMS</th></tr>" +
    L.map(([n, x, y, d, dir]) => `<tr><td>${n}</td><td>${f(x, d)}</td><td class="${dir && (y - x) * dir > 1e-6 ? "good" : ""}">${f(y, d)}</td></tr>`).join("");
}

// ---------- BIOLOGY ----------
function renderBio() {
  const eYear = sum(RES.with.rows.map(r => r.pv)) * 365, n = 20;
  const avoided = eYear * S.ef / 1000, foot = eYear * S.lc / 1e6, net = avoided - foot;
  $("bioEfV").textContent = f(S.ef, 2) + " kg/kWh"; $("bioLcV").textContent = S.lc + " g/kWh";
  $("bioTiles").innerHTML =
    tile("CO<sub>2</sub> avoided", f(avoided, 1) + " t/yr", `${f(eYear / 1000, 1)} MWh x ${f(S.ef, 2)} kg/kWh`, "--bio") +
    tile("Net over 20 years", f(net * n, 0) + " t CO<sub>2</sub>", "after module life-cycle footprint", "--ok") +
    tile("Tree equivalent", "about " + f(net * 1000 / 22, 0) + " trees", "growing for one year", "--brand-2") +
    tile("Carbon payback", f(foot * n / avoided * 12, 1) + " months", "until emissions of making the PV are repaid", "--pv");
  const max = avoided * n;
  $("bioBars").innerHTML = hbar("Grid CO<sub>2</sub> avoided", avoided * n, max, css("--bio"), f(avoided * n, 0) + " t") +
    hbar("PV life-cycle footprint", foot * n, max, css("--grid"), f(foot * n, 0) + " t") +
    hbar("Net benefit", net * n, max, css("--brand-2"), f(net * n, 0) + " t");
  const t = thermal().rows[S.hour], Ta = t.Ta;
  const rows = [["Air temperature", Ta], ["Exposed dark roof (no PV)", Ta + 0.045 * t.G], ["Roof shaded by PV", Ta + (t.G > 0 ? 3 : 0)],
                ["Roof with plants under PV (biosolar)", Ta + (t.G > 0 ? 1 : 0)], ["PV module surface (roof)", t.roof]];
  $("bioMicro").innerHTML = `<tr><th>Surface at ${hh(S.hour)}</th><th>Temp.</th><th>vs air</th></tr>` +
    rows.map(([n, v], i) => `<tr><td>${n}</td><td>${f(v, 1)} °C</td><td class="${i === 3 ? "good" : v - Ta > 15 ? "bad" : ""}">+${f(v - Ta, 1)}</td></tr>`).join("") +
    `<tr><td colspan="3" class="muted">PV shading lowers the roof surface by about ${f(Math.max(0.045 * t.G - 3, 0), 0)} °C at this hour - less heat radiated into the street (urban heat island).</td></tr>`;
  const tb = thermalFor(S.vent, true), t0 = thermalFor(S.vent, false);
  $("bioBiosolar").textContent = `Plants under the roof PV cool the modules (+${f((tb.fTot - t0.fTot) / t0.fTot * 100, 1)} % yield), retain rainwater, and give pollinators a habitat - a combined benefit for Biology, Mechanical and Civil.`;
}

// =====================================================================
// 5. NAVIGATION + CONTROLS
// =====================================================================
function buildTabs() {
  $("tabs").innerHTML = DISC.map(d => `<button role="tab" id="tab-${d.id}" aria-selected="false" data-tab="${d.id}" style="--c:var(${d.c})"><span class="sw"></span>${d.name}</button>`).join("");
  document.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => go(b.dataset.tab));
}
function go(id, push = true) {
  if (!DISC.some(d => d.id === id)) id = "overview";
  S.tab = id;
  document.querySelectorAll("[data-panel]").forEach(p => p.hidden = p.dataset.panel !== id);
  document.querySelectorAll("[data-tab]").forEach(b => b.setAttribute("aria-selected", b.dataset.tab === id));
  render();
}

// ---------- SCENARIO: whole state <-> URL hash  (#tab?pv=20&bat=30&...) ----------
const SCN = [   // [key, get, set]
  ["pv",  () => P.PV,        v => { P.PV = clamp(v, 10, 30); P.INV = Math.max(20, P.PV); }],
  ["bat", () => P.BAT,       v => P.BAT = clamp(v, 0, 60)],
  ["ems", () => +S.emsOn,    v => S.emsOn = !!v],
  ["h",   () => S.hour,      v => S.hour = clamp(Math.round(v), 0, 23)],
  ["wind",() => S.windV,     v => S.windV = clamp(v, 20, 45)],
  ["vent",() => +S.vent,     v => S.vent = !!v],
  ["bio", () => +S.bioRoof,  v => S.bioRoof = !!v],
  ["lay", () => S.layout,    v => { if (["roof", "rf", "rfc"].includes(v)) S.layout = v; }, true],
  ["col", () => S.color,     v => { if (v in COLORS) S.color = v; }, true],
  ["tr",  () => S.transp,    v => { if ([0, 0.2, 0.4].includes(v)) S.transp = v; }],
  ["cpv", () => S.eco.pv,    v => S.eco.pv = clamp(v, 0.6, 3)],
  ["cbat",() => S.eco.bat,   v => S.eco.bat = clamp(v, 100, 800)],
  ["price",() => S.eco.price,v => S.eco.price = clamp(v, 0.06, 0.30)],
  ["rate",() => S.eco.rate,  v => S.eco.rate = clamp(v, 2, 12)],
  ["repl",() => +S.eco.repl, v => S.eco.repl = !!v],
  ["ef",  () => S.ef,        v => S.ef = clamp(v, 0.4, 1.1)],
  ["lc",  () => S.lc,        v => S.lc = clamp(v, 20, 80)],
];
function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
const DEFAULT_SCN = scenarioCode();
function scenarioCode() { return SCN.map(([k, g]) => { const v = g(); return k + "=" + (typeof v === "string" ? v : +(+v).toFixed(3)); }).join("&"); }
function applyScenario(code) {
  const q = new URLSearchParams(code); let n = 0;
  SCN.forEach(([k, , set, isStr]) => { if (!q.has(k)) return; const raw = q.get(k), v = isStr ? raw : +raw;
    if (isStr || Number.isFinite(v)) { set(v); n++; } });
  syncControls(); RES.with = steadyState(); RES.no = simulate(false);
  return n;
}
function syncControls() {      // put the state back into every input
  $("pvSize").value = P.PV; $("pvVal").textContent = P.PV + " kWp";
  $("batSize").value = P.BAT; $("batVal").textContent = P.BAT + " kWh";
  $("emsOn").classList.toggle("on", S.emsOn); $("emsOff").classList.toggle("on", !S.emsOn);
  $("windV").value = S.windV; $("bioRoof").checked = S.bioRoof;
  $("archLayout").value = S.layout; $("archColor").value = S.color; $("archT").value = String(S.transp);
  $("eqPv").value = S.eco.pv; $("eqBat").value = S.eco.bat; $("eqPrice").value = S.eco.price; $("eqRate").value = S.eco.rate;
  $("eqRepl").checked = S.eco.repl; $("bioEf").value = S.ef; $("bioLc").value = S.lc;
}
function writeHash() {
  const code = scenarioCode(), h = "#" + S.tab + (code !== DEFAULT_SCN || S.hour !== 12 ? "?" + code : "");
  if (location.hash !== h) history.replaceState(null, "", h);
}
function readHash() {
  const [tab, code] = location.hash.slice(1).split("?");
  if (code) applyScenario(code);
  go(tab || "overview");
}
function toast(msg) { const t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2600); }
async function copyText(txt) {
  try { await navigator.clipboard.writeText(txt); return true; } catch (e) {
    const ta = document.createElement("textarea"); ta.value = txt; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand("copy"); } catch (e2) {} ta.remove(); return ok;
  }
}

// ---------- PRINT / SAVE PDF ----------
function printView() {
  stop(); writeHash();
  const d = DISC.find(x => x.id === S.tab), k = kpi(cur().rows);
  $("printInfo").innerHTML = `<b>View:</b> ${d.full || "Overview"} | <b>Printed:</b> ${new Date().toLocaleString("en-GB")} | <b>Hour shown:</b> ${hh(S.hour)}<br>
    <b>Scenario:</b> PV ${P.PV} kWp | Battery ${P.BAT} kWh | EMS ${S.emsOn ? "ON" : "OFF"} | Layout ${({ roof: "roof only", rf: "roof + facade", rfc: "roof + facade + canopy" })[S.layout]}  x 
    Self-sufficiency ${f(k.ss, 0)} % | Grid import ${f(k.imp, 2)} kWh/day<br><b>Scenario code:</b> ${scenarioCode()}`;
  const old = document.title;
  document.title = `Smart_BIPV_${(d.full || "Overview").replace(/\W+/g, "_")}_Yonaldo_248160011`;   // default PDF file name
  window.addEventListener("afterprint", () => { document.title = old; render(); }, { once: true });
  render();
  window.print();
}

// ---------- PRESENTATION MODE ----------
const isPresent = () => document.body.classList.contains("present");
function enterPresent() {
  document.body.classList.add("present");
  if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
  window.scrollTo(0, 0); play(); render(); toast("Presentation mode - press Esc to exit");
}
function exitPresent() {
  if (!isPresent()) return;
  document.body.classList.remove("present"); stop();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  render();
}
function stepTab(dir) { const i = DISC.findIndex(d => d.id === S.tab); go(DISC[(i + dir + DISC.length) % DISC.length].id); window.scrollTo(0, 0); }
function updatePresBar() {
  if (!isPresent()) return;
  const d = DISC.find(x => x.id === S.tab);
  $("pInfo").textContent = `${d.full || "Overview"} | ${hh(S.hour)}`;
  $("pPlay").textContent = S.timer ? "⏸ Pause" : "▶ Play";
}
function stop() { clearInterval(S.timer); S.timer = null; $("playBtn").textContent = "▶ Play day"; updatePresBar(); }
function play() { stop(); $("playBtn").textContent = "⏸ Pause"; S.timer = setInterval(() => { S.hour = (S.hour + 1) % 24; render(); }, 2200 / +$("speed").value); updatePresBar(); }
$("playBtn").onclick = () => (S.timer ? stop() : play());
$("speed").oninput = () => { if (S.timer) play(); };
$("hour").oninput = e => { S.hour = +e.target.value; render(); };
$("emsOn").onclick = () => { S.emsOn = true; $("emsOn").classList.add("on"); $("emsOff").classList.remove("on"); render(); };
$("emsOff").onclick = () => { S.emsOn = false; $("emsOff").classList.add("on"); $("emsOn").classList.remove("on"); render(); };
$("pvSize").oninput = e => { P.PV = +e.target.value; P.INV = Math.max(20, P.PV); $("pvVal").textContent = P.PV + " kWp"; recompute(); };
$("batSize").oninput = e => { P.BAT = +e.target.value; $("batVal").textContent = P.BAT + " kWh"; recompute(); };
$("resetBtn").onclick = () => { applyScenario(DEFAULT_SCN); render(); toast("All values reset to the report scenario"); };
$("copyBtn").onclick = async () => {
  writeHash();
  const ok = await copyText(location.href);
  toast(ok ? "Scenario link copied - paste it in chat or in 'Load scenario'" : "Copy blocked by the browser - copy the address bar instead");
};
$("loadBtn").onclick = () => {
  const txt = prompt("Paste a scenario link or code (e.g. from another group):", "");
  if (!txt) return;
  const after = txt.includes("#") ? txt.split("#")[1] : txt;            // works for full links and bare codes
  const [tab, code] = after.includes("?") ? after.split("?") : (after.includes("=") ? [S.tab, after] : [after, ""]);
  const n = code ? applyScenario(code) : 0;
  go(DISC.some(d => d.id === tab) ? tab : S.tab);
  toast(n ? `Scenario loaded (${n} values)` : "No scenario values found in that text");
};
$("printBtn").onclick = printView;
$("presentBtn").onclick = enterPresent;
$("pPrev").onclick = () => stepTab(-1);
$("pNext").onclick = () => stepTab(1);
$("pPlay").onclick = () => (S.timer ? stop() : play());
$("pExit").onclick = exitPresent;
document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) exitPresent(); });
document.addEventListener("keydown", e => {
  if (!isPresent() || e.target.closest("input, select, textarea")) return;
  const k = e.key;
  if (k === " ") { e.preventDefault(); S.timer ? stop() : play(); }
  else if (k === "ArrowRight" || k === "ArrowLeft") { e.preventDefault(); stop(); S.hour = (S.hour + (k === "ArrowRight" ? 1 : 23)) % 24; render(); }
  else if (k === "PageDown") { e.preventDefault(); stepTab(1); }
  else if (k === "PageUp") { e.preventDefault(); stepTab(-1); }
  else if (/^[1-8]$/.test(k)) go(DISC[+k - 1].id);
  else if (k === "Escape") exitPresent();
});
$("windV").oninput = e => { S.windV = +e.target.value; render(); };
$("ventOn").onclick = () => { S.vent = true; render(); };
$("ventOff").onclick = () => { S.vent = false; render(); };
$("bioRoof").onchange = e => { S.bioRoof = e.target.checked; render(); };
$("archLayout").onchange = e => { S.layout = e.target.value; render(); };
$("archColor").onchange = e => { S.color = e.target.value; render(); };
$("archT").onchange = e => { S.transp = +e.target.value; render(); };
[["eqPv", "pv"], ["eqBat", "bat"], ["eqPrice", "price"], ["eqRate", "rate"]].forEach(([id, k]) => $(id).oninput = e => { S.eco[k] = +e.target.value; render(); });
$("eqRepl").onchange = e => { S.eco.repl = e.target.checked; render(); };
$("bioEf").oninput = e => { S.ef = +e.target.value; render(); };
$("bioLc").oninput = e => { S.lc = +e.target.value; render(); };
window.addEventListener("resize", render);
window.addEventListener("hashchange", readHash);    // only fires when the user edits/pastes the address
document.addEventListener("click", e => {          // task list links scroll to the matching panel
  const a = e.target.closest("a[data-scroll]"); if (!a) return;
  e.preventDefault(); const el = $(a.dataset.scroll);
  if (el) (el.closest(".card") || el).scrollIntoView({ block: "start" });
});

buildTabs(); renderIntros();
RES.with = steadyState(); RES.no = simulate(false);
// responsive: wide diagrams scroll sideways on phones instead of shrinking the text
document.querySelectorAll(".svgbox > svg").forEach(svg => {
  const vb = svg.viewBox.baseVal, box = document.createElement("div");
  box.className = "svgscroll"; svg.before(box); box.append(svg);
  if (vb && vb.width >= 440) {
    svg.style.setProperty("--minw", Math.round(vb.width * 0.8) + "px");
    const hint = document.createElement("div"); hint.className = "swipe-hint on"; hint.textContent = "Swipe sideways to see the whole diagram";
    box.after(hint);
  }
});
readHash();
