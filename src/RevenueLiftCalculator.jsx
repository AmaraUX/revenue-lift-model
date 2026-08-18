import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

/* ------------------------------------------------------------------ *
 * Currency
 * ------------------------------------------------------------------ */

const CURRENCIES = {
  USD: { symbol: "$", gap: "" },
  EUR: { symbol: "€", gap: "" },
  GBP: { symbol: "£", gap: "" },
  KES: { symbol: "KSh", gap: " " },
};

const CURRENCY_ORDER = ["USD", "EUR", "GBP", "KES"];

const group = (n, dp) =>
  new Intl.NumberFormat("en-US", {
    minimumFractionDigits: dp,
    maximumFractionDigits: dp,
  }).format(n);

/** Revenue figures over 1,000 carry no decimals; smaller ones keep cents. */
function money(value, code) {
  const v = Number.isFinite(value) ? value : 0;
  const { symbol, gap } = CURRENCIES[code];
  const abs = Math.abs(v);
  const dp = abs >= 1000 ? 0 : abs % 1 === 0 ? 0 : 2;
  return symbol + gap + group(v, dp);
}

const orders = (v) => group(Math.abs(v) >= 10 ? Math.round(v) : Math.round(v * 10) / 10, Math.abs(v) >= 10 ? 0 : 1);
const pct = (v) => group(v, 2) + "%";
const trim = (v) => (Math.round(v * 10) / 10).toString(); // 25 -> "25", 12.5 -> "12.5"

/* ------------------------------------------------------------------ *
 * Input scales
 *
 * A linear track across 100–10,000,000 sessions puts every realistic
 * client inside the first 1% of the slider. Each control therefore maps
 * position to value on a curve chosen so the range people actually
 * negotiate over sits in the middle of the travel, and snaps to a step
 * that stays presentable while it is being dragged on a call.
 * ------------------------------------------------------------------ */

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const stepped = (v, ladder) => {
  for (const [ceiling, step] of ladder) {
    if (v < ceiling) return Math.round(v / step) * step;
  }
  const last = ladder[ladder.length - 1][1];
  return Math.round(v / last) * last;
};

const SCALES = {
  traffic: {
    min: 100,
    max: 10000000,
    curve: "log",
    initial: 50000,
    snap: (v) =>
      stepped(v, [
        [1000, 10],
        [10000, 100],
        [100000, 500],
        [1000000, 5000],
        [Infinity, 50000],
      ]),
    text: (v) => group(v, 0),
  },
  cvr: {
    min: 0.01,
    max: 25,
    curve: "pow",
    exp: 2.2,
    initial: 1.8,
    snap: (v) => Math.max(0.1, Math.round(v * 10) / 10),
    text: (v) => (Math.round(v * 100) / 100).toString(),
  },
  aov: {
    min: 1,
    max: 100000,
    curve: "log",
    initial: 85,
    snap: (v) =>
      stepped(v, [
        [100, 1],
        [1000, 5],
        [10000, 50],
        [Infinity, 500],
      ]),
    text: (v) => group(v, v % 1 === 0 ? 0 : 2),
  },
  lift: {
    min: 1,
    max: 300,
    curve: "pow",
    exp: 2,
    initial: 25,
    snap: (v) => Math.round(v),
    text: (v) => trim(v),
  },
  aovLift: {
    min: 1,
    max: 200,
    curve: "pow",
    exp: 2,
    initial: 15,
    snap: (v) => Math.round(v),
    text: (v) => trim(v),
  },
};

function toPosition(value, s) {
  const v = clamp(value, s.min, s.max);
  if (s.curve === "log") {
    const a = Math.log(s.min);
    return (Math.log(v) - a) / (Math.log(s.max) - a);
  }
  return Math.pow((v - s.min) / (s.max - s.min), 1 / s.exp);
}

function fromPosition(p, s) {
  const t = clamp(p, 0, 1);
  if (s.curve === "log") {
    const a = Math.log(s.min);
    return Math.exp(a + (Math.log(s.max) - a) * t);
  }
  return s.min + (s.max - s.min) * Math.pow(t, s.exp);
}

const parse = (raw) => {
  const cleaned = String(raw).replace(/[^0-9.]/g, "");
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
};

/**
 * One numeric control. `value` is always a valid, clamped number — an
 * empty or unparseable field simply leaves it at the last good value
 * while the raw keystrokes live in `draft`.
 */
