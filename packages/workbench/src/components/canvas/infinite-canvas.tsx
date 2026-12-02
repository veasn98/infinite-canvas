import React, { useEffect, useRef, useState } from "react";

import { canvasThemes, type CanvasBackgroundMode } from "@workbench/lib/canvas-theme";
import { isCanvasShortcutExcluded, matchesCanvasShortcut } from "@workbench/stores/use-canvas-shortcut-store";
import { useThemeStore } from "@workbench/stores/use-theme-store";
import type { ViewportTransform } from "@workbench/types/canvas";

type InfiniteCanvasProps = {
    containerRef: React.RefObject<HTMLDivElement | null>;
    viewport: ViewportTransform;
    tool: "select" | "pan";
    backgroundMode?: CanvasBackgroundMode;
    onViewportChange: (viewport: ViewportTransform) => void;
    onCanvasMouseDown?: (event: React.PointerEvent<HTMLDivElement>) => void;
    onCanvasDeselect?: () => void;
    onCanvasDoubleClick?: (event: React.MouseEvent<HTMLDivElement>) => void;
    onContextMenu?: (event: React.MouseEvent) => void;
    onDrop?: (event: React.DragEvent<HTMLDivElement>) => void;
    children: React.ReactNode;
};

const navigationBoundary = "[data-canvas-no-zoom],[role='dialog'],[role='alertdialog'],[role='menu'],[role='listbox']";

