import { CanvasNodeType, type CanvasNodeData, type CanvasConnection, type Position } from "../schema/canvas.js";

export function nodeBounds(nodes: CanvasNodeData[]) {
    return nodes.reduce(
        (acc, node) => ({
            left: Math.min(acc.left, node.position.x),
            top: Math.min(acc.top, node.position.y),
            right: Math.max(acc.right, node.position.x + node.width),
            bottom: Math.max(acc.bottom, node.position.y + node.height),
        }),
        { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity },
    );
}

type NodeRect = Pick<CanvasNodeData, "position" | "width" | "height">;

function pointInside(rect: NodeRect, { x, y }: Position) {
    return x >= rect.position.x && x <= rect.position.x + rect.width && y >= rect.position.y && y <= rect.position.y + rect.height;
}

export function findGridGroupAt(position: Position, nodes: readonly (NodeRect & {
    id: string; type: string; metadata?: { groupLayout?: "free" | "grid"; groupCollapsed?: boolean };
})[]) {
    return nodes.findLast((node) => node.type === CanvasNodeType.Group && node.metadata?.groupLayout === "grid" &&
        !node.metadata.groupCollapsed && pointInside(node, position));
}

function centerInside(outer: CanvasNodeData, inner: CanvasNodeData) {
    return pointInside(outer, { x: inner.position.x + inner.width / 2, y: inner.position.y + inner.height / 2 });
}

// 节点中心落在组内，或节点比组大、盖住了组的中心，都视为放入该组。
function containsCenter(group: CanvasNodeData, node: CanvasNodeData) {
    return centerInside(group, node) || centerInside(node, group);
}

export function findGroupDropTarget(movedIds: Set<string>, nodes: CanvasNodeData[], dropPosition?: Position) {
    if (nodes.some((node) => movedIds.has(node.id) && node.type === CanvasNodeType.Group)) return null;
    const movingNodes = nodes.filter((node) => movedIds.has(node.id) && node.type !== CanvasNodeType.Group);
    if (!movingNodes.length) return null;
    // Walk backwards instead of copying and reversing; this runs on every drag frame.
    for (let index = nodes.length - 1; index >= 0; index -= 1) {
        const group = nodes[index];
        if (group.type !== CanvasNodeType.Group || group.metadata?.groupCollapsed || movedIds.has(group.id)) continue;
        if (group.metadata?.groupLayout === "grid" && dropPosition ? pointInside(group, dropPosition) : movingNodes.some((node) => containsCenter(group, node))) return group;
    }
    return null;
}

export function snapNodesIntoGroup(movedIds: Set<string>, nodes: CanvasNodeData[], group: CanvasNodeData, dropPosition?: Position) {
    if (group.metadata?.groupLayout === "grid") {
        const moving = movedIds.size === 1 ? nodes.find((node) => movedIds.has(node.id)) : undefined;
        const index = moving?.metadata?.groupId === group.id ? moving.metadata.groupGridIndex : undefined;
        const target = index === undefined ? undefined : nodes.find((node) => node.metadata?.groupId === group.id &&
            !movedIds.has(node.id) && (dropPosition ? pointInside(node, dropPosition) : centerInside(node, moving!)));
        return nodes.map((node) => {
            if (node.id === target?.id) return { ...node, metadata: { ...node.metadata, groupGridIndex: index } };
            if (!movedIds.has(node.id) || node.type === CanvasNodeType.Group) return node;
            const groupGridIndex = target ? target.metadata?.groupGridIndex : node.metadata?.groupId === group.id ? node.metadata.groupGridIndex : undefined;
            return { ...node, metadata: { ...node.metadata, groupId: group.id, groupGridIndex } };
        });
    }
    const movingNodes = nodes.filter((node) => movedIds.has(node.id) && node.type !== CanvasNodeType.Group);
    if (!movingNodes.length) return nodes;
    const pad = 24;
    const bounds = nodeBounds(movingNodes);
    const left = group.position.x + pad;
    const top = group.position.y + pad;
    const right = group.position.x + group.width - pad;
    const bottom = group.position.y + group.height - pad;
    // 节点比组大时扩大组去包住所有成员，而不是把节点挤进原来的范围。
    const oversized = bounds.right - bounds.left > right - left || bounds.bottom - bounds.top > bottom - top;
    const wrap = oversized ? getGroupWrapRect([...nodes.filter((node) => node.metadata?.groupId === group.id && !movedIds.has(node.id)), ...movingNodes]) : null;
    const grown = wrap ? { x: Math.min(group.position.x, wrap.x), y: Math.min(group.position.y, wrap.y), right: Math.max(group.position.x + group.width, wrap.x + wrap.width), bottom: Math.max(group.position.y + group.height, wrap.y + wrap.height) } : null;
    const dx = oversized ? 0 : bounds.left < left ? left - bounds.left : bounds.right > right ? right - bounds.right : 0;
    const dy = oversized ? 0 : bounds.top < top ? top - bounds.top : bounds.bottom > bottom ? bottom - bounds.bottom : 0;
    return nodes.map((node) => {
        if (grown && node.id === group.id) return { ...node, position: { x: grown.x, y: grown.y }, width: grown.right - grown.x, height: grown.bottom - grown.y };
        if (!movedIds.has(node.id) || node.type === CanvasNodeType.Group) return node;
        return { ...node, position: { x: node.position.x + dx, y: node.position.y + dy }, metadata: { ...node.metadata, groupId: group.id } };
    });
}

