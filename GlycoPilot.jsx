import { useState, useCallback } from "react";

// ─── GQI Calculation (conceptual decision index, not clinically validated) ───
function calcGQI(inputs, target) {
  const { sialylation, afucosylation, galactosylation, man5, batchVar } = inputs;
  let score = 0;

  if (target === "adcc") {
    score += afucosylation * 2.5;
    score += galactosylation * 0.4;
    score -= man5 * 1.5;
    score -= batchVar * 2.0;
    if (afucosylation < 8) score -= (8 - afucosylation) * 1.2;
  } else if (target === "halflife") {
    score += galactosylation * 0.5;
    score += sialylation * 0.8;
    score -= man5 * 2.5;
    score -= batchVar * 2.0;
  } else if (target === "antiinflammatory") {
    score += sialylation * 4.0;
    score += galactosylation * 0.3;
    score -= man5 * 1.2;
    score -= batchVar * 1.8;
  } else if (target === "biosimilar") {
    score += galactosylation * 0.4;
    score += sialylation * 1.0;
    const imbalance = Math.abs(sialylation - 4) + Math.abs(afucosylation - 8) + Math.abs(galactosylation - 40);
    score -= imbalance * 0.3;
    score -= man5 * 2.0;
    score -= batchVar * 2.2;
  } else {
    score += galactosylation * 0.5;
    score += sialylation * 1.5;
    score -= man5 * 1.8;
    score -= batchVar * 1.5;
  }
  return Math.min(100, Math.max(0, Math.round(score)));
}

function getPenalties(inputs, target) {
  const { sialylation, afucosylation, galactosylation, man5, batchVar } = inputs;
  return [
    { label: "Low sialylation", value: target === "antiinflammatory" ? Math.max(0, (5 - sialylation) * 6) : Math.max(0, (4 - sialylation) * 3), color: "#185FA5" },
    { label: "High Man5", value: Math.round(man5 * (target === "halflife" ? 3 : 2)), color: "#A32D2D" },
    { label: "Batch variability", value: Math.round(batchVar * 2.2), color: "#854F0B" },
    { label: "Low afucosylation", value: target === "adcc" ? Math.max(0, Math.round((8 - afucosylation) * 2)) : 0, color: "#534AB7" },
    { label: "Profile imbalance", value: target === "biosimilar" ? Math.round(Math.abs(galactosylation - 40) * 0.4) : 0, color: "#0F6E56" },
  ].filter(p => p.value > 0);
}

function getDiagnosis(inputs, target, process) {
  const { sialylation, man5, batchVar, afucosylation } = inputs;
  const results = [];

  if (sialylation < 3 && man5 < 6 && batchVar < 10) {
    results.push({
      type: "A",
      title: "Terminal sialylation bottleneck",
      desc: "Low sialylation is likely related to terminal sialylation bottleneck rather than global Golgi maturation failure.",
      bottlenecks: ["Precursor supply limitation", "CMP-sialic acid donor conversion limitation", "SLC35A1-mediated Golgi transport limitation", "ST6GAL1 expression/localization issue"],
      strategy: "push-pull-patch",
      color: "#185FA5",
    });
  }

  if (man5 > 6 || batchVar > 10 || (process?.cultureDuration === "long" && process?.osmolality === "high")) {
    results.push({
      type: "B",
      title: "Golgi maturation risk",
      desc: "High Man5 suggests possible Golgi maturation risk or under-processing of N-glycans.",
      bottlenecks: ["Golgi maturation insufficiency", "Culture duration / harvest timing", "Osmolality-related process stress", "UDP-GlcNAc supply limitation", "MGAT1/α-mannosidase II/MGAT2 module bottleneck"],
      strategy: "harvest",
      color: "#A32D2D",
    });
  }

  if (target === "adcc" && afucosylation < 8) {
    results.push({
      type: "C",
      title: "ADCC afucosylation gap",
      desc: "ADCC-oriented target may require stronger afucosylation control.",
      bottlenecks: ["FUT8-mediated core fucosylation remains active", "Fucose salvage pathway contribution", "Cell line engineering insufficient"],
      strategy: "fut8",
      color: "#534AB7",
    });
  }

  if (batchVar > 10 && !results.find(r => r.type === "B")) {
    results.push({
      type: "D",
      title: "Process consistency risk",
      desc: "High batch variability indicates weak process consistency.",
      bottlenecks: ["Unstable feeding timing", "Culture condition fluctuation", "Inconsistent harvest timing", "Inadequate process control"],
      strategy: "qbd",
      color: "#854F0B",
    });
  }

  if (results.length === 0) {
    results.push({
      type: "OK",
      title: "Relatively stable profile",
      desc: "No critical bottleneck detected under current input. Routine monitoring is recommended.",
      bottlenecks: ["Monitor batch consistency", "Maintain current QbD window"],
      strategy: "monitor",
      color: "#3B6D11",
    });
  }
  return results;
}

