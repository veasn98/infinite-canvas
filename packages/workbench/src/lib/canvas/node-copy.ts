import { nanoid } from "nanoid";
import { formatConfigReference, parseComposerTokens } from "@infinite-canvas/shared/canvas/config-references";
import type { CanvasClipboardFragment, ReadonlyCanvasNode } from "@infinite-canvas/plugin-sdk";
import { CanvasNodeType, type CanvasGraph, type CanvasNodeData, type Position } from "@infinite-canvas/shared/canvas/schema/canvas";

export function cloneCanvasFragment(fragment: Pick<CanvasClipboardFragment, "nodes" | "connections">, position: Position, preserveTitles = false, place: (bounds: Pick<CanvasNodeData, "type" | "position" | "width" | "height">) => Position = (bounds) => bounds.position): CanvasGraph {
    const bounds = fragment.nodes.reduce((rect, node) => ({
        left: Math.min(rect.left, node.position.x),
        top: Math.min(rect.top, node.position.y),
        right: Math.max(rect.right, node.position.x + node.width),
        bottom: Math.max(rect.bottom, node.position.y + node.height),
    }), { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity });
    const origin = place({ type: CanvasNodeType.Group, width: bounds.right - bounds.left, height: bounds.bottom - bounds.top, position: { x: position.x - (bounds.right - bounds.left) / 2, y: position.y - (bounds.bottom - bounds.top) / 2 } });
    const dx = origin.x - bounds.left;
    const dy = origin.y - bounds.top;
    const ids = new Map(fragment.nodes.map((node) => [node.id, nanoid()]));
    const nodes = fragment.nodes.map((source) => {
        const node = cloneNodeForCopy(source);
        let metadata = node.metadata;
        if (node.type === CanvasNodeType.Group && metadata?.groupFreeRect) {
            const rect = metadata.groupFreeRect;
            metadata = { ...metadata, groupFreeRect: { ...rect, position: { x: rect.position.x + dx, y: rect.position.y + dy } } };
        }
        if (metadata?.groupId !== undefined) metadata = { ...metadata, groupId: ids.get(metadata.groupId) };
        if (metadata && ["text", "image", "video", "audio"].includes(node.type)) {
            for (const field of ["composerContent", "prompt"] as const) {
                const value: string | undefined = metadata[field];
                if (value === undefined) continue;
                const content: string = parseComposerTokens(value).map((token) => {
                    const id = token.type === "reference" ? ids.get(token.nodeId) : undefined;
                    return id === undefined ? token.value : formatConfigReference(id);
                }).join("");
                if (content !== value) metadata = { ...metadata, [field]: content };
            }
        }
        return {
            ...node,
            id: ids.get(node.id)!,
            title: preserveTitles || node.title.endsWith(" Copy") ? node.title : `${node.title} Copy`,
            position: { x: node.position.x + dx, y: node.position.y + dy },
            metadata,
        };
    });
    const connections = fragment.connections.map((connection) => ({
        ...connection,
        id: nanoid(),
        fromNodeId: ids.get(connection.fromNodeId) ?? connection.fromNodeId,
        toNodeId: ids.get(connection.toNodeId)!,
    }));
    return { nodes, connections };
}

/** 复制只分离宿主运行状态；调用方按不可变节点提交，原素材与插件业务数据可共享。 */
export function cloneNodeForCopy(node: ReadonlyCanvasNode): CanvasNodeData {
    const original = node as CanvasNodeData;
    const metadata = original.metadata;
    if (!metadata) return original;
    const hasTask = "tasks" in metadata || "webVideoSubmissionId" in metadata || "webVideoTask" in metadata;
    const loadingImages = metadata.images?.some((image) => image.status === "loading");
    const loadingTexts = metadata.texts?.some((text) => text.status === "loading");
    if (!hasTask && metadata.status !== "loading" && !loadingImages && !loadingTexts) return original;

    const next = { ...metadata };
    delete next.tasks;
    delete next.webVideoSubmissionId;
    delete next.webVideoTask;
    if (loadingImages) next.images = metadata.images!.map((image) => {
        if (image.status !== "loading") return image;
        const slot = { ...image };
        slot.status = slot.storageKey || slot.content ? "success" : "idle";
        delete slot.errorDetails;
        return slot;
    });
    if (loadingTexts) next.texts = metadata.texts!.map((text) => {
        if (text.status !== "loading") return text;
        const slot = { ...text, status: "idle" as const };
        delete slot.errorDetails;
        return slot;
    });
    if (next.status === "loading") {
        const primary = next.images?.find((image) => image.id === next.primaryImageId) ?? next.texts?.find((text) => text.id === next.primaryTextId) ?? next.images?.[0] ?? next.texts?.[0];
        const hasMedia = Boolean(next.storageKey || ([CanvasNodeType.Image, CanvasNodeType.Video, CanvasNodeType.Audio].some((type) => type === node.type) && next.content));
        next.status = primary?.status ?? (hasMedia ? "success" : "idle");
        if (next.status === "error" && primary?.errorDetails) next.errorDetails = primary.errorDetails;
        else delete next.errorDetails;
    }
    return { ...original, metadata: next };
}
