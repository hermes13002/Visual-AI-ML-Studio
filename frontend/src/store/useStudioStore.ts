import { create } from "zustand";
import type { PhaseId } from "../types/experiment";

export type BottomDrawerTab = "session_log" | "quality_issues";
export type StudioTheme = "paper" | "dark";

function readInitialTheme(): StudioTheme {
  if (typeof window === "undefined") return "paper";
  const stored = window.localStorage.getItem("ml-studio-theme");
  return stored === "dark" ? "dark" : "paper";
}

interface StudioStoreState {
  theme: StudioTheme;
  activeSessionId: string | null;
  selectedPhase: PhaseId;
  leftSidebarOpen: boolean;
  rightPanelOpen: boolean;
  bottomDrawerOpen: boolean;
  bottomDrawerTab: BottomDrawerTab;
  cleaningFocusColumn: string | null;
  toggleTheme: () => void;
  setTheme: (theme: StudioTheme) => void;
  setActiveSessionId: (sessionId: string | null) => void;
  setSelectedPhase: (phase: PhaseId) => void;
  setCleaningFocusColumn: (col: string | null) => void;
  toggleLeftSidebar: () => void;
  toggleRightPanel: () => void;
  toggleBottomDrawer: (tab?: BottomDrawerTab) => void;
  setBottomDrawerOpen: (open: boolean) => void;
}

export const useStudioStore = create<StudioStoreState>((set) => ({
  theme: readInitialTheme(),
  activeSessionId: null,
  selectedPhase: "data_understanding",
  leftSidebarOpen: true,
  rightPanelOpen: true,
  bottomDrawerOpen: false,
  bottomDrawerTab: "session_log",
  cleaningFocusColumn: null,
  toggleTheme: () =>
    set((s) => {
      const next: StudioTheme = s.theme === "paper" ? "dark" : "paper";
      if (typeof window !== "undefined") {
        window.localStorage.setItem("ml-studio-theme", next);
      }
      return { theme: next };
    }),
  setTheme: (theme) => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem("ml-studio-theme", theme);
    }
    set({ theme });
  },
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
