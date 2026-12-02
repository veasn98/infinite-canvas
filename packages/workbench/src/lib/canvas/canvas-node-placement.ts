import { CanvasNodeType, type CanvasNodeData, type Position } from "@infinite-canvas/shared/canvas/schema/canvas";

type NodeBounds = Pick<CanvasNodeData, "type" | "position" | "width" | "height"> & { metadata?: { referenceOnly?: boolean } };

export function findNearbyNodePosition(node: NodeBounds, nodes: readonly NodeBounds[]) {
    const { x, y } = node.position;
    const { width, height } = node;
    const gap = 96;
    const obstacles = nodes.filter((item) => item.type !== CanvasNodeType.Group && !item.metadata?.referenceOnly);
    const isClear = (point: Position) => obstacles.every((item) =>
        point.x + width + gap <= item.position.x || point.x >= item.position.x + item.width + gap ||
        point.y + height + gap <= item.position.y || point.y >= item.position.y + item.height + gap);
    if (isClear(node.position)) return node.position;
    const candidates = obstacles.flatMap((item) => {
        const left = item.position.x - width - gap;
        const right = item.position.x + item.width + gap;
        const top = item.position.y - height - gap;
        const bottom = item.position.y + item.height + gap;
        return [{ x: left, y }, { x: right, y }, { x, y: top }, { x, y: bottom },
            { x: left, y: top }, { x: right, y: top }, { x: left, y: bottom }, { x: right, y: bottom }];
    });
    return candidates.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y)).find(isClear) ?? node.position;
}
