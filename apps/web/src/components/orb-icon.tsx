import type { SVGProps } from "react";
/** Orb's monochrome sphere and orbit; separate from the Orbital product mark. */
export function OrbIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <circle cx="12" cy="12" r="7" />
      <path
        d="M7.5 6.6c3.9-1.3 8.6 1.1 10.1 5.1M6.5 15.7c3.8.9 8.6-1.5 10.4-5.2"
        opacity=".55"
      />
      <path d="M5.2 10.1C2.4 12.3 1 14.5 1.9 16s6.3.6 12-2.7 9.2-7.5 8.3-9-4-.8-7.1.6" />
    </svg>
  );
}

export function OrbAvatar() {
  return (
    <span className="flex size-8 items-center justify-center rounded-full bg-muted">
      <OrbIcon className="size-4" />
    </span>
  );
}