const INTERVENTIONS = {
  "push-pull-patch": {
    label: "Push–Pull–Patch strategy",
    steps: [
      { track: "in-process", icon: "↑", name: "Push", detail: "ManNAc / uridine fed-batch — increase sialic acid precursor supply", why: "Restores CMP-SA substrate availability" },
      { track: "engineering", icon: "→", name: "Pull", detail: "SLC35A1 overexpression — enhance CMP-sialic acid Golgi transport", why: "Removes transport bottleneck limiting ST activity" },
      { track: "engineering", icon: "⚙", name: "Patch", detail: "ST6GAL1 Golgi localization optimization or production-phase expression control", why: "Ensures sialyltransferase is active at the right time/place" },
    ],
  },
  harvest: {
    label: "Maturation module review",
    steps: [
      { track: "in-process", icon: "⏱", name: "Harvest timing", detail: "Optimize harvest timing to reduce Man5 accumulation", why: "Later harvest allows more N-glycan maturation" },
      { track: "in-process", icon: "⚗", name: "Osmolality control", detail: "Control osmolality to reduce process stress", why: "High osmolality stresses Golgi function" },
      { track: "in-process", icon: "📦", name: "UDP-GlcNAc supply", detail: "Evaluate UDP-GlcNAc feed supplementation", why: "Nucleotide sugar donor is rate-limiting for MGAT reactions" },
      { track: "engineering", icon: "🔬", name: "MGAT/Mannosidase module", detail: "Consider MGAT1 / α-mannosidase II / MGAT2 maturation module engineering", why: "Enhances conversion from Man5 to complex-type glycans" },
    ],
  },
  fut8: {
    label: "Afucosylation strategy",
    steps: [
      { track: "engineering", icon: "✂", name: "FUT8 modulation", detail: "FUT8 knockdown/knockout consideration", why: "Removes core fucosylation enzyme to boost afucosylated species" },
      { track: "engineering", icon: "🔀", name: "Fucose pathway", detail: "Modulate fucose salvage/de novo pathway", why: "Reduces intracellular GDP-fucose availability" },
      { track: "in-process", icon: "🧪", name: "ADCC assay validation", detail: "Validate FcγRIIIa binding and ADCC reporter assay", why: "Confirms that afucosylation gain translates to ADCC activity" },
    ],
  },
  qbd: {
    label: "QbD consistency control",
    steps: [
      { track: "in-process", icon: "📊", name: "GQI trend monitoring", detail: "Define tighter control range using GQI batch trend", why: "Early warning before batch fails release criteria" },
      { track: "in-process", icon: "🎯", name: "Process window", detail: "Add QbD-based process design space for feeding, osmolality, harvest", why: "Reduces lot-to-lot variability" },
      { track: "in-process", icon: "🔁", name: "Glycan fingerprint comparison", detail: "Compare lot-to-lot glycan fingerprint systematically", why: "Identifies drift before it affects product quality" },
    ],
  },
  monitor: {
    label: "Routine monitoring",
    steps: [
      { track: "in-process", icon: "✅", name: "Continue monitoring", detail: "Maintain current QbD control window and batch consistency checks", why: "Profile is within acceptable range" },
      { track: "in-process", icon: "📋", name: "Release criteria", detail: "Verify glycan profile meets defined release specification", why: "Batch-to-batch comparison is still required" },
    ],
  },
};

const PRESETS = [
  { id: "low-sia", label: "Low sialylation", sublabel: "Terminal sialylation bottleneck", values: { sialylation: 1.8, afucosylation: 6, galactosylation: 32, man5: 2.5, batchVar: 6 }, target: "antiinflammatory", color: "#185FA5" },
  { id: "high-man5", label: "High Man5 risk", sublabel: "Hidden maturation risk", values: { sialylation: 5.2, afucosylation: 7.1, galactosylation: 38, man5: 9.8, batchVar: 12 }, target: "halflife", color: "#A32D2D" },
  { id: "adcc", label: "ADCC-oriented", sublabel: "Low afucosylation for ADCC", values: { sialylation: 2.5, afucosylation: 4, galactosylation: 45, man5: 3, batchVar: 5 }, target: "adcc", color: "#534AB7" },
  { id: "balanced", label: "Balanced quality", sublabel: "Relatively stable profile", values: { sialylation: 4.5, afucosylation: 9, galactosylation: 42, man5: 2, batchVar: 3 }, target: "general", color: "#3B6D11" },
];

const TARGETS = [
  { id: "adcc", label: "ADCC enhancement" },
  { id: "halflife", label: "Half-life / PK stability" },
  { id: "antiinflammatory", label: "Anti-inflammatory orientation" },
  { id: "biosimilar", label: "Biosimilar comparability" },
  { id: "general", label: "General quality consistency" },
];

const GRADE = (s) => s >= 85 ? { label: "Excellent", color: "#3B6D11", bg: "#EAF3DE" } : s >= 70 ? { label: "Good", color: "#0F6E56", bg: "#E1F5EE" } : s >= 50 ? { label: "Caution", color: "#854F0B", bg: "#FAEEDA" } : { label: "High Risk", color: "#A32D2D", bg: "#FCEBEB" };

