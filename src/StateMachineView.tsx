import {
  AlertTriangle,
  CircleCheck,
  CircleDot,
  CircleHelp,
  GitCompareArrows,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipBack,
  SkipForward,
  SearchX,
  Trash2,
} from "lucide-react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { loadLibraryAsset } from "./api";
import {
  buildStateMachineLayout,
  normalizeStateMachineValue,
  stateMachineAnyId,
  stateMachineEntryId,
  stateMachineTerminalId,
  type StateMachineLayoutNode,
} from "./stateMachine";
import type {
  KnowledgeEntry,
  StateMachineAction,
  StateMachineActionPhase,
  StateMachineAnimationClip,
  StateMachineAnimationFrame,
  StateMachineComparison,
  StateMachineComparisonStatus,
  StateMachineParameterEffect,
  StateMachineState,
  StateMachineTransition,
  StateMachineValue,
} from "./types";

interface StateMachineViewProps {
  editable?: boolean;
  entry?: Pick<KnowledgeEntry, "id" | "templateId">;
  libraryDir: string;
  onChange?: (value: StateMachineValue) => void;
  value: unknown;
}

const phaseLabels: Record<StateMachineActionPhase, string> = {
  enter: "进入",
  update: "持续更新",
  fixedUpdate: "物理更新",
  exit: "退出",
  event: "事件",
};

const transitionTypeLabels: Record<StateMachineTransition["type"], string> = {
  default: "默认",
  condition: "条件",
  event: "事件",
  force: "受力",
  internal: "状态内",
  terminal: "终止",
  risk: "风险",
};

const comparisonStatusLabels: Record<StateMachineComparisonStatus, string> = {
  match: "一致",
  mismatch: "有差异",
  unverified: "待确认",
  missing: "未找到实现",
};

