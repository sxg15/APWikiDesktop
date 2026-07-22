export interface EntryLocation {
  templateId: string;
  entryId: string;
}

export interface EntryNavigationTab {
  id: string;
  location: EntryLocation;
  backStack: EntryLocation[];
  forwardStack: EntryLocation[];
}

export interface EntryVisit {
  location: EntryLocation;
  visitedAt: number;
}

export interface EntryNavigationState {
  tabs: EntryNavigationTab[];
  activeTabId: string;
  history: EntryVisit[];
}

const historyLimit = 100;

export function emptyEntryNavigationState(): EntryNavigationState {
  return { tabs: [], activeTabId: "", history: [] };
}

export function activeEntryNavigationTab(state: EntryNavigationState) {
  return state.tabs.find((tab) => tab.id === state.activeTabId);
}

export function activeEntryLocation(state: EntryNavigationState) {
  return activeEntryNavigationTab(state)?.location;
}

export function openEntryNavigationTab(
  state: EntryNavigationState,
  location: EntryLocation,
  tabId: string,
  visitedAt: number,
): EntryNavigationState {
  const nextTab: EntryNavigationTab = {
    id: tabId,
    location,
    backStack: [],
    forwardStack: [],
  };
  return recordVisit(
    {
      ...state,
      tabs: [...state.tabs.filter((tab) => tab.id !== tabId), nextTab],
      activeTabId: tabId,
    },
    location,
    visitedAt,
  );
}

export function navigateActiveEntryTab(
  state: EntryNavigationState,
  location: EntryLocation,
  tabId: string,
  visitedAt: number,
): EntryNavigationState {
  const activeTab = activeEntryNavigationTab(state);
  if (!activeTab) {
    return openEntryNavigationTab(state, location, tabId, visitedAt);
  }
  if (sameEntryLocation(activeTab.location, location)) {
    return recordVisit(state, location, visitedAt);
  }
  return recordVisit(
    {
      ...state,
      tabs: state.tabs.map((tab) =>
        tab.id === activeTab.id
          ? {
              ...tab,
              location,
              backStack: [...tab.backStack, tab.location],
              forwardStack: [],
            }
          : tab,
      ),
    },
    location,
    visitedAt,
  );
}

export function goBackInEntryTab(
  state: EntryNavigationState,
  visitedAt: number,
): EntryNavigationState {
  const activeTab = activeEntryNavigationTab(state);
  const location = activeTab?.backStack[activeTab.backStack.length - 1];
  if (!activeTab || !location) return state;
  return recordVisit(
    {
      ...state,
      tabs: state.tabs.map((tab) =>
        tab.id === activeTab.id
          ? {
              ...tab,
              location,
              backStack: tab.backStack.slice(0, -1),
              forwardStack: [tab.location, ...tab.forwardStack],
            }
          : tab,
      ),
    },
    location,
    visitedAt,
  );
}

export function goForwardInEntryTab(
  state: EntryNavigationState,
  visitedAt: number,
): EntryNavigationState {
  const activeTab = activeEntryNavigationTab(state);
  const [location, ...remainingForward] = activeTab?.forwardStack ?? [];
  if (!activeTab || !location) return state;
  return recordVisit(
    {
      ...state,
      tabs: state.tabs.map((tab) =>
        tab.id === activeTab.id
          ? {
              ...tab,
              location,
              backStack: [...tab.backStack, tab.location],
              forwardStack: remainingForward,
            }
          : tab,
      ),
    },
    location,
    visitedAt,
  );
}

export function activateEntryNavigationTab(
  state: EntryNavigationState,
  tabId: string,
  visitedAt: number,
): EntryNavigationState {
  const tab = state.tabs.find((item) => item.id === tabId);
  if (!tab) return state;
  return recordVisit({ ...state, activeTabId: tabId }, tab.location, visitedAt);
}

