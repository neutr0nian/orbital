import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Bold,
  Check,
  Code,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Pencil,
  Quote,
  Redo2,
  Share2,
  Undo2,
} from "lucide-react";
import { useContext } from "react";

import { PreviewStep } from "./demo-context";
import { Person, TypedLine } from "./demo-elements";

export function PagesPreview() {
  const step = useContext(PreviewStep);
  return (
    <div className="showcase-window showcase-page-preview">
      <header className="demo-page-titlebar">
        <div className="flex items-center gap-3">
          <h4 className="type-page-title">Onboarding brief</h4>
          <Pencil className="size-3.5" />
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline">Owner</Badge>
          <Button size="sm" variant="outline">
            <Share2 />
            Share
          </Button>
        </div>
      </header>
      <div className="demo-page-presence">
        <div className="flex items-center gap-2">
          <Badge variant="outline">Live collaboration</Badge>
          <span>{step !== null && step < 6 ? "Saving…" : "Saved"}</span>
        </div>
        <div className="flex items-center gap-2">
          <Person name="Maya" />
          <Person name="Alex" />
          <span>2 online</span>
        </div>
      </div>
      <div className="demo-page-toolbar" aria-label="Page formatting">
        <Bold />
        <Italic />
        <span>H1</span>
        <span>H2</span>
        <List />
        <ListOrdered />
        <Quote />
        <Code />
        <Undo2 />
        <Redo2 />
        <ImagePlus />
      </div>
      <div className="showcase-document">
        <h4>A better first five minutes.</h4>
        <div className="collab-line">
          Help new teammates get from an empty workspace
          <TypedLine
            text=" to their first shared project."
            active={step !== null && step < 3}
            complete={step === null || step >= 3}
            name="Maya"
          />
        </div>
        <div className="showcase-doc-section">
          <span className="showcase-small-label">What success looks like</span>
          <div>
            <Check />
            Create a first project with confidence
          </div>
          <div className="collab-line">
            <Check />
            <TypedLine
              text="Know exactly what to do next"
              active={step !== null && step >= 2 && step < 5}
              complete={step === null || step >= 5}
              name="Alex"
            />
          </div>
          <div className="collab-line">
            <Check />
            <TypedLine
              text="Keep skipped tasks available on Home"
              active={step !== null && step >= 4 && step < 7}
              complete={step === null || step >= 7}
              name="Maya"
            />
          </div>
        </div>
        <div className="collab-presence">
          <span className="collab-presence-dot" />
          <span>
            {step === null || step >= 6
              ? "All changes saved. Together."
              : "Maya and Alex are editing this Page"}
          </span>
        </div>
      </div>
    </div>
  );
}
