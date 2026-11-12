import type { EngineeringTask } from "./types";
export const engineeringSteps = [
  {
    title: "Gathered project context",
    detail:
      "Read the onboarding brief, ORB-2 and the repository instructions. The checklist must remain resumable after a reload.",
    tool: "Read context",
    source: "Onboarding brief · ORB-2",
  },
  {
    title: "Inspected the existing flow",
    detail:
      "Found that dismissing the checklist removes it from Home without saving progress.",
    tool: "Read files",
    source: "src/onboarding/checklist.tsx",
  },
  {
    title: "Prepared a focused change",
    detail:
      "Persist skipped progress and show a resume action on Home. Preserve the completed state.",
    tool: "Edit files",
    source: "3 files changed",
  },
  {
    title: "Checked the resume path",
    detail:
      "Illustrative checks: resume after reload, preserve completed tasks, and keyboard navigation. No commands run in this prototype.",
    tool: "Preview checks",
    source: "3 example checks passed",
  },
] satisfies EngineeringTask["steps"];
export function seedEngineeringTasks(): EngineeringTask[] {
  return [
    {
      id: "onboarding-task",
      title: "Keep onboarding within reach",
      repositoryId: "repo-1",
      branch: "orb/resume-onboarding",
      ticket: "ORB-2",
      status: "review",
      prompt:
        "Keep skipped onboarding tasks available on Home. Follow the existing checklist patterns and add a test for resuming after a reload.",
      summary:
        "Skipped tasks now stay on Home with a clear Resume action. Checklist progress survives a reload, while completed tasks stay completed.",
      steps: engineeringSteps,
      files: [
        {
          path: "src/onboarding/checklist.tsx",
          before: `import { useChecklist } from "./use-checklist";\n\nexport function Checklist() {\n  const { tasks, dismiss } = useChecklist();\n\n  function skipForNow() {\n    dismiss();\n  }\n\n  return <TaskList tasks={tasks} onSkip={skipForNow} />;\n}`,
          after: `import { useChecklist } from "./use-checklist";\nimport { saveProgress } from "./progress";\n\nexport function Checklist() {\n  const { tasks, dismiss } = useChecklist();\n\n  function skipForNow() {\n    saveProgress({ tasks, skipped: true });\n    dismiss();\n  }\n\n  return <TaskList tasks={tasks} onSkip={skipForNow} />;\n}`,
        },
        {
          path: "src/home/onboarding-card.tsx",
          before: `export function OnboardingCard({ progress }) {\n  if (progress.skipped) return null;\n\n  return <Checklist progress={progress} />;\n}`,
          after: `export function OnboardingCard({ progress }) {\n  if (progress.complete) return null;\n\n  if (progress.skipped) {\n    return (\n      <ResumeCard\n        title="Pick up where you left off"\n        action="Resume onboarding"\n        progress={progress}\n      />\n    );\n  }\n\n  return <Checklist progress={progress} />;\n}`,
        },
        {
          path: "tests/onboarding.test.tsx",
          before: `import { render, screen } from "@testing-library/react";\n\nit("shows the checklist for a new teammate", () => {\n  render(<Home progress={emptyProgress} />);\n  expect(screen.getByText("Get started")).toBeVisible();\n});`,
          after: `import { render, screen } from "@testing-library/react";\n\nit("shows the checklist for a new teammate", () => {\n  render(<Home progress={emptyProgress} />);\n  expect(screen.getByText("Get started")).toBeVisible();\n});\n\nit("offers to resume skipped onboarding", () => {\n  render(<Home progress={skippedProgress} />);\n  expect(screen.getByText("Resume onboarding")).toBeVisible();\n});`,
        },
      ],
    },
  ];
}