export const GROUP_WRAP_PADDING = 24;
export const GROUP_WRAP_TOP_PADDING = 52;

function selectedGroupIds(selectedIds: Set<string>, nodes: CanvasNodeData[]) {
    return new Set(nodes.filter((node) => selectedIds.has(node.id) && node.type === CanvasNodeType.Group).map((node) => node.id));
}

export function collectGroupMemberNodes(selectedIds: Set<string>, nodes: CanvasNodeData[]) {
    const groups = selectedGroupIds(selectedIds, nodes);
    return nodes.filter((node) => node.type !== CanvasNodeType.Group && (selectedIds.has(node.id) || (node.metadata?.groupId != null && groups.has(node.metadata.groupId))));
}

export function getGroupWrapRect(members: CanvasNodeData[]) {
    const bounds = nodeBounds(members);
    return {
        x: bounds.left - GROUP_WRAP_PADDING,
        y: bounds.top - GROUP_WRAP_TOP_PADDING,
        width: bounds.right - bounds.left + GROUP_WRAP_PADDING * 2,
        height: bounds.bottom - bounds.top + GROUP_WRAP_TOP_PADDING + GROUP_WRAP_PADDING,
    };
}

export function canGroupSelectedNodes(selectedIds: Set<string>, nodes: CanvasNodeData[]) {
    const members = collectGroupMemberNodes(selectedIds, nodes);
    if (members.length < 2) return false;
    const groupId = members[0].metadata?.groupId;
    return !groupId || members.some((node) => node.metadata?.groupId !== groupId);
}

export function canUngroupSelectedNodes(selectedIds: Set<string>, nodes: CanvasNodeData[]) {
    return nodes.some((node) => selectedIds.has(node.id) && (node.type === CanvasNodeType.Group || Boolean(node.metadata?.groupId)));
}

function emptyGroupIds(nodes: CanvasNodeData[], candidates: Set<string>) {
    const used = new Set(nodes.flatMap((node) => (node.type !== CanvasNodeType.Group && node.metadata?.groupId ? [node.metadata.groupId] : [])));
    return new Set(nodes.filter((node) => node.type === CanvasNodeType.Group && candidates.has(node.id) && !used.has(node.id)).map((node) => node.id));
}

function withoutRemoved(nodes: CanvasNodeData[], connections: CanvasConnection[], removedIds: Set<string>) {
    return {
        nodes: nodes.filter((node) => !removedIds.has(node.id)),
        connections: connections.filter((connection) => !removedIds.has(connection.fromNodeId) && !removedIds.has(connection.toNodeId)),
    };
}

export function applyGroupSelection(selectedIds: Set<string>, nodes: CanvasNodeData[], connections: CanvasConnection[], group: CanvasNodeData) {
    const members = collectGroupMemberNodes(selectedIds, nodes);
    if (members.length < 2) return null;
    const memberIds = new Set(members.map((node) => node.id));
    const previousGroupIds = new Set(members.flatMap((node) => node.metadata?.groupId ? [node.metadata.groupId] : []));
    const flattenedGroupIds = selectedGroupIds(selectedIds, nodes);
    const updated = nodes.filter((node) => !flattenedGroupIds.has(node.id)).map((node) => (memberIds.has(node.id) ? { ...node, metadata: { ...node.metadata, groupId: group.id } } : node));
    const insertAt = updated.findIndex((node) => memberIds.has(node.id));
    const withGroup = insertAt < 0 ? [...updated, group] : [...updated.slice(0, insertAt), group, ...updated.slice(insertAt)];
    const next = withoutRemoved(withGroup, connections, new Set([...flattenedGroupIds, ...emptyGroupIds(withGroup, previousGroupIds)]));
    return { ...next, selectedIds: [group.id] };
}

