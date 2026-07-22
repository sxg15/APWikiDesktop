import test from "node:test";
import assert from "node:assert/strict";
import {
  activateEntryNavigationTab,
  activeEntryLocation,
  closeEntryNavigationTab,
  emptyEntryNavigationState,
  goBackInEntryTab,
  goForwardInEntryTab,
  navigateActiveEntryTab,
  navigationChangesTemplate,
  normalizeEntryNavigationState,
  openEntryNavigationTab,
  pruneEntryNavigationState,
} from "./entryNavigation.ts";

const a = { templateId: "type", entryId: "a" };
const b = { templateId: "type", entryId: "b" };
const c = { templateId: "other", entryId: "c" };

test("only changes the active group when navigation crosses templates", () => {
  assert.equal(navigationChangesTemplate("type", b), false);
  assert.equal(navigationChangesTemplate("type", c), true);
});

test("keeps independent back and forward stacks for each tab", () => {
  let state = openEntryNavigationTab(emptyEntryNavigationState(), a, "tab-a", 1);
  state = navigateActiveEntryTab(state, b, "unused", 2);
  state = openEntryNavigationTab(state, c, "tab-c", 3);
  state = activateEntryNavigationTab(state, "tab-a", 4);
  state = goBackInEntryTab(state, 5);
  assert.deepEqual(activeEntryLocation(state), a);
  state = goForwardInEntryTab(state, 6);
  assert.deepEqual(activeEntryLocation(state), b);
  assert.deepEqual(state.tabs.find((tab) => tab.id === "tab-c").location, c);
});

test("a new navigation after going back clears the forward stack", () => {
  let state = openEntryNavigationTab(emptyEntryNavigationState(), a, "tab", 1);
  state = navigateActiveEntryTab(state, b, "unused", 2);
  state = goBackInEntryTab(state, 3);
  state = navigateActiveEntryTab(state, c, "unused", 4);
  assert.deepEqual(activeEntryLocation(state), c);
  assert.equal(state.tabs[0].forwardStack.length, 0);
  assert.deepEqual(goForwardInEntryTab(state, 5), state);
});

test("closing the active tab activates its nearest neighbor", () => {
  let state = openEntryNavigationTab(emptyEntryNavigationState(), a, "one", 1);
  state = openEntryNavigationTab(state, b, "two", 2);
  state = openEntryNavigationTab(state, c, "three", 3);
  state = activateEntryNavigationTab(state, "two", 4);
  state = closeEntryNavigationTab(state, "two");
  assert.equal(state.activeTabId, "three");
  assert.deepEqual(activeEntryLocation(state), c);
});

test("normalization and pruning discard stale or malformed locations", () => {
  const normalized = normalizeEntryNavigationState({
    activeTabId: "tab",
    tabs: [
      { id: "tab", location: a, backStack: [c, {}], forwardStack: [] },
      { id: "broken", location: {}, backStack: [], forwardStack: [] },
    ],
    history: [
      { location: a, visitedAt: 2 },
      { location: c, visitedAt: 1 },
      { location: {}, visitedAt: "never" },
    ],
  });
  const state = pruneEntryNavigationState(
    normalized,
    (location) => location.entryId !== "c",
  );
  assert.equal(state.tabs.length, 1);
  assert.equal(state.tabs[0].backStack.length, 0);
  assert.deepEqual(state.history.map((visit) => visit.location), [a]);
});
