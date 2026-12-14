import type { Point } from './architecture-layout';

export type CardBounds = { x: number; y: number; width: number; height: number };
export type Side = 'top' | 'right' | 'bottom' | 'left';

const clearance = 16;
const vectors: Record<Side, Point> = {
  top: {x: 0, y: -1}, right: {x: 1, y: 0}, bottom: {x: 0, y: 1}, left: {x: -1, y: 0},
};

function extend(point: Point, side: Side): Point {
  const offset = vectors[side];
  return {x: point.x + offset.x * (clearance + 8), y: point.y + offset.y * (clearance + 8)};
}

/** Route on the grid formed by padded card boundaries and the two handle stubs. */
export function routeArchitectureEdge(
  source: Point, sourceSide: Side, target: Point, targetSide: Side, cards: readonly CardBounds[],
): Point[] {
  const start = extend(source, sourceSide);
  const end = extend(target, targetSide);
  const obstacles = cards.map(card => ({
    left: card.x - clearance, right: card.x + card.width + clearance,
    top: card.y - clearance, bottom: card.y + card.height + clearance,
  }));
  const xs = [...new Set([start.x, end.x, ...obstacles.flatMap(card => [card.left, card.right])])].sort((a,b) => a-b);
  const ys = [...new Set([start.y, end.y, ...obstacles.flatMap(card => [card.top, card.bottom])])].sort((a,b) => a-b);
  const width = xs.length;
  const first = ys.indexOf(start.y) * width + xs.indexOf(start.x);
  const last = ys.indexOf(end.y) * width + xs.indexOf(end.x);
  const point = (index: number) => ({x: xs[index % width], y: ys[Math.floor(index / width)]});
  const parents = new Int32Array(width * ys.length).fill(-1);
  const queue = [first];
  parents[first] = first;

  function clear(a: Point, b: Point) {
    return obstacles.every(card => a.y === b.y
      ? a.y <= card.top || a.y >= card.bottom || Math.max(a.x,b.x) <= card.left || Math.min(a.x,b.x) >= card.right
      : a.x <= card.left || a.x >= card.right || Math.max(a.y,b.y) <= card.top || Math.min(a.y,b.y) >= card.bottom);
  }

  for (let cursor = 0; cursor < queue.length && parents[last] === -1; cursor++) {
    const current = queue[cursor];
    const column = current % width;
    const row = Math.floor(current / width);
    const neighbors = [
      column > 0 ? current - 1 : -1,
      column + 1 < width ? current + 1 : -1,
      row > 0 ? current - width : -1,
      row + 1 < ys.length ? current + width : -1,
    ];
    for (const neighbor of neighbors) {
      if (neighbor < 0 || parents[neighbor] !== -1 || !clear(point(current), point(neighbor))) continue;
      parents[neighbor] = current;
      queue.push(neighbor);
    }
  }

  if (parents[last] === -1) return [];
  const reversed = [target];
  for (let index = last; index !== first; index = parents[index]) reversed.push(point(index));
  reversed.push(start, source);
  const path = reversed.reverse();
  return path.filter((p, index) => {
    const before = path[index - 1];
    const after = path[index + 1];
    return !before || !after || !((before.x === p.x && p.x === after.x) || (before.y === p.y && p.y === after.y));
  });
}