function Slider({ label, hint, id, min, max, step, value, onChange }) {
  return (
    <div style={{ marginBottom: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
        <label htmlFor={id} style={{ fontSize: 13, fontWeight: 500, color: "var(--color-text-primary)" }}>{label}</label>
        <span style={{ fontSize: 14, fontWeight: 600, color: "var(--color-text-primary)", minWidth: 38, textAlign: "right" }}>{value}%</span>
      </div>
      <input type="range" id={id} min={min} max={max} step={step || 0.1} value={value}
        onChange={e => onChange(parseFloat(e.target.value))}
        style={{ width: "100%", accentColor: "#185FA5" }} />
      <p style={{ fontSize: 11, color: "var(--color-text-tertiary)", margin: "2px 0 0" }}>{hint}</p>
    </div>
  );
}

function Card({ children, style }) {
  return (
    <div style={{ background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: 12, padding: "16px 18px", marginBottom: 12, ...style }}>
      {children}
    </div>
  );
}

function Badge({ text, bg, color }) {
  return (
    <span style={{ background: bg || "#E6F1FB", color: color || "#185FA5", fontSize: 11, fontWeight: 500, padding: "2px 8px", borderRadius: 6, marginRight: 6, display: "inline-block" }}>{text}</span>
  );
}

function GaugeArc({ score }) {
  const grade = GRADE(score);
  const pct = score / 100;
  const r = 52, cx = 70, cy = 70;
  const start = Math.PI * 0.8, end = Math.PI * 2.2;
  const angle = start + pct * (end - start);
  const x1 = cx + r * Math.cos(start), y1 = cy + r * Math.sin(start);
  const x2 = cx + r * Math.cos(end), y2 = cy + r * Math.sin(end);
  const px = cx + r * Math.cos(angle), py = cy + r * Math.sin(angle);
  const arcLarge = pct > 0.5 ? 1 : 0;
  const trackD = `M ${x1} ${y1} A ${r} ${r} 0 1 1 ${x2} ${y2}`;
  const fillD = `M ${x1} ${y1} A ${r} ${r} 0 ${arcLarge} 1 ${px} ${py}`;
  return (
    <svg viewBox="0 0 140 110" width="140" height="110">
      <path d={trackD} fill="none" stroke="var(--color-border-tertiary)" strokeWidth="10" strokeLinecap="round" />
      <path d={fillD} fill="none" stroke={grade.color} strokeWidth="10" strokeLinecap="round" />
      <text x={cx} y={cy + 8} textAnchor="middle" fontSize="22" fontWeight="700" fill={grade.color}>{score}</text>
      <text x={cx} y={cy + 24} textAnchor="middle" fontSize="11" fill="var(--color-text-secondary)">{grade.label}</text>
    </svg>
  );
}

function PenaltyBar({ penalties }) {
  const max = Math.max(...penalties.map(p => p.value), 1);
  return (
    <div>
      {penalties.map((p, i) => (
        <div key={i} style={{ marginBottom: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 3 }}>
            <span style={{ color: "var(--color-text-secondary)" }}>{p.label}</span>
            <span style={{ color: p.color, fontWeight: 600 }}>–{p.value}</span>
          </div>
          <div style={{ background: "var(--color-background-secondary)", borderRadius: 4, height: 6, overflow: "hidden" }}>
            <div style={{ width: `${(p.value / max) * 100}%`, height: "100%", background: p.color, borderRadius: 4, transition: "width 0.5s ease" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function Accordion({ title, children, accent }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ border: `0.5px solid ${accent || "var(--color-border-tertiary)"}`, borderRadius: 10, marginBottom: 12, overflow: "hidden" }}>
      <button onClick={() => setOpen(!open)} style={{ width: "100%", textAlign: "left", background: open ? "var(--color-background-secondary)" : "var(--color-background-primary)", border: "none", padding: "12px 16px", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, fontWeight: 500, color: accent || "var(--color-text-primary)" }}>
        {title}
        <span style={{ fontSize: 16, transition: "transform 0.2s", display: "inline-block", transform: open ? "rotate(180deg)" : "none" }}>▾</span>
      </button>
      {open && <div style={{ padding: "12px 16px", borderTop: "0.5px solid var(--color-border-tertiary)" }}>{children}</div>}
    </div>
  );
}

function FlowDiagram() {
  const steps = ["Extracellular supply", "Intracellular conversion", "Golgi transport", "Enzyme reaction", "Final glycan quality"];
  const colors = ["#185FA5", "#534AB7", "#0F6E56", "#854F0B", "#3B6D11"];
  return (
    <div style={{ display: "flex", alignItems: "center", overflowX: "auto", padding: "8px 0", gap: 4 }}>
      {steps.map((s, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
          <div style={{ background: colors[i] + "18", border: `1px solid ${colors[i]}40`, borderRadius: 8, padding: "6px 10px", fontSize: 11, fontWeight: 500, color: colors[i], textAlign: "center", maxWidth: 82, lineHeight: 1.3 }}>{s}</div>
          {i < steps.length - 1 && <span style={{ color: "var(--color-text-tertiary)", fontSize: 14 }}>→</span>}
        </div>
      ))}
    </div>
  );
}

export default function GlycoPilot() {
  const [inputs, setInputs] = useState({ sialylation: 1.8, afucosylation: 6, galactosylation: 32, man5: 2.5, batchVar: 6 });
  const [target, setTarget] = useState("antiinflammatory");
  const [process, setProcess] = useState({ cultureDuration: "normal", osmolality: "medium", viability: "stable" });
  const [result, setResult] = useState(null);
  const [analyzed, setAnalyzed] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [andGateOpen, setAndGateOpen] = useState(false);
  const [limitsOpen, setLimitsOpen] = useState(false);

  const setPreset = useCallback((preset) => {
    setInputs(preset.values);
    setTarget(preset.target);
    setAnalyzed(false);
    setResult(null);
  }, []);

  const analyze = useCallback(() => {
    const score = calcGQI(inputs, target);
    const penalties = getPenalties(inputs, target);
    const diagnoses = getDiagnosis(inputs, target, process);
    const interventions = diagnoses.map(d => INTERVENTIONS[d.strategy]).filter(Boolean);
    setResult({ score, grade: GRADE(score), penalties, diagnoses, interventions });
    setAnalyzed(true);
    setTimeout(() => document.getElementById("glyresult")?.scrollIntoView({ behavior: "smooth" }), 100);
  }, [inputs, target, process]);

  const andGateRisk = inputs.man5 > 6 || (process.cultureDuration === "long" && process.osmolality === "high");
  const udpRisk = inputs.galactosylation < 30 || inputs.man5 > 8;

  return (
    <div style={{ fontFamily: "'IBM Plex Sans', 'Pretendard', system-ui, sans-serif", maxWidth: 520, margin: "0 auto", padding: "0 0 40px" }}>
      <h2 className="sr-only">GlycoPilot – GQI-based Ab N-glycosylation Decision Support Demo</h2>

      {/* ── Header ── */}
      <div style={{ background: "linear-gradient(135deg, #042C53 0%, #185FA5 60%, #0F6E56 100%)", padding: "28px 20px 20px", marginBottom: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
          <div style={{ width: 36, height: 36, borderRadius: 8, background: "rgba(255,255,255,0.15)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20 }}>⬡</div>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700, color: "#fff", letterSpacing: -0.5 }}>GlycoPilot</h1>
        </div>
        <p style={{ margin: "0 0 10px", fontSize: 13, color: "rgba(255,255,255,0.8)", fontWeight: 400 }}>GQI-based Ab N-glycosylation Decision Support Demo</p>
        <p style={{ margin: "0 0 12px", fontSize: 12, color: "rgba(255,255,255,0.7)", lineHeight: 1.5 }}>항체 glycan profile을 입력하면 GQI 점수, 예상 병목, 추천 intervention을 보여주는 발표용 데모입니다.</p>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {["Educational demo", "Rule-based mock-up", "Not clinically validated"].map(b => (
            <span key={b} style={{ background: "rgba(255,255,255,0.18)", color: "#fff", fontSize: 11, padding: "3px 10px", borderRadius: 20, border: "0.5px solid rgba(255,255,255,0.3)" }}>{b}</span>
          ))}
        </div>
      </div>

      <div style={{ padding: "0 16px" }}>

        {/* ── Why GlycoPilot? ── */}
        <div style={{ marginTop: 20, marginBottom: 16 }}>
          <p style={{ fontSize: 11, fontWeight: 600, color: "var(--color-text-secondary)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 10 }}>Why GlycoPilot?</p>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
            {[
              { icon: "🔗", title: "Fragmented strategies", desc: "Feeding and engineering strategies remain disconnected." },
              { icon: "⚡", title: "Bottleneck shift", desc: "Fixing one step creates a new bottleneck elsewhere." },
              { icon: "🗺", title: "Decision-support gap", desc: "No framework translates glycan data into process decisions." },
            ].map((c, i) => (
              <Card key={i} style={{ padding: "12px 14px", gridColumn: i === 2 ? "1/-1" : "auto" }}>
                <div style={{ fontSize: 18, marginBottom: 4 }}>{c.icon}</div>
                <p style={{ margin: "0 0 3px", fontSize: 12, fontWeight: 600, color: "var(--color-text-primary)" }}>{c.title}</p>
                <p style={{ margin: 0, fontSize: 11, color: "var(--color-text-secondary)", lineHeight: 1.5 }}>{c.desc}</p>
              </Card>
            ))}
          </div>
          <Card style={{ background: "var(--color-background-secondary)", padding: "10px 14px" }}>
            <p style={{ margin: "0 0 6px", fontSize: 11, fontWeight: 600, color: "var(--color-text-secondary)" }}>Glycosylation pathway</p>
            <FlowDiagram />
          </Card>
        </div>

        {/* ── Presets ── */}
        <p style={{ fontSize: 11, fontWeight: 600, color: "var(--color-text-secondary)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 10 }}>Quick presets — try a case</p>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 20 }}>
          {PRESETS.map(p => (
            <button key={p.id} onClick={() => setPreset(p)}
              style={{ background: "var(--color-background-primary)", border: `1.5px solid ${p.color}50`, borderRadius: 10, padding: "12px 12px", textAlign: "left", cursor: "pointer", transition: "all 0.15s" }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = p.color; e.currentTarget.style.background = p.color + "0A"; }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = p.color + "50"; e.currentTarget.style.background = "var(--color-background-primary)"; }}>
              <p style={{ margin: "0 0 2px", fontSize: 13, fontWeight: 600, color: p.color }}>{p.label}</p>
              <p style={{ margin: 0, fontSize: 11, color: "var(--color-text-tertiary)", lineHeight: 1.4 }}>{p.sublabel}</p>
            </button>
          ))}
        </div>

        {/* ── Inputs ── */}
        <Card>
          <p style={{ margin: "0 0 14px", fontSize: 13, fontWeight: 600, color: "var(--color-text-primary)" }}>Glycan profile input</p>
          <Slider label="Sialylation" hint="Terminal sialic acid level" id="sia" min={0} max={20} value={inputs.sialylation} onChange={v => { setInputs(p => ({ ...p, sialylation: v })); setAnalyzed(false); }} />
          <Slider label="Afucosylation" hint="Lower fucose can enhance FcγRIIIa binding (ADCC)" id="afu" min={0} max={30} value={inputs.afucosylation} onChange={v => { setInputs(p => ({ ...p, afucosylation: v })); setAnalyzed(false); }} />
          <Slider label="Galactosylation" hint="Related to mature complex-type glycan and CDC-related functions" id="gal" min={0} max={80} value={inputs.galactosylation} onChange={v => { setInputs(p => ({ ...p, galactosylation: v })); setAnalyzed(false); }} />
          <Slider label="Man5 / High mannose" hint="High Man5 may indicate Golgi maturation risk" id="man" min={0} max={20} value={inputs.man5} onChange={v => { setInputs(p => ({ ...p, man5: v })); setAnalyzed(false); }} />
          <Slider label="Batch variability" hint="Lot-to-lot consistency risk" id="bv" min={0} max={20} value={inputs.batchVar} onChange={v => { setInputs(p => ({ ...p, batchVar: v })); setAnalyzed(false); }} />

          <div style={{ marginTop: 10, marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 500, display: "block", marginBottom: 6, color: "var(--color-text-primary)" }}>Target function</label>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {TARGETS.map(t => (
                <label key={t.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, cursor: "pointer", color: target === t.id ? "#185FA5" : "var(--color-text-secondary)" }}>
                  <input type="radio" name="target" value={t.id} checked={target === t.id} onChange={() => { setTarget(t.id); setAnalyzed(false); }} style={{ accentColor: "#185FA5" }} />
                  {t.label}
                </label>
              ))}
            </div>
          </div>

          <Accordion title="Advanced process context (optional)">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              {[
                { label: "Culture duration", key: "cultureDuration", opts: [["short", "Short"], ["normal", "Normal"], ["long", "Long"]] },
                { label: "Osmolality risk", key: "osmolality", opts: [["low", "Low"], ["medium", "Medium"], ["high", "High"]] },
                { label: "Viability trend", key: "viability", opts: [["stable", "Stable"], ["decreasing", "Slightly ↓"], ["rapid", "Rapidly ↓"]] },
              ].map(field => (
                <div key={field.key} style={{ gridColumn: field.key === "viability" ? "1/-1" : "auto" }}>
                  <label style={{ fontSize: 11, fontWeight: 500, color: "var(--color-text-secondary)", display: "block", marginBottom: 4 }}>{field.label}</label>
                  <select value={process[field.key]} onChange={e => setProcess(p => ({ ...p, [field.key]: e.target.value }))}
                    style={{ width: "100%", fontSize: 13, padding: "6px 8px", borderRadius: 6, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)" }}>
                    {field.opts.map(([val, lbl]) => <option key={val} value={val}>{lbl}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </Accordion>
        </Card>

        {/* ── Analyze button ── */}
        <button onClick={analyze}
          style={{ width: "100%", padding: "15px", fontSize: 16, fontWeight: 700, color: "#fff", background: "linear-gradient(135deg, #185FA5, #0F6E56)", border: "none", borderRadius: 12, cursor: "pointer", marginBottom: 20, letterSpacing: 0.3 }}>
          ▶ Analyze glycan profile
        </button>

        {/* ── Results ── */}
        {analyzed && result && (
          <div id="glyresult">
            <p style={{ fontSize: 11, fontWeight: 600, color: "var(--color-text-secondary)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 10 }}>Analysis results</p>
            <p style={{ fontSize: 10, color: "var(--color-text-tertiary)", marginBottom: 14, lineHeight: 1.5 }}>
              ⚠ This GQI is a conceptual decision index, not a validated clinical efficacy formula.
            </p>

            {/* Card 1: GQI Score */}
            <Card style={{ background: result.grade.bg, border: `1px solid ${result.grade.color}40` }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div>
                  <p style={{ margin: "0 0 4px", fontSize: 12, color: result.grade.color, fontWeight: 600 }}>GQI Score</p>
                  <p style={{ margin: "0 0 6px", fontSize: 12, color: result.grade.color }}>Target: {TARGETS.find(t => t.id === target)?.label}</p>
                  <div style={{ fontSize: 12, color: result.grade.color }}>
                    {[["85–100", "Excellent"], ["70–84", "Good"], ["50–69", "Caution"], ["0–49", "High Risk"]].map(([r, l]) => (
                      <span key={r} style={{ marginRight: 10, opacity: result.grade.label === l ? 1 : 0.4 }}>{l}</span>
                    ))}
                  </div>
                </div>
                <GaugeArc score={result.score} />
              </div>
            </Card>

            {/* Card 2: Diagnoses */}
            {result.diagnoses.map((d, i) => (
              <Card key={i} style={{ borderLeft: `3px solid ${d.color}`, borderRadius: "0 12px 12px 0" }}>
                <p style={{ margin: "0 0 4px", fontSize: 13, fontWeight: 600, color: d.color }}>Diagnosis {i + 1}: {d.title}</p>
                <p style={{ margin: "0 0 8px", fontSize: 12, color: "var(--color-text-secondary)", lineHeight: 1.5 }}>{d.desc}</p>
                <p style={{ margin: "0 0 4px", fontSize: 11, fontWeight: 600, color: "var(--color-text-secondary)" }}>Suspected bottlenecks:</p>
                {d.bottlenecks.map((b, j) => (
                  <div key={j} style={{ display: "flex", gap: 6, alignItems: "flex-start", marginBottom: 3 }}>
                    <span style={{ color: d.color, fontSize: 11, marginTop: 1 }}>◦</span>
                    <span style={{ fontSize: 12, color: "var(--color-text-primary)", lineHeight: 1.5 }}>{b}</span>
                  </div>
                ))}
              </Card>
            ))}

            {/* Card 3: Penalty contributors */}
            {result.penalties.length > 0 && (
              <Card>
                <p style={{ margin: "0 0 10px", fontSize: 13, fontWeight: 600, color: "var(--color-text-primary)" }}>Penalty contributors</p>
                <PenaltyBar penalties={result.penalties} />
              </Card>
            )}

            {/* Card 4: Recommended interventions */}
            {result.interventions.map((intv, i) => (
              <Card key={i}>
                <p style={{ margin: "0 0 10px", fontSize: 13, fontWeight: 600, color: "#185FA5" }}>Recommended: {intv.label}</p>
                {intv.steps.map((step, j) => (
                  <div key={j} style={{ display: "flex", gap: 10, marginBottom: 10, alignItems: "flex-start" }}>
                    <div style={{ width: 28, height: 28, borderRadius: 7, background: step.track === "in-process" ? "#E6F1FB" : "#EEEDFE", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, flexShrink: 0 }}>{step.icon}</div>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 2 }}>
                        <span style={{ fontSize: 12, fontWeight: 600, color: "var(--color-text-primary)" }}>{step.name}</span>
                        <Badge text={step.track === "in-process" ? "In-process" : "Next-gen engineering"} bg={step.track === "in-process" ? "#E6F1FB" : "#EEEDFE"} color={step.track === "in-process" ? "#185FA5" : "#534AB7"} />
                      </div>
                      <p style={{ margin: "0 0 2px", fontSize: 12, color: "var(--color-text-primary)", lineHeight: 1.5 }}>{step.detail}</p>
                      <p style={{ margin: 0, fontSize: 11, color: "var(--color-text-tertiary)", lineHeight: 1.4 }}>Why? {step.why}</p>
                    </div>
                  </div>
                ))}
              </Card>
            ))}

            {/* Card 5: Two-track action plan */}
            <Card>
              <p style={{ margin: "0 0 10px", fontSize: 13, fontWeight: 600, color: "var(--color-text-primary)" }}>Two-track action plan</p>
              <p style={{ margin: "0 0 10px", fontSize: 11, color: "var(--color-text-tertiary)" }}>배양 중 유전자 조작을 하는 것이 아닙니다. 공정 제어와 차세대 세포주 설계를 분리합니다.</p>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <div style={{ background: "#E6F1FB", borderRadius: 10, padding: "12px" }}>
                  <p style={{ margin: "0 0 6px", fontSize: 12, fontWeight: 600, color: "#185FA5" }}>Track 1 · In-process</p>
                  <p style={{ margin: "0 0 6px", fontSize: 11, color: "#185FA5", opacity: 0.8 }}>배양 중 즉시 가능한 조치</p>
                  {["Feeding adjustment", "Osmolality control", "Temperature shift", "Harvest timing", "GQI trend monitoring"].map(s => (
                    <div key={s} style={{ fontSize: 11, color: "#0C447C", marginBottom: 2 }}>◦ {s}</div>
                  ))}
                </div>
                <div style={{ background: "#EEEDFE", borderRadius: 10, padding: "12px" }}>
                  <p style={{ margin: "0 0 6px", fontSize: 12, fontWeight: 600, color: "#534AB7" }}>Track 2 · Next-gen engineering</p>
                  <p style={{ margin: "0 0 6px", fontSize: 11, color: "#534AB7", opacity: 0.8 }}>차세대 세포주/공정 설계 반영</p>
                  {["SLC35A1 overexpression", "ST6GAL1 localization", "FUT8 modulation", "MGAT/mannosidase module", "Process design feedback"].map(s => (
                    <div key={s} style={{ fontSize: 11, color: "#3C3489", marginBottom: 2 }}>◦ {s}</div>
                  ))}
                </div>
              </div>
            </Card>

            {/* What does this mean? */}
            <Card style={{ background: "var(--color-background-secondary)" }}>
              <p style={{ margin: "0 0 6px", fontSize: 13, fontWeight: 600, color: "var(--color-text-primary)" }}>What does this mean?</p>
              <p style={{ margin: "0 0 6px", fontSize: 12, color: "var(--color-text-secondary)", lineHeight: 1.6 }}>
                GlycoPilot does not predict clinical efficacy. It shows which glycan feature may be limiting the current process quality.
              </p>
              <p style={{ margin: 0, fontSize: 12, color: "var(--color-text-tertiary)", lineHeight: 1.6 }}>
                GlycoPilot은 항체가 임상적으로 효과가 있는지 예측하는 도구가 아니라, 현재 glycan profile에서 어떤 품질 리스크가 있는지 보여주는 발표용 도구입니다.
                {inputs.sialylation < 3 && " 이 경우는 전체 Golgi maturation 실패라기보다 terminal sialylation module의 병목으로 해석할 수 있습니다."}
                {inputs.man5 > 6 && " 이 경우는 일부 terminal glycan이 좋아 보여도, Man5와 variability가 높아 품질 리스크가 남아 있는 상황입니다."}
              </p>
            </Card>
          </div>
        )}

        {/* ── AND Gate Extension ── */}
        <div style={{ marginTop: 8 }}>
          <button onClick={() => setAndGateOpen(!andGateOpen)}
            style={{ width: "100%", textAlign: "left", background: andGateOpen ? "#EEEDFE" : "var(--color-background-primary)", border: "1.5px solid #534AB750", borderRadius: 10, padding: "12px 16px", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, fontWeight: 500, color: "#534AB7", marginBottom: 0 }}>
            <span>Creative extension: AND gate-based Man5 prevention model</span>
            <span style={{ fontSize: 16, transition: "transform 0.2s", display: "inline-block", transform: andGateOpen ? "rotate(180deg)" : "none" }}>▾</span>
          </button>
          {andGateOpen && (
            <Card style={{ borderRadius: "0 0 10px 10px", borderTop: "none", borderColor: "#534AB750" }}>
              <Badge text="Conceptual design — not validated in CHO mAb production" bg="#EEEDFE" color="#534AB7" />
              <p style={{ margin: "10px 0 8px", fontSize: 12, color: "var(--color-text-secondary)", lineHeight: 1.6 }}>
                이 섹션은 실제 검증된 CHO mAb 공정이 아니라, 우리 팀이 제안하는 창의적 확장 conceptual design입니다.
              </p>
              <p style={{ margin: "0 0 8px", fontSize: 13, fontWeight: 600, color: "#534AB7" }}>AND gate logic</p>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
                <div style={{ background: andGateRisk ? "#EEEDFE" : "var(--color-background-secondary)", borderRadius: 8, padding: "10px", border: `1px solid ${andGateRisk ? "#534AB7" : "var(--color-border-tertiary)"}` }}>
                  <p style={{ margin: "0 0 4px", fontSize: 12, fontWeight: 600, color: "#534AB7" }}>Input 1: Man5 risk</p>
                  <p style={{ margin: 0, fontSize: 11, color: "var(--color-text-secondary)" }}>High osmolality / long culture / decreasing viability</p>
                  <p style={{ margin: "4px 0 0", fontSize: 12, fontWeight: 600, color: andGateRisk ? "#534AB7" : "var(--color-text-tertiary)" }}>{andGateRisk ? "⚠ HIGH" : "✓ LOW"}</p>
                </div>
                <div style={{ background: udpRisk ? "#EEEDFE" : "var(--color-background-secondary)", borderRadius: 8, padding: "10px", border: `1px solid ${udpRisk ? "#534AB7" : "var(--color-border-tertiary)"}` }}>
                  <p style={{ margin: "0 0 4px", fontSize: 12, fontWeight: 600, color: "#534AB7" }}>Input 2: UDP-GlcNAc risk</p>
                  <p style={{ margin: 0, fontSize: 11, color: "var(--color-text-secondary)" }}>Low nucleotide sugar / imbalance signal</p>
                  <p style={{ margin: "4px 0 0", fontSize: 12, fontWeight: 600, color: udpRisk ? "#534AB7" : "var(--color-text-tertiary)" }}>{udpRisk ? "⚠ HIGH" : "✓ LOW"}</p>
                </div>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", fontSize: 12, borderCollapse: "collapse", tableLayout: "fixed" }}>
                  <thead>
                    <tr style={{ background: "#EEEDFE" }}>
                      {["Man5 risk", "UDP-GlcNAc risk", "Intervention"].map(h => (
                        <th key={h} style={{ padding: "6px 8px", textAlign: "left", color: "#534AB7", fontWeight: 600, borderBottom: "1px solid #534AB730" }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[["Low", "Low", "OFF ✓"], ["High", "Low", "Monitor"], ["Low", "High", "Monitor"], ["High", "High", "ON ⚡"]].map(([a, b, c], i) => {
                      const isActive = andGateRisk === (a === "High") && udpRisk === (b === "High");
                      return (
                        <tr key={i} style={{ background: isActive ? "#EEEDFE" : "transparent" }}>
                          <td style={{ padding: "5px 8px", color: "var(--color-text-primary)", borderBottom: "0.5px solid var(--color-border-tertiary)", fontWeight: isActive ? 600 : 400 }}>{a}</td>
                          <td style={{ padding: "5px 8px", color: "var(--color-text-primary)", borderBottom: "0.5px solid var(--color-border-tertiary)", fontWeight: isActive ? 600 : 400 }}>{b}</td>
                          <td style={{ padding: "5px 8px", color: c.includes("ON") ? "#534AB7" : "var(--color-text-secondary)", borderBottom: "0.5px solid var(--color-border-tertiary)", fontWeight: isActive ? 600 : 400 }}>{c}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {andGateRisk && udpRisk && (
                <div style={{ background: "#EEEDFE", borderRadius: 8, padding: "10px 12px", marginTop: 10 }}>
                  <p style={{ margin: "0 0 4px", fontSize: 12, fontWeight: 600, color: "#534AB7" }}>AND gate triggered → Intervention ON</p>
                  <p style={{ margin: 0, fontSize: 11, color: "#3C3489", lineHeight: 1.5 }}>
                    • UDP-GlcNAc supply support<br />
                    • MGAT1 / α-mannosidase II / MGAT2 maturation module support<br />
                    • Harvest timing or feed adjustment
                  </p>
                </div>
              )}
              <p style={{ margin: "10px 0 0", fontSize: 11, color: "var(--color-text-tertiary)", lineHeight: 1.5, fontStyle: "italic" }}>
                Note: UGAcS is a monitoring biosensor, not a direct gene-expression switch. A separate signal-transduction module would be required for a real feedback circuit.
              </p>
            </Card>
          )}
        </div>

        {/* ── Limitations ── */}
        <div style={{ marginTop: 12 }}>
          <button onClick={() => setLimitsOpen(!limitsOpen)}
            style={{ width: "100%", textAlign: "left", background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: 10, padding: "12px 16px", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, fontWeight: 500, color: "var(--color-text-secondary)" }}>
            Scientific boundary & limitations
            <span style={{ display: "inline-block", transform: limitsOpen ? "rotate(180deg)" : "none" }}>▾</span>
          </button>
          {limitsOpen && (
            <Card style={{ borderRadius: "0 0 10px 10px", borderTop: "none" }}>
              {[
                "This demo does not predict clinical efficacy.",
                "GQI is a conceptual decision index inspired by QI, glycosylation fingerprint, CQA/QbD logic.",
                "The weights are illustrative and not validated.",
                "Recommendations are rule-based and literature-inspired.",
                "Experimental validation and molecule-specific CQA assessment are required.",
                "In-process engineering is not assumed; engineering recommendations are next-generation development feedback.",
              ].map((l, i) => (
                <div key={i} style={{ display: "flex", gap: 8, marginBottom: 6 }}>
                  <span style={{ color: "#854F0B", fontSize: 12 }}>⚠</span>
                  <span style={{ fontSize: 12, color: "var(--color-text-secondary)", lineHeight: 1.5 }}>{l}</span>
                </div>
              ))}
              <p style={{ margin: "10px 0 0", fontSize: 11, color: "var(--color-text-tertiary)", lineHeight: 1.6, borderTop: "0.5px solid var(--color-border-tertiary)", paddingTop: 8 }}>
                본 데모는 임상 효능을 예측하지 않으며, 발표용 rule-based mock-up입니다. GQI 가중치와 intervention 추천은 문헌 기반 개념을 단순화한 예시이며, 실제 공정 적용에는 항체별 검증이 필요합니다.
              </p>
            </Card>
          )}
        </div>

        {/* ── Footer ── */}
        <div style={{ textAlign: "center", marginTop: 24, padding: "16px", background: "var(--color-background-secondary)", borderRadius: 12 }}>
          <p style={{ margin: "0 0 4px", fontSize: 13, fontWeight: 600, color: "var(--color-text-primary)" }}>QR 코드를 스캔해서 GlycoPilot demo를 직접 시연해보세요</p>
          <p style={{ margin: "0 0 8px", fontSize: 12, color: "var(--color-text-secondary)" }}>Scan the QR code and test GlycoPilot with your own glycan profile.</p>
          <p style={{ margin: 0, fontSize: 11, color: "var(--color-text-tertiary)" }}>No user data is stored. This is a static educational demo.</p>
        </div>

      </div>
    </div>
  );
}
