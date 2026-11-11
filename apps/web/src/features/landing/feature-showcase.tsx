import { CallsPreview } from "./calls-preview";
import { ConversationsPreview } from "./conversations-preview";
import { FeatureCard, ShowcaseHeading } from "./demo-playback";
import { FeatureCarousel } from "./feature-carousel";
import { FindPreview } from "./find-preview";
import { InformedPreview } from "./informed-preview";
import { OrbPreview } from "./orb-preview";
import { PagesPreview } from "./pages-preview";
import { SprintBoardPreview } from "./sprintboard-preview";
const features = [
  {
    name: "Pages",
    className: "showcase-feature showcase-feature-pages",
    title: "Collaboration, done right.",
    Preview: PagesPreview,
  },
  {
    name: "Conversations",
    className: "showcase-feature showcase-feature-conversations",
    title: "Every conversation. All the resources.",
    Preview: ConversationsPreview,
  },
  {
    name: "Find",
    className: "showcase-feature showcase-feature-find",
    title: "Find anything, anywhere.",
    Preview: FindPreview,
  },
  {
    name: "Orb",
    className: "showcase-feature showcase-feature-orb",
    title: "More work. Less spoon-feeding.",
    Preview: OrbPreview,
  },
  {
    name: "Calls",
    className: "showcase-feature showcase-feature-calls",
    title: "A call, just a click away!",
    Preview: CallsPreview,
  },
  {
    name: "Stay informed",
    className: "showcase-feature showcase-feature-informed",
    title: "Start your day with what matters.",
    Preview: InformedPreview,
  },
  {
    name: "Sprints",
    className: "showcase-feature showcase-feature-sprints",
    title: "From the first ticket to the next release.",
    Preview: SprintBoardPreview,
  },
];
export function FeatureShowcase() {
  const slides = features.map(({ name, className, title, Preview }) => ({
    name,
    content: (
      <FeatureCard name={name} className={className}>
        <header className="showcase-copy">
          <h3>{title}</h3>
        </header>
        <Preview />
      </FeatureCard>
    ),
  }));
  return (
    <section
      id="spaces"
      className="landing-wrap feature-showcase scroll-mt-24"
      aria-labelledby="spaces-title"
    >
      <ShowcaseHeading />
      <FeatureCarousel slides={slides} />
    </section>
  );
}
