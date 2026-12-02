import { create } from "zustand";
import { persist } from "zustand/middleware";

export const canvasShortcutActions = {
    returnHome: { label: "返回主页", defaults: ["Alt+Shift+H"] },
    selectAll: { label: "全选节点", defaults: ["Ctrl+A", "Cmd+A"] },
    copy: { label: "复制节点", defaults: ["Ctrl+C", "Cmd+C"] },
    paste: { label: "粘贴到画布", defaults: ["Ctrl+V", "Cmd+V"] },
    group: { label: "将选中节点打组", defaults: ["Ctrl+G", "Cmd+G"] },
    ungroup: { label: "解散选中的组", defaults: ["Ctrl+Shift+G", "Shift+Cmd+G"] },
    undo: { label: "撤销", defaults: ["Ctrl+Z", "Cmd+Z"] },
    redo: { label: "重做", defaults: ["Ctrl+Shift+Z", "Shift+Cmd+Z", "Ctrl+Y", "Cmd+Y"] },
    deleteSelection: { label: "删除选中项", defaults: ["Delete", "Backspace"] },
    cancelSelection: { label: "取消选择并关闭画布浮层", defaults: ["Escape"] },
    temporaryTool: { label: "按住临时切换选择 / 移动", defaults: ["Ctrl", "Space"] },
    addToSelection: { label: "按住并点击追加选择", defaults: ["Shift", "Cmd", "Ctrl"] },
};
export type CanvasShortcutAction = keyof typeof canvasShortcutActions;
type Overrides = Partial<Record<CanvasShortcutAction, string[]>>;
type ShortcutStore = {
    bindings: Overrides;
    setBindings: (action: CanvasShortcutAction, shortcuts: string[]) => void;
    resetAll: () => void;
};

export const useCanvasShortcutStore = create<ShortcutStore>()(persist((set) => ({
    bindings: {},
    setBindings: (action, shortcuts) => set((state) => {
        const bindings = { ...state.bindings };
        const { defaults } = canvasShortcutActions[action];
        if (shortcuts.length === defaults.length && shortcuts.every((shortcut, index) => shortcut === defaults[index])) {
            delete bindings[action];
        } else {
            bindings[action] = shortcuts;
        }
        return { bindings };
    }),
    resetAll: () => set({ bindings: {} }),
}), {
    name: "infinite-canvas:shortcuts",
    version: 1,
    migrate: (persisted) => {
        const old = persisted as { returnHome?: string | null } | undefined;
        return { bindings: old?.returnHome === undefined ? {} : { returnHome: old.returnHome ? [old.returnHome] : [] } };
    },
    partialize: ({ bindings }) => ({ bindings }),
}));

const modifiers = { Control: "Ctrl", Alt: "Alt", Shift: "Shift", Meta: "Cmd" } as const;

export function canvasShortcutFromEvent(event: KeyboardEvent) {
    const modifier = modifiers[event.key as keyof typeof modifiers];
    if (modifier) return modifier;
    if (["Tab", "Unidentified", "Dead", "Process"].includes(event.key) || !event.code || event.getModifierState("AltGraph")) return null;
    const key = event.code.replace(/^(Key|Digit)(?=[A-Z0-9]$)/, "");
    return [event.ctrlKey && "Ctrl", event.altKey && "Alt", event.shiftKey && "Shift", event.metaKey && "Cmd", key].filter(Boolean).join("+");
}

export function canvasBindings(action: CanvasShortcutAction, bindings = useCanvasShortcutStore.getState().bindings) {
    return bindings[action] ?? canvasShortcutActions[action].defaults;
}

export function matchesCanvasShortcut(event: KeyboardEvent, action: CanvasShortcutAction) {
    const shortcut = canvasShortcutFromEvent(event);
    return shortcut !== null && canvasBindings(action).includes(shortcut);
}

export function addsToCanvasSelection(event: Pick<MouseEvent, "ctrlKey" | "altKey" | "shiftKey" | "metaKey">, marquee = false) {
    const bindings = canvasBindings("addToSelection");
    const defaultMarquee = marquee && useCanvasShortcutStore.getState().bindings.addToSelection === undefined;
    return event.shiftKey && bindings.includes("Shift") || !defaultMarquee &&
        (event.ctrlKey && bindings.includes("Ctrl") || event.altKey && bindings.includes("Alt") || event.metaKey && bindings.includes("Cmd"));
}

export function isCanvasModifier(shortcut: string) {
    return Object.values(modifiers).some((modifier) => modifier === shortcut);
}

export function isCanvasShortcutExcluded(target: EventTarget | null) {
    return target instanceof Element &&
        Boolean(target.closest("input,textarea,select,[contenteditable]:not([contenteditable='false']),[data-canvas-no-zoom],[data-canvas-shortcuts-ignore],[role='dialog'],[role='alertdialog'],[role='menu'],[role='listbox']"));
}
