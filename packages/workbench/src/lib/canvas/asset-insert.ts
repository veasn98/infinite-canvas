import { commitHostTransaction } from "@workbench/lib/canvas/host-transaction";
import { nanoid } from "nanoid";
import type { CanvasAssetInput, CanvasSnapshot, PluginCommand } from "@infinite-canvas/plugin-sdk";
import { canvasInsertAsset, commands, nodeOpenPanel } from "@infinite-canvas/plugin-sdk/builtin";
import { CanvasNodeType, type CanvasNodeData, type Position } from "@infinite-canvas/shared/canvas/schema/canvas";
import { findGridGroupAt } from "@infinite-canvas/shared/canvas/ops/groups";
import { NODE_DEFAULT_SIZE } from "@infinite-canvas/shared/canvas/schema/node-specs";
import { PluginError } from "@infinite-canvas/shared/plugins";
import type { CanvasDocumentOp } from "@infinite-canvas/shared/canvas/ops/apply";
import { executeCommand } from "@workbench/lib/plugins/commands";
import { builtinPlugin } from "@workbench/lib/plugins/registry";
import { cloneCanvasFragment } from "./node-copy";
import { createCanvasNode } from "./canvas-node-factory";
import { findNearbyNodePosition } from "./canvas-node-placement";
import { fitNodeSize } from "./canvas-node-size";
import type { CanvasSession } from "./canvas-session";

export function registerCanvasAssetInsert(session: CanvasSession) {
    const contribution: PluginCommand<{ asset: CanvasAssetInput; position: Position; referenceTargetId?: string }, CanvasSnapshot> = {
        command: canvasInsertAsset,
        title: "插入素材",
        run: async ({ asset, position, referenceTargetId }, context) => {
            context.signal.throwIfAborted();
            if (session.signal.aborted || context.canvas?.projectId !== session.projectId) throw new PluginError("PLUGIN_PROJECT_CHANGED");
            const canvas = context.canvas;
            const signal = AbortSignal.any([context.signal, session.signal]);
            if (asset.kind === "group") {
                if (referenceTargetId !== undefined) throw new PluginError("PLUGIN_OPERATION_FAILED");
                const { nodes, connections } = cloneCanvasFragment(asset.graph, position, true, (bounds) => findNearbyNodePosition(bounds, canvas.getNodes()));
                const group = nodes.find((item) => item.type === CanvasNodeType.Group);
                if (!group) throw new PluginError("PLUGIN_NOT_FOUND");
                group.title = asset.title;
                await commitHostTransaction(canvas, [
                    ...nodes.map((node) => ({ type: "add_node" as const, node })),
                    ...connections.map((connection) => ({ type: "connect_nodes" as const, connection })),
                ], { selection: { nodeIds: [group.id], connectionId: null } });
                await session.flush();
                signal.throwIfAborted();
                return canvas.getSnapshot();
            }
            let node: CanvasNodeData;
            if (asset.kind === "text") {
                node = {
                    ...createCanvasNode(asset.nodeType ?? CanvasNodeType.Text, position, asset.nodeType ? { prompt: asset.content, composerContent: asset.content } : { content: asset.content, status: "success" }),
                    title: asset.title || asset.content.slice(0, 32) || "Assistant Text",
                };
            } else {
                const size = asset.kind === "image" ? fitNodeSize(asset.width, asset.height)
                    : asset.kind === "audio" ? { width: NODE_DEFAULT_SIZE[CanvasNodeType.Audio].width, height: NODE_DEFAULT_SIZE[CanvasNodeType.Audio].height }
                        : fitNodeSize(asset.width || NODE_DEFAULT_SIZE[CanvasNodeType.Video].width, asset.height || NODE_DEFAULT_SIZE[CanvasNodeType.Video].height, 420, 420);
                node = {
                    id: nanoid(),
                    type: asset.kind === "image" ? asset.nodeType ?? CanvasNodeType.Image : asset.kind === "audio" ? CanvasNodeType.Audio : CanvasNodeType.Video,
                    title: asset.kind === "image" ? asset.title.slice(0, 32) || "Generated Image" : asset.title,
                    position: { x: position.x - size.width / 2, y: position.y - size.height / 2 },
                    ...size,
                    metadata: { content: asset.url, storageKey: asset.storageKey, status: "success", naturalWidth: asset.width, naturalHeight: asset.height, bytes: asset.bytes, mimeType: asset.mimeType, ...(asset.kind === "image" ? { prompt: asset.title, ...(asset.nodeType && { mediaKind: "image" as const }) } : {}) },
                };
            }
            const ops: CanvasDocumentOp[] = [{ type: "add_node", node }];
            if (referenceTargetId !== undefined) {
                const target = canvas.getNodes().find((item) => item.id === referenceTargetId);
                if (!target) throw new PluginError("PLUGIN_NOT_FOUND");
                node.metadata = { ...node.metadata, referenceOnly: true };
                ops.push({ type: "connect_nodes", connection: { id: nanoid(), fromNodeId: node.id, toNodeId: target.id } });
            }
            const group = referenceTargetId === undefined && findGridGroupAt(position, canvas.getNodes());
            if (group) node.metadata = { ...node.metadata, groupId: group.id };
            else if (referenceTargetId === undefined) node.position = findNearbyNodePosition(node, canvas.getNodes());
            commitHostTransaction(canvas, ops, referenceTargetId === undefined ? { selection: { nodeIds: [node.id], connectionId: null } } : undefined);
            signal.throwIfAborted();
            if (referenceTargetId === undefined && asset.kind === "image") await executeCommand(nodeOpenPanel, { nodeId: node.id }, { scope: context.scope, signal, session });
            signal.throwIfAborted();
            return canvas.getSnapshot();
        },
    };
    return builtinPlugin.extensions.contribute(commands, { id: canvasInsertAsset.id, value: contribution });
}