function useControl(key) {
  const scale = SCALES[key];
  const [value, setValue] = useState(scale.initial);
  const [draft, setDraft] = useState(null);

  const onType = useCallback(
    (raw) => {
      setDraft(raw);
      const n = parse(raw);
      if (n !== null) setValue(clamp(n, scale.min, scale.max));
    },
    [scale]
  );

  const onCommit = useCallback(() => setDraft(null), []);

  const onSlide = useCallback(
    (p) => {
      setDraft(null);
      setValue(clamp(scale.snap(fromPosition(p, scale)), scale.min, scale.max));
    },
    [scale]
  );

  return {
    key,
    scale,
    value,
    text: draft === null ? scale.text(value) : draft,
    position: toPosition(value, scale),
    onType,
    onCommit,
    onSlide,
  };
}

/* ------------------------------------------------------------------ *
 * Count-up
 *
 * One rAF loop interpolates every figure on the page at once, so a
 * dragged slider produces a single repaint per frame rather than twenty.
 * ------------------------------------------------------------------ */

const KEYS = [
  "currentCVR", "newCVR", "currentAOV", "newAOV",
  "currentOrders", "newOrders", "currentMonthly", "newMonthly",
  "currentAnnual", "newAnnual", "monthlyGain", "annualGain",
  "additionalOrders", "traffic",
  "conservative", "expected", "bestCase",
  "fromCVR", "fromAOV", "fromCompounding",
];

function useCountUp(target, duration = 400) {
  const [shown, setShown] = useState(target);
  const currentRef = useRef(target);
  const frameRef = useRef(0);
  const signature = KEYS.map((k) => target[k]).join("|");

  useEffect(() => {
    const from = currentRef.current;
    const to = target;
    if (KEYS.every((k) => from[k] === to[k])) return;

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      currentRef.current = to;
      setShown(to);
      return;
    }

    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = {};
      for (const k of KEYS) next[k] = from[k] + (to[k] - from[k]) * eased;
      currentRef.current = next;
      setShown(next);
      if (t < 1) frameRef.current = requestAnimationFrame(tick);
    };
    frameRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, duration]);

  return shown;
}

/* ------------------------------------------------------------------ *
 * Model
 * ------------------------------------------------------------------ */

function project({ traffic, cvr, aov, lift, aovLift, modelAOV }) {
  const currentOrders = traffic * (cvr / 100);
  const currentMonthly = currentOrders * aov;

  const newCVR = cvr * (1 + lift / 100);
  const newAOV = modelAOV ? aov * (1 + aovLift / 100) : aov;
  const newOrders = traffic * (newCVR / 100);
  const newMonthly = newOrders * newAOV;

  const deltaOrders = newOrders - currentOrders;
  const deltaAOV = newAOV - aov;

  const scenario = (factor) => {
    const cvrAt = cvr * (1 + (lift * factor) / 100);
    const aovAt = modelAOV ? aov * (1 + (aovLift * factor) / 100) : aov;
    return (traffic * (cvrAt / 100) * aovAt - currentMonthly) * 12;
  };

  return {
    traffic,
    currentCVR: cvr,
    newCVR,
    currentAOV: aov,
    newAOV,
    currentOrders,
    newOrders,
    currentMonthly,
    newMonthly,
    currentAnnual: currentMonthly * 12,
    newAnnual: newMonthly * 12,
    monthlyGain: newMonthly - currentMonthly,
    annualGain: (newMonthly - currentMonthly) * 12,
    additionalOrders: deltaOrders,
    conservative: scenario(0.5),
    expected: scenario(1),
    bestCase: scenario(1.5),
    // (O + ΔO)(A + ΔA) − OA  =  ΔO·A  +  O·ΔA  +  ΔO·ΔA
    fromCVR: deltaOrders * aov * 12,
    fromAOV: currentOrders * deltaAOV * 12,
    fromCompounding: deltaOrders * deltaAOV * 12,
  };
}

/* ------------------------------------------------------------------ *
 * Pieces
 * ------------------------------------------------------------------ */

