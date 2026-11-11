import { Link } from "@tanstack/react-router";
import { OrbitalMark } from "./orbital-mark";

export function BrandHomeLink() {
  return (
    <Link
      to="/welcome"
      aria-label="Orbital home"
      className="inline-flex w-fit items-center gap-2.5 rounded-sm text-lg font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
    >
      <OrbitalMark className="size-6" />
      Orbital
    </Link>
  );
}
