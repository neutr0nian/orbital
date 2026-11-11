export const orbitalAvatars = [
  "rocket",
  "planet",
  "orbit",
  "moon",
  "star",
  "satellite",
  "comet",
  "telescope",
  "earth",
  "eclipse",
] as const;
export function defaultAvatar(seed: string): string {
  let hash = 0;
  for (const char of seed)
    hash = (Math.imul(hash, 31) + char.charCodeAt(0)) | 0;
  return `/avatars/${orbitalAvatars[(hash >>> 0) % orbitalAvatars.length]}.svg`;
}
export function isOrbitalAvatar(value: unknown): value is string {
  return (
    typeof value === "string" &&
    orbitalAvatars.some((name) => value === `/avatars/${name}.svg`)
  );
}