export function StateMachineView({
  editable = false,
  entry,
  libraryDir,
  onChange,
  value,
}: StateMachineViewProps) {
  const machine = useMemo(() => normalizeStateMachineValue(value), [value]);
  const layout = useMemo(() => buildStateMachineLayout(machine), [machine]);
  const [selectedStateId, setSelectedStateId] = useState(machine.defaultStateId);
  const [selectedTransitionId, setSelectedTransitionId] = useState("");
  const markerId = `state-arrow-${useId().replace(/:/g, "")}`;
  const transitions = useMemo(() => withImplicitEntryTransition(machine), [machine]);
  const comparisonCount = countComparisons(machine);

  useEffect(() => {
    if (machine.states.some((state) => state.id === selectedStateId)) return;
    setSelectedStateId(machine.defaultStateId || machine.states[0]?.id || "");
  }, [machine, selectedStateId]);

  useEffect(() => {
    if (!selectedTransitionId) return;
    if (transitions.some((transition) => transition.id === selectedTransitionId)) return;
    setSelectedTransitionId("");
  }, [selectedTransitionId, transitions]);

  const selectedState = machine.states.find((state) => state.id === selectedStateId);
  const selectedTransition = transitions.find(
    (transition) => transition.id === selectedTransitionId,
  );
  const warningStateIds = new Set(machine.warnings.flatMap((warning) => warning.stateIds ?? []));

  function commit(next: StateMachineValue) {
    onChange?.(normalizeStateMachineValue(next));
  }

  function updateState(nextState: StateMachineState) {
    commit({
      ...machine,
      states: machine.states.map((state) =>
        state.id === nextState.id ? nextState : state,
      ),
    });
  }

  function addState() {
    const id = nextAvailableId("state", machine.states.map((state) => state.id));
    const state: StateMachineState = {
      id,
      label: "新状态",
      animations: [],
      actions: [],
      parameterEffects: [],
    };
    commit({
      ...machine,
      defaultStateId: machine.defaultStateId || id,
      states: [...machine.states, state],
    });
    setSelectedStateId(id);
    setSelectedTransitionId("");
  }

  function deleteSelectedState() {
    if (!selectedState) return;
    const states = machine.states.filter((state) => state.id !== selectedState.id);
    const transitions = machine.transitions.filter(
      (transition) =>
        transition.from !== selectedState.id && transition.to !== selectedState.id,
    );
    const defaultStateId =
      machine.defaultStateId === selectedState.id
        ? states[0]?.id ?? ""
        : machine.defaultStateId;
    commit({ ...machine, states, transitions, defaultStateId });
    setSelectedStateId(defaultStateId);
  }

  function addTransition() {
    if (!selectedState) return;
    const target =
      machine.states.find((state) => state.id !== selectedState.id)?.id ??
      selectedState.id;
    const id = nextAvailableId(
      "transition",
      machine.transitions.map((transition) => transition.id),
    );
    const transition: StateMachineTransition = {
      id,
      from: selectedState.id,
      to: target,
      condition: "新转换条件",
      type: target === selectedState.id ? "internal" : "condition",
      scope: "both",
    };
    commit({ ...machine, transitions: [...machine.transitions, transition] });
    setSelectedTransitionId(id);
  }

  function updateTransition(nextTransition: StateMachineTransition) {
    commit({
      ...machine,
      transitions: machine.transitions.map((transition) =>
        transition.id === nextTransition.id ? nextTransition : transition,
      ),
    });
  }

  function deleteTransition(transitionId: string) {
    commit({
      ...machine,
      transitions: machine.transitions.filter(
        (transition) => transition.id !== transitionId,
      ),
    });
    setSelectedTransitionId("");
  }

  if (!machine.states.length) {
    return (
      <section className="state-machine-empty">
        <CircleDot size={22} />
        <span>暂无状态机数据</span>
        {editable && (
          <button onClick={addState} type="button">
            <Plus size={15} />
            状态
          </button>
        )}
      </section>
    );
  }

  return (
    <section className={`state-machine-view ${editable ? "is-editable" : ""}`}>
      <header className="state-machine-toolbar">
        <div className="state-machine-counts">
          <strong>{machine.states.length} 个状态</strong>
          <span>{machine.transitions.length} 条转换</span>
          {comparisonCount > 0 && (
            <span className="state-machine-comparison-count">
              <GitCompareArrows size={14} />
              {comparisonCount} 项策划对照
            </span>
          )}
          {machine.warnings.length > 0 && (
            <span className="state-machine-warning-count">
              <AlertTriangle size={14} />
              {machine.warnings.length}
            </span>
          )}
        </div>
        {editable && (
          <div className="state-machine-edit-actions">
            <label>
              默认状态
              <select
                value={machine.defaultStateId}
                onChange={(event) =>
                  commit({ ...machine, defaultStateId: event.target.value })
                }
              >
                {machine.states.map((state) => (
                  <option key={state.id} value={state.id}>
                    {state.label}
                  </option>
                ))}
              </select>
            </label>
            <button onClick={addState} title="添加状态" type="button">
              <Plus size={15} />
              状态
            </button>
            <button onClick={addTransition} title="添加转换" type="button">
              <Plus size={15} />
              转换
            </button>
          </div>
        )}
      </header>

      {machine.warnings.length > 0 && (
        <div className="state-machine-warning-strip">
          <AlertTriangle size={16} />
          <div>
            {machine.warnings.map((warning) => (
              <span key={warning.id}>
                <strong>{warning.title}</strong>
                {warning.description && `：${warning.description}`}
              </span>
            ))}
          </div>
        </div>
      )}

      <ComparisonAnnotations
        comparisons={machine.comparisons}
        title="整体策划对照"
      />

      <div className="state-machine-canvas-scroll">
        <div
          className="state-machine-canvas"
          style={{ height: layout.height, width: layout.width }}
        >
          <StateMachineEdges
            activeStateId={selectedStateId}
            layout={layout}
            markerId={markerId}
            onSelect={(transitionId) => {
              setSelectedTransitionId(transitionId);
              const transition = transitions.find((item) => item.id === transitionId);
              if (transition && machine.states.some((state) => state.id === transition.to)) {
                setSelectedStateId(transition.to);
              }
            }}
            selectedTransitionId={selectedTransitionId}
            transitions={transitions}
          />
          {layout.nodes.map((node) => {
            const state = machine.states.find((item) => item.id === node.id);
            const comparisonStatus = state
              ? mostSignificantComparison(stateComparisons(state))
              : undefined;
            const nodeClassName = [
              "state-machine-node",
              `kind-${node.kind}`,
              node.id === selectedStateId && !selectedTransitionId ? "selected" : "",
              node.id === machine.defaultStateId ? "is-default" : "",
              warningStateIds.has(node.id) ? "has-warning" : "",
              comparisonStatus && comparisonStatus !== "match"
                ? `has-comparison comparison-${comparisonStatus}`
                : "",
            ]
              .filter(Boolean)
              .join(" ");
            const nodeStyle = {
              height: node.height,
              left: node.x,
              top: node.y,
              width: node.width,
            };
            if (!state) {
              return (
                <div
                  className={nodeClassName}
                  key={node.id}
                  style={nodeStyle}
                  title={node.label}
                >
                  <strong>{node.label}</strong>
                </div>
              );
            }
            return (
              <button
                className={nodeClassName}
                key={node.id}
                onClick={() => {
                  setSelectedStateId(state.id);
                  setSelectedTransitionId("");
                }}
                style={nodeStyle}
                title={node.label}
                type="button"
              >
                <StateNodeThumbnail
                  assetPath={state.animations[0]?.frames[0]?.assetPath}
                  entry={entry}
                  libraryDir={libraryDir}
                />
                <span>
                  <strong>{state.label}</strong>
                  <small>
                    {state.animations.length
                      ? `${state.animations.length} 个动画`
                      : "无动画"}
                  </small>
                </span>
                {warningStateIds.has(state.id) && <AlertTriangle size={14} />}
                {comparisonStatus && comparisonStatus !== "match" && (
                  <ComparisonStatusIcon status={comparisonStatus} />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {selectedTransition ? (
        <TransitionDetail
          editable={editable && selectedTransition.id !== "__implicit-entry__"}
          machine={machine}
          onDelete={() => deleteTransition(selectedTransition.id)}
          onUpdate={updateTransition}
          transition={selectedTransition}
        />
      ) : selectedState ? (
        <StateDetail
          editable={editable}
          entry={entry}
          isDefault={selectedState.id === machine.defaultStateId}
          libraryDir={libraryDir}
          onDelete={deleteSelectedState}
          onUpdate={updateState}
          state={selectedState}
          warnings={machine.warnings.filter((warning) =>
            warning.stateIds?.includes(selectedState.id),
          )}
        />
      ) : null}
    </section>
  );
}

function StateMachineEdges({
  activeStateId,
  layout,
  markerId,
  onSelect,
  selectedTransitionId,
  transitions,
}: {
  activeStateId: string;
  layout: ReturnType<typeof buildStateMachineLayout>;
  markerId: string;
  onSelect: (transitionId: string) => void;
  selectedTransitionId: string;
  transitions: StateMachineTransition[];
}) {
  const nodes = new Map(layout.nodes.map((node) => [node.id, node]));
  const pairCounts = new Map<string, number>();
  const pairIndexes = new Map<string, number>();
  for (const transition of transitions) {
    const key = `${transition.from}>${transition.to}`;
    pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
  }

  return (
    <svg
      aria-label="状态转换连线"
      className="state-machine-edges"
      height={layout.height}
      width={layout.width}
    >
      <defs>
        <marker
          id={markerId}
          markerHeight="8"
          markerWidth="8"
          orient="auto"
          refX="7"
          refY="4"
        >
          <path d="M 0 0 L 8 4 L 0 8 z" />
        </marker>
      </defs>
      {transitions.map((transition) => {
        const from = nodes.get(transition.from);
        const to = nodes.get(transition.to);
        if (!from || !to) return null;
        const key = `${transition.from}>${transition.to}`;
        const index = pairIndexes.get(key) ?? 0;
        pairIndexes.set(key, index + 1);
        const path = transitionPath(
          from,
          to,
          index,
          pairCounts.get(key) ?? 1,
        );
        const selected = transition.id === selectedTransitionId;
        const related =
          transition.from === activeStateId ||
          transition.to === activeStateId ||
          transition.from === stateMachineAnyId;
        const muted = selectedTransitionId
          ? !selected
          : Boolean(activeStateId && !related);
        const className = [
          "state-machine-edge",
          `type-${transition.type}`,
          selected ? "selected" : "",
          muted ? "muted" : "",
          mostSignificantComparison(transition.comparisons)
            ? `comparison-${mostSignificantComparison(transition.comparisons)}`
            : "",
        ]
          .filter(Boolean)
          .join(" ");
        const select = () => onSelect(transition.id);
        const onKeyDown = (event: KeyboardEvent<SVGPathElement>) => {
          if (event.key === "Enter" || event.key === " ") select();
        };
        return (
          <g key={transition.id}>
            <path
              aria-label={`${transition.label || transitionTypeLabels[transition.type]}：${transition.condition}`}
              className={className}
              d={path}
              markerEnd={`url(#${markerId})`}
              onClick={select}
              onKeyDown={onKeyDown}
              role="button"
              tabIndex={0}
            />
            <path
              aria-hidden="true"
              className={`state-machine-edge-hit ${muted ? "muted" : ""}`}
              d={path}
              onClick={select}
            >
              <title>{transition.condition || transitionTypeLabels[transition.type]}</title>
            </path>
          </g>
        );
      })}
    </svg>
  );
}

function transitionPath(
  from: StateMachineLayoutNode,
  to: StateMachineLayoutNode,
  index: number,
  count: number,
) {
  const offset = (index - (count - 1) / 2) * 14;
  if (from.id === to.id) {
    const x = from.x + from.width * 0.72;
    const y = from.y;
    const loopY = Math.max(12, y - 46 - offset);
    return `M ${x} ${y} C ${x + 40 + offset} ${loopY}, ${x - 20 + offset} ${loopY}, ${from.x + from.width * 0.38} ${y}`;
  }
  const forward = to.x >= from.x;
  const startX = forward ? from.x + from.width : from.x;
  const endX = forward ? to.x : to.x + to.width;
  const startY = from.y + from.height / 2 + offset;
  const endY = to.y + to.height / 2 + offset;
  if (forward) {
    const control = Math.max(42, Math.abs(endX - startX) * 0.5);
    return `M ${startX} ${startY} C ${startX + control} ${startY}, ${endX - control} ${endY}, ${endX} ${endY}`;
  }
  const arcY = Math.max(18, Math.min(from.y, to.y) - 28 - index * 12);
  return `M ${startX} ${startY} C ${startX - 58} ${arcY}, ${endX + 58} ${arcY}, ${endX} ${endY}`;
}

function StateNodeThumbnail({
  assetPath,
  entry,
  libraryDir,
}: {
  assetPath?: string;
  entry?: Pick<KnowledgeEntry, "id" | "templateId">;
  libraryDir: string;
}) {
  const [source, setSource] = useState("");
  useEffect(() => {
    let cancelled = false;
    if (!assetPath) {
      setSource("");
      return undefined;
    }
    void loadLibraryAsset(
      libraryDir,
      resolveStateMachineAssetPath(assetPath, entry),
    )
      .then((next) => {
        if (!cancelled) setSource(next);
      })
      .catch(() => {
        if (!cancelled) setSource("");
      });
    return () => {
      cancelled = true;
    };
  }, [assetPath, entry?.id, entry?.templateId, libraryDir]);
  return source ? <img alt="" aria-hidden="true" src={source} /> : <CircleDot size={20} />;
}

function StateDetail({
  editable,
  entry,
  isDefault,
  libraryDir,
  onDelete,
  onUpdate,
  state,
  warnings,
}: {
  editable: boolean;
  entry?: Pick<KnowledgeEntry, "id" | "templateId">;
  isDefault: boolean;
  libraryDir: string;
  onDelete: () => void;
  onUpdate: (state: StateMachineState) => void;
  state: StateMachineState;
  warnings: StateMachineValue["warnings"];
}) {
  const [selectedClipId, setSelectedClipId] = useState(state.animations[0]?.id ?? "");
  useEffect(() => {
    if (state.animations.some((clip) => clip.id === selectedClipId)) return;
    setSelectedClipId(state.animations[0]?.id ?? "");
  }, [selectedClipId, state]);
  const selectedClip = state.animations.find((clip) => clip.id === selectedClipId);

  function updateAction(action: StateMachineAction) {
    onUpdate({
      ...state,
      actions: state.actions.map((item) => (item.id === action.id ? action : item)),
    });
  }

  function addAction() {
    const id = nextAvailableId("action", state.actions.map((action) => action.id));
    onUpdate({
      ...state,
      actions: [
        ...state.actions,
        { id, phase: "enter", category: "行为", summary: "新行为" },
      ],
    });
  }

  function updateEffect(effect: StateMachineParameterEffect) {
    onUpdate({
      ...state,
      parameterEffects: state.parameterEffects.map((item) =>
        item.id === effect.id ? effect : item,
      ),
    });
  }

  function addEffect() {
    const id = nextAvailableId(
      "parameter",
      state.parameterEffects.map((effect) => effect.id),
    );
    onUpdate({
      ...state,
      parameterEffects: [
        ...state.parameterEffects,
        {
          id,
          parameter: "参数",
          operation: "读取",
          timing: "update",
          description: "参数影响",
        },
      ],
    });
  }

  return (
    <div className="state-machine-detail">
      <header className="state-machine-detail-heading">
        <div>
          <span>{isDefault ? "默认状态" : "状态"}</span>
          {editable ? (
            <input
              aria-label="状态名称"
              value={state.label}
              onChange={(event) => onUpdate({ ...state, label: event.target.value })}
            />
          ) : (
            <strong>{state.label}</strong>
          )}
          {!editable && state.summary && <p>{state.summary}</p>}
        </div>
        {editable && (
          <button className="danger-ghost" onClick={onDelete} title="删除状态" type="button">
            <Trash2 size={15} />
          </button>
        )}
      </header>
      {editable && (
        <textarea
          className="state-machine-summary-input"
          placeholder="状态摘要"
          value={state.summary ?? ""}
          onChange={(event) => onUpdate({ ...state, summary: event.target.value })}
        />
      )}

      <ComparisonAnnotations comparisons={state.comparisons} />

      <div className="state-machine-detail-grid">
        <section className="state-machine-animation-panel">
          <div className="state-machine-section-heading">
            <strong>动画</strong>
            {selectedClip && (
              <span>
                {selectedClip.sampleRate} FPS · {selectedClip.loop ? "循环" : "单次"}
              </span>
            )}
          </div>
          {state.animations.length > 1 && (
            <div className="state-machine-clip-tabs" role="tablist">
              {state.animations.map((clip) => (
                <button
                  aria-selected={clip.id === selectedClipId}
                  className={clip.id === selectedClipId ? "selected" : ""}
                  key={clip.id}
                  onClick={() => setSelectedClipId(clip.id)}
                  role="tab"
                  type="button"
                >
                  <span>{clip.track}</span>
                  {clip.label}
                </button>
              ))}
            </div>
          )}
          {selectedClip ? (
            <div>
              <StateAnimationPlayer clip={selectedClip} entry={entry} libraryDir={libraryDir} />
              <ComparisonAnnotations comparisons={selectedClip.comparisons} />
            </div>
          ) : (
            <div className="state-animation-empty">该状态没有关联动画</div>
          )}
        </section>

        <section className="state-machine-behavior-panel">
          <div className="state-machine-section-heading">
            <strong>状态行为</strong>
            {editable && (
              <button onClick={addAction} title="添加行为" type="button">
                <Plus size={14} />
              </button>
            )}
          </div>
          {state.actions.length ? (
            <div className="state-machine-action-list">
              {state.actions.map((action) =>
                <div className="state-machine-action-group" key={action.id}>
                  {editable ? (
                    <ActionEditor
                      action={action}
                      onDelete={() =>
                        onUpdate({
                          ...state,
                          actions: state.actions.filter((item) => item.id !== action.id),
                        })
                      }
                      onUpdate={updateAction}
                    />
                  ) : (
                    <div className="state-machine-action">
                      <span>{phaseLabels[action.phase]}</span>
                      <div>
                        <strong>{action.category}</strong>
                        <p>{action.summary}</p>
                        {action.details && <small>{action.details}</small>}
                      </div>
                    </div>
                  )}
                  <ComparisonAnnotations comparisons={action.comparisons} />
                </div>,
              )}
            </div>
          ) : (
            <div className="state-machine-detail-empty">暂无行为记录</div>
          )}
        </section>
      </div>

      <section className="state-machine-parameters">
        <div className="state-machine-section-heading">
          <strong>参数与运行时变化</strong>
          {editable && (
            <button onClick={addEffect} title="添加参数变化" type="button">
              <Plus size={14} />
            </button>
          )}
        </div>
        {state.parameterEffects.length ? (
          <div className="state-machine-parameter-table">
            {state.parameterEffects.map((effect) =>
              <div className="state-machine-parameter-group" key={effect.id}>
                {editable ? (
                  <ParameterEditor
                    effect={effect}
                    onDelete={() =>
                      onUpdate({
                        ...state,
                        parameterEffects: state.parameterEffects.filter(
                          (item) => item.id !== effect.id,
                        ),
                      })
                    }
                    onUpdate={updateEffect}
                  />
                ) : (
                  <div className="state-machine-parameter-row">
                    <strong>{effect.parameter}</strong>
                    <span>{effect.operation}</span>
                    <code>{effect.value || "-"}</code>
                    <p>{effect.description}</p>
                  </div>
                )}
                <ComparisonAnnotations comparisons={effect.comparisons} />
              </div>,
            )}
          </div>
        ) : (
          <div className="state-machine-detail-empty">暂无参数变化记录</div>
        )}
      </section>

      {warnings.length > 0 && (
        <section className="state-machine-state-warnings">
          {warnings.map((warning) => (
            <div key={warning.id}>
              <AlertTriangle size={15} />
              <span>
                <strong>{warning.title}</strong>
                {warning.description && `：${warning.description}`}
              </span>
            </div>
          ))}
        </section>
      )}
      <SourceReferences refs={state.sourceRefs} />
    </div>
  );
}

function TransitionDetail({
  editable,
  machine,
  onDelete,
  onUpdate,
  transition,
}: {
  editable: boolean;
  machine: StateMachineValue;
  onDelete: () => void;
  onUpdate: (transition: StateMachineTransition) => void;
  transition: StateMachineTransition;
}) {
  const labelFor = (id: string) =>
    id === stateMachineEntryId
      ? "入口"
      : id === stateMachineAnyId
        ? "任意状态"
        : id === stateMachineTerminalId
          ? "结束 / 销毁"
          : machine.states.find((state) => state.id === id)?.label ?? id;
  if (editable) {
    return (
      <div className="state-machine-detail state-machine-transition-editor">
        <header className="state-machine-detail-heading">
          <div>
            <span>状态转换</span>
            <strong>{labelFor(transition.from)} → {labelFor(transition.to)}</strong>
          </div>
          <button className="danger-ghost" onClick={onDelete} title="删除转换" type="button">
            <Trash2 size={15} />
          </button>
        </header>
        <div className="state-machine-transition-fields">
          <label>
            从
            <select
              value={transition.from}
              onChange={(event) => onUpdate({ ...transition, from: event.target.value })}
            >
              <option value={stateMachineAnyId}>任意状态</option>
              {machine.states.map((state) => (
                <option key={state.id} value={state.id}>{state.label}</option>
              ))}
            </select>
          </label>
          <label>
            到
            <select
              value={transition.to}
              onChange={(event) => onUpdate({ ...transition, to: event.target.value })}
            >
              {machine.states.map((state) => (
                <option key={state.id} value={state.id}>{state.label}</option>
              ))}
              <option value={stateMachineTerminalId}>结束 / 销毁</option>
            </select>
          </label>
          <label>
            类型
            <select
              value={transition.type}
              onChange={(event) =>
                onUpdate({
                  ...transition,
                  type: event.target.value as StateMachineTransition["type"],
                })
              }
            >
              {Object.entries(transitionTypeLabels).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
          <label>
            范围
            <select
              value={transition.scope}
              onChange={(event) =>
                onUpdate({
                  ...transition,
                  scope: event.target.value as StateMachineTransition["scope"],
                })
              }
            >
              <option value="both">本地与网络</option>
              <option value="local">仅本地</option>
              <option value="network">仅网络</option>
            </select>
          </label>
        </div>
        <textarea
          aria-label="转换条件"
          value={transition.condition}
          onChange={(event) => onUpdate({ ...transition, condition: event.target.value })}
        />
        <ComparisonAnnotations comparisons={transition.comparisons} />
      </div>
    );
  }
  return (
    <div className="state-machine-detail state-machine-transition-detail">
      <header className="state-machine-detail-heading">
        <div>
          <span>{transitionTypeLabels[transition.type]}转换</span>
          <strong>{labelFor(transition.from)} → {labelFor(transition.to)}</strong>
        </div>
        <span className={`state-machine-scope scope-${transition.scope}`}>
          {transition.scope === "both"
            ? "本地 / 网络"
            : transition.scope === "local"
              ? "仅本地"
              : "仅网络"}
        </span>
      </header>
      <p className="state-machine-transition-condition">
        {transition.condition || "无附加条件"}
      </p>
      <ComparisonAnnotations comparisons={transition.comparisons} />
      <SourceReferences refs={transition.sourceRefs} />
    </div>
  );
}

function ComparisonAnnotations({
  comparisons,
  title,
}: {
  comparisons?: StateMachineComparison[];
  title?: string;
}) {
  if (!comparisons?.length) return null;
  return (
    <section className="state-machine-comparisons">
      {title && (
        <div className="state-machine-comparison-heading">
          <GitCompareArrows size={15} />
          <strong>{title}</strong>
        </div>
      )}
      {comparisons.map((comparison) => (
        <div
          className={`state-machine-comparison comparison-${comparison.status}`}
          key={comparison.id}
        >
          <ComparisonStatusIcon status={comparison.status} />
          <div>
            <span className="state-machine-comparison-title">
              <strong>{comparison.label}</strong>
              <small>{comparisonStatusLabels[comparison.status]}</small>
            </span>
            <dl>
              <div>
                <dt>策划</dt>
                <dd>{comparison.designValue}</dd>
              </div>
              {comparison.implementationValue && (
                <div>
                  <dt>实现</dt>
                  <dd>{comparison.implementationValue}</dd>
                </div>
              )}
            </dl>
            {comparison.note && <p>{comparison.note}</p>}
          </div>
        </div>
      ))}
    </section>
  );
}

function ComparisonStatusIcon({ status }: { status: StateMachineComparisonStatus }) {
  if (status === "match") return <CircleCheck aria-label="策划一致" size={15} />;
  if (status === "missing") return <SearchX aria-label="未找到实现" size={15} />;
  if (status === "unverified") return <CircleHelp aria-label="待确认" size={15} />;
  return <AlertTriangle aria-label="策划与实现有差异" size={15} />;
}

function stateComparisons(state: StateMachineState) {
  return [
    ...(state.comparisons ?? []),
    ...state.animations.flatMap((clip) => clip.comparisons ?? []),
    ...state.actions.flatMap((action) => action.comparisons ?? []),
    ...state.parameterEffects.flatMap((effect) => effect.comparisons ?? []),
  ];
}

function mostSignificantComparison(comparisons: StateMachineComparison[] | undefined) {
  const statuses = new Set((comparisons ?? []).map((comparison) => comparison.status));
  if (statuses.has("missing")) return "missing" as const;
  if (statuses.has("mismatch")) return "mismatch" as const;
  if (statuses.has("unverified")) return "unverified" as const;
  if (statuses.has("match")) return "match" as const;
  return undefined;
}

function countComparisons(machine: StateMachineValue) {
  return (
    (machine.comparisons?.length ?? 0) +
    machine.states.reduce((total, state) => total + stateComparisons(state).length, 0) +
    machine.transitions.reduce(
      (total, transition) => total + (transition.comparisons?.length ?? 0),
      0,
    )
  );
}

function StateAnimationPlayer({
  clip,
  entry,
  libraryDir,
}: {
  clip: StateMachineAnimationClip;
  entry?: Pick<KnowledgeEntry, "id" | "templateId">;
  libraryDir: string;
}) {
  const [frameIndex, setFrameIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [sources, setSources] = useState<string[]>([]);
  const [documentVisible, setDocumentVisible] = useState(!document.hidden);
  const [inViewport, setInViewport] = useState(true);
  const rootRef = useRef<HTMLDivElement>(null);
  const frames = clip.frames;

  useEffect(() => {
    setFrameIndex(0);
    setPlaying(true);
  }, [clip.id]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all(
      frames.map((frame) =>
        loadLibraryAsset(
          libraryDir,
          resolveStateMachineAssetPath(frame.assetPath, entry),
        ).catch(() => frame.assetPath),
      ),
    ).then((next) => {
      if (!cancelled) setSources(next);
    });
    return () => {
      cancelled = true;
    };
  }, [entry?.id, entry?.templateId, frames, libraryDir]);

  useEffect(() => {
    const onVisibility = () => setDocumentVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    if (!rootRef.current || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(
      ([item]) => setInViewport(item?.isIntersecting ?? true),
      { rootMargin: "80px" },
    );
    observer.observe(rootRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!playing || !documentVisible || !inViewport || frames.length < 2) return undefined;
    const duration = frames[frameIndex]?.durationMs || Math.round(1000 / clip.sampleRate);
    const timer = window.setTimeout(() => {
      setFrameIndex((current) => {
        if (current < frames.length - 1) return current + 1;
        if (clip.loop) return 0;
        setPlaying(false);
        return current;
      });
    }, duration);
    return () => window.clearTimeout(timer);
  }, [clip.loop, clip.sampleRate, documentVisible, frameIndex, frames, inViewport, playing]);

  const frame = frames[frameIndex];
  const source = sources[frameIndex] ?? "";
  const scale = frameScale(frames);
  const imageStyle = frame
    ? frameImageStyle(frame, scale)
    : undefined;

  function previousFrame() {
    setPlaying(false);
    setFrameIndex((current) => (current > 0 ? current - 1 : frames.length - 1));
  }

  function nextFrame() {
    setPlaying(false);
    setFrameIndex((current) => (current + 1) % Math.max(1, frames.length));
  }

  return (
    <div className="state-animation-player" ref={rootRef}>
      <div className="state-animation-stage">
        {source ? (
          <img alt={clip.label} src={source} style={imageStyle} />
        ) : (
          <span>{frames.length ? "正在载入动画" : "没有动画帧"}</span>
        )}
      </div>
      <div className="state-animation-controls">
        <button onClick={previousFrame} title="上一帧" type="button">
          <SkipBack size={16} />
        </button>
        <button
          className="state-animation-play"
          disabled={frames.length < 2}
          onClick={() => setPlaying((current) => !current)}
          title={playing ? "暂停" : "播放"}
          type="button"
        >
          {playing ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <button onClick={nextFrame} title="下一帧" type="button">
          <SkipForward size={16} />
        </button>
        <button
          onClick={() => {
            setFrameIndex(0);
            setPlaying(true);
          }}
          title="从头播放"
          type="button"
        >
          <RotateCcw size={15} />
        </button>
        <span>{frames.length ? `${frameIndex + 1} / ${frames.length}` : "0 / 0"}</span>
      </div>
    </div>
  );
}

function ActionEditor({
  action,
  onDelete,
  onUpdate,
}: {
  action: StateMachineAction;
  onDelete: () => void;
  onUpdate: (action: StateMachineAction) => void;
}) {
  return (
    <div className="state-machine-action-editor">
      <select
        aria-label="行为阶段"
        value={action.phase}
        onChange={(event) =>
          onUpdate({ ...action, phase: event.target.value as StateMachineActionPhase })
        }
      >
        {Object.entries(phaseLabels).map(([value, label]) => (
          <option key={value} value={value}>{label}</option>
        ))}
      </select>
      <input
        aria-label="行为类别"
        value={action.category}
        onChange={(event) => onUpdate({ ...action, category: event.target.value })}
      />
      <input
        aria-label="行为摘要"
        value={action.summary}
        onChange={(event) => onUpdate({ ...action, summary: event.target.value })}
      />
      <button onClick={onDelete} title="删除行为" type="button"><Trash2 size={14} /></button>
    </div>
  );
}

function ParameterEditor({
  effect,
  onDelete,
  onUpdate,
}: {
  effect: StateMachineParameterEffect;
  onDelete: () => void;
  onUpdate: (effect: StateMachineParameterEffect) => void;
}) {
  return (
    <div className="state-machine-parameter-editor">
      <input
        aria-label="参数"
        value={effect.parameter}
        onChange={(event) => onUpdate({ ...effect, parameter: event.target.value })}
      />
      <input
        aria-label="操作"
        value={effect.operation}
        onChange={(event) => onUpdate({ ...effect, operation: event.target.value })}
      />
      <input
        aria-label="值"
        value={effect.value ?? ""}
        onChange={(event) => onUpdate({ ...effect, value: event.target.value })}
      />
      <input
        aria-label="参数影响"
        value={effect.description}
        onChange={(event) => onUpdate({ ...effect, description: event.target.value })}
      />
      <button onClick={onDelete} title="删除参数变化" type="button"><Trash2 size={14} /></button>
    </div>
  );
}

function SourceReferences({ refs }: { refs?: StateMachineState["sourceRefs"] }) {
  if (!refs?.length) return null;
  return (
    <details className="state-machine-sources">
      <summary>证据来源（{refs.length}）</summary>
      {refs.map((ref, index) => (
        <div key={`${ref.path}-${ref.symbol ?? ""}-${index}`}>
          <strong>{ref.label}</strong>
          <code>{ref.path}{ref.symbol ? `#${ref.symbol}` : ""}{ref.line ? `:${ref.line}` : ""}</code>
        </div>
      ))}
    </details>
  );
}

function withImplicitEntryTransition(machine: StateMachineValue) {
  if (
    !machine.defaultStateId ||
    machine.transitions.some((transition) => transition.from === stateMachineEntryId)
  ) {
    return machine.transitions;
  }
  return [
    {
      id: "__implicit-entry__",
      from: stateMachineEntryId,
      to: machine.defaultStateId,
      condition: "默认状态",
      type: "default" as const,
      scope: "both" as const,
    },
    ...machine.transitions,
  ];
}

function resolveStateMachineAssetPath(
  value: string,
  entry?: Pick<KnowledgeEntry, "id" | "templateId">,
) {
  if (/^(data:|blob:|https?:)/.test(value)) return value;
  const normalized = value.replace(/\\/g, "/").replace(/^(\.\/)+/, "");
  const withoutParentPrefix = normalized.replace(/^(\.\.\/)+/, "");
  if (withoutParentPrefix.startsWith("entries/")) return withoutParentPrefix;
  if (entry && withoutParentPrefix.startsWith("assets/")) {
    return `entries/${entry.templateId}/${entry.id}/${withoutParentPrefix}`;
  }
  return withoutParentPrefix;
}

function frameScale(frames: StateMachineAnimationFrame[]) {
  const maxWidth = Math.max(1, ...frames.map((frame) => frame.width ?? 48));
  const maxHeight = Math.max(1, ...frames.map((frame) => frame.height ?? 48));
  return Math.max(1, Math.min(4, Math.floor(220 / maxWidth), Math.floor(126 / maxHeight)));
}

function frameImageStyle(
  frame: StateMachineAnimationFrame,
  scale: number,
): CSSProperties {
  if (!frame.width || !frame.height) return {};
  const width = frame.width * scale;
  const height = frame.height * scale;
  const pivotX = frame.pivotX ?? 0.5;
  const pivotY = frame.pivotY ?? 0.5;
  return {
    bottom: `calc(32% - ${pivotY * height}px)`,
    height,
    left: `calc(50% - ${pivotX * width}px)`,
    position: "absolute",
    width,
  };
}

function nextAvailableId(prefix: string, ids: string[]) {
  const existing = new Set(ids);
  let index = ids.length + 1;
  while (existing.has(`${prefix}-${index}`)) index += 1;
  return `${prefix}-${index}`;
}