function Control({ control, label, prefix, suffix, width = 6, children }) {
  /* Monospaced digits mean `ch` is exact, so the field can size itself to
     whatever is typed rather than clipping "10,000,000" to "10,000,0". */
  const boxWidth = Math.max(width, control.text.length + 0.5) + "ch";
  const stop = (control.position * 100).toFixed(3) + "%";
  const track = `linear-gradient(to right, var(--c-accent) 0 ${stop}, var(--c-track) ${stop} 100%)`;

  return (
    <div className="py-6 border-b border-rule">
      <div className="flex items-center justify-between gap-4">
        <span className="micro text-dim">{label}</span>
        <div className="flex items-baseline gap-[5px] border-b border-rule pb-[3px] transition-colors hover:border-ruleHi focus-within:border-ink">
          {prefix ? <span className="font-mono text-[13px] text-faint">{prefix}</span> : null}
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            spellCheck="false"
            aria-label={label}
            value={control.text}
            onChange={(e) => control.onType(e.target.value)}
            onBlur={control.onCommit}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            style={{ width: boxWidth }}
            className="bg-transparent text-right font-mono text-[15px] tabular-nums text-ink outline-none"
          />
          {suffix ? <span className="font-mono text-[13px] text-faint">{suffix}</span> : null}
        </div>
      </div>

      <input
        type="range"
        min="0"
        max="1000"
        step="1"
        aria-label={label + " slider"}
        value={Math.round(control.position * 1000)}
        onChange={(e) => control.onSlide(Number(e.target.value) / 1000)}
        style={{ "--track": track }}
        className="slider mt-4 -mb-1"
      />

      {children}
    </div>
  );
}

function Row({ label, today, after, emphasis, type }) {
  const size = emphasis ? type(17, 2, 24) : type(15, 1.6, 19);
  return (
    <div className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)_minmax(0,1fr)] items-baseline gap-3 border-t border-rule py-[13px] sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
      <span className={"micro " + (emphasis ? "text-dim" : "text-faint")}>{label}</span>
      <span className="fig fig-md text-right text-dim" style={{ fontSize: size }}>
        {today}
      </span>
      <span className="fig fig-md text-right text-ink" style={{ fontSize: size }}>
        {after}
      </span>
    </div>
  );
}

function Scenario({ label, lift, amount, lead, type }) {
  return (
    <div
      className={
        "flex-1 border-t px-0 pb-6 pt-5 sm:px-6 sm:pb-0 sm:first:pl-0 sm:last:pr-0 " +
        (lead ? "border-ink" : "border-rule")
      }
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className={"micro " + (lead ? "text-ink" : "text-dim")}>{label}</span>
        <span className="font-mono text-[12px] text-faint">{lift}</span>
      </div>
      <div
        className={"fig fig-lg mt-3 " + (lead ? "text-ink" : "text-dim")}
        style={{ fontSize: type(26, 2.4, 30) }}
      >
        {amount}
      </div>
      <div className="micro mt-2 text-faint">per year</div>
    </div>
  );
}

/* The two ordinary sources of gain are told apart by value; the compounding
   slice — the one that only exists when both changes ship — is hatched. */
const TONE_CVR = "var(--c-seg-cvr)";
const TONE_AOV = "var(--c-seg-aov)";

