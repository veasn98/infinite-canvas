import { useSyncExternalStore } from "react";
import { ChevronDown, ChevronRight, Group } from "lucide-react";
import type { CanvasNodeContentProps } from "@infinite-canvas/plugin-sdk";

import { toast } from "sonner";
import { getPluginErrorMessage } from "@infinite-canvas/shared/plugins";
import { workbenchMessageOptions } from "@workbench/components/ui/sonner";

export function GroupContent({ ctx }: CanvasNodeContentProps) {
    const { node, theme } = ctx;
    const snapshot = useSyncExternalStore(ctx.subscribe, ctx.getSnapshot);
    const childCount = snapshot.nodes.filter((item) => item.metadata?.groupId === node.id).length;
    const collapsed = node.metadata?.groupCollapsed === true;
    const label = collapsed ? "展开组" : "折叠组";
    const Chevron = collapsed ? ChevronRight : ChevronDown;
    return (
        <div className="pointer-events-none flex h-full w-full p-3">
            <div className="flex h-7 max-w-full items-center gap-2 px-1 text-xs font-medium" style={{ color: theme.node.text }}>
                <button
                    type="button"
                    className="pointer-events-auto grid size-6 shrink-0 place-items-center rounded hover:bg-current/10"
                    title={label}
                    aria-label={label}
                    aria-expanded={!collapsed}
                    onMouseDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                        event.stopPropagation();
                        const current = ctx.getNode(node.id);
                        if (!current) return;
                        void ctx.transact(
                            [{ type: "update_node", id: node.id, metadata: { groupCollapsed: !current.metadata?.groupCollapsed } }],
                            { selection: { nodeIds: [node.id], connectionId: null } },
                        ).catch((error) => {
                            if (!ctx.scope.signal.aborted) toast.error(getPluginErrorMessage(error), workbenchMessageOptions.error);
                        });
                    }}
                >
                    <Chevron className="size-4" />
                </button>
                <Group className="size-3.5 shrink-0" style={{ color: theme.node.muted }} />
                <span className="truncate">{node.title || "组"}</span>
                <span className="shrink-0 text-[11px] font-normal" style={{ color: theme.node.muted }}>
                    {`${childCount} 个节点`}
                </span>
            </div>
        </div>
    );
}