export function applyUngroupSelection(selectedIds: Set<string>, nodes: CanvasNodeData[], connections: CanvasConnection[]) {
    const flattenedGroupIds = selectedGroupIds(selectedIds, nodes);
    if (!flattenedGroupIds.size && !nodes.some((node) => selectedIds.has(node.id) && node.metadata?.groupId)) return null;
    const releasedIds = new Set<string>();
    const previousGroupIds = new Set<string>();
    const updated = nodes
        .filter((node) => !flattenedGroupIds.has(node.id))
        .map((node) => {
            const groupId = node.metadata?.groupId;
            if (!groupId) return node;
            if (!flattenedGroupIds.has(groupId) && !selectedIds.has(node.id)) return node;
            releasedIds.add(node.id);
            previousGroupIds.add(groupId);
            return { ...node, metadata: { ...node.metadata, groupId: undefined } };
        });
    const next = withoutRemoved(updated, connections, new Set([...flattenedGroupIds, ...emptyGroupIds(updated, previousGroupIds)]));
    return { ...next, selectedIds: next.nodes.filter((node) => selectedIds.has(node.id) || releasedIds.has(node.id)).map((node) => node.id) };
}

export function setGroupMembers(groupId: string, memberIds: Set<string>, nodes: CanvasNodeData[], connections: CanvasConnection[]) {
    const group = nodes.find((node) => node.id === groupId);
    if (group?.type !== CanvasNodeType.Group) throw new Error("GROUP_NOT_FOUND");
    const members = nodes.filter((node) => memberIds.has(node.id));
    if (members.length !== memberIds.size || members.some((node) => node.type === CanvasNodeType.Group)) throw new Error("GROUP_MEMBER_INVALID");
    const previousGroupIds = new Set(members.flatMap((node) => node.metadata?.groupId && node.metadata.groupId !== groupId ? [node.metadata.groupId] : []));
    const rect = members.length && group.metadata?.groupLayout !== "grid" ? getGroupWrapRect(members) : null;
    const updated = nodes.map((node) => {
        if (node.id === groupId && rect) return { ...node, position: { x: rect.x, y: rect.y }, width: rect.width, height: rect.height };
        if (memberIds.has(node.id)) return { ...node, metadata: { ...node.metadata, groupId } };
        if (node.metadata?.groupId === groupId) return { ...node, metadata: { ...node.metadata, groupId: undefined } };
        return node;
    });
    return withoutRemoved(updated, connections, emptyGroupIds(updated, previousGroupIds));
}

const DEFAULT_GRID_COLUMNS = 3;
const GRID_CELL_WIDTH = 240;
const GRID_CELL_HEIGHT = 160;
const GRID_GAP = 28;
const DEFAULT_GRID_WIDTH = DEFAULT_GRID_COLUMNS * GRID_CELL_WIDTH + (DEFAULT_GRID_COLUMNS - 1) * GRID_GAP + GROUP_WRAP_PADDING * 2;

function visualMemberOrder(members: CanvasNodeData[]) {
    const rows: CanvasNodeData[][] = [];
    for (const node of [...members].sort((a, b) => a.position.y - b.position.y)) {
        const row = rows.at(-1);
        const first = row?.[0];
        if (row && first && node.position.y - first.position.y < Math.min(first.height, node.height) / 2) row.push(node);
        else rows.push([node]);
    }
    return rows.flatMap((row) => row.sort((a, b) => a.position.x - b.position.x));
}

