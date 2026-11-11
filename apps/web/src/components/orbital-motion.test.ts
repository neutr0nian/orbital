import { strict as assert } from "node:assert";
import { test } from "node:test";
import { canEscapeOrbit, orbitalPosition } from "./orbital-motion";

test("inner bodies remain captured even at high speed while eligible outer bodies can escape", () => {
  let previousRadius = Infinity;
  let eligible = 0;
  for (let step = 0; step <= 100; step++) {
    const age = step / 100;
    const point = orbitalPosition(age, 3);
    const radius = Math.hypot(point.x, point.y);
    assert.ok(radius < previousRadius);
    previousRadius = radius;
    if (radius <= 500) assert.equal(canEscapeOrbit(age, 1000), false);
    if (canEscapeOrbit(age, 100)) eligible++;
    assert.equal(canEscapeOrbit(age, 20), false);
  }
  assert.ok(eligible > 0);
});
