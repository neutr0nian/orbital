const TAU = Math.PI * 2;
// Circular trajectories share one center, with no tilt or eccentric paths.
export function orbitalPosition(age: number, index: number) {
  const radius = 35 + 760 * (1 - age) ** 1.7;
  const angle = -2.1 + index * 0.43 + TAU * (1.6 * age + 3.8 * age * age);
  return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
}

export function canEscapeOrbit(age: number, speed: number) {
  const point = orbitalPosition(age, 0);
  return age < 0.24 && Math.hypot(point.x, point.y) > 500 && speed > 70;
}
