import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import "./orbital-background.css";
import { canEscapeOrbit, orbitalPosition as position } from "./orbital-motion";

const LAYERS = 15;
const CYCLE_MS = 64_000;

/** Spiralling planets with a continuous inward camera journey. */
export function OrbitalBackground({
  placement = "center",
}: {
  placement?: "center" | "bottom-left";
}) {
  const host = useRef<HTMLDivElement>(null);
  const layers = useRef<(SVGGElement | null)[]>([]);
  const elapsed = useRef(0);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = media.matches;
    let visible = true;
    let frame = 0;
    let previous: number | undefined;

    const main = host.current?.closest("main");
    let particles = Array.from(
      main?.querySelectorAll<HTMLElement>(".landing-wandering-orbs span") ?? [],
    );
    const flights: ({
      x: number;
      y: number;
      vx: number;
      vy: number;
      born: number;
      arrival?: {
        index: number;
        duration: number;
        end: { x: number; y: number };
        tangent: { x: number; y: number };
      };
    } | null)[] = particles.map(() => null);
    const detached = new Map<number, number>();
    let lastLaunch = elapsed.current;
    let lastArrival = elapsed.current;
    const arriving = new Map<number, number>();

    function paint() {
      const hero = host.current?.getBoundingClientRect();
      const bounds = main?.getBoundingClientRect();
      if (!hero || !bounds) return;
      const projection = Math.max(hero.width / 1800, hero.height / 1200);
      // Parent edits can replace the trail nodes while this animation stays mounted.
      // Rebind them instead of continuing to paint into detached DOM elements.
      if (particles.length && !particles[0].isConnected) {
        particles = Array.from(
          main?.querySelectorAll<HTMLElement>(".landing-wandering-orbs span") ??
            [],
        );
        flights.splice(0, flights.length, ...particles.map(() => null));
        detached.clear();
        lastLaunch = elapsed.current - 4000;
      }
      flights.forEach((flight, slot) => {
        if (!flight) return;
        const seconds = (elapsed.current - flight.born) / 1000;
        // Keep the departure tangent and speed, then follow a gentle orbital bend.
        const sample = (time: number) => {
          if (flight.arrival) {
            const { duration, end, tangent } = flight.arrival;
            const t = Math.max(0, Math.min(1, time / duration));
            const u = 1 - t;
            return {
              x:
                u ** 3 * flight.x +
                3 * u * u * t * (flight.x + (flight.vx * duration) / 3) +
                3 * u * t * t * (end.x - (tangent.x * duration) / 3) +
                t ** 3 * end.x,
              y:
                u ** 3 * flight.y +
                3 * u * u * t * (flight.y + (flight.vy * duration) / 3) +
                3 * u * t * t * (end.y - (tangent.y * duration) / 3) +
                t ** 3 * end.y,
            };
          }
          // Escaped bodies coast along their departure tangent. There is no
          // downward force or velocity rotation after leaving the outer orbit.
          return {
            x: flight.x + flight.vx * time,
            y: flight.y + flight.vy * time,
          };
        };
        const { x, y } = sample(seconds);
        particles[slot].style.transform = `translate(${x}px, ${y}px)`;
        particles[slot].querySelectorAll("path").forEach((path, segment) => {
          const points = Array.from({ length: 10 }, (_, step) => {
            const past = sample(
              Math.max(0, seconds - (segment + step / 9) * 0.45),
            );
            return `${step ? "L" : "M"}${(past.x - x).toFixed(2)} ${(past.y - y).toFixed(2)}`;
          });
          path.setAttribute("d", points.join(" "));
        });
        if (flight.arrival && seconds >= flight.arrival.duration) {
          arriving.delete(flight.arrival.index);
          particles[slot].style.opacity = "0";
          flights[slot] = null;
          return;
        }
        if (
          !flight.arrival &&
          (x < -20 ||
            x > bounds.width + 20 ||
            y > bounds.height + 20 ||
            y < -20)
        ) {
          particles[slot].style.opacity = "0";
          flights[slot] = null;
        }
      });
      layers.current.forEach((layer, index) => {
        if (!layer) return;
        const age = (elapsed.current / CYCLE_MS + index / LAYERS) % 1;
        const fade = Math.min(1, age / 0.06, (1 - age) / 0.08);
        layer.style.opacity = String(fade);
        const body = layer.querySelector("circle");
        // Depth advances around the shared center. Layers recycle only
        // after fading completely out of view.
        const depth = (elapsed.current / 180_000 + index / LAYERS) % 1;
        const cameraScale = 0.9 * 1.65 ** depth;
        const depthFade = Math.min(1, depth / 0.08, (1 - depth) / 0.08);
        layer.style.opacity = String(fade * depthFade);
        layer.setAttribute("transform", `scale(${cameraScale})`);
        const point = position(age, index);
        body?.setAttribute("cx", String(point.x));
        body?.setAttribute("cy", String(point.y));
        const radius = (2.2 + (1 - age) * 2.5) / Math.sqrt(cameraScale);
        body?.setAttribute("r", String(radius));
        if (detached.has(index) && age < detached.get(index)!)
          detached.delete(index);
        if (body)
          body.style.opacity =
            detached.has(index) || arriving.has(index) ? "0" : "1";
        const slot = flights.indexOf(null);
        if (
          !reducedMotion &&
          !paused &&
          slot >= 0 &&
          !detached.has(index) &&
          !arriving.has(index) &&
          elapsed.current - lastLaunch > 7000 &&
          fade * depthFade > 0.9
        ) {
          const next = position(age + 0.0001, index);
          const factor = cameraScale * projection;
          const vx =
            ((next.x - point.x) * factor) / ((CYCLE_MS * 0.0001) / 1000);
          const vy =
            ((next.y - point.y) * factor) / ((CYCLE_MS * 0.0001) / 1000);
          const x = hero.left - bounds.left + hero.width / 2 + point.x * factor;
          const y = hero.top - bounds.top + hero.height / 2 + point.y * factor;
          if (
            canEscapeOrbit(age, Math.hypot(vx, vy)) &&
            vy > 40 &&
            Math.abs(vx) > Math.abs(vy) * 0.85 &&
            x > 0 &&
            x < bounds.width &&
            y > 0 &&
            y < hero.height
          ) {
            flights[slot] = {
              x,
              y,
              vx,
              vy,
              born: elapsed.current,
            };
            const diameter = radius * factor * 2;
            particles[slot].style.setProperty(
              "--trail-length",
              `${Math.min(180, Math.hypot(vx, vy) * 0.6)}px`,
            );
            particles[slot].style.setProperty(
              "--trail-angle",
              `${Math.atan2(vy, vx)}rad`,
            );
            particles[slot].style.width = `${diameter}px`;
            particles[slot].style.height = `${diameter}px`;
            particles[slot].style.transform = `translate(${x}px, ${y}px)`;
            particles[slot].style.opacity = "0.45";
            detached.set(index, age);
            lastLaunch = elapsed.current;
            if (body) body.style.opacity = "0";
          }
        }
        // Capture a sparse side arrival into a future point on this same orbit.
        // Matching the endpoint tangent keeps the handoff continuous.
        if (
          !reducedMotion &&
          !paused &&
          slot >= 0 &&
          depth < 0.8 &&
          age > 0.08 &&
          age < 0.16 &&
          !detached.has(index) &&
          !arriving.has(index) &&
          elapsed.current - lastArrival > 18000
        ) {
          const duration = 7;
          const futureAge = age + (duration * 1000) / CYCLE_MS;
          const futureDepth = depth + (duration * 1000) / 180000;
          const scale = 0.9 * 1.65 ** futureDepth * projection;
          const endPoint = position(futureAge, index);
          const nextPoint = position(futureAge + 0.0001, index);
          const centerX = hero.left - bounds.left + hero.width / 2;
          const centerY = hero.top - bounds.top + hero.height / 2;
          const end = {
            x: centerX + endPoint.x * scale,
            y: centerY + endPoint.y * scale,
          };
          const tangent = {
            x:
              ((nextPoint.x - endPoint.x) * scale) / 0.0064 +
              (endPoint.x * scale * Math.log(1.65)) / 180,
            y:
              ((nextPoint.y - endPoint.y) * scale) / 0.0064 +
              (endPoint.y * scale * Math.log(1.65)) / 180,
          };
          const fromLeft = index % 2 === 0;
          const x = fromLeft ? -10 : bounds.width + 10;
          const y = hero.height * (fromLeft ? 0.25 : 0.75);
          flights[slot] = {
            x,
            y,
            vx: ((end.x - x) / duration) * 1.3,
            vy: (end.y - y) / duration,
            born: elapsed.current,
            arrival: { index, duration, end, tangent },
          };
          arriving.set(index, elapsed.current);
          particles[slot].style.width =
            `${radius * cameraScale * projection * 2}px`;
          particles[slot].style.height = particles[slot].style.width;
          particles[slot].style.opacity = "0.4";
          lastArrival = elapsed.current;
          if (body) body.style.opacity = "0";
        }
        layer.querySelectorAll("path").forEach((path, segment) => {
          // Older trail segments are dimmer; all points follow the same trajectory.
          const points = Array.from({ length: 48 }, (_, step) => {
            const trailAge = Math.max(0, age - (segment + step / 47) * 0.08);
            const p = position(trailAge, index);
            return `${step === 0 ? "M" : "L"}${p.x.toFixed(2)} ${p.y.toFixed(2)}`;
          });
          path.setAttribute("d", points.join(" "));
        });
      });
    }

    function canAnimate() {
      return !paused && !reducedMotion && visible && !document.hidden;
    }
    function tick(now: number) {
      if (!canAnimate()) {
        frame = 0;
        previous = undefined;
        return;
      }
      if (previous !== undefined)
        elapsed.current += Math.min(now - previous, 64);
      previous = now;
      paint();
      frame = requestAnimationFrame(tick);
    }
    function sync() {
      cancelAnimationFrame(frame);
      frame = 0;
      previous = undefined;
      if (canAnimate()) frame = requestAnimationFrame(tick);
    }
    function preference() {
      reducedMotion = media.matches;
      setReduced(reducedMotion);
      sync();
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        sync();
      },
      { threshold: 0 },
    );
    if (main) observer.observe(main);
    setReduced(reducedMotion);
    paint();
    sync();
    document.addEventListener("visibilitychange", sync);
    media.addEventListener("change", preference);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      particles.forEach((particle) => {
        particle.style.opacity = "0";
      });
      document.removeEventListener("visibilitychange", sync);
      media.removeEventListener("change", preference);
    };
  }, [paused]);

  return (
    <>
      <div
        ref={host}
        className={`orbital-journey orbital-journey--${placement}`}
        aria-hidden="true"
      >
        <svg
          viewBox="-900 -600 1800 1200"
          preserveAspectRatio="xMidYMid slice"
          focusable="false"
        >
          <g fill="none" stroke="currentColor" strokeLinecap="round">
            {(placement === "bottom-left"
              ? [180, 190, 200, 470, 500, 540, 610, 626]
              : [180, 190, 200, 610, 626]
            ).map((radius) => (
              <circle
                key={radius}
                r={radius}
                strokeWidth="1"
                strokeDasharray="0.1 4"
                opacity={radius < 300 ? 0.35 : 0.3}
              />
            ))}
          </g>
          {Array.from({ length: LAYERS }, (_, index) => (
            <g
              key={index}
              ref={(element) => {
                layers.current[index] = element;
              }}
              className="orbital-depth-layer"
            >
              {[0, 1, 2, 3].map((segment) => (
                <path
                  key={segment}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.25"
                  strokeLinecap="round"
                  strokeDasharray="0.1 4"
                  opacity={0.8 - segment * 0.17}
                />
              ))}
              <circle fill="currentColor" r="3" />
            </g>
          ))}
        </svg>
      </div>
      {!reduced && (
        <div className="orbital-motion-control">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  className="text-muted-foreground"
                  aria-label={
                    paused
                      ? "Play background animation"
                      : "Pause background animation"
                  }
                  onClick={() => setPaused((value) => !value)}
                />
              }
            >
              {paused ? <Play /> : <Pause />}
            </TooltipTrigger>
            <TooltipContent side="top">
              {paused
                ? "Play background animation"
                : "Pause background animation"}
            </TooltipContent>
          </Tooltip>
        </div>
      )}
    </>
  );
}
