import { useChartTheme } from "../../utils/chartTheme";

export function BlackBoxAnimation() {
  const ct = useChartTheme();
  const ink = ct.isPaper ? "#1e1d1a" : "#0b101b";
  const boxFill = ct.isPaper ? "#262522" : "#05070d";
  const boxStroke = ct.isPaper ? "#1e1d1a" : "#475569";

  return (
    <div className="lab-graph-canvas overflow-hidden rounded-lg border border-lab-border px-3 py-3">
      <svg viewBox="0 0 380 120" className="h-28 w-full" role="img" aria-label="Black-box workflow animation">
        {/* Input track */}
        <path id="bb-in" d="M22 60 L126 60" fill="none" stroke={ct.tree.edgeDefault} strokeWidth="1.6" strokeDasharray="4 3" />
        {/* Output track */}
        <path id="bb-out" d="M254 60 L330 60" fill="none" stroke={ct.tree.edgeDefault} strokeWidth="1.6" strokeDasharray="4 3" />

        {/* Raw data input token */}
        <rect x="10" y="45" width="54" height="30" rx="5" fill={ct.tree.splitFill} stroke={ct.tree.splitStroke} strokeWidth="1.4" />
        <text x="37" y="63" textAnchor="middle" fill={ct.tree.textPrimary} fontSize="9" fontFamily="JetBrains Mono, monospace">
          X, y
        </text>

        {/* Moving data dot entering black box */}
        <circle r="4.5" fill={ct.primary}>
          <animateMotion dur="2.2s" repeatCount="indefinite" path="M64 60 L128 60" />
        </circle>

        {/* Opaque Black Box */}
        {ct.isPaper && <rect x="131" y="25" width="124" height="74" rx="8" fill={ink} />}
        <rect x="128" y="22" width="124" height="74" rx="8" fill={boxFill} stroke={boxStroke} strokeWidth="2" />
        <text x="190" y="53" textAnchor="middle" fill="#edf2f7" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          model.fit()
        </text>
        <text x="190" y="70" textAnchor="middle" fill="#94a3b8" fontSize="8.5" fontFamily="JetBrains Mono, monospace" className="nb-pulse-opaque">
          opaque internals...
        </text>
        <rect x="150" y="79" width="80" height="4" rx="2" fill="#334155" />
        <rect x="150" y="79" width="38" height="4" rx="2" fill={ct.rose} className="nb-pulse-opaque" />

        {/* Moving dot exiting black box */}
        <circle r="4.5" fill={ct.rose}>
          <animateMotion dur="2.2s" begin="1.1s" repeatCount="indefinite" path="M252 60 L306 60" />
        </circle>

        {/* Single static opaque metric */}
        <rect x="304" y="42" width="66" height="36" rx="6" fill={ct.tree.splitFill} stroke={ct.rose} strokeWidth="1.6" />
        <text x="337" y="58" textAnchor="middle" fill={ct.tree.textPrimary} fontSize="10" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          84.2%
        </text>
        <text x="337" y="70" textAnchor="middle" fill={ct.rose} fontSize="8" fontFamily="JetBrains Mono, monospace">
          why? ?
        </text>
      </svg>
    </div>
  );
}

