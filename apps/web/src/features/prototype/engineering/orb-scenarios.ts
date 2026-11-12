import { engineeringSteps } from "./fixtures";
import type { RunStep } from "./types";
export type OrbScenario = {
  text: string;
  proposal?: "ticket" | "event" | "pr";
  title: string;
  sources: string[];
  steps: RunStep[];
};
export function scenarioFor(text: string): OrbScenario {
  const query = text.toLowerCase();
  if (/repo|code|pull request|branch|implement/.test(query))
    return {
      title: "Review the implementation",
      proposal: "pr",
      text: "I prepared a focused change for the skipped-checklist flow. Progress is saved when a teammate skips onboarding, and Home offers a way back in. The workspace has the diff, a result preview and example checks for your review.",
      sources: ["Onboarding brief", "ORB-2", "Repository instructions"],
      steps: engineeringSteps,
    };
  if (/call|meeting|schedule/.test(query))
    return {
      title: "Schedule the onboarding review",
      proposal: "event",
      text: "I’ve prepared a review for today at 14:00 with Launch crew. Confirm the details before adding it to your demo calendar.",
      sources: ["Launch crew", "Your calendar"],
      steps: [
        {
          title: "Identified the participants",
          detail: "Maya, Alex and Sam are members of Launch crew.",
          tool: "Read Team",
          source: "Launch crew · 3 people",
        },
        {
          title: "Prepared the event",
          detail:
            "Onboarding review, today at 14:00. No invitations have been sent.",
          tool: "Draft event",
          source: "Personal calendar",
        },
      ],
    };
  if (/ticket|plan|sprint|feature/.test(query))
    return {
      title: "Keep skipped tasks available on Home",
      proposal: "ticket",
      text: "The brief and Team discussion agree on the next step: preserve skipped onboarding work and make it easy to resume. I’ve scoped a ticket with clear acceptance criteria and linked it to the current sprint.",
      sources: ["Onboarding brief", "Launch crew discussion", "Sprint 04"],
      steps: [
        {
          title: "Read the shared context",
          detail:
            "Reviewed the onboarding brief and Team decisions about skipped tasks.",
          tool: "Read context",
          source: "Page · Conversation",
        },
        {
          title: "Checked the delivery plan",
          detail: "Matched the work to Sprint 04 and the onboarding release.",
          tool: "Read sprint",
          source: "Sprint 04 · 0.4.0",
        },
        {
          title: "Drafted the next step",
          detail:
            "Prepared a ticket with acceptance criteria. Waiting for your approval.",
          tool: "Draft ticket",
          source: "Proposed ticket",
        },
      ],
    };
  return {
    title: "Let’s make the next step clear",
    text: "I can help plan the onboarding, turn the brief into tickets, explore the connected repository, or schedule a review. Which outcome would you like to work toward?",
    sources: ["Current workspace"],
    steps: [
      {
        title: "Checked the available context",
        detail:
          "The workspace includes Pages, conversations, planning and an example repository. Choose a task to continue.",
        tool: "Read workspace",
      },
    ],
  };
}
