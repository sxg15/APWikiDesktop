import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, History, Plus, X } from "lucide-react";
import type { EntryLocation, EntryVisit } from "./entryNavigation";

export interface EntryNavigationTabView {
  id: string;
  label: string;
}

export interface EntryVisitView extends EntryVisit {
  label: string;
  templateLabel: string;
}

export function EntryNavigationBar({
  activeTabId,
  canGoBack,
  canGoForward,
  history,
  tabs,
  onActivateTab,
  onBack,
  onClearHistory,
  onCloseTab,
  onForward,
  onHistorySelect,
  onNewTab,
}: {
  activeTabId: string;
  canGoBack: boolean;
  canGoForward: boolean;
  history: EntryVisitView[];
  tabs: EntryNavigationTabView[];
  onActivateTab: (tabId: string) => void;
  onBack: () => void;
  onClearHistory: () => void;
  onCloseTab: (tabId: string) => void;
  onForward: () => void;
  onHistorySelect: (location: EntryLocation) => void;
  onNewTab: () => void;
}) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyMenuWidth, setHistoryMenuWidth] = useState(360);
  const historyRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!historyOpen || !historyRef.current) return;
    const workspace = historyRef.current.closest<HTMLElement>(".workspace");
    if (!workspace) return;
    const updateWidth = () => {
      const triggerRect = historyRef.current?.getBoundingClientRect();
      const workspaceRect = workspace.getBoundingClientRect();
      if (!triggerRect) return;
      setHistoryMenuWidth(
        Math.max(180, Math.min(360, Math.floor(workspaceRect.right - triggerRect.left - 10))),
      );
    };
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(workspace);
    return () => observer.disconnect();
  }, [historyOpen]);

  useEffect(() => {
    if (!historyOpen) return;
    const close = (event: PointerEvent) => {
      if (!historyRef.current?.contains(event.target as Node)) setHistoryOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setHistoryOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [historyOpen]);

  return (
    <div className="entry-navigation-bar">
      <div className="entry-navigation-actions">
        <button disabled={!canGoBack} onClick={onBack} title="后退 (Alt+左方向键)">
          <ArrowLeft size={17} />
        </button>
        <button disabled={!canGoForward} onClick={onForward} title="前进 (Alt+右方向键)">
          <ArrowRight size={17} />
        </button>
        <div className="entry-history-shell" ref={historyRef}>
          <button
            aria-expanded={historyOpen}
            className={historyOpen ? "active" : ""}
            onClick={() => setHistoryOpen((current) => !current)}
            title="历史记录"
          >
            <History size={17} />
          </button>
          {historyOpen && (
            <div className="entry-history-menu" style={{ width: historyMenuWidth }}>
              <div className="entry-history-heading">
                <strong>历史记录</strong>
                <button
                  disabled={!history.length}
                  onClick={onClearHistory}
                  type="button"
                >
                  清空
                </button>
              </div>
              <div className="entry-history-list">
                {history.length ? history.slice(0, 30).map((visit, index) => (
                  <button
                    key={`${visit.location.templateId}-${visit.location.entryId}-${visit.visitedAt}-${index}`}
                    onClick={() => {
                      onHistorySelect(visit.location);
                      setHistoryOpen(false);
                    }}
                    type="button"
                  >
                    <span>
                      <strong>{visit.label}</strong>
                      <small>{visit.templateLabel}</small>
                    </span>
                    <time dateTime={new Date(visit.visitedAt).toISOString()}>
                      {formatVisitedAt(visit.visitedAt)}
                    </time>
                  </button>
                )) : (
                  <p>暂无访问记录</p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="entry-tab-strip">
        {tabs.map((tab) => (
          <div className={`entry-tab ${tab.id === activeTabId ? "active" : ""}`} key={tab.id}>
            <button onClick={() => onActivateTab(tab.id)} title={tab.label} type="button">
              <span>{tab.label}</span>
            </button>
            <button
              aria-label={`关闭 ${tab.label}`}
              className="entry-tab-close"
              onClick={() => onCloseTab(tab.id)}
              title="关闭标签页 (Ctrl+W)"
              type="button"
            >
              <X size={13} />
            </button>
          </div>
        ))}
      </div>

      <button
        className="entry-new-tab"
        disabled={!activeTabId}
        onClick={onNewTab}
        title="在新标签页中打开 (Ctrl+T)"
        type="button"
      >
        <Plus size={17} />
      </button>
    </div>
  );
}

function formatVisitedAt(value: number) {
  const date = new Date(value);
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  return new Intl.DateTimeFormat("zh-CN", sameDay
    ? { hour: "2-digit", minute: "2-digit" }
    : { month: "2-digit", day: "2-digit" }
  ).format(date);
}