export function GlassBoxAnimation() {
  const ct = useChartTheme();
  const tc = ct.tree;

  return (
    <div className="lab-graph-canvas overflow-hidden rounded-lg border border-lab-border px-3 py-3">
      <svg viewBox="0 0 380 120" className="h-28 w-full" role="img" aria-label="Glass-box workflow animation">
        {/* Transparent flow paths */}
        <path d="M56 60 L96 60" fill="none" stroke={tc.edgeActive} strokeWidth="1.8" />
        <path d="M150 60 L190 42" fill="none" stroke={tc.edgeActive} strokeWidth="1.8" />
        <path d="M150 60 L190 82" fill="none" stroke={tc.edgeDefault} strokeWidth="1.3" />
        <path d="M262 42 L302 42" fill="none" stroke={tc.leafStroke} strokeWidth="2" />

        {/* Travelling glass-box signal dot */}
        <circle r="4" fill={ct.amber}>
          <animateMotion dur="2.6s" repeatCount="indefinite" path="M56 60 L122 60 L190 42 L302 42" />
        </circle>

        {/* Stage 1: Clean & Split */}
        <rect x="8" y="42" width="52" height="36" rx="6" fill={tc.splitFill} stroke={tc.splitStroke} strokeWidth="1.5" />
        <text x="34" y="57" textAnchor="middle" fill={tc.textPrimary} fontSize="8.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">
          Clean
        </text>
        <text x="34" y="69" textAnchor="middle" fill={ct.emerald} fontSize="7.5" fontFamily="JetBrains Mono, monospace">
          0 nulls
        </text>

        {/* Stage 2: Root Split */}
        <rect x="92" y="40" width="62" height="40" rx="6" fill={tc.activeSplitFill} stroke={tc.activeStroke} strokeWidth="1.7" />
        <text x="123" y="57" textAnchor="middle" fill={tc.textPrimary} fontSize="8" fontWeight="600" fontFamily="JetBrains Mono, monospace">
          area≤150
        </text>
        <text x="123" y="70" textAnchor="middle" fill={ct.amber} fontSize="7.5" fontFamily="JetBrains Mono, monospace">
          n=460
        </text>

        {/* Stage 3: Branch Split (Active) */}
        <rect x="188" y="24" width="76" height="36" rx="6" fill={tc.activeSplitFill} stroke={tc.activeStroke} strokeWidth="1.7" />
        <text x="226" y="40" textAnchor="middle" fill={tc.textPrimary} fontSize="8" fontWeight="600" fontFamily="JetBrains Mono, monospace">
          dist≤10km
        </text>
        <text x="226" y="52" textAnchor="middle" fill={ct.primary} fontSize="7.5" fontFamily="JetBrains Mono, monospace">
          True →
        </text>

        {/* Stage 3b: Alternate Branch (Dimmed) */}
        <rect x="188" y="68" width="76" height="28" rx="5" fill={tc.splitFill} stroke={tc.edgeDefault} strokeWidth="1.1" opacity="0.55" />
        <text x="226" y="85" textAnchor="middle" fill={tc.textMuted} fontSize="8" fontFamily="JetBrains Mono, monospace">
          other branch
        </text>

        {/* Stage 4: Sage Leaf Output */}
        {ct.isPaper && <rect x="304.5" y="26.5" width="66" height="36" rx="6" fill="#1e1d1a" />}
        <rect x="302" y="24" width="66" height="36" rx="6" fill={tc.activeLeafFill} stroke={tc.leafStroke} strokeWidth="2" />
        <text x="335" y="40" textAnchor="middle" fill={tc.textLeaf} fontSize="10" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          $685k
        </text>
        <text x="335" y="52" textAnchor="middle" fill={tc.textLeaf} fontSize="7.5" fontFamily="JetBrains Mono, monospace">
          Leaf #7
        </text>
      </svg>
    </div>
  );
}

