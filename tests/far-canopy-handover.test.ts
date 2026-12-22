// Todd 2026-12-22 ("This wall of trees keeps moving back as I fly"): the far canopy stood at its full
// height right where the detailed ground ends, a wall of leaves over a dark band that travelled with the
// party. It now starts at the near crowns' height there and grows to the full treeline farther out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crownTop, FAR_CANOPY, farRise, FAR_RISE_FROM } from '../src/bigworld/horizon';

test('the far canopy meets the near crowns at the hand-over and grows to full height without a step', () => {
  const edge = 90;
  // At the hand-over: no taller than the near field's common tree impostor (IMPOSTOR_H 0.55).
  assert.ok(FAR_CANOPY * farRise(edge, edge) <= crownTop(1) * 0.55);
  assert.equal(farRise(edge - 10, edge), FAR_RISE_FROM);
  let last = farRise(edge, edge);
  for (let d = edge + 5; d <= edge * 4; d += 5) {
    const r = farRise(d, edge);
    assert.ok(r >= last && r - last < 0.05, `step at ${d}: ${last} -> ${r}`);
    last = r;
  }
  assert.equal(farRise(edge * 3, edge), 1);
});
