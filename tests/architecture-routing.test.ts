import { expect, test } from 'vitest';
import { routeArchitectureEdge } from '../src/architecture-routing';

test('routes a long edge around the intervening card', () => {
  const source = {x: 240, y: 44};
  const target = {x: 720, y: 44};
  const cards = [0, 360, 720].map(x => ({x, y: 0, width: 240, height: 88}));
  const route = routeArchitectureEdge(source, 'right', target, 'left', cards);
  expect(route[0]).toEqual(source);
  expect(route.at(-1)).toEqual(target);
  expect(route.some(point => point.y <= -16 || point.y >= 104)).toBe(true);
  for (let index = 1; index < route.length; index++) {
    const a = route[index - 1];
    const b = route[index];
    expect(a.x === b.x || a.y === b.y).toBe(true);
    for (const card of cards) {
      const intersects = Math.min(a.x,b.x) < card.x + card.width && Math.max(a.x,b.x) > card.x &&
        Math.min(a.y,b.y) < card.y + card.height && Math.max(a.y,b.y) > card.y;
      expect(intersects).toBe(false);
    }
  }
});
