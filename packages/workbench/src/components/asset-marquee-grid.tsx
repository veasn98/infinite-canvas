import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { addsToCanvasSelection } from "@workbench/stores/use-canvas-shortcut-store";

export function AssetSelectionDot({ selected }: { selected: boolean }) {
    return <span aria-hidden className={`pointer-events-none absolute left-2 top-2 z-10 size-2 rounded-full border shadow-[0_0_0_1px_rgba(0,0,0,.55)] ${selected ? "border-emerald-500 bg-emerald-500" : "border-white bg-transparent"}`} />;
}

type Point = { x: number; y: number };
const LONG_PRESS_MS = 350;

export function AssetMarqueeGrid({ enabled, onSelect, className, children }: {
    enabled: boolean;
    onSelect: (ids: string[], additive: boolean) => void;
    className: string;
    children: ReactNode;
}) {
    const start = useRef<(Point & { pointer: number; assetId?: string }) | null>(null);
    const holdTimer = useRef<number | undefined>(undefined);
    const dragging = useRef(false);
    const suppressClick = useRef(false);
    const [box, setBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
    useEffect(() => () => window.clearTimeout(holdTimer.current), []);

    const update = (event: PointerEvent<HTMLDivElement>) => {
        const origin = start.current;
        if (!origin || origin.pointer !== event.pointerId) return;
        const { clientX: x, clientY: y, currentTarget: grid } = event;
        if (!dragging.current) {
            if (Math.hypot(x - origin.x, y - origin.y) < 5) return;
            window.clearTimeout(holdTimer.current);
            dragging.current = true;
            grid.setPointerCapture(event.pointerId);
        }
        const left = Math.min(x, origin.x);
        const top = Math.min(y, origin.y);
        const right = Math.max(x, origin.x);
        const bottom = Math.max(y, origin.y);
        const bounds = grid.getBoundingClientRect();
        setBox({ left: left - bounds.left, top: top - bounds.top, width: right - left, height: bottom - top });
        return Array.from(grid.querySelectorAll<HTMLElement>("[data-selectable-asset]")).flatMap((card) => {
            const rect = card.getBoundingClientRect();
            const id = card.dataset.selectableAsset;
            return id && left < rect.right && right > rect.left && top < rect.bottom && bottom > rect.top ? [id] : [];
        });
    };
    const reset = () => {
        window.clearTimeout(holdTimer.current);
        start.current = null;
        dragging.current = false;
        setBox(null);
    };

    return <div tabIndex={-1} className={`relative ${enabled ? "select-none" : ""} ${className}`}
        onDragStart={(event) => { if (enabled) event.preventDefault(); }}
        onPointerDown={(event) => {
            suppressClick.current = false;
            if (enabled && event.pointerType === "mouse" && event.button === 0) {
                const { currentTarget: grid, clientX: x, clientY: y, pointerId } = event;
                const card = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-selectable-asset]") : null;
                start.current = { x, y, pointer: pointerId, assetId: card?.dataset.selectableAsset };
                holdTimer.current = window.setTimeout(() => {
                    dragging.current = true;
                    grid.setPointerCapture(pointerId);
                }, LONG_PRESS_MS);
            }
        }}
        onPointerMove={(event) => { if (event.buttons & 1) update(event); else if (start.current) reset(); }}
        onPointerUp={(event) => {
            const origin = start.current;
            if (!origin || origin.pointer !== event.pointerId) return;
            if (enabled && dragging.current) {
                const moved = Math.hypot(event.clientX - origin.x, event.clientY - origin.y) >= 5;
                const ids = moved ? update(event) : origin.assetId ? [origin.assetId] : [];
                if (ids?.length || moved) {
                    event.currentTarget.focus({ preventScroll: true });
                    onSelect(ids ?? [], addsToCanvasSelection(event));
                }
                suppressClick.current = true;
            }
            reset();
        }}
        onPointerLeave={() => { if (start.current && !dragging.current) reset(); }}
        onPointerCancel={reset} onLostPointerCapture={reset}
        onClickCapture={(event) => {
            if (suppressClick.current && event.detail > 0) {
                event.preventDefault();
                event.stopPropagation();
                suppressClick.current = false;
            }
        }}>
        {children}
        {box && <div aria-hidden className="pointer-events-none absolute z-20 border border-blue-500 bg-blue-500/20" style={box} />}
    </div>;
}