function Segment({ label, amount, share, tone, hatched }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-rule py-3">
      <span className="flex items-center gap-3">
        <span
          className={"h-[9px] w-[9px] shrink-0 " + (hatched ? "hatch" : "")}
          style={hatched ? undefined : { backgroundColor: tone }}
          aria-hidden="true"
        />
        <span className={"text-[14px] " + (hatched ? "text-ink" : "text-dim")}>{label}</span>
      </span>
      <span className="flex items-baseline gap-3">
        <span className="font-mono text-[12px] text-faint">{share}</span>
        <span
          className={
            "fig fig-sm text-right text-[15px] " + (hatched ? "text-ink" : "text-dim")
          }
        >
          {amount}
        </span>
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Calculator
 * ------------------------------------------------------------------ */

export default function RevenueLiftCalculator() {
  const traffic = useControl("traffic");
  const cvr = useControl("cvr");
  const aov = useControl("aov");
  const lift = useControl("lift");
  const aovLift = useControl("aovLift");

  const [currency, setCurrency] = useState("USD");
  const [mode, setMode] = useState("dark");
  const [modelAOV, setModelAOV] = useState(false);
  const [methodOpen, setMethodOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute("data-mode", mode);
  }, [mode]);

  const exact = useMemo(
    () =>
      project({
        traffic: traffic.value,
        cvr: cvr.value,
        aov: aov.value,
        lift: lift.value,
        aovLift: aovLift.value,
        modelAOV,
      }),
    [traffic.value, cvr.value, aov.value, lift.value, aovLift.value, modelAOV]
  );

  const r = useCountUp(exact);
  const m = (v) => money(v, currency);
  const symbol = CURRENCIES[currency].symbol;

  const totalGain = exact.fromCVR + exact.fromAOV + exact.fromCompounding;
  const share = (v) => (totalGain > 0 ? (v / totalGain) * 100 : 0);

  /* At the top of the accepted ranges the figures run to fourteen digits.
     Every size on the page steps down together off the longest of them, so
     a trillion-shilling projection still sets on one line. */
  const longest = Math.max(
    m(exact.newAnnual).length,
    m(exact.annualGain).length,
    m(exact.bestCase).length
  );
  const s = longest <= 11 ? 1 : longest <= 14 ? 0.82 : longest <= 17 ? 0.68 : 0.56;
  const type = (min, vw, max) =>
    `clamp(${(min * s).toFixed(1)}px, ${(vw * s).toFixed(2)}vw, ${(max * s).toFixed(1)}px)`;

  const summary = useCallback(() => {
    const e = exact;
    const pad = (s) => (s + "                          ").slice(0, 26);
    const line = (k, v) => pad(k) + v;
    const rows = [
      "REVENUE LIFT PROJECTION",
      "",
      "INPUTS",
      line("Monthly traffic", group(traffic.value, 0) + " sessions"),
      line("Current conversion rate", pct(e.currentCVR)),
      line("Average order value", m(e.currentAOV)),
      line("Target conversion lift", trim(lift.value) + "% (relative)"),
      line("", "-> takes conversion from " + pct(e.currentCVR) + " to " + pct(e.newCVR)),
    ];
    if (modelAOV) {
      rows.push(line("Target AOV lift", trim(aovLift.value) + "% (relative)"));
      rows.push(line("", "-> takes AOV from " + m(e.currentAOV) + " to " + m(e.newAOV)));
    }
    rows.push(
      "",
      "TODAY                      AFTER",
      pad(orders(e.currentOrders) + " orders/mo") + orders(e.newOrders) + " orders/mo",
      pad(m(e.currentMonthly) + "/mo") + m(e.newMonthly) + "/mo",
      pad(m(e.currentAnnual) + "/yr") + m(e.newAnnual) + "/yr",
      "Same traffic. Same ad spend.",
      "",
      "THE GAIN",
      line("Additional revenue/year", m(e.annualGain)),
      line("Additional revenue/month", m(e.monthlyGain)),
      line("Additional orders/month", orders(e.additionalOrders)),
      "",
      "SCENARIO RANGE (annual gain)",
      line("Conservative  " + trim(lift.value * 0.5) + "% lift", m(e.conservative)),
      line("Expected      " + trim(lift.value) + "% lift", m(e.expected)),
      line("Best case     " + trim(lift.value * 1.5) + "% lift", m(e.bestCase))
    );
    if (modelAOV) {
      rows.push(
        "",
        "WHERE THE GAIN COMES FROM",
        line("From conversion", m(e.fromCVR)),
        line("From AOV", m(e.fromAOV)),
        line("From the two compounding", m(e.fromCompounding))
      );
    }
    rows.push(
      "",
      "METHOD",
      "This is a straight-line projection. It assumes traffic, ad spend,",
      "seasonality and product mix stay constant, and that the lift holds",
      "for twelve months. Real results vary. Use this to size the",
      "opportunity, not to forecast a budget."
    );
    return rows.join("\n");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exact, currency, modelAOV, lift.value, aovLift.value, traffic.value]);

  const copy = () => {
    const text = summary();
    const done = () => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, () => fallback(text, done));
    } else {
      fallback(text, done);
    }
  };

  const fallback = (text, done) => {
    const el = document.createElement("textarea");
    el.value = text;
    el.setAttribute("readonly", "");
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    try {
      document.execCommand("copy");
      done();
    } catch (err) {
      /* clipboard unavailable — the figures stay on screen */
    }
    document.body.removeChild(el);
  };

  return (
    <div className="min-h-screen bg-ground text-ink">
      <div className="mx-auto w-full max-w-[1200px] px-5 sm:px-8 lg:px-12">
        {/* ---------------- masthead ---------------- */}
        <header className="flex flex-wrap items-end justify-between gap-6 border-b border-rule pb-6 pt-8 sm:pt-12">
          <div>
            <div className="micro text-faint">Conversion rate optimisation</div>
            <h1 className="mt-3 text-[21px] font-medium tracking-[-0.01em] text-ink sm:text-[24px]">
              Revenue Lift Model
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <span className="micro hidden text-faint sm:inline">Currency</span>
            <div className="flex border border-rule">
              {CURRENCY_ORDER.map((code) => (
                <button
                  key={code}
                  onClick={() => setCurrency(code)}
                  aria-pressed={currency === code}
                  className={
                    "px-3 py-[7px] font-mono text-[11px] tracking-[0.1em] transition-colors " +
                    (currency === code
                      ? "bg-panel text-ink"
                      : "text-faint hover:text-dim")
                  }
                >
                  {code}
                </button>
              ))}
            </div>

            <div className="flex border border-rule">
              {["dark", "light"].map((option) => (
                <button
                  key={option}
                  onClick={() => setMode(option)}
                  aria-pressed={mode === option}
                  className={
                    "px-3 py-[7px] font-mono text-[11px] uppercase tracking-[0.1em] transition-colors " +
                    (mode === option ? "bg-panel text-ink" : "text-faint hover:text-dim")
                  }
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
        </header>

        <div className="grid gap-0 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
          {/* ---------------- controls ---------------- */}
          <aside className="border-b border-rule pb-10 lg:border-b-0 lg:border-r lg:pb-16 lg:pr-10">
            <div className="micro pb-1 pt-8 text-faint">The page today</div>

            <Control
              control={traffic}
              label="Monthly traffic"
              suffix="sessions"
              width={8}
            />
            <Control control={cvr} label="Current conversion rate" suffix="%" width={4.5} />
            <Control control={aov} label="Average order value" prefix={symbol} width={6} />

            <div className="micro pb-1 pt-10 text-faint">What we are aiming at</div>

            <Control control={lift} label="Target conversion lift" suffix="%" width={4}>
              {/* The single most important line in the tool: it names the
                  relative reading before anyone can misread it as points. */}
              <p className="mt-4 text-[15px] leading-relaxed text-ink sm:text-[15.5px]">
                A <span className="font-medium tabular-nums">{trim(lift.value)}%</span> lift
                takes conversion from{" "}
                <span className="font-medium tabular-nums">{pct(exact.currentCVR)}</span> to{" "}
                <span className="font-medium tabular-nums">{pct(exact.newCVR)}</span>
              </p>
              <p className="mt-2 text-[13px] leading-relaxed text-faint">
                Relative, not percentage points.
              </p>
            </Control>

            <div className="py-6 border-b border-rule">
              <button
                role="switch"
                aria-checked={modelAOV}
                onClick={() => setModelAOV(!modelAOV)}
                className="group flex w-full items-center gap-3 text-left"
              >
                <span
                  className={
                    "relative h-[18px] w-[34px] shrink-0 border transition-colors " +
                    (modelAOV ? "border-ink" : "border-ruleHi group-hover:border-dim")
                  }
                >
                  <span
                    className={
                      "absolute top-[2px] h-[12px] w-[14px] transition-all duration-150 " +
                      (modelAOV ? "left-[16px] bg-ink" : "left-[2px] bg-faint")
                    }
                  />
                </span>
                <span
                  className={
                    "text-[14px] transition-colors " +
                    (modelAOV ? "text-ink" : "text-dim group-hover:text-ink")
                  }
                >
                  Also model an AOV increase
                </span>
              </button>
            </div>

            {modelAOV ? (
              <Control control={aovLift} label="Target AOV lift" suffix="%" width={4}>
                <p className="mt-4 text-[13.5px] leading-relaxed text-ink sm:text-[14.5px]">
                  A <span className="font-medium tabular-nums">{trim(aovLift.value)}%</span>{" "}
                  lift takes order value from{" "}
                  <span className="font-medium tabular-nums">{m(exact.currentAOV)}</span> to{" "}
                  <span className="font-medium tabular-nums">{m(exact.newAOV)}</span>
                </p>
              </Control>
            ) : null}
          </aside>

          {/* ---------------- projection ---------------- */}
          <main className="lg:pl-12">
            {/* Tier 1 — the hero */}
            <section className="pb-12 pt-10 sm:pt-14">
              <div className="micro text-dim">Additional revenue per year</div>
              <div
                className="fig fig-hero mt-5 break-words leading-[0.92] text-brass"
                style={{ fontSize: type(52, 11, 112) }}
              >
                {m(r.annualGain)}
              </div>
              <div className="mt-7 flex flex-wrap items-baseline gap-x-8 gap-y-3 text-[15px] text-dim sm:text-[16px]">
                <span>
                  <span className="fig fig-md text-[19px] text-ink sm:text-[21px]">
                    {m(r.monthlyGain)}
                  </span>{" "}
                  per month
                </span>
                <span className="hidden h-[15px] w-px bg-rule sm:block" aria-hidden="true" />
                <span>
                  <span className="fig fig-md text-[19px] text-ink sm:text-[21px]">
                    {orders(r.additionalOrders)}
                  </span>{" "}
                  additional orders per month
                </span>
              </div>

              {/* The gain means nothing without the base it sits on. */}
              <div className="mt-8 border-t border-rule pt-5">
                <div className="flex flex-wrap items-baseline gap-x-8 gap-y-2">
                  <span className="micro text-faint">Revenue today</span>
                  <span className="text-[14.5px] text-dim sm:text-[15px]">
                    The page earns{" "}
                    <span className="font-medium tabular-nums text-ink">
                      {m(r.currentAnnual)}
                    </span>{" "}
                    a year as it stands —{" "}
                    <span className="font-medium tabular-nums text-ink">
                      {m(r.currentMonthly)}
                    </span>{" "}
                    a month
                  </span>
                </div>
              </div>
            </section>

            {/* Tier 2 — before / after */}
            <section className="border-t border-ruleHi pt-9">
              <div className="micro pb-6 text-faint">The same page, converting better</div>
              <div className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)_minmax(0,1fr)] items-baseline gap-3 pb-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
                <span className="micro text-faint" />
                <span className="micro text-right text-dim">Today</span>
                <span className="micro text-right text-ink">
                  <span className="text-faint">→&nbsp;&nbsp;</span>After
                </span>
              </div>

              <Row type={type}
                label="Sessions / mo"
                today={group(Math.round(r.traffic), 0)}
                after={group(Math.round(r.traffic), 0)}
              />
              <Row type={type}
                label="Conversion rate"
                today={pct(r.currentCVR)}
                after={pct(r.newCVR)}
              />
              {modelAOV ? (
                <Row type={type}
                  label="Average order value"
                  today={m(r.currentAOV)}
                  after={m(r.newAOV)}
                />
              ) : null}
              <Row type={type} label="Orders / mo" today={orders(r.currentOrders)} after={orders(r.newOrders)} />
              <Row type={type} label="Revenue / mo" today={m(r.currentMonthly)} after={m(r.newMonthly)} />
              <Row type={type}
                label="Revenue / yr"
                today={m(r.currentAnnual)}
                after={m(r.newAnnual)}
                emphasis
              />

              <p className="mt-5 border-t border-rule pt-4 text-[14.5px] leading-relaxed text-ink sm:text-[15px]">
                Same traffic. Same ad spend.{" "}
                <span className="text-dim">
                  Every additional order in the right-hand column comes from the page, not
                  from more budget.
                </span>
              </p>
            </section>

            {/* Tier 3 — scenario band */}
            <section className="pt-14">
              <div className="micro pb-5 text-faint">
                If the lift lands short, on target, or long
              </div>
              <div className="flex flex-col sm:flex-row sm:divide-x sm:divide-rule">
                <Scenario type={type}
                  label="Conservative"
                  lift={trim(lift.value * 0.5) + "% lift"}
                  amount={m(r.conservative)}
                />
                <Scenario type={type}
                  label="Expected"
                  lift={trim(lift.value) + "% lift"}
                  amount={m(r.expected)}
                  lead
                />
                <Scenario type={type}
                  label="Best case"
                  lift={trim(lift.value * 1.5) + "% lift"}
                  amount={m(r.bestCase)}
                />
              </div>
            </section>

            {/* Compounding breakdown */}
            {modelAOV ? (
              <section className="pt-14">
                <div className="micro pb-5 text-faint">Where the annual gain comes from</div>

                <div
                  className="flex h-[10px] w-full overflow-hidden"
                  role="img"
                  aria-label={
                    "Conversion " +
                    Math.round(share(exact.fromCVR)) +
                    " percent, order value " +
                    Math.round(share(exact.fromAOV)) +
                    " percent, compounding " +
                    Math.round(share(exact.fromCompounding)) +
                    " percent"
                  }
                >
                  <span
                    style={{ width: share(exact.fromCVR) + "%", backgroundColor: TONE_CVR }}
                  />
                  <span className="w-px bg-ground" />
                  <span
                    style={{ width: share(exact.fromAOV) + "%", backgroundColor: TONE_AOV }}
                  />
                  <span className="w-px bg-ground" />
                  <span
                    className="hatch"
                    style={{ width: share(exact.fromCompounding) + "%" }}
                  />
                </div>

                <div className="mt-6">
                  <Segment
                    label="More orders at today's order value"
                    amount={m(r.fromCVR)}
                    share={Math.round(share(exact.fromCVR)) + "%"}
                    tone={TONE_CVR}
                  />
                  <Segment
                    label="Today's orders at a higher order value"
                    amount={m(r.fromAOV)}
                    share={Math.round(share(exact.fromAOV)) + "%"}
                    tone={TONE_AOV}
                  />
                  <Segment
                    label="The two compounding — new orders at the higher value"
                    amount={m(r.fromCompounding)}
                    share={Math.round(share(exact.fromCompounding)) + "%"}
                    hatched
                  />
                </div>

                <p className="mt-4 border-t border-rule pt-4 text-[14.5px] leading-relaxed text-dim">
                  The hatched slice is revenue that exists only because both changes land
                  together. Ship one without the other and it disappears.
                </p>
              </section>
            ) : null}

            {/* Method + copy */}
            <section className="mt-16 border-t border-ruleHi">
              <div className="flex flex-wrap items-center justify-between gap-4 py-5">
                <button
                  onClick={() => setMethodOpen(!methodOpen)}
                  aria-expanded={methodOpen}
                  className="group flex items-center gap-3 text-left"
                >
                  <span
                    className={
                      "font-mono text-[11px] text-faint transition-transform duration-200 " +
                      (methodOpen ? "rotate-90" : "")
                    }
                    aria-hidden="true"
                  >
                    ▶
                  </span>
                  <span className="text-[14px] text-dim transition-colors group-hover:text-ink">
                    How this is calculated
                  </span>
                </button>

                <button
                  onClick={copy}
                  className="border border-rule px-4 py-[9px] font-mono text-[11px] tracking-[0.1em] text-dim transition-colors hover:border-ruleHi hover:text-ink"
                >
                  {copied ? "COPIED" : "COPY SUMMARY"}
                </button>
              </div>

              {methodOpen ? (
                <div className="border-t border-rule pb-4 pt-7">
                  <div className="overflow-x-auto">
                    <pre className="font-mono text-[13px] leading-[1.85] text-dim">
{`currentOrders     = traffic × (currentCVR / 100)
currentMonthly    = currentOrders × AOV
currentAnnual     = currentMonthly × 12

newCVR            = currentCVR × (1 + lift / 100)
newAOV            = AOV × (1 + aovLift / 100)     [only when AOV is modelled]
newOrders         = traffic × (newCVR / 100)
newMonthly        = newOrders × newAOV
newAnnual         = newMonthly × 12

monthlyGain       = newMonthly − currentMonthly
annualGain        = newAnnual − currentAnnual
additionalOrders  = newOrders − currentOrders

Scenario band     = the same model run at 0.5×, 1.0× and 1.5× the
                    target lift (both lifts scale together).`}
                    </pre>
                  </div>

                  <p className="mt-8 max-w-[62ch] text-[15px] leading-relaxed text-ink">
                    This is a straight-line projection. It assumes traffic, ad spend,
                    seasonality and product mix stay constant, and that the lift holds for
                    twelve months. Real results vary. Use this to size the opportunity, not
                    to forecast a budget.
                  </p>
                </div>
              ) : null}
            </section>
          </main>
        </div>

        <footer className="mt-10 border-t border-rule py-7">
          <p className="micro text-faint">
            Figures update live · Nothing is stored or sent anywhere
          </p>
        </footer>
      </div>
    </div>
  );
}
