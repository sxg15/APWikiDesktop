import test from "node:test";
import assert from "node:assert/strict";
import {
  buildStateMachineLayout,
  formatStateMachineAsMarkdown,
  normalizeStateMachineValue,
  stateMachineAnyId,
  stateMachineEntryId,
  stateMachineTerminalId,
} from "./stateMachine.ts";

function sampleMachine() {
  return {
    version: 1,
    defaultStateId: "idle",
    states: [
      {
        id: "idle",
        label: "待机",
        animations: [{
          id: "idle-clip",
          label: "Idle",
          track: "主体",
          sampleRate: 10,
          loop: true,
          frames: [{ assetPath: "idle.png", durationMs: 100, pivotX: 0.5, pivotY: 0 }],
        }],
        actions: [],
        parameterEffects: [],
      },
      { id: "chase", label: "追击", animations: [], actions: [], parameterEffects: [] },
    ],
    transitions: [
      { id: "entry", from: "entry", to: "idle", condition: "初始化", type: "default", scope: "both" },
      { id: "spot", from: "idle", to: "chase", condition: "发现目标", type: "condition", scope: "both" },
      { id: "force", from: "*", to: "idle", condition: "受力结束", type: "force", scope: "local" },
      { id: "destroy", from: "chase", to: "destroy", condition: "死亡", type: "terminal", scope: "both" },
    ],
    warnings: [],
  };
}

test("normalizes pseudo states and clamps animation metadata", () => {
  const normalized = normalizeStateMachineValue(sampleMachine());
  assert.equal(normalized.transitions[0].from, stateMachineEntryId);
  assert.equal(normalized.transitions[2].from, stateMachineAnyId);
  assert.equal(normalized.transitions[3].to, stateMachineTerminalId);
  assert.equal(normalized.states[0].animations[0].frames[0].pivotY, 0);
});

test("normalizes design comparisons at their visual targets", () => {
  const value = sampleMachine();
  value.comparisons = [{
    id: "health",
    label: "生命值",
    designValue: "5",
    implementationValue: "HitCount=3",
    status: "mismatch",
  }];
  value.states[0].comparisons = [{
    id: "movement",
    label: "移动",
    designValue: "不移动",
    implementationValue: "Velocity=0",
    status: "unexpected",
  }];
  const normalized = normalizeStateMachineValue(value);
  assert.equal(normalized.comparisons[0].status, "mismatch");
  assert.equal(normalized.states[0].comparisons[0].status, "unverified");
});

test("drops malformed endpoints without breaking the remaining machine", () => {
  const value = sampleMachine();
  value.transitions.push({
    id: "missing",
    from: "idle",
    to: "unknown",
    condition: "无效",
    type: "condition",
    scope: "both",
  });
  const normalized = normalizeStateMachineValue(value);
  assert.equal(normalized.transitions.length, 4);
  assert.equal(normalized.defaultStateId, "idle");
});

test("builds a stable layered layout including pseudo nodes", () => {
  const first = buildStateMachineLayout(sampleMachine());
  const second = buildStateMachineLayout(structuredClone(sampleMachine()));
  assert.deepEqual(second, first);
  assert.ok(first.nodes.find((node) => node.id === stateMachineEntryId));
  assert.ok(first.nodes.find((node) => node.id === stateMachineAnyId));
  assert.ok(first.nodes.find((node) => node.id === stateMachineTerminalId));
  assert.ok(first.width >= 420);
  assert.ok(first.height >= 240);
});

test("formats a readable Markdown fallback", () => {
  const machine = sampleMachine();
  const exported = formatStateMachineAsMarkdown(machine);
  assert.ok(exported.includes(machine.states[0].label));
  assert.ok(exported.includes(machine.states[1].label));
  assert.ok(exported.includes(machine.transitions[1].condition));
  assert.ok(exported.includes(machine.states[0].animations[0].label));
  const compared = structuredClone(machine);
  compared.comparisons = [{
    id: "health",
    label: "生命值",
    designValue: "5",
    implementationValue: "HitCount=3",
    status: "mismatch",
  }];
  const comparedExport = formatStateMachineAsMarkdown(compared);
  assert.ok(comparedExport.includes("策划对照"));
  assert.ok(comparedExport.includes("HitCount=3"));
});
