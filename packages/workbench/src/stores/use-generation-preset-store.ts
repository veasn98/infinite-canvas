import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import localforage from "localforage";
import type { AiConfig } from "./use-config-store";

export const imagePresetKeys = ["quality", "size", "background", "count"] as const;
export const videoPresetKeys = ["vquality", "videoSize", "videoSeconds", "videoGenerateAudio", "videoWatermark", "videoMode"] as const;
export type PresetKind = "image" | "video";
export type PresetKey = typeof imagePresetKeys[number] | typeof videoPresetKeys[number];
export type GenerationPreset = { id: string; name: string; kind: PresetKind; values: Partial<Record<PresetKey, string>> };

export function presetValues(kind: PresetKind, config: AiConfig) {
    return Object.fromEntries((kind === "image" ? imagePresetKeys : videoPresetKeys).map((key) => [key, config[key]]));
}

export const useGenerationPresetStore = create<{
    presets: GenerationPreset[];
    save: (preset: GenerationPreset) => void;
    remove: (id: string) => void;
}>()(persist((set) => ({
    presets: [],
    save: (preset) => set((state) => ({ presets: state.presets.some((item) => item.id === preset.id) ? state.presets.map((item) => item.id === preset.id ? preset : item) : [...state.presets, preset] })),
    remove: (id) => set((state) => ({ presets: state.presets.filter((item) => item.id !== id) })),
}), {
    name: "infinite-canvas-v1:generation-presets",
    storage: createJSONStorage(() => localforage),
    partialize: ({ presets }) => ({ presets }),
}));
