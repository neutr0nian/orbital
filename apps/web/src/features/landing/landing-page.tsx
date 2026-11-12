import { BrandHomeLink } from "@/components/brand-home-link";
import { OrbitalBackground } from "@/components/orbital-background";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/lib/theme";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Moon, Orbit, Sun } from "lucide-react";
import { useEffect, useRef } from "react";
import { scrollToElement } from "@/lib/scroll-to-element";
import { FeatureShowcase } from "./feature-showcase";
import "./landing.css";

function StartOrbitingButton({
  className,
  size = "default",
}: {
  className?: string;
  size?: "default" | "lg";
}) {
  return (
    <Button
      size={size}
      className={className}
      render={<Link to="/demo" />}
      nativeButton={false}
    >
      Start orbiting
    </Button>
  );
}

export default function LandingPage() {
  const [dark, setDark] = useTheme();
  const cancelScroll = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => cancelScroll.current?.(), []);
  useEffect(() => {
    const previous = document.title;
    document.title = "Orbital — Space for your team to build";
    return () => {
      document.title = previous;
    };
  }, []);
  return (
    <div className="orbital-landing bg-background text-foreground">
      <a
        href="#landing-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-background focus:p-3"
      >
        Skip to content
      </a>
      <header className="landing-nav">
        <BrandHomeLink />
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={dark ? "Use light theme" : "Use dark theme"}
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </Button>
          <Button
            variant="ghost"
            render={<Link to="/demo" />}
            nativeButton={false}
          >
            Open demo
          </Button>
          <StartOrbitingButton className="hidden sm:inline-flex" />
        </div>
      </header>
      <main id="landing-main">
        <div className="landing-wandering-orbs" aria-hidden="true">
          {Array.from({ length: 9 }, (_, index) => (
            <span key={index}>
              <svg className="outlier-trail" overflow="visible">
                {[0.65, 0.4, 0.22, 0.1].map((opacity) => (
                  <path
                    key={opacity}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1"
                    opacity={opacity}
                  />
                ))}
              </svg>
            </span>
          ))}
        </div>
        <section className="landing-hero" aria-labelledby="hero-title">
          <OrbitalBackground />
          <div className="landing-hero-content relative">
            <h1 id="hero-title" className="landing-headline landing-enter">
              Good work needs
              <br />
              <span className="text-muted-foreground">less interruption.</span>
            </h1>
            <p className="landing-intro landing-enter">
              Keep your conversations, ideas and work together. Stay in the flow
              with Orbital.
            </p>
            <div className="landing-enter mt-8 flex flex-wrap justify-center gap-3">
              <Button
                size="lg"
                onClick={() => {
                  const target = document.getElementById("spaces");
                  if (!target) return;
                  cancelScroll.current?.();
                  cancelScroll.current = scrollToElement(target);
                }}
              >
                Take a look around
              </Button>
            </div>
          </div>
        </section>
        <FeatureShowcase />
        <section
          className="landing-wrap landing-benefits"
          aria-labelledby="benefits-title"
        >
          <h2 id="benefits-title" className="type-display">
            Built for the way your team works.
          </h2>
          <p className="type-prose text-muted-foreground">
            For PMs turning ideas into plans, developers building the next
            release, and managers keeping everyone moving.
          </p>
          <div className="landing-benefits-list">
            {[
              {
                title: "Ship faster",
                text: "Take a shared brief into sprint-ready tickets. Keep the plan and delivery in the same place.",
              },
              {
                title: "Make time for real work",
                text: "Let Orb draft the next steps from your context. Review the changes, then get back to building.",
              },
              {
                title: "Keep everything connected",
                text: "Bring Pages, tickets, and teammates into a conversation. Keep decisions close to the work they shape.",
              },
              {
                title: "Switch less. Stay focused.",
                text: "Move from a discussion to a document or a call without leaving Orbital. Start each day with a clear view of what matters.",
              },
            ].map(({ title, text }) => (
              <article key={title}>
                <h3 className="type-section-title">{title}</h3>
                <p className="type-body text-muted-foreground">{text}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="landing-wrap pb-10">
          <div className="landing-cta">
            <Orbit className="mx-auto mb-7 size-9" strokeWidth={1.2} />
            <h2 className="type-display mb-4">Experience Orbital</h2>
            <p className="type-prose mx-auto mb-7 max-w-lg text-muted-foreground">
              Orbital is in active development. Feel free to provide feedback or
              contribute.
            </p>
            <StartOrbitingButton size="lg" />
          </div>
        </section>
      </main>
      <footer className="landing-wrap flex flex-wrap items-center justify-between gap-5 py-8">
        <a href="#" className="type-title flex items-center gap-2">
          <Orbit className="size-5" />
          Orbital
        </a>
        <p className="type-caption text-muted-foreground">
          Space for people. Context for work.
        </p>
        <Button
          variant="link"
          render={<Link to="/demo" />}
          nativeButton={false}
        >
          Open workspace
          <ArrowUpRight />
        </Button>
      </footer>
    </div>
  );
}
