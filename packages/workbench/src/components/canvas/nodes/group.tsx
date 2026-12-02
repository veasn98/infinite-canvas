import { useEffect, useMemo, useSyncExternalStore } from "react";
import { FileText, Group, Image as ImageIcon, Music2, Video } from "lucide-react";
import type { CanvasNodeContentProps } from "@infinite-canvas/plugin-sdk";


import { readNodeResource } from "@workbench/lib/canvas/node-registry";
import { getImagePreviewRevision, loadImagePreview, previewUrlFor, subscribeImagePreviews } from "@workbench/services/image-storage";

export function GroupContent({ ctx }: CanvasNodeContentProps) {
    const { node, theme } = ctx;
    const snapshot = useSyncExternalStore(ctx.subscribe, ctx.getSnapshot);
    const members = useMemo(() => snapshot.nodes.filter((item) => item.metadata?.groupId === node.id), [snapshot.nodes, node.id]);
    const childCount = members.length;
    const collapsed = node.metadata?.groupCollapsed === true;
    const previews = useMemo(() => collapsed ? members.slice(0, 3).map((member) => ({
        member, resource: readNodeResource(member, "render", ctx.scope),
    })) : [], [collapsed, members, ctx.scope]);
    useEffect(() => {
        for (const { resource } of previews) {
            if (resource?.kind === "image") void loadImagePreview(resource.storageKey).catch((error) => console.error("[canvas] group preview", error));
        }
    }, [previews]);
    useSyncExternalStore(subscribeImagePreviews, getImagePreviewRevision);

    if (collapsed) return (
        <div className="flex size-full flex-col gap-2 p-2.5" style={{ color: theme.node.text }}>
            <span className="shrink-0 truncate px-1 text-xs font-medium">{node.title || "组"}</span>
            <div className="flex min-h-0 flex-1 gap-1 overflow-hidden rounded-xl" style={{ background: theme.toolbar.activeBg }}>
                {previews.map(({ member, resource }) => {
                    const kind = resource?.kind || member.type;
                    const source = resource?.kind === "image" ? previewUrlFor(resource.storageKey) || resource.url : undefined;
                    const Icon = kind === "image" || kind === "character" || kind === "scene" ? ImageIcon : kind === "video" ? Video : kind === "audio" ? Music2 : FileText;
                    return <div key={member.id} title={member.title} className="grid min-w-0 flex-1 place-items-center overflow-hidden">
                        {source ? <img src={source} alt={member.title} draggable={false} className="size-full min-h-0 object-contain" /> : <Icon className="size-5 opacity-50" />}
                    </div>;
                })}
            </div>
            <span className="flex shrink-0 items-center gap-1.5 px-1 text-[11px]" style={{ color: theme.node.muted }}>
                <Group className="size-3.5" />包含 {childCount} 项内容
            </span>
        </div>
    );
    return (
        <div className="pointer-events-none flex h-full w-full p-3">
            <div className="flex h-7 max-w-full items-center gap-2 px-1 text-xs font-medium" style={{ color: theme.node.text }}>
                <Group className="size-3.5 shrink-0" style={{ color: theme.node.muted }} />
                <span className="truncate">{node.title || "组"}</span>
                <span className="shrink-0 text-[11px] font-normal" style={{ color: theme.node.muted }}>
                    {`${childCount} 个节点`}
                </span>
            </div>
        </div>
    );
}
