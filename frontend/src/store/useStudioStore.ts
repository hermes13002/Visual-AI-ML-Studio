import { create } from "zustand";
import type { PhaseId } from "../types/experiment";

export type BottomDrawerTab = "session_log" | "quality_issues";

interface StudioStoreState {
  activeSessionId: string | null;
  selectedPhase: PhaseId;
  leftSidebarOpen: boolean;
  rightPanelOpen: boolean;
  bottomDrawerOpen: boolean;
  bottomDrawerTab: BottomDrawerTab;
  cleaningFocusColumn: string | null;
  setActiveSessionId: (sessionId: string | null) => void;
  setSelectedPhase: (phase: PhaseId) => void;
  setCleaningFocusColumn: (col: string | null) => void;
  toggleLeftSidebar: () => void;
  toggleRightPanel: () => void;
  toggleBottomDrawer: (tab?: BottomDrawerTab) => void;
  setBottomDrawerOpen: (open: boolean) => void;
}

export const useStudioStore = create<StudioStoreState>((set) => ({
  activeSessionId: null,
  selectedPhase: "data_understanding",
  leftSidebarOpen: true,
  rightPanelOpen: true,
  bottomDrawerOpen: false,
  bottomDrawerTab: "session_log",
  cleaningFocusColumn: null,
  setActiveSessionId: (sessionId) => set({ activeSessionId: sessionId }),
  setSelectedPhase: (phase) => set({ selectedPhase: phase }),
  setCleaningFocusColumn: (col) => set({ cleaningFocusColumn: col }),
  toggleLeftSidebar: () => set((s) => ({ leftSidebarOpen: !s.leftSidebarOpen })),
  toggleRightPanel: () => set((s) => ({ rightPanelOpen: !s.rightPanelOpen })),
  toggleBottomDrawer: (tab) =>
    set((s) => {
      if (tab && (!s.bottomDrawerOpen || s.bottomDrawerTab !== tab)) {
        return { bottomDrawerOpen: true, bottomDrawerTab: tab };
      }
      return { bottomDrawerOpen: !s.bottomDrawerOpen };
    }),
  setBottomDrawerOpen: (open) => set({ bottomDrawerOpen: open }),
}));