export function WorkflowStageAnimation({ stepIndex }: { stepIndex: number }) {
  const ct = useChartTheme();
  const tc = ct.tree;

  return (
    <div
      key={stepIndex}
      className="nb-stage-enter lab-graph-canvas overflow-hidden rounded-lg border border-lab-borderStrong px-4 py-3"
    >
      {/* 01 DATA UNDERSTANDING */}
      {stepIndex === 0 && (
        <svg viewBox="0 0 360 120" className="h-28 w-full" role="img" aria-label="Data understanding scan animation">
          {/* Mini Data Grid */}
          <rect x="18" y="14" width="195" height="92" rx="6" fill={tc.splitFill} stroke={tc.splitStroke} strokeWidth="1.4" />
          <rect x="18" y="14" width="195" height="20" rx="6" fill={ct.isPaper ? "#eee9dd" : "#161f31"} />
          <text x="30" y="27" fill={tc.textPrimary} fontSize="8" fontWeight="600" fontFamily="JetBrains Mono, monospace">
            area   beds   location   price
          </text>
          {[46, 64, 82, 98].map((y, idx) => (
            <g key={y}>
              <line x1="24" y1={y - 8} x2="206" y2={y - 8} stroke={ct.gridStroke} strokeWidth="1" />
              <text x="30" y={y} fill={tc.textMuted} fontSize="8" fontFamily="JetBrains Mono, monospace">
                {idx === 1 ? "NULL   3      Sub-urb    $412k" : idx === 2 ? "142    3      Midtown    $480k" : "128    3      Downtown   $445k"}
              </text>
            </g>
          ))}
          {/* Highlighted NULL & DUP badges */}
          <rect x="27" y="55" width="28" height="12" rx="3" fill={ct.amber} fillOpacity="0.25" stroke={ct.amber} strokeWidth="1" />
          <rect x="108" y="55" width="42" height="12" rx="3" fill={ct.rose} fillOpacity="0.22" stroke={ct.rose} strokeWidth="1" />
          {/* Animated scanner bar */}
          <rect x="20" y="36" width="191" height="14" rx="2" fill={ct.primary} fillOpacity="0.14" className="nb-scan-line" />

          {/* Mini Sparklines on right */}
          <rect x="228" y="14" width="116" height="92" rx="6" fill={tc.splitFill} stroke={tc.splitStroke} strokeWidth="1.4" />
          <text x="238" y="28" fill={tc.textPrimary} fontSize="8" fontWeight="600" fontFamily="JetBrains Mono, monospace">
            Profile scan
          </text>
          {[22, 42, 54, 38, 28, 16].map((h, i) => (
            <rect
              key={i}
              x={238 + i * 15}
              y={94 - h}
              width="11"
              height={h}
              rx="2"
              fill={ct.primary}
              className="nb-bar-rise"
              style={{ animationDelay: `${i * 55}ms` }}
            />
          ))}
        </svg>
      )}

      {/* 02 DATA CLEANING */}
      {stepIndex === 1 && (
        <svg viewBox="0 0 360 120" className="h-28 w-full" role="img" aria-label="Data cleaning standardization and outlier capping animation">
          {/* Top: Label merging */}
          <text x="20" y="20" fill={tc.textMuted} fontSize="8.5" fontFamily="JetBrains Mono, monospace">
            Standardise inconsistent labels
          </text>
          <g className="nb-merge-left">
            <rect x="20" y="28" width="66" height="22" rx="5" fill={ct.rose} fillOpacity="0.16" stroke={ct.rose} strokeWidth="1.3" />
            <text x="53" y="42" textAnchor="middle" fill={ct.rose} fontSize="8.5" fontFamily="JetBrains Mono, monospace">
              SUB-URB
            </text>
          </g>
          <g className="nb-merge-right">
            <rect x="180" y="28" width="66" height="22" rx="5" fill={ct.amber} fillOpacity="0.18" stroke={ct.amber} strokeWidth="1.3" />
            <text x="213" y="42" textAnchor="middle" fill={ct.amber} fontSize="8.5" fontFamily="JetBrains Mono, monospace">
              suburb
            </text>
          </g>
          <rect x="98" y="26" width="70" height="26" rx="6" fill={tc.activeLeafFill} stroke={tc.leafStroke} strokeWidth="1.8" />
          <text x="133" y="42" textAnchor="middle" fill={tc.textLeaf} fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
            Suburb
          </text>

          {/* Bottom: Outlier pulled back to IQR fence */}
          <text x="20" y="76" fill={tc.textMuted} fontSize="8.5" fontFamily="JetBrains Mono, monospace">
            Cap extreme outliers to 1.5×IQR fence
          </text>
          <line x1="24" y1="96" x2="328" y2="96" stroke={tc.edgeDefault} strokeWidth="1.4" />
          <rect x="82" y="86" width="110" height="20" rx="4" fill={ct.primary} fillOpacity="0.18" stroke={ct.primary} strokeWidth="1.5" />
          <line x1="242" y1="80" x2="242" y2="112" stroke={ct.emerald} strokeWidth="2" strokeDasharray="3 2" />
          <text x="242" y="76" textAnchor="middle" fill={ct.emerald} fontSize="8" fontFamily="JetBrains Mono, monospace">
            IQR fence
          </text>
          <circle cx="296" cy="96" r="6" fill={ct.rose} stroke={tc.splitStroke} strokeWidth="1.4" className="nb-outlier-pull" />
        </svg>
      )}

      {/* 03 EXPLORATORY DATA ANALYSIS */}
      {stepIndex === 2 && (
        <svg viewBox="0 0 360 120" className="h-28 w-full" role="img" aria-label="EDA scatter and trend line animation">
          {/* Axes */}
          <line x1="36" y1="100" x2="220" y2="100" stroke={tc.splitStroke} strokeWidth="1.5" />
          <line x1="36" y1="18" x2="36" y2="100" stroke={tc.splitStroke} strokeWidth="1.5" />
          {/* Scatter points */}
          {[
            [52, 88], [68, 78], [84, 82], [98, 66], [116, 62],
            [132, 54], [148, 48], [168, 38], [186, 32], [202, 24],
          ].map(([cx, cy], idx) => (
            <circle
              key={idx}
              cx={cx}
              cy={cy}
              r="3.8"
              fill={ct.primary}
              className="nb-stage-enter"
              style={{ animationDelay: `${idx * 35}ms` }}
            />
          ))}
          {/* Animated regression trendline */}
          <line
            x1="46"
            y1="92"
            x2="208"
            y2="22"
            stroke={ct.amber}
            strokeWidth="2.2"
            className="nb-draw-line"
          />

          {/* Right correlation readout card */}
          <rect x="238" y="20" width="108" height="78" rx="6" fill={tc.splitFill} stroke={tc.splitStroke} strokeWidth="1.5" />
          <text x="292" y="42" textAnchor="middle" fill={tc.textMuted} fontSize="8.5" fontFamily="JetBrains Mono, monospace">
            Pearson r
          </text>
          <text x="292" y="64" textAnchor="middle" fill={ct.emerald} fontSize="16" fontWeight="700" fontFamily="JetBrains Mono, monospace">
            +0.86
          </text>
          <text x="292" y="82" textAnchor="middle" fill={tc.textMuted} fontSize="8" fontFamily="JetBrains Mono, monospace">
            area ↔ price
          </text>
        </svg>
      )}

      {/* 04 SPLITTING & PREPROCESSING */}
      {stepIndex === 3 && (
        <svg viewBox="0 0 360 120" className="h-28 w-full" role="img" aria-label="Leakage-safe train test split animation">
          {/* Train Partition (80%) */}
          <g className="nb-split-left">
            <rect x="16" y="22" width="174" height="76" rx="7" fill={ct.primary} fillOpacity="0.14" stroke={ct.primary} strokeWidth="1.8" />
            <text x="28" y="40" fill={ct.primary} fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
              TRAIN SET (80%)
            </text>
            <rect x="28" y="50" width="148" height="20" rx="4" fill={tc.splitFill} stroke={ct.primary} strokeWidth="1.2" />
            <text x="102" y="63" textAnchor="middle" fill={tc.textPrimary} fontSize="8" fontFamily="JetBrains Mono, monospace">
              .fit_transform(X_train)
            </text>
            <text x="28" y="86" fill={tc.textMuted} fontSize="7.5" fontFamily="JetBrains Mono, monospace">
              Learns median, OHE &amp; scaler
            </text>
          </g>

          {/* Leakage Shield */}
          <line x1="208" y1="14" x2="208" y2="106" stroke={ct.amber} strokeWidth="2.2" strokeDasharray="4 3" />
          <rect x="193" y="48" width="30" height="22" rx="4" fill={tc.activeSplitFill} stroke={tc.activeStroke} strokeWidth="1.5" />
          <text x="208" y="62" textAnchor="middle" fill={tc.activeStroke} fontSize="7.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
            LOCK
          </text>

          {/* Test Partition (20%) */}
          <g className="nb-split-right">
            <rect x="228" y="22" width="118" height="76" rx="7" fill={ct.secondary} fillOpacity="0.14" stroke={ct.secondary} strokeWidth="1.8" />
            <text x="240" y="40" fill={ct.secondary} fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
              TEST (20%)
            </text>
            <rect x="240" y="50" width="94" height="20" rx="4" fill={tc.splitFill} stroke={ct.secondary} strokeWidth="1.2" />
            <text x="287" y="63" textAnchor="middle" fill={tc.textPrimary} fontSize="8" fontFamily="JetBrains Mono, monospace">
              .transform()
            </text>
            <text x="240" y="86" fill={tc.textMuted} fontSize="7.5" fontFamily="JetBrains Mono, monospace">
              Zero leakage
            </text>
          </g>
        </svg>
      )}

      {/* 05 FEATURE ENGINEERING */}
      {stepIndex === 4 && (
        <svg viewBox="0 0 360 120" className="h-28 w-full" role="img" aria-label="Feature engineering derived ratio animation">
          <g className="nb-split-left">
            <rect x="16" y="22" width="88" height="28" rx="5" fill={tc.splitFill} stroke={tc.splitStroke} strokeWidth="1.4" />
            <text x="60" y="39" textAnchor="middle" fill={tc.textPrimary} fontSize="9" fontFamily="JetBrains Mono, monospace">
              area_sqm
            </text>
            <rect x="16" y="68" width="88" height="28" rx="5" fill={tc.splitFill} stroke={tc.splitStroke} strokeWidth="1.4" />
            <text x="60" y="85" textAnchor="middle" fill={tc.textPrimary} fontSize="9" fontFamily="JetBrains Mono, monospace">
              bedrooms
            </text>
          </g>

          <path d="M104 36 L146 58 M104 82 L146 62" fill="none" stroke={ct.primary} strokeWidth="1.8" className="nb-draw-line" />
          <circle cx="152" cy="60" r="14" fill={tc.activeSplitFill} stroke={tc.activeStroke} strokeWidth="1.8" />
          <text x="152" y="64" textAnchor="middle" fill={tc.activeStroke} fontSize="13" fontWeight="700" fontFamily="JetBrains Mono, monospace">
            ÷
          </text>
          <path d="M166 60 L204 60" fill="none" stroke={tc.leafStroke} strokeWidth="2" className="nb-draw-line" />

          <g className="nb-split-right">
            {ct.isPaper && <rect x="208.5" y="40.5" width="136" height="44" rx="7" fill="#1e1d1a" />}
            <rect x="206" y="38" width="136" height="44" rx="7" fill={tc.activeLeafFill} stroke={tc.leafStroke} strokeWidth="2" />
            <text x="274" y="57" textAnchor="middle" fill={tc.textLeaf} fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
              area_per_bedroom
            </text>
            <text x="274" y="72" textAnchor="middle" fill={tc.textLeaf} fontSize="7.5" fontFamily="JetBrains Mono, monospace">
              0-division guarded → X
            </text>
          </g>
        </svg>
      )}

      {/* 06 MODEL TRAINING */}
      {stepIndex === 5 && (
        <svg viewBox="0 0 360 120" className="h-28 w-full" role="img" aria-label="Decision tree growing top-down animation">
          <path d="M180 34 L106 62 M180 34 L254 62" fill="none" stroke={ct.primary} strokeWidth="1.8" className="nb-draw-line" />
          <path d="M106 84 L64 98 M106 84 L148 98 M254 84 L212 98 M254 84 L296 98" fill="none" stroke={tc.edgeDefault} strokeWidth="1.4" className="nb-draw-line" />

          <rect x="128" y="10" width="104" height="24" rx="5" fill={tc.activeSplitFill} stroke={tc.activeStroke} strokeWidth="1.8" />
          <text x="180" y="25" textAnchor="middle" fill={tc.textPrimary} fontSize="8.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">
            Root: area ≤ 148
          </text>

          <g className="nb-stage-enter" style={{ animationDelay: "140ms" }}>
            <rect x="64" y="58" width="84" height="24" rx="5" fill={tc.splitFill} stroke={ct.primary} strokeWidth="1.5" />
            <text x="106" y="73" textAnchor="middle" fill={tc.textPrimary} fontSize="8" fontFamily="JetBrains Mono, monospace">
              age ≤ 18
            </text>
            <rect x="212" y="58" width="84" height="24" rx="5" fill={tc.splitFill} stroke={ct.primary} strokeWidth="1.5" />
            <text x="254" y="73" textAnchor="middle" fill={tc.textPrimary} fontSize="8" fontFamily="JetBrains Mono, monospace">
              dist ≤ 9.2
            </text>
          </g>

          <g className="nb-stage-enter" style={{ animationDelay: "280ms" }}>
            {[64, 148, 212, 296].map((x, idx) => (
              <g key={x}>
                <rect x={x - 24} y="94" width="48" height="18" rx="4" fill={tc.activeLeafFill} stroke={tc.leafStroke} strokeWidth="1.4" />
                <text x={x} y="106" textAnchor="middle" fill={tc.textLeaf} fontSize="8" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                  {["$290k", "$380k", "$520k", "$675k"][idx]}
                </text>
              </g>
            ))}
          </g>
        </svg>
      )}

      {/* 07 EVALUATION & COMPARISON */}
      {stepIndex === 6 && (
        <svg viewBox="0 0 360 120" className="h-28 w-full" role="img" aria-label="Confusion matrix and model benchmark animation">
          {/* Mini 2x2 Confusion Matrix */}
          <text x="22" y="18" fill={tc.textMuted} fontSize="8" fontFamily="JetBrains Mono, monospace">
            Confusion Matrix
          </text>
          <rect x="22" y="24" width="54" height="40" rx="5" fill={tc.activeLeafFill} stroke={tc.leafStroke} strokeWidth="1.6" />
          <text x="49" y="48" textAnchor="middle" fill={tc.textLeaf} fontSize="11" fontWeight="700" fontFamily="JetBrains Mono, monospace">
            92
          </text>
          <rect x="80" y="24" width="54" height="40" rx="5" fill={ct.rose} fillOpacity="0.18" stroke={ct.rose} strokeWidth="1.3" />
          <text x="107" y="48" textAnchor="middle" fill={ct.rose} fontSize="11" fontWeight="700" fontFamily="JetBrains Mono, monospace">
            8
          </text>
          <rect x="22" y="68" width="54" height="40" rx="5" fill={ct.rose} fillOpacity="0.18" stroke={ct.rose} strokeWidth="1.3" />
          <text x="49" y="92" textAnchor="middle" fill={ct.rose} fontSize="11" fontWeight="700" fontFamily="JetBrains Mono, monospace">
            11
          </text>
          <rect x="80" y="68" width="54" height="40" rx="5" fill={tc.activeLeafFill} stroke={tc.leafStroke} strokeWidth="1.6" />
          <text x="107" y="92" textAnchor="middle" fill={tc.textLeaf} fontSize="11" fontWeight="700" fontFamily="JetBrains Mono, monospace">
            79
          </text>

          {/* Right: Side-by-side Model Benchmark Bars */}
          <text x="166" y="18" fill={tc.textMuted} fontSize="8" fontFamily="JetBrains Mono, monospace">
            Cross-Algorithm Test Score
          </text>
          {[
            { name: "Tree", w: 120, val: "0.81", fill: ct.primary, y: 30 },
            { name: "Ridge", w: 136, val: "0.86", fill: ct.secondary, y: 58 },
            { name: "Forest", w: 152, val: "0.91", fill: ct.emerald, y: 86 },
          ].map((b, i) => (
            <g key={b.name}>
              <text x="166" y={b.y + 13} fill={tc.textPrimary} fontSize="8.5" fontFamily="JetBrains Mono, monospace">
                {b.name}
              </text>
              <rect
                x="208"
                y={b.y + 2}
                width={b.w - 30}
                height="16"
                rx="4"
                fill={b.fill}
                className="nb-stage-enter"
                style={{ animationDelay: `${i * 100}ms` }}
              />
              <text x={214 + b.w - 30} y={b.y + 13} fill={tc.textPrimary} fontSize="8.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                {b.val}
              </text>
            </g>
          ))}
        </svg>
      )}

      {/* 08 LIVE INFERENCE */}
      {stepIndex === 7 && (
        <svg viewBox="0 0 360 120" className="h-28 w-full" role="img" aria-label="Live slider inference stream animation">
          {/* Mini Slider Panel */}
          <rect x="14" y="20" width="128" height="80" rx="7" fill={tc.splitFill} stroke={tc.splitStroke} strokeWidth="1.5" />
          <text x="26" y="38" fill={tc.textPrimary} fontSize="8.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">
            Live feature input
          </text>
          <rect x="26" y="54" width="102" height="6" rx="3" fill={ct.gridStroke} />
          <circle cx="42" cy="57" r="7" fill={ct.primary} stroke={tc.splitStroke} strokeWidth="1.6" className="nb-slider-sweep" />
          <text x="26" y="84" fill={ct.emerald} fontSize="8" fontFamily="JetBrains Mono, monospace">
            ● streaming 80ms
          </text>

          {/* Animated flow arrow into mini tree */}
          <path d="M142 60 L182 60" fill="none" stroke={tc.edgeActive} strokeWidth="2" />
          <circle r="4" fill={ct.amber}>
            <animateMotion dur="1.8s" repeatCount="indefinite" path="M142 60 L216 60 L278 36" />
          </circle>

          <path d="M216 60 L278 36 M216 60 L278 84" fill="none" stroke={tc.edgeActive} strokeWidth="1.8" />
          <rect x="180" y="45" width="46" height="30" rx="5" fill={tc.activeSplitFill} stroke={tc.activeStroke} strokeWidth="1.6" />
          <text x="203" y="63" textAnchor="middle" fill={tc.textPrimary} fontSize="8" fontWeight="600" fontFamily="JetBrains Mono, monospace">
            Rule
          </text>

          <rect x="278" y="22" width="68" height="28" rx="5" fill={tc.activeLeafFill} stroke={tc.leafStroke} strokeWidth="1.8" />
          <text x="312" y="39" textAnchor="middle" fill={tc.textLeaf} fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
            $642k
          </text>
          <rect x="278" y="70" width="68" height="28" rx="5" fill={tc.splitFill} stroke={tc.edgeDefault} strokeWidth="1.2" opacity="0.55" />
          <text x="312" y="87" textAnchor="middle" fill={tc.textMuted} fontSize="9" fontFamily="JetBrains Mono, monospace">
            $385k
          </text>
        </svg>
      )}
    </div>
  );
}