export function layoutGridGroups(nodes: CanvasNodeData[], previous: readonly CanvasNodeData[], resizedGroupId?: string) {
    const groups = new Map(nodes.filter((node) => node.type === CanvasNodeType.Group).map((node) => [node.id, node]));
    const before = new Map(previous.map((node) => [node.id, node]));
    const membersByGroup = new Map<string, CanvasNodeData[]>();
    const updates = new Map<string, CanvasNodeData>();
    for (const node of nodes) {
        const groupId = node.metadata?.groupId;
        const group = groupId ? groups.get(groupId) : undefined;
        if (group?.metadata?.groupLayout === "grid") {
            const members = membersByGroup.get(group.id) ?? [];
            members.push(node);
            membersByGroup.set(group.id, members);
            continue;
        }
        const rect = node.metadata?.groupFreeRect;
        if (!rect) continue;
        if (node.type === CanvasNodeType.Group) {
            if (node.metadata?.groupLayout === "grid") continue;
            updates.set(node.id, { ...node, ...rect, metadata: { ...node.metadata, groupFreeRect: undefined, groupGridHeight: undefined } });
        } else {
            const oldGroupId = before.get(node.id)?.metadata?.groupId;
            const freeGroup = groupId && groupId === oldGroupId ? group?.metadata?.groupFreeRect : undefined;
            const position = freeGroup
                ? { x: freeGroup.position.x + rect.position.x, y: freeGroup.position.y + rect.position.y }
                : { x: node.position.x + (node.width - rect.width) / 2, y: node.position.y + (node.height - rect.height) / 2 };
            updates.set(node.id, { ...node, position, width: rect.width, height: rect.height, metadata: { ...node.metadata, groupFreeRect: undefined, groupGridIndex: undefined } });
        }
    }

    for (const group of groups.values()) {
        if (group.metadata?.groupLayout !== "grid") continue;
        const oldGroup = before.get(group.id);
        const entering = oldGroup !== undefined && oldGroup.metadata?.groupLayout !== "grid";
        const original = group.metadata.groupFreeRect ?? { position: group.position, width: group.width, height: group.height };
        const moved = oldGroup?.metadata?.groupFreeRect && oldGroup.width === group.width && oldGroup.height === group.height && resizedGroupId !== group.id;
        const dx = moved ? group.position.x - oldGroup.position.x : 0;
        const dy = moved ? group.position.y - oldGroup.position.y : 0;
        const freeRect = dx || dy ? { ...original, position: { x: original.position.x + dx, y: original.position.y + dy } } : original;
        const requestedHeight = resizedGroupId === group.id && oldGroup?.height !== group.height ? group.height : group.metadata.groupGridHeight;
        const width = entering ? DEFAULT_GRID_WIDTH : group.width;
        const innerWidth = Math.max(1, width - GROUP_WRAP_PADDING * 2);
        const columns = Math.max(1, Math.floor((innerWidth + GRID_GAP) / (GRID_CELL_WIDTH + GRID_GAP)));
        const cellWidth = (innerWidth - (columns - 1) * GRID_GAP) / columns;
        const members = membersByGroup.get(group.id) ?? [];
        const rank = (node: CanvasNodeData) => {
            const old = before.get(node.id);
            return old && old.metadata?.groupId !== group.id ? Number.MAX_SAFE_INTEGER
                : node.metadata?.groupGridIndex ?? old?.metadata?.groupGridIndex ?? Number.MAX_SAFE_INTEGER;
        };
        const sorted = entering ? visualMemberOrder(members) : [...members].sort((a, b) => rank(a) - rank(b));
        sorted.forEach((node, index) => {
            const previousGroup = before.get(node.id)?.metadata?.groupId;
            const sameGroup = previousGroup === undefined || previousGroup === group.id;
            const saved = node.metadata?.groupFreeRect;
            const rect = sameGroup && saved ? saved : {
                position: { x: node.position.x - freeRect.position.x, y: node.position.y - freeRect.position.y },
                width: saved?.width ?? node.width, height: saved?.height ?? node.height,
            };
            const scale = Math.min(1, cellWidth / rect.width, GRID_CELL_HEIGHT / rect.height);
            const w = rect.width * scale;
            const h = rect.height * scale;
            const x = group.position.x + GROUP_WRAP_PADDING + (index % columns) * (cellWidth + GRID_GAP) + (cellWidth - w) / 2;
            const y = group.position.y + GROUP_WRAP_TOP_PADDING + Math.floor(index / columns) * (GRID_CELL_HEIGHT + GRID_GAP) + (GRID_CELL_HEIGHT - h) / 2;
            if (node.position.x !== x || node.position.y !== y || node.width !== w || node.height !== h ||
                node.metadata?.groupGridIndex !== index || saved !== rect) {
                updates.set(node.id, { ...node, position: { x, y }, width: w, height: h, metadata: { ...node.metadata, groupGridIndex: index, groupFreeRect: rect } });
            }
        });
        const rows = Math.ceil(sorted.length / columns);
        const contentHeight = GROUP_WRAP_TOP_PADDING + GROUP_WRAP_PADDING + rows * GRID_CELL_HEIGHT + Math.max(0, rows - 1) * GRID_GAP;
        const height = Math.max(160, contentHeight, requestedHeight ?? 0);
        if (width !== group.width || height !== group.height || freeRect !== group.metadata.groupFreeRect || requestedHeight !== group.metadata.groupGridHeight) {
            updates.set(group.id, { ...group, width, height, metadata: { ...group.metadata, groupFreeRect: freeRect, groupGridHeight: requestedHeight } });
        }
    }
    return updates.size ? nodes.map((node) => updates.get(node.id) ?? node) : nodes;
}

export function findContainingGroupId(node: CanvasNodeData, nodes: CanvasNodeData[], includeGrid = true) {
    // Called once per moved node when a drag ends, so avoid copying the node list each time.
    for (let index = nodes.length - 1; index >= 0; index -= 1) {
        const group = nodes[index];
        if (group.type === CanvasNodeType.Group && !group.metadata?.groupCollapsed && (includeGrid || group.metadata?.groupLayout !== "grid") && group.id !== node.id && containsCenter(group, node)) return group.id;
    }
    return undefined;
}

