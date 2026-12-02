import type { PluginAppearance } from "@infinite-canvas/plugin-sdk";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ThemeName = "light" | "dark";
type CanvasColors = { background?: string; grid?: string };

type ThemeStore = {
    baseTheme: ThemeName;
    theme: ThemeName;
    appearance: PluginAppearance | null;
    selection: string | null;
    canvasColors: CanvasColors;
    setTheme: (theme: ThemeName) => void;
    setCanvasColor: (part: keyof CanvasColors, color: string) => void;
    resetCanvasColors: () => void;
};

export const useThemeStore = create<ThemeStore>()(
    persist(
        (set) => ({
            baseTheme: "dark",
            theme: "dark",
            appearance: null,
            selection: null,
            canvasColors: {},
            setTheme: (baseTheme) => set({ baseTheme, selection: null }),
            setCanvasColor: (part, color) => {
                if (/^#[\da-f]{6}$/i.test(color)) set((state) => ({ canvasColors: { ...state.canvasColors, [part]: color } }));
            },
            resetCanvasColors: () => set({ canvasColors: {} }),
        }),
        { name: "infinite-canvas-v1:theme_store", version: 1, partialize: ({ baseTheme, selection, canvasColors }) => ({ baseTheme, selection, canvasColors }) },
    ),
);
