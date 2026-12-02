import { useLayoutEffect, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import { X } from "lucide-react";
import type { CanvasSession } from "@workbench/lib/canvas/canvas-session";
import type { CanvasViewController } from "@workbench/lib/canvas/canvas-view";
import { bindHostActions } from "@workbench/lib/canvas/host-actions";
import { canvasThemes } from "@workbench/lib/canvas-theme";
import { useThemeStore } from "@workbench/stores/use-theme-store";
import { canvasBindings, canvasShortcutActions, canvasShortcutFromEvent, isCanvasModifier, useCanvasShortcutStore, type CanvasShortcutAction } from "@workbench/stores/use-canvas-shortcut-store";
import { CanvasTopBar } from "./canvas-top-bar";
import { CanvasZoomControls } from "./canvas-zoom-controls";

const actions = Object.keys(canvasShortcutActions) as CanvasShortcutAction[];

export function CanvasChrome({ session, view }: { session: CanvasSession; view: CanvasViewController }) {
    const [open, setOpen] = useState(false);
    const opener = useRef<HTMLElement | null>(null);
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    useLayoutEffect(() => bindHostActions(session, { canvasOpenShortcuts: () => setOpen(true) }), [session]);

    return <>
        <CanvasTopBar canvasScope={view.scope} />
        <CanvasZoomControls session={session} view={view} shortcutsOpen={open} />
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-[1000] bg-black/45" />
                <Dialog.Content aria-describedby={undefined} data-canvas-shortcuts-ignore
                    onEscapeKeyDown={(event) => {
                        if (document.activeElement?.hasAttribute("data-recording-shortcut")) event.preventDefault();
                    }}
                    onOpenAutoFocus={() => { opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; }}
                    onCloseAutoFocus={(event) => {
                        event.preventDefault();
                        if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
                    }}
                    className="workbench-dialog fixed left-1/2 top-1/2 z-[1000] flex max-h-[calc(100dvh_-_16px)] w-[calc(100%_-_16px)] max-w-[520px] -translate-x-1/2 -translate-y-1/2 flex-col rounded-lg bg-(--workbench-elevated-panel) px-6 py-5 text-(--workbench-elevated-text) outline-none">
                    <Dialog.Title className="mb-2 shrink-0 text-base font-semibold">快捷键</Dialog.Title>
                    <Dialog.Close aria-label="关闭" className="absolute right-3 top-3 grid size-8 cursor-pointer place-items-center rounded text-current/50 transition hover:bg-muted hover:text-current"><X aria-hidden className="size-5" /></Dialog.Close>
                    <div className="thin-scrollbar min-h-0 space-y-2 overflow-y-auto border-t pt-4 text-sm" style={{ borderColor: theme.node.stroke }}>
                        {open && <CanvasShortcutEditor />}
                    </div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    </>;
}

function CanvasShortcutEditor() {
    const bindings = useCanvasShortcutStore((state) => state.bindings);
    const setBindings = useCanvasShortcutStore((state) => state.setBindings);
    const resetAll = useCanvasShortcutStore((state) => state.resetAll);
    const [recording, setRecording] = useState<{ action: CanvasShortcutAction; index: number } | null>(null);
    const [error, setError] = useState("");

    const save = (action: CanvasShortcutAction, next: string[]) => {
        const conflict = actions.find((other) => other !== action
            && !((action === "temporaryTool" && other === "addToSelection") || (action === "addToSelection" && other === "temporaryTool"))
            && canvasBindings(other, bindings).some((shortcut) => next.includes(shortcut)));
        if (conflict) {
            setError(`该按键已用于「${canvasShortcutActions[conflict].label}」。`);
            return;
        }
        setBindings(action, next);
        setRecording(null);
        setError("");
    };

    return <>
        <div className="flex items-start justify-between gap-3 pb-2">
            <p className="text-xs opacity-65">点击现有按键可修改，或为同一操作添加多个按键。</p>
            <button type="button" className="shrink-0 text-xs hover:underline" onClick={() => {
                resetAll(); setRecording(null); setError("");
            }}>恢复全部默认</button>
        </div>
        {actions.map((action) => {
            const shortcuts = canvasBindings(action, bindings);
            const active = recording?.action === action ? recording : null;
            const start = (index: number) => {
                setRecording({ action, index });
                setError("");
            };
            return <div key={action} className="space-y-2 rounded-lg border border-current/15 p-3">
                <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{canvasShortcutActions[action].label}</span>
                    <button type="button" className="text-xs opacity-70 hover:underline disabled:opacity-35"
                        disabled={shortcuts.join("|") === canvasShortcutActions[action].defaults.join("|")}
                        onClick={() => save(action, canvasShortcutActions[action].defaults)}>恢复默认</button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                    {shortcuts.map((shortcut, index) => <span key={shortcut} className="inline-flex items-center rounded-md border border-current/15">
                        <button type="button" className="px-2 py-1 text-xs hover:bg-current/10" onClick={() => start(index)}
                            aria-label={`修改${canvasShortcutActions[action].label}的 ${shortcut}`}>{shortcut}</button>
                        <button type="button" className="p-1 hover:bg-current/10" aria-label={`移除 ${shortcut}`} onClick={() => {
                            setBindings(action, shortcuts.filter((_, item) => item !== index));
                            setRecording(null); setError("");
                        }}><X className="size-3" /></button>
                    </span>)}
                    <button type="button" className="px-1 py-1 text-xs hover:underline" onClick={() => start(shortcuts.length)}>添加按键</button>
                </div>
                {active && <label className="flex flex-wrap items-center gap-2 text-xs">
                    {active.index < shortcuts.length ? `替换 ${shortcuts[active.index]}` : "录制新按键"}
                    <input key={active.index} autoFocus readOnly data-recording-shortcut placeholder="按下按键"
                        className="w-28 rounded-md border bg-transparent px-2 py-1"
                        onKeyDown={(event) => {
                            if (event.key === "Tab" || event.nativeEvent.isComposing) return;
                            event.preventDefault();
                            event.stopPropagation();
                            if (event.repeat) return;
                            const shortcut = canvasShortcutFromEvent(event.nativeEvent);
                            if (!shortcut) return;
                            if (action === "addToSelection" && !isCanvasModifier(shortcut)) {
                                setError("追加选择可设置 Ctrl、Alt、Shift 或 Cmd。");
                                return;
                            }
                            if (action === "temporaryTool" && shortcut.includes("+")) {
                                setError("临时切换需要设置一个可按住的单键。");
                                return;
                            }
                            if (action !== "temporaryTool" && action !== "addToSelection" && isCanvasModifier(shortcut)) return;
                            if (shortcuts.some((item, index) => item === shortcut && index !== active.index)) {
                                setError("这个按键已添加。");
                                return;
                            }
                            const next = [...shortcuts];
                            next[active.index] = shortcut;
                            save(action, next);
                        }} />
                    <button type="button" className="hover:underline" onClick={() => { setRecording(null); setError(""); }}>取消</button>
                </label>}
                {error && (active || !recording && action === actions[0]) && <p role="alert" className="text-xs text-destructive">{error}</p>}
            </div>;
        })}
        <p className="pt-2 text-xs opacity-65">滚轮缩放，空白处拖动框选，拖入媒体文件可上传到画布。</p>
    </>;
}
