import { Button } from "@/components/ui/button";
import { MousePointer2, Pause, Play } from "lucide-react";
import {
  Children,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { DemoAppFrame } from "./demo-app-frame";
import { CarouselPreview, PreviewStep } from "./demo-context";

export function FilmCursor({ name, step }: { name: string; step: number }) {
  const paths: Record<string, number[][]> = {
    Pages: [
      [33, 22],
      [42, 43],
      [54, 62],
      [60, 62],
      [58, 69],
      [67, 69],
      [82, 13],
      [82, 13],
    ],
    Conversations: [
      [35, 92],
      [32, 73],
      [34, 73],
      [40, 78],
      [48, 92],
      [68, 92],
      [94, 93],
      [62, 55],
    ],
    Find: [
      [53, 6],
      [45, 19],
      [38, 28],
      [47, 28],
      [38, 43],
      [40, 54],
      [46, 65],
      [46, 65],
    ],
    Orb: [
      [48, 94],
      [40, 29],
      [45, 35],
      [45, 42],
      [58, 67],
      [70, 76],
      [88, 82],
      [88, 82],
    ],
    Calls: [
      [72, 83],
      [72, 83],
      [40, 45],
      [40, 45],
      [57, 83],
      [57, 83],
      [80, 83],
      [80, 83],
    ],
    "Stay informed": [
      [72, 15],
      [65, 65],
      [69, 75],
      [82, 64],
      [82, 64],
      [74, 36],
      [74, 36],
      [74, 36],
    ],
  };
  const [left, top] = (paths[name] ?? paths.Orb)[step];
  return (
    <span
      className="demo-film-cursor"
      style={{ left: `${left}%`, top: `${top}%` }}
      data-click={step === 7}
      aria-hidden="true"
    >
      <MousePointer2 />
    </span>
  );
}
export function FeatureCard({
  className,
  name,
  children,
}: {
  className: string;
  name: string;
  children: ReactNode;
}) {
  const carousel = useContext(CarouselPreview);
  const host = useRef<HTMLElement>(null);
  const [hovered, setHovered] = useState(false);
  const [manual, setManual] = useState<boolean | null>(null);
  const [visible, setVisible] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [step, setStep] = useState(0);
  const playing =
    visible && !hidden && (manual ?? (!reduced && (carousel || hovered)));
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const preference = () => setReduced(media.matches);
    const visibility = () => setHidden(document.hidden);
    preference();
    visibility();
    media.addEventListener("change", preference);
    document.addEventListener("visibilitychange", visibility);
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { threshold: 0.15 },
    );
    if (host.current) observer.observe(host.current);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", preference);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  useEffect(() => {
    if (!playing) return;
    setStep(0);
    const timer = window.setInterval(
      () => setStep((value) => (value + 1) % 8),
      1400,
    );
    return () => clearInterval(timer);
  }, [playing]);
  return (
    <article
      ref={host}
      className={className}
      data-playing={playing}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setHovered(true);
      }}
      onPointerLeave={() => {
        setHovered(false);
        if (!carousel) setManual(null);
      }}
    >
      <Button
        variant="ghost"
        size="icon-sm"
        className="showcase-play"
        aria-label={`${playing ? "Pause" : "Play"} ${name} demo`}
        aria-pressed={playing}
        onClick={() => setManual(!playing)}
      >
        {playing ? <Pause /> : <Play />}
      </Button>
      <PreviewStep.Provider value={playing ? step : null}>
        {Children.toArray(children).map((child, index) =>
          index === 0 ? (
            child
          ) : (
            <div
              key={index}
              className="showcase-film"
              role="img"
              aria-label={`${name} product demonstration: a scripted preview, not an interactive application.`}
            >
              <div className="showcase-film-scene" inert aria-hidden="true">
                <DemoAppFrame name={name}>
                  {child}
                  {playing &&
                    ["Pages", "Conversations", "Orb", "Calls"].includes(
                      name,
                    ) && <FilmCursor name={name} step={step} />}
                </DemoAppFrame>
              </div>
            </div>
          ),
        )}
      </PreviewStep.Provider>
    </article>
  );
}

export function ShowcaseHeading() {
  const host = useRef<HTMLHeadingElement>(null);
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setEntered(true);
          observer.disconnect();
        }
      },
      { threshold: 0.6, rootMargin: "0px 0px -8% 0px" },
    );
    if (host.current) observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  return (
    <header className="showcase-heading">
      <h2
        ref={host}
        id="spaces-title"
        className={`showcase-motion-heading ${entered ? "is-entered" : ""}`}
      >
        <span>Keep the context</span>
        <span className="showcase-heading-suffix text-muted-foreground">
          {"\u00a0"}moving
        </span>
      </h2>
    </header>
  );
}
