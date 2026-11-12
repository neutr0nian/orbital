export function parseRepository(
  input: string,
  provider: "github" | "gitlab",
): string | null {
  const host = provider === "github" ? "github.com" : "gitlab.com";
  let path = input.trim().replace(/\.git\/?$/, "");
  if (/^https?:\/\//i.test(path)) {
    try {
      const url = new URL(path);
      if (
        url.protocol !== "https:" ||
        url.hostname !== host ||
        url.username ||
        url.password ||
        url.search ||
        url.hash
      )
        return null;
      path = url.pathname.replace(/^\/|\/$/g, "");
    } catch {
      return null;
    }
  }
  if (
    !/^[a-z\d_.-]+\/[a-z\d_.-]+$/i.test(path) ||
    path.split("/").some((part) => part === "." || part === "..")
  )
    return null;
  return path;
}