export function InfiniteCanvas({ containerRef, viewport, tool, backgroundMode = "lines", onViewportChange, onCanvasMouseDown, onCanvasDeselect, onCanvasDoubleClick, onContextMenu, onDrop, children }: InfiniteCanvasProps) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    const panState = useRef({
        isPanning: false,
        button: -1,
        pointerId: -1,
        startX: 0,
        startY: 0,
        initialX: 0,
        initialY: 0,
        hasMoved: false,
        startedOnBackground: false,
    });
    const rightPressTarget = useRef<Element | null>(null);
    const openingCanvasMenu = useRef(false);
    const scaleRef = useRef(viewport.k);
    const frameRef = useRef<number | null>(null);
    const nextViewportRef = useRef<ViewportTransform | null>(null);
    const [temporaryTool, setTemporaryTool] = useState(false);
    const [isPanning, setIsPanning] = useState(false);

    useEffect(() => {
        scaleRef.current = viewport.k;
    }, [viewport.k]);

    useEffect(
        () => () => {
            if (frameRef.current) cancelAnimationFrame(frameRef.current);
        },
        [],
    );

    useEffect(() => {
        const heldKeys = new Set<string>();
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.defaultPrevented || event.isComposing || isCanvasShortcutExcluded(event.target)
                || !matchesCanvasShortcut(event, "temporaryTool")) return;
            if (event.target instanceof Element && event.target.closest("button, a") && ["Space", "Enter"].includes(event.code)) return;
            if (event.key !== "Control" && event.key !== "Alt" && event.key !== "Shift" && event.key !== "Meta") event.preventDefault();
            if (event.repeat) return;
            heldKeys.add(event.code);
            setTemporaryTool(true);
        };

        const handleKeyUp = (event: KeyboardEvent) => {
            if (heldKeys.delete(event.code)) setTemporaryTool(heldKeys.size > 0);
        };

        const handleBlur = () => {
            heldKeys.clear();
            setTemporaryTool(false);
            panState.current.isPanning = false;
            rightPressTarget.current = null;
            setIsPanning(false);
            document.body.style.cursor = "";
        };

        window.addEventListener("keydown", handleKeyDown);
        window.addEventListener("keyup", handleKeyUp);
        window.addEventListener("blur", handleBlur);
        return () => {
            window.removeEventListener("keydown", handleKeyDown);
            window.removeEventListener("keyup", handleKeyUp);
            window.removeEventListener("blur", handleBlur);
        };
    }, []);

    useEffect(() => () => { if (panState.current.isPanning) document.body.style.cursor = ""; }, []);

    const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
        const target = event.target instanceof Element ? event.target : null;
        // Portal 的 React 事件会沿组件树回到画布；只有画布 DOM 内的事件才调整视口。
        if (!target || !event.currentTarget.contains(target) || target.closest(navigationBoundary)) return;

        const delta = -event.deltaY;
        const factor = Math.pow(1.1, delta / 100);
        const newScale = Math.min(Math.max(viewport.k * factor, 0.05), 5);
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;

        const mouseX = event.clientX - rect.left;
        const mouseY = event.clientY - rect.top;
        const worldX = (mouseX - viewport.x) / viewport.k;
        const worldY = (mouseY - viewport.y) / viewport.k;

        onViewportChange({
            x: mouseX - worldX * newScale,
            y: mouseY - worldY * newScale,
            k: newScale,
        });
    };

    const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>, secondary = false) => {
        if (secondary !== (event.button === 2) || panState.current.isPanning) return;

        const target = event.target instanceof Element ? event.target : null;
        if (!target || !event.currentTarget.contains(target) || target.closest(navigationBoundary)) return;
        if (target?.closest("[data-connection-create-menu]")) return;
        const isBackgroundClick = !target?.closest("[data-node-id],[data-connection-id]");
        const activeTool = temporaryTool ? (tool === "select" ? "pan" : "select") : tool;
        const shouldPan = secondary || event.button === 1 || (event.button === 0 && activeTool === "pan" && isBackgroundClick);

        if (shouldPan) {
            event.preventDefault();
            if (secondary) rightPressTarget.current = target;
            event.currentTarget.setPointerCapture(event.pointerId);
            panState.current = {
                isPanning: true,
                button: event.button,
                pointerId: event.pointerId,
                startX: event.clientX,
                startY: event.clientY,
                initialX: viewport.x,
                initialY: viewport.y,
                hasMoved: false,
                startedOnBackground: isBackgroundClick,
            };
            if (!secondary) {
                setIsPanning(true);
                document.body.style.cursor = "grabbing";
            }
            return;
        }

        if (event.button === 0 && isBackgroundClick) {
            event.preventDefault();
            event.currentTarget.focus({ preventScroll: true });
            event.currentTarget.setPointerCapture(event.pointerId);
            onCanvasMouseDown?.(event);
        }
    };

    const handleDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
        const target = event.target instanceof Element ? event.target : null;
        if (!target || !event.currentTarget.contains(target) || target.closest(navigationBoundary) || target.closest("[data-node-id],[data-connection-id]")) return;
        onCanvasDoubleClick?.(event);
    };

    useEffect(() => {
        const handlePointerMove = (event: PointerEvent) => {
            if (!panState.current.isPanning || panState.current.pointerId !== event.pointerId) return;

            const dx = event.clientX - panState.current.startX;
            const dy = event.clientY - panState.current.startY;
            if (!panState.current.hasMoved && Math.hypot(dx, dy) > 3) {
                panState.current.hasMoved = true;
                if (panState.current.button === 2) {

                    setIsPanning(true);
                    document.body.style.cursor = "grabbing";
                }
            }
            if (panState.current.button === 2 && !panState.current.hasMoved) return;

            nextViewportRef.current = {
                x: panState.current.initialX + dx,
                y: panState.current.initialY + dy,
                k: scaleRef.current,
            };
            if (frameRef.current) return;
            frameRef.current = requestAnimationFrame(() => {
                frameRef.current = null;
                if (nextViewportRef.current) onViewportChange(nextViewportRef.current);
            });
        };

        const handlePointerUp = (event: PointerEvent) => {
            if (!panState.current.isPanning || panState.current.pointerId !== event.pointerId) return;

            if (event.type === "pointerup" && panState.current.button !== 2 && !panState.current.hasMoved && panState.current.startedOnBackground) {
                onCanvasDeselect?.();
            }
            panState.current.isPanning = false;
            const menuTarget = rightPressTarget.current;
            rightPressTarget.current = null;
            setIsPanning(false);
            document.body.style.cursor = "";
            const distance = Math.hypot(event.clientX - panState.current.startX, event.clientY - panState.current.startY);
            if (event.type !== "pointerup" || panState.current.hasMoved || distance > 3 || !menuTarget?.isConnected) return;

            // Decide whether to open the menu at release, even if the browser fires contextmenu on press.
            openingCanvasMenu.current = true;
            try {
                menuTarget.dispatchEvent(new MouseEvent("contextmenu", {
                    bubbles: true, cancelable: true, button: 2,
                    clientX: event.clientX, clientY: event.clientY,
                    shiftKey: event.shiftKey, altKey: event.altKey, ctrlKey: event.ctrlKey, metaKey: event.metaKey,
                }));
            } finally {
                openingCanvasMenu.current = false;
            }
        };

        window.addEventListener("pointermove", handlePointerMove);
        window.addEventListener("pointerup", handlePointerUp);
        window.addEventListener("pointercancel", handlePointerUp);
        return () => {
            window.removeEventListener("pointermove", handlePointerMove);
            window.removeEventListener("pointerup", handlePointerUp);
            window.removeEventListener("pointercancel", handlePointerUp);
        };
    }, [onCanvasDeselect, onViewportChange]);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;

        // Prevent canvas scrolling from moving the page while preserving native scrolling inside overlays and dialogs.
        const preventWheelScroll = (event: WheelEvent) => {
            const target = event.target instanceof Element ? event.target : null;
            if (target?.closest(navigationBoundary)) return;
            event.preventDefault();
        };
        container.addEventListener("wheel", preventWheelScroll, { passive: false });
        return () => container.removeEventListener("wheel", preventWheelScroll);
    }, [containerRef]);

    const activeTool = temporaryTool ? (tool === "select" ? "pan" : "select") : tool;
    const cursor = isPanning ? "grabbing" : activeTool === "pan" ? "grab" : undefined;

    return (
        <div
            ref={containerRef}
            tabIndex={-1}
            className="relative h-full w-full select-none overflow-hidden outline-none"
            style={{ background: theme.canvas.background, cursor }}
            onPointerDownCapture={(event) => handlePointerDown(event, true)}
            onPointerDown={(event) => handlePointerDown(event)}
            onMouseDownCapture={(event) => {
                if (event.button === 2 && rightPressTarget.current) event.preventDefault();
            }}
            onDoubleClick={handleDoubleClick}
            onWheel={handleWheel}
            onContextMenuCapture={(event) => {
                if (openingCanvasMenu.current || event.button !== 2) return;
                const target = event.target;
                if (!(target instanceof Element) || !event.currentTarget.contains(target) || target.closest(navigationBoundary)) return;
                event.preventDefault();
                event.stopPropagation();
            }}
            onContextMenu={onContextMenu}
            onDragOver={(event) => event.preventDefault()}
            onDrop={onDrop}
        >
            <CanvasGrid viewport={viewport} mode={backgroundMode} />
            <div
                className="absolute origin-top-left"
                style={{
                    transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.k})`,
                }}
            >
                {children}
            </div>
        </div>
    );
}

function CanvasGrid({ viewport, mode }: { viewport: ViewportTransform; mode: CanvasBackgroundMode }) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    if (mode === "blank") return null;

    const gridSize = 48 * viewport.k;
    const x = viewport.x % gridSize;
    const y = viewport.y % gridSize;
    const dotSize = viewport.k < 0.12 ? 0.8 : 1.15;
    const backgroundImage =
        mode === "dots" ? `radial-gradient(circle, ${theme.canvas.dot} ${dotSize}px, transparent ${dotSize + 0.2}px)` : `linear-gradient(${theme.canvas.line} 1px, transparent 1px), linear-gradient(90deg, ${theme.canvas.line} 1px, transparent 1px)`;

    return (
        <div
            className="pointer-events-none absolute inset-0 opacity-40"
            style={{
                backgroundImage,
                backgroundSize: `${gridSize}px ${gridSize}px`,
                backgroundPosition: `${x}px ${y}px`,
            }}
        />
    );
}
