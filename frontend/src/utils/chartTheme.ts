import { useStudioStore } from "../store/useStudioStore";

export interface StudioChartTheme {
  isPaper: boolean;
  tooltipStyle: {
    backgroundColor: string;
    border: string;
    borderRadius: string;
    fontSize: string;
    color: string;
    boxShadow?: string;
  };
  barCursor: { fill: string };
  gridStroke: string;
  axisTick: string;
  axisLabel: string;
  refLineStroke: string;
  primary: string;
  secondary: string;
  emerald: string;
  amber: string;
  rose: string;
  clusterColors: string[];
  // D3 Decision Tree colors
  tree: {
    edgeDefault: string;
    edgeActive: string;
    splitFill: string;
    splitStroke: string;
    leafFill: string;
    leafStroke: string;
    activeSplitFill: string;
    activeLeafFill: string;
    activeStroke: string;
    selectedStroke: string;
    textPrimary: string;
    textMuted: string;
    textLeaf: string;
    textEdgeLabel: string;
  };
}

export function useChartTheme(): StudioChartTheme {
  const theme = useStudioStore((s) => s.theme);
  const isPaper = theme === "paper";

  if (isPaper) {
    return {
      isPaper: true,
      tooltipStyle: {
        backgroundColor: "#fdfcf8",
        border: "1.5px solid #2c2a26",
        borderRadius: "6px",
        fontSize: "11px",
        color: "#1c1b18",
        boxShadow: "2px 2px 0px #1e1d1a",
      },
      barCursor: { fill: "rgba(29, 78, 137, 0.07)" },
      gridStroke: "#dcd5c5",
      axisTick: "#545047",
      axisLabel: "#1c1b18",
      refLineStroke: "#7a7469",
      primary: "#2b6cb0",
      secondary: "#6b5ca5",
      emerald: "#2d7a4a",
      amber: "#c97a16",
      rose: "#c44554",
      clusterColors: ["#2b6cb0", "#6b5ca5", "#2d7a4a", "#c97a16", "#c44554", "#3b82a6"],
      tree: {
        edgeDefault: "#9e9685",
        edgeActive: "#c97a16",
        splitFill: "#fdfcf8",
        splitStroke: "#2c2a26",
        leafFill: "#d9eed7",
        leafStroke: "#21663a",
        activeSplitFill: "#fbe6ba",
        activeLeafFill: "#c8e8c5",
        activeStroke: "#9a5a0c",
        selectedStroke: "#1d4e89",
        textPrimary: "#1c1b18",
        textMuted: "#545047",
        textLeaf: "#184f2c",
        textEdgeLabel: "#545047",
      },
    };
  }

  return {
    isPaper: false,
    tooltipStyle: {
      backgroundColor: "#0f1522",
      border: "1px solid #2b3a57",
      borderRadius: "8px",
      fontSize: "11px",
      color: "#edf2f7",
    },
    barCursor: { fill: "rgba(34, 211, 238, 0.08)" },
    gridStroke: "#1f2b42",
    axisTick: "#94a3b8",
    axisLabel: "#cbd5e1",
    refLineStroke: "#475569",
    primary: "#22d3ee",
    secondary: "#818cf8",
    emerald: "#34d399",
    amber: "#fbbf24",
    rose: "#fb7185",
    clusterColors: ["#22d3ee", "#818cf8", "#34d399", "#fbbf24", "#fb7185", "#a78bfa"],
    tree: {
      edgeDefault: "#2b3a57",
      edgeActive: "#fbbf24",
      splitFill: "#101829",
      splitStroke: "#2b3a57",
      leafFill: "#0c2420",
      leafStroke: "#34d399",
      activeSplitFill: "#251f10",
      activeLeafFill: "#10352b",
      activeStroke: "#fbbf24",
      selectedStroke: "#22d3ee",
      textPrimary: "#edf2f7",
      textMuted: "#94a3b8",
      textLeaf: "#34d399",
      textEdgeLabel: "#94a3b8",
    },
  };
}

