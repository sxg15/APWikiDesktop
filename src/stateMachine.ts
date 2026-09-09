import type {
  StateMachineAction,
  StateMachineActionPhase,
  StateMachineAnimationClip,
  StateMachineAnimationFrame,
  StateMachineComparison,
  StateMachineComparisonStatus,
  StateMachineParameterEffect,
  StateMachineSourceRef,
  StateMachineSourceScope,
  StateMachineState,
  StateMachineTransition,
  StateMachineTransitionType,
  StateMachineValue,
  StateMachineWarning,
} from "./types";

export const stateMachineEntryId = "__entry__";
export const stateMachineAnyId = "__any__";
export const stateMachineTerminalId = "__terminal__";

const actionPhases = new Set<StateMachineActionPhase>([
  "enter",
  "update",
  "fixedUpdate",
  "exit",
  "event",
]);
const transitionTypes = new Set<StateMachineTransitionType>([
  "default",
  "condition",
  "event",
  "force",
  "internal",
  "terminal",
  "risk",
]);
const sourceScopes = new Set<StateMachineSourceScope>([
  "local",
  "network",
  "both",
]);
const comparisonStatuses = new Set<StateMachineComparisonStatus>([
  "match",
  "mismatch",
  "unverified",
  "missing",
]);

export interface StateMachineLayoutNode {
  id: string;
  label: string;
  kind: "state" | "entry" | "any" | "terminal";
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface StateMachineLayout {
  nodes: StateMachineLayoutNode[];
  width: number;
  height: number;
}

export function defaultStateMachineValue(): StateMachineValue {
  return {
    version: 1,
    defaultStateId: "",
    states: [],
    transitions: [],
    warnings: [],
  };
}

export function normalizeStateMachineValue(value: unknown): StateMachineValue {
  const source = record(value);
  if (!source) return defaultStateMachineValue();
  const states = array(source.states)
    .map(normalizeState)
    .filter((state): state is StateMachineState => Boolean(state));
  const stateIds = new Set(states.map((state) => state.id));
  const transitions = array(source.transitions)
    .map((item) => normalizeTransition(item, stateIds))
    .filter((transition): transition is StateMachineTransition => Boolean(transition));
  const warnings = array(source.warnings)
    .map(normalizeWarning)
    .filter((warning): warning is StateMachineWarning => Boolean(warning));
  const requestedDefault = text(source.defaultStateId);
  return {
    version: 1,
    defaultStateId: stateIds.has(requestedDefault)
      ? requestedDefault
      : states[0]?.id ?? "",
    states: uniqueById(states),
    transitions: uniqueById(transitions),
    warnings: uniqueById(warnings),
    comparisons: normalizeComparisons(source.comparisons),
  };
}

export function stateMachineHasContent(value: unknown) {
  const normalized = normalizeStateMachineValue(value);
  return normalized.states.length > 0 || normalized.transitions.length > 0;
}

export function stateMachineAssetPaths(value: unknown) {
  const paths: string[] = [];
  for (const state of normalizeStateMachineValue(value).states) {
    for (const clip of state.animations) {
      for (const frame of clip.frames) {
        if (frame.assetPath) paths.push(frame.assetPath);
      }
    }
  }
  return [...new Set(paths)];
}

export function formatStateMachineAsMarkdown(value: unknown) {
  const machine = normalizeStateMachineValue(value);
  if (!machine.states.length) return "";
  const labelFor = (id: string) => {
    if (id === stateMachineEntryId) return "入口";
    if (id === stateMachineAnyId) return "任意状态";
    if (id === stateMachineTerminalId) return "结束 / 销毁";
    return machine.states.find((state) => state.id === id)?.label ?? id;
  };
  const lines = [
    `默认状态：${labelFor(machine.defaultStateId)}`,
  ];
  if (machine.comparisons?.length) {
    lines.push("", "### 整体策划对照", "");
    appendComparisonLines(lines, machine.comparisons);
  }
  lines.push("", "### 状态");
  for (const state of machine.states) {
    lines.push("", `#### ${state.label}${state.id === machine.defaultStateId ? "（默认）" : ""}`);
    if (state.summary) lines.push("", state.summary);
    appendComparisonLines(lines, state.comparisons);
    if (state.animations.length) {
      lines.push(
        "",
        `动画：${state.animations
          .map((clip) => `${clip.track}/${clip.label}（${clip.sampleRate} FPS，${clip.loop ? "循环" : "单次"}）`)
          .join("；")}`,
      );
      for (const clip of state.animations) {
        appendComparisonLines(lines, clip.comparisons, `动画 ${clip.label}`);
      }
    }
    for (const action of state.actions) {
      lines.push(`- ${phaseLabelsForExport[action.phase]} · ${action.category}：${action.summary}`);
      appendComparisonLines(lines, action.comparisons, `行为 ${action.category}`);
    }
    for (const effect of state.parameterEffects) {
      lines.push(
        `- 参数 ${effect.parameter}：${effect.operation}${effect.value ? ` ${effect.value}` : ""}；${effect.description}`,
      );
      appendComparisonLines(lines, effect.comparisons, `参数 ${effect.parameter}`);
    }
  }
  if (machine.transitions.length) {
    lines.push("", "### 状态转换", "");
    for (const transition of machine.transitions) {
      lines.push(
        `- ${labelFor(transition.from)} → ${labelFor(transition.to)}：${transition.condition || "无附加条件"}`,
      );
      appendComparisonLines(
        lines,
        transition.comparisons,
        `转换 ${labelFor(transition.from)} → ${labelFor(transition.to)}`,
      );
    }
  }
  if (machine.warnings.length) {
    lines.push("", "### 风险与差异", "");
    for (const warning of machine.warnings) {
      lines.push(`- ${warning.title}${warning.description ? `：${warning.description}` : ""}`);
    }
  }
  return lines.join("\n");
}

export function buildStateMachineLayout(value: unknown): StateMachineLayout {
  const machine = normalizeStateMachineValue(value);
  const stateOrder = new Map(machine.states.map((state, index) => [state.id, index]));
  const ranks = new Map<string, number>();
  if (machine.defaultStateId) ranks.set(machine.defaultStateId, 1);

  for (let pass = 0; pass < machine.states.length; pass += 1) {
    let changed = false;
    for (const transition of machine.transitions) {
      if (!stateOrder.has(transition.from) || !stateOrder.has(transition.to)) continue;
      const fromRank = ranks.get(transition.from);
      if (fromRank === undefined || ranks.has(transition.to)) continue;
      ranks.set(transition.to, fromRank + 1);
      changed = true;
    }
    if (!changed) break;
  }

  const lastKnownRank = Math.max(1, ...ranks.values());
  for (const state of machine.states) {
    if (!ranks.has(state.id)) ranks.set(state.id, lastKnownRank + 1);
  }

  const hasAny = machine.transitions.some(
    (transition) => transition.from === stateMachineAnyId,
  );
  const hasTerminal = machine.transitions.some(
    (transition) => transition.to === stateMachineTerminalId,
  );
  const columns = new Map<number, Array<{ id: string; label: string; kind: StateMachineLayoutNode["kind"] }>>();
  const addToColumn = (
    rank: number,
    item: { id: string; label: string; kind: StateMachineLayoutNode["kind"] },
  ) => columns.set(rank, [...(columns.get(rank) ?? []), item]);

  if (machine.defaultStateId) {
    addToColumn(0, { id: stateMachineEntryId, label: "入口", kind: "entry" });
  }
  if (hasAny) {
    addToColumn(0, { id: stateMachineAnyId, label: "任意状态", kind: "any" });
  }
  for (const state of machine.states) {
    addToColumn(ranks.get(state.id) ?? lastKnownRank + 1, {
      id: state.id,
      label: state.label,
      kind: "state",
    });
  }
  if (hasTerminal) {
    addToColumn(Math.max(...columns.keys(), 1) + 1, {
      id: stateMachineTerminalId,
      label: "结束 / 销毁",
      kind: "terminal",
    });
  }

  const nodeWidth = 156;
  const nodeHeight = 64;
  const columnGap = 74;
  const rowGap = 34;
  const padding = 58;
  const maxRows = Math.max(1, ...[...columns.values()].map((items) => items.length));
  const contentHeight = maxRows * nodeHeight + (maxRows - 1) * rowGap;
  const nodes: StateMachineLayoutNode[] = [];
  const sortedRanks = [...columns.keys()].sort((left, right) => left - right);
  sortedRanks.forEach((rank, columnIndex) => {
    const items = (columns.get(rank) ?? []).sort((left, right) => {
      if (left.kind !== "state" || right.kind !== "state") return 0;
      return (stateOrder.get(left.id) ?? 0) - (stateOrder.get(right.id) ?? 0);
    });
    const columnHeight = items.length * nodeHeight + Math.max(0, items.length - 1) * rowGap;
    const startY = padding + (contentHeight - columnHeight) / 2;
    items.forEach((item, rowIndex) => {
      nodes.push({
        ...item,
        x: padding + columnIndex * (nodeWidth + columnGap),
        y: startY + rowIndex * (nodeHeight + rowGap),
        width: nodeWidth,
        height: nodeHeight,
      });
    });
  });

  return {
    nodes,
    width: Math.max(420, padding * 2 + sortedRanks.length * nodeWidth + Math.max(0, sortedRanks.length - 1) * columnGap),
    height: Math.max(240, padding * 2 + contentHeight),
  };
}

function normalizeState(value: unknown): StateMachineState | undefined {
  const source = record(value);
  if (!source) return undefined;
  const id = identifier(source.id);
  if (!id) return undefined;
  return {
    id,
    label: text(source.label) || id,
    aliases: stringArray(source.aliases),
    summary: optionalText(source.summary),
    animations: uniqueById(
      array(source.animations)
        .map(normalizeAnimation)
        .filter((clip): clip is StateMachineAnimationClip => Boolean(clip)),
    ),
    actions: uniqueById(
      array(source.actions)
        .map(normalizeAction)
        .filter((action): action is StateMachineAction => Boolean(action)),
    ),
    parameterEffects: uniqueById(
      array(source.parameterEffects)
        .map(normalizeParameterEffect)
        .filter((effect): effect is StateMachineParameterEffect => Boolean(effect)),
    ),
    comparisons: normalizeComparisons(source.comparisons),
    sourceRefs: normalizeSourceRefs(source.sourceRefs),
  };
}

function normalizeAnimation(value: unknown): StateMachineAnimationClip | undefined {
  const source = record(value);
  if (!source) return undefined;
  const id = identifier(source.id);
  if (!id) return undefined;
  return {
    id,
    label: text(source.label) || id,
    track: text(source.track) || "主体",
    frames: array(source.frames)
      .map(normalizeFrame)
      .filter((frame): frame is StateMachineAnimationFrame => Boolean(frame)),
    sampleRate: clampNumber(source.sampleRate, 1, 60, 10),
    loop: source.loop !== false,
    notes: optionalText(source.notes),
    comparisons: normalizeComparisons(source.comparisons),
    sourceRefs: normalizeSourceRefs(source.sourceRefs),
  };
}

function normalizeFrame(value: unknown): StateMachineAnimationFrame | undefined {
  const source = record(value);
  if (!source) return undefined;
  const assetPath = text(source.assetPath);
  if (!assetPath) return undefined;
  return {
    assetPath,
    durationMs: clampNumber(source.durationMs, 1, 60_000, 100),
    width: optionalPositiveNumber(source.width),
    height: optionalPositiveNumber(source.height),
    pivotX: optionalClampedNumber(source.pivotX, 0, 1),
    pivotY: optionalClampedNumber(source.pivotY, 0, 1),
  };
}

function normalizeAction(value: unknown): StateMachineAction | undefined {
  const source = record(value);
  if (!source) return undefined;
  const id = identifier(source.id);
  const phase = actionPhases.has(source.phase as StateMachineActionPhase)
    ? (source.phase as StateMachineActionPhase)
    : "update";
  if (!id || !text(source.summary)) return undefined;
  return {
    id,
    phase,
    category: text(source.category) || "行为",
    summary: text(source.summary),
    details: optionalText(source.details),
    comparisons: normalizeComparisons(source.comparisons),
    sourceRefs: normalizeSourceRefs(source.sourceRefs),
  };
}

function normalizeParameterEffect(value: unknown): StateMachineParameterEffect | undefined {
  const source = record(value);
  if (!source) return undefined;
  const id = identifier(source.id);
  const phase = actionPhases.has(source.timing as StateMachineActionPhase)
    ? (source.timing as StateMachineActionPhase)
    : "update";
  if (!id || !text(source.parameter)) return undefined;
  return {
    id,
    parameter: text(source.parameter),
    operation: text(source.operation) || "读取",
    value: optionalText(source.value),
    timing: phase,
    description: text(source.description),
    comparisons: normalizeComparisons(source.comparisons),
    sourceRefs: normalizeSourceRefs(source.sourceRefs),
  };
}

function normalizeTransition(
  value: unknown,
  stateIds: Set<string>,
): StateMachineTransition | undefined {
  const source = record(value);
  if (!source) return undefined;
  const id = identifier(source.id);
  const from = normalizeEndpoint(source.from);
  const to = normalizeEndpoint(source.to);
  if (!id || !from || !to) return undefined;
  const allowedFrom = stateIds.has(from) || from === stateMachineAnyId || from === stateMachineEntryId;
  const allowedTo = stateIds.has(to) || to === stateMachineTerminalId;
  if (!allowedFrom || !allowedTo) return undefined;
  return {
    id,
    from,
    to,
    label: optionalText(source.label),
    condition: text(source.condition),
    type: transitionTypes.has(source.type as StateMachineTransitionType)
      ? (source.type as StateMachineTransitionType)
      : "condition",
    scope: sourceScopes.has(source.scope as StateMachineSourceScope)
      ? (source.scope as StateMachineSourceScope)
      : "both",
    comparisons: normalizeComparisons(source.comparisons),
    sourceRefs: normalizeSourceRefs(source.sourceRefs),
  };
}

function normalizeComparisons(value: unknown): StateMachineComparison[] | undefined {
  const comparisons = uniqueById(
    array(value)
      .map((item): StateMachineComparison | undefined => {
        const source = record(item);
        if (!source) return undefined;
        const id = identifier(source.id);
        const label = text(source.label);
        const designValue = text(source.designValue);
        if (!id || !label || !designValue) return undefined;
        const requestedStatus = text(source.status) as StateMachineComparisonStatus;
        return {
          id,
          label,
          designValue,
          implementationValue: optionalText(source.implementationValue),
          status: comparisonStatuses.has(requestedStatus)
            ? requestedStatus
            : "unverified",
          note: optionalText(source.note),
          sourceRefs: normalizeSourceRefs(source.sourceRefs),
        };
      })
      .filter((item): item is StateMachineComparison => Boolean(item)),
  );
  return comparisons.length ? comparisons : undefined;
}

function appendComparisonLines(
  lines: string[],
  comparisons: StateMachineComparison[] | undefined,
  context?: string,
) {
  const statusLabels: Record<StateMachineComparisonStatus, string> = {
    match: "一致",
    mismatch: "有差异",
    unverified: "待确认",
    missing: "未找到实现",
  };
  for (const comparison of comparisons ?? []) {
    const implementation = comparison.implementationValue
      ? `；实现：${comparison.implementationValue}`
      : "";
    const note = comparison.note ? `；${comparison.note}` : "";
    lines.push(
      `- 策划对照${context ? ` · ${context}` : ""} · ${statusLabels[comparison.status]}：${comparison.label}（策划：${comparison.designValue}${implementation}${note}）`,
    );
  }
}

function normalizeWarning(value: unknown): StateMachineWarning | undefined {
  const source = record(value);
  if (!source) return undefined;
  const id = identifier(source.id);
  const title = text(source.title);
  if (!id || !title) return undefined;
  const severity = ["info", "warning", "error"].includes(text(source.severity))
    ? (text(source.severity) as StateMachineWarning["severity"])
    : "warning";
  return {
    id,
    severity,
    title,
    description: text(source.description),
    stateIds: stringArray(source.stateIds),
    transitionIds: stringArray(source.transitionIds),
    sourceRefs: normalizeSourceRefs(source.sourceRefs),
  };
}

function normalizeSourceRefs(value: unknown): StateMachineSourceRef[] | undefined {
  const refs = array(value)
    .map((item): StateMachineSourceRef | undefined => {
      const source = record(item);
      if (!source || !text(source.path)) return undefined;
      return {
        label: text(source.label) || "来源",
        path: text(source.path),
        symbol: optionalText(source.symbol),
        line: optionalPositiveNumber(source.line),
      };
    })
    .filter((item): item is StateMachineSourceRef => Boolean(item));
  return refs.length ? refs : undefined;
}

function normalizeEndpoint(value: unknown) {
  const normalized = text(value);
  if (normalized === "*" || normalized === "any") return stateMachineAnyId;
  if (normalized === "entry") return stateMachineEntryId;
  if (normalized === "terminal" || normalized === "destroy") return stateMachineTerminalId;
  return identifier(normalized);
}

function uniqueById<T extends { id: string }>(items: T[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function array(value: unknown) {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function optionalText(value: unknown) {
  const normalized = text(value);
  return normalized || undefined;
}

function identifier(value: unknown) {
  const normalized = text(value);
  return /^[A-Za-z0-9._:-]+$/.test(normalized) ? normalized : "";
}

function stringArray(value: unknown) {
  return array(value).map(text).filter(Boolean);
}

function clampNumber(
  value: unknown,
  minimum: number,
  maximum: number,
  fallback: number,
) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed)
    ? Math.min(maximum, Math.max(minimum, parsed))
    : fallback;
}

function optionalPositiveNumber(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function optionalClampedNumber(value: unknown, minimum: number, maximum: number) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed)
    ? Math.min(maximum, Math.max(minimum, parsed))
    : undefined;
}

const phaseLabelsForExport: Record<StateMachineActionPhase, string> = {
  enter: "进入",
  update: "持续更新",
  fixedUpdate: "物理更新",
  exit: "退出",
  event: "事件",
};