export function closeEntryNavigationTab(
  state: EntryNavigationState,
  tabId: string,
): EntryNavigationState {
  const index = state.tabs.findIndex((tab) => tab.id === tabId);
  if (index < 0) return state;
  const tabs = state.tabs.filter((tab) => tab.id !== tabId);
  if (state.activeTabId !== tabId) return { ...state, tabs };
  return {
    ...state,
    tabs,
    activeTabId: tabs[Math.min(index, tabs.length - 1)]?.id ?? "",
  };
}

export function suspendEntryNavigation(state: EntryNavigationState) {
  return { ...state, activeTabId: "" };
}

export function clearEntryNavigationHistory(state: EntryNavigationState) {
  return { ...state, history: [] };
}

export function pruneEntryNavigationState(
  state: EntryNavigationState,
  isValid: (location: EntryLocation) => boolean,
): EntryNavigationState {
  const tabs = state.tabs.flatMap((tab): EntryNavigationTab[] => {
    if (!isValid(tab.location)) return [];
    return [
      {
        ...tab,
        backStack: tab.backStack.filter(isValid),
        forwardStack: tab.forwardStack.filter(isValid),
      },
    ];
  });
  return {
    tabs,
    activeTabId: tabs.some((tab) => tab.id === state.activeTabId)
      ? state.activeTabId
      : tabs[0]?.id ?? "",
    history: state.history.filter((visit) => isValid(visit.location)),
  };
}

export function normalizeEntryNavigationState(value: unknown): EntryNavigationState {
  if (!isRecord(value)) return emptyEntryNavigationState();
  const seenTabIds = new Set<string>();
  const tabs = Array.isArray(value.tabs)
    ? value.tabs.flatMap((item): EntryNavigationTab[] => {
        if (!isRecord(item) || typeof item.id !== "string" || seenTabIds.has(item.id)) {
          return [];
        }
        const location = normalizeLocation(item.location);
        if (!location) return [];
        seenTabIds.add(item.id);
        return [{
          id: item.id,
          location,
          backStack: normalizeLocationList(item.backStack),
          forwardStack: normalizeLocationList(item.forwardStack),
        }];
      })
    : [];
  const history = Array.isArray(value.history)
    ? value.history.flatMap((item): EntryVisit[] => {
        if (!isRecord(item)) return [];
        const location = normalizeLocation(item.location);
        const visitedAt = Number(item.visitedAt);
        return location && Number.isFinite(visitedAt) ? [{ location, visitedAt }] : [];
      }).slice(0, historyLimit)
    : [];
  const activeTabId =
    typeof value.activeTabId === "string" &&
    tabs.some((tab) => tab.id === value.activeTabId)
      ? value.activeTabId
      : tabs[0]?.id ?? "";
  return { tabs, activeTabId, history };
}

export function sameEntryLocation(left: EntryLocation, right: EntryLocation) {
  return left.templateId === right.templateId && left.entryId === right.entryId;
}

export function navigationChangesTemplate(
  currentTemplateId: string,
  target: EntryLocation,
) {
  return currentTemplateId !== target.templateId;
}

function recordVisit(
  state: EntryNavigationState,
  location: EntryLocation,
  visitedAt: number,
): EntryNavigationState {
  const first = state.history[0];
  const history = first && sameEntryLocation(first.location, location)
    ? [{ location, visitedAt }, ...state.history.slice(1)]
    : [{ location, visitedAt }, ...state.history];
  return { ...state, history: history.slice(0, historyLimit) };
}

function normalizeLocation(value: unknown): EntryLocation | undefined {
  if (!isRecord(value)) return undefined;
  const templateId = typeof value.templateId === "string" ? value.templateId : "";
  const entryId = typeof value.entryId === "string" ? value.entryId : "";
  return templateId && entryId ? { templateId, entryId } : undefined;
}

function normalizeLocationList(value: unknown) {
  return Array.isArray(value)
    ? value.flatMap((item): EntryLocation[] => {
        const location = normalizeLocation(item);
        return location ? [location] : [];
      })
    : [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}
