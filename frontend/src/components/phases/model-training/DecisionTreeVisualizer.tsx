import { useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import { Maximize2, Play, ZoomIn, ZoomOut } from "lucide-react";
import type { TreeNodeData } from "../../../types/modelTraining";
import { useChartTheme } from "../../../utils/chartTheme";

interface DecisionTreeVisualizerProps {
  nodes: TreeNodeData[];
  selectedNodeId: number | null;
  highlightedNodeIds: number[];
  onSelectNode: (node: TreeNodeData) => void;
  /** When true, cascades node/edge illumination from root to leaf and streams glowing pulses. */
  animatePath?: boolean;
  /** Optional replay counter incremented whenever the caller wants to re-trigger the cascade. */
  animationKey?: string | number;
  /** Fill parent height (used in the dedicated full-screen Live Inference Studio). */
  fullHeight?: boolean;
}

interface HierarchyTreeNode {
  data: TreeNodeData;
  branch?: "left" | "right";
  children?: HierarchyTreeNode[];
}

function buildHierarchy(nodes: TreeNodeData[]): HierarchyTreeNode | null {
  if (nodes.length === 0) return null;
  const byId = new Map<number, TreeNodeData>();
  for (const n of nodes) {
    byId.set(n.node_id, n);
  }
  const root = byId.get(0);
  if (!root) return null;

  const recurse = (node: TreeNodeData, branch?: "left" | "right"): HierarchyTreeNode => {
    const children: HierarchyTreeNode[] = [];
    if (node.left_child_id !== null) {
      const left = byId.get(node.left_child_id);
      if (left) children.push(recurse(left, "left"));
    }
    if (node.right_child_id !== null) {
      const right = byId.get(node.right_child_id);
      if (right) children.push(recurse(right, "right"));
    }
    return {
      data: node,
      branch,
      children: children.length > 0 ? children : undefined,
    };
  };

  return recurse(root);
}

function truncateLabel(text: string, maxLen = 19): string {
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}

export function DecisionTreeVisualizer({
  nodes,
  selectedNodeId,
  highlightedNodeIds,
  onSelectNode,
  animatePath = false,
  animationKey = 0,
  fullHeight = false,
}: DecisionTreeVisualizerProps) {
  const chartTheme = useChartTheme();
  const tc = chartTheme.tree;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const gRef = useRef<SVGGElement | null>(null);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);

  // Progressive cascade step index (0..highlightedNodeIds.length - 1) for animated path traversal
  const [revealedCount, setRevealedCount] = useState<number>(highlightedNodeIds.length);
  const [localReplay, setLocalReplay] = useState(0);

  const pathSignature = highlightedNodeIds.join(",");

  useEffect(() => {
    if (!animatePath || highlightedNodeIds.length === 0) {
      setRevealedCount(highlightedNodeIds.length);
      return;
    }

    setRevealedCount(1);
    const timers: number[] = [];
    for (let step = 2; step <= highlightedNodeIds.length; step++) {
      const id = window.setTimeout(() => {
        setRevealedCount(step);
      }, (step - 1) * 140);
      timers.push(id);
    }

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [animatePath, pathSignature, animationKey, localReplay, highlightedNodeIds.length]);

  const activeHighlightIds = useMemo(
    () => (animatePath ? highlightedNodeIds.slice(0, revealedCount) : highlightedNodeIds),
    [animatePath, highlightedNodeIds, revealedCount],
  );

  const highlightSet = useMemo(() => new Set(activeHighlightIds), [activeHighlightIds]);
  const hasHighlight = highlightedNodeIds.length > 0;
  const finalLeafId =
    highlightedNodeIds.length > 0 && revealedCount >= highlightedNodeIds.length
      ? highlightedNodeIds[highlightedNodeIds.length - 1]
      : null;

  const layout = useMemo(() => {
    const hierarchyData = buildHierarchy(nodes);
    if (!hierarchyData) return null;

    const root = d3.hierarchy<HierarchyTreeNode>(hierarchyData, (d) => d.children);
    const treeLayout = d3.tree<HierarchyTreeNode>().nodeSize([184, 124]);
    const laidOut = treeLayout(root);

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    laidOut.each((d) => {
      if (d.x < minX) minX = d.x;
      if (d.x > maxX) maxX = d.x;
      if (d.y < minY) minY = d.y;
      if (d.y > maxY) maxY = d.y;
    });

    return {
      root: laidOut,
      nodes: laidOut.descendants(),
      links: laidOut.links(),
      bounds: { minX, maxX, minY, maxY },
    };
  }, [nodes]);

  const fitToView = () => {
    if (!svgRef.current || !layout || !zoomBehaviorRef.current) return;
    const svg = d3.select(svgRef.current);
    const rect = svgRef.current.getBoundingClientRect();
    const width = rect.width || 960;
    const height = rect.height || 580;

    const treeWidth = Math.max(260, layout.bounds.maxX - layout.bounds.minX + 240);
    const treeHeight = Math.max(200, layout.bounds.maxY - layout.bounds.minY + 170);
    const scale = Math.min(
      1.15,
      Math.max(0.26, Math.min((width - 56) / treeWidth, (height - 56) / treeHeight)),
    );

    const centerX = (layout.bounds.minX + layout.bounds.maxX) / 2;
    const tx = width / 2 - centerX * scale;
    const ty = 52 - layout.bounds.minY * scale;

    svg
      .transition()
      .duration(320)
      .call(zoomBehaviorRef.current.transform, d3.zoomIdentity.translate(tx, ty).scale(scale));
  };

  useEffect(() => {
    if (!svgRef.current || !gRef.current) return;
    const svg = d3.select(svgRef.current);
    const g = d3.select(gRef.current);

    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.18, 2.8])
      .on("zoom", (event) => {
        g.attr("transform", event.transform.toString());
      });

    zoomBehaviorRef.current = zoom;
    svg.call(zoom);
    fitToView();

    return () => {
      svg.on(".zoom", null);
    };
    // Refit whenever the tree topology or fullHeight mode changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, fullHeight]);

  const handleZoomBy = (factor: number) => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    d3.select(svgRef.current)
      .transition()
      .duration(180)
      .call(zoomBehaviorRef.current.scaleBy, factor);
  };

  if (!layout) return null;

  const linkGenerator = d3
    .linkVertical<
      d3.HierarchyPointLink<HierarchyTreeNode>,
      d3.HierarchyPointNode<HierarchyTreeNode>
    >()
    .x((d) => d.x)
    .y((d) => d.y);

  return (
    <div
      className={`lab-graph-canvas relative flex flex-col overflow-hidden rounded-xl border border-lab-borderStrong ${
        fullHeight ? "h-full min-h-[560px]" : ""
      }`}
    >
      {/* Zoom & Legend Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-lab-border bg-lab-surface/90 px-3 py-2">
        <div className="flex flex-wrap items-center gap-3 font-mono text-[10px]">
          <span className="flex items-center gap-1.5 text-lab-cyan">
            <span className="h-2.5 w-2.5 rounded-sm border border-lab-cyan bg-lab-cyan/15" />
            Split Node
          </span>
          <span className="flex items-center gap-1.5 text-lab-emerald">
            <span className="h-2.5 w-2.5 rounded-sm border border-lab-emerald bg-lab-emerald/15" />
            Leaf Prediction
          </span>
          {hasHighlight && (
            <span className="flex items-center gap-1.5 text-lab-amber">
              <span className="h-2.5 w-2.5 rounded-sm border border-lab-amber bg-lab-amber/30" />
              Live Path ({activeHighlightIds.length}/{highlightedNodeIds.length} nodes)
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {animatePath && hasHighlight && (
            <button
              type="button"
              onClick={() => setLocalReplay((r) => r + 1)}
              className="inline-flex items-center gap-1 rounded border border-lab-amber/40 bg-lab-amber/10 px-2 py-1 font-mono text-[10px] text-lab-amber hover:bg-lab-amber/20"
              title="Replay animated decision path"
            >
              <Play className="h-3 w-3" />
              Replay
            </button>
          )}
          <button
            type="button"
            onClick={() => handleZoomBy(1.25)}
            className="rounded border border-lab-borderStrong bg-lab-elevated p-1.5 text-lab-muted hover:border-lab-cyan/60 hover:text-lab-cyan"
            title="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleZoomBy(0.8)}
            className="rounded border border-lab-borderStrong bg-lab-elevated p-1.5 text-lab-muted hover:border-lab-cyan/60 hover:text-lab-cyan"
            title="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={fitToView}
            className="inline-flex items-center gap-1 rounded border border-lab-borderStrong bg-lab-elevated px-2 py-1 font-mono text-[10px] text-lab-muted hover:border-lab-cyan/60 hover:text-lab-cyan"
            title="Fit tree to viewport"
          >
            <Maximize2 className="h-3 w-3" />
            Fit
          </button>
        </div>
      </div>

      {/* Interactive D3 SVG Canvas */}
      <svg
        ref={svgRef}
        className={`w-full cursor-grab active:cursor-grabbing ${
          fullHeight ? "flex-1" : "h-[520px]"
        }`}
        role="img"
        aria-label="Interactive Scikit-learn Decision Tree Visualisation"
      >
        <defs>
          <filter id="path-glow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="3.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <g ref={gRef}>
          {/* Edges */}
          {layout.links.map((link) => {
            const srcId = link.source.data.data.node_id;
            const tgtId = link.target.data.data.node_id;
            const onPath = highlightSet.has(srcId) && highlightSet.has(tgtId);
            const pathD = linkGenerator(link) ?? "";
            const midX = (link.source.x + link.target.x) / 2;
            const midY = (link.source.y + link.target.y) / 2;
            const isLeft = link.target.data.branch === "left";

            return (
              <g key={`edge-${srcId}-${tgtId}`}>
                {/* Base edge */}
                <path
                  d={pathD}
                  fill="none"
                  stroke={onPath ? tc.edgeActive : tc.edgeDefault}
                  strokeWidth={onPath ? 3.2 : 1.5}
                  strokeOpacity={hasHighlight && !onPath ? 0.3 : 0.95}
                  style={{ transition: "stroke 220ms ease, stroke-opacity 220ms ease" }}
                />

                {/* Animated streaming overlay + travelling signal particle */}
                {onPath && animatePath && (
                  <>
                    <path
                      d={pathD}
                      fill="none"
                      stroke={chartTheme.isPaper ? "#f59e0b" : "#fef08a"}
                      strokeWidth={2}
                      className="tree-edge-stream"
                    />
                    <circle r={4} fill={chartTheme.primary}>
                      <animateMotion dur="0.9s" repeatCount="indefinite" path={pathD} />
                    </circle>
                  </>
                )}

                <text
                  x={midX + (isLeft ? -11 : 11)}
                  y={midY}
                  textAnchor="middle"
                  fill={onPath ? tc.activeStroke : tc.textEdgeLabel}
                  fontSize={10}
                  fontWeight={onPath ? 700 : 500}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {isLeft ? "≤" : ">"}
                </text>
              </g>
            );
          })}

          {/* Nodes */}
          {layout.nodes.map((d) => {
            const node = d.data.data;
            const isSelected = selectedNodeId === node.node_id;
            const isOnPath = highlightSet.has(node.node_id);
            const isFinalLeaf = finalLeafId === node.node_id;
            const dimmed = hasHighlight && !isOnPath && !isSelected;

            const boxW = 158;
            const boxH = 70;

            const strokeColor = isFinalLeaf
              ? tc.leafStroke
              : isOnPath
                ? tc.activeStroke
                : isSelected
                  ? tc.selectedStroke
                  : node.is_leaf
                    ? tc.leafStroke
                    : tc.splitStroke;

            const fillColor = isFinalLeaf
              ? tc.activeLeafFill
              : node.is_leaf
                ? tc.leafFill
                : isOnPath
                  ? tc.activeSplitFill
                  : tc.splitFill;

            return (
              <g
                key={`node-${node.node_id}`}
                transform={`translate(${d.x}, ${d.y})`}
                onClick={() => onSelectNode(node)}
                className="cursor-pointer"
                style={{
                  opacity: dimmed ? 0.34 : 1,
                  transition: "opacity 220ms ease",
                }}
              >
                {/* Refined neobrutalist hard shadow offset on Warm Paper */}
                {chartTheme.isPaper && (
                  <rect
                    x={-boxW / 2 + 2.5}
                    y={-boxH / 2 + 2.5}
                    width={boxW}
                    height={boxH}
                    rx={7}
                    fill="#1e1d1a"
                    fillOpacity={isFinalLeaf || isOnPath || isSelected ? 0.85 : 0.22}
                  />
                )}

                {/* Animated pulse ring on reached final leaf */}
                {isFinalLeaf && animatePath && (
                  <rect
                    x={-boxW / 2 - 4}
                    y={-boxH / 2 - 4}
                    width={boxW + 8}
                    height={boxH + 8}
                    rx={10}
                    fill="none"
                    stroke={tc.leafStroke}
                    strokeWidth={2}
                    className="tree-leaf-pulse"
                  />
                )}

                <rect
                  x={-boxW / 2}
                  y={-boxH / 2}
                  width={boxW}
                  height={boxH}
                  rx={7}
                  fill={fillColor}
                  stroke={strokeColor}
                  strokeWidth={isFinalLeaf || isOnPath || isSelected ? 2.2 : 1.4}
                />

                {/* Top header: Node ID & Samples */}
                <text
                  x={-boxW / 2 + 8}
                  y={-boxH / 2 + 14}
                  fill={isOnPath ? tc.activeStroke : tc.textMuted}
                  fontSize={9}
                  fontWeight={isOnPath ? 700 : 500}
                  fontFamily="JetBrains Mono, monospace"
                >
                  #{node.node_id} {node.is_leaf ? "LEAF" : "SPLIT"}
                </text>
                <text
                  x={boxW / 2 - 8}
                  y={-boxH / 2 + 14}
                  textAnchor="end"
                  fill={tc.textMuted}
                  fontSize={9}
                  fontFamily="JetBrains Mono, monospace"
                >
                  n={node.samples}
                </text>

                {/* Middle: Split Rule or Leaf Prediction */}
                {node.is_leaf ? (
                  <text
                    x={0}
                    y={5}
                    textAnchor="middle"
                    fill={tc.textLeaf}
                    fontSize={12.5}
                    fontWeight={700}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {node.predicted_label
                      ? `${node.predicted_label} (${node.predicted_value}%)`
                      : Math.round(node.predicted_value).toLocaleString()}
                  </text>
                ) : (
                  <>
                    <text
                      x={0}
                      y={-1}
                      textAnchor="middle"
                      fill={tc.textPrimary}
                      fontSize={10}
                      fontWeight={600}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {truncateLabel(node.feature_name ?? "", 19)}
                    </text>
                    <text
                      x={0}
                      y={12}
                      textAnchor="middle"
                      fill={chartTheme.primary}
                      fontSize={10}
                      fontWeight={600}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      ≤ {node.threshold?.toFixed(2)}
                    </text>
                  </>
                )}

                {/* Bottom: Mean prediction / impurity */}
                <text
                  x={0}
                  y={boxH / 2 - 8}
                  textAnchor="middle"
                  fill={tc.textMuted}
                  fontSize={9}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {node.is_leaf
                    ? `loss: ${node.impurity.toLocaleString()}`
                    : node.predicted_label
                      ? `top: ${node.predicted_label}`
                      : `val: ${Math.round(node.predicted_value).toLocaleString()}`}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}
