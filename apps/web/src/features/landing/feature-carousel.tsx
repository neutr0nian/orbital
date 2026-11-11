import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { CarouselPreview } from "./demo-context";

export function FeatureCarousel({
  slides,
}: {
  slides: readonly { name: string; content: ReactNode }[];
}) {
  const [index, setIndex] = useState(0);
  const [transition, setTransition] = useState<{
    from: number;
    direction: "next" | "previous";
  } | null>(null);
  const moving = useRef(false);
  const finishTransition = () => {
    moving.current = false;
    setTransition(null);
  };
  useEffect(() => {
    if (!transition) return;
    // Fallback if animationend is interrupted by reduced motion or a hidden tab.
    const timer = window.setTimeout(finishTransition, 950);
    return () => clearTimeout(timer);
  }, [transition]);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const move = (next: number) => {
    if (!slides.length) return;
    const target = (next + slides.length) % slides.length;
    if (target === index || moving.current) return;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      moving.current = true;
      setTransition({
        from: index,
        direction: next > index ? "next" : "previous",
      });
    }
    setIndex(target);
  };
  return (
    <div
      className="feature-carousel"
      role="region"
      aria-roledescription="carousel"
      aria-label="Explore Orbital features"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "ArrowRight") {
          event.preventDefault();
          move(index + 1);
        }
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          move(index - 1);
        }
        if (event.key === "Home") {
          event.preventDefault();
          move(0);
        }
        if (event.key === "End") {
          event.preventDefault();
          move(slides.length - 1);
        }
      }}
    >
      <Button
        variant="outline"
        size="icon-lg"
        className="feature-carousel-previous"
        aria-label="Previous feature"
        aria-controls="feature-carousel-slide"
        onClick={() => move(index - 1)}
      >
        <ChevronLeft />
      </Button>
      <Button
        variant="outline"
        size="icon-lg"
        className="feature-carousel-next"
        aria-label="Next feature"
        aria-controls="feature-carousel-slide"
        onClick={() => move(index + 1)}
      >
        <ChevronRight />
      </Button>
      <p className="sr-only" role="status" aria-live="polite">
        {slides[index]?.name}, feature {index + 1} of {slides.length}
      </p>
      <div
        id="feature-carousel-slide"
        role="group"
        aria-roledescription="slide"
        aria-label={`${index + 1} of ${slides.length}: ${slides[index]?.name}`}
        className="feature-carousel-stage"
        onPointerDown={(event) => {
          if (event.pointerType === "touch")
            touch.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerUp={(event) => {
          const start = touch.current;
          touch.current = null;
          if (
            start &&
            Math.abs(event.clientX - start.x) > 70 &&
            Math.abs(event.clientY - start.y) < 50
          )
            move(index + (event.clientX < start.x ? 1 : -1));
        }}
        onPointerCancel={() => {
          touch.current = null;
        }}
      >
        <CarouselPreview.Provider value={true}>
          {(transition ? [transition.from, index] : [index]).map(
            (slideIndex) => {
              const exiting = slideIndex !== index;
              return (
                <div
                  key={slideIndex}
                  className="feature-carousel-item"
                  data-direction={transition?.direction}
                  data-phase={
                    transition ? (exiting ? "exit" : "enter") : undefined
                  }
                  aria-hidden={exiting || undefined}
                  inert={exiting || undefined}
                  onAnimationEnd={(event) => {
                    if (!exiting && event.target === event.currentTarget)
                      finishTransition();
                  }}
                >
                  {slides[slideIndex]?.content}
                </div>
              );
            },
          )}
        </CarouselPreview.Provider>
      </div>
    </div>
  );
}
