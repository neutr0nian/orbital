export type CodeFile = { path: string; before: string; after: string };
export type RunStep = {
  title: string;
  detail: string;
  source?: string;
  tool: string;
};
export type EngineeringTask = {
  id: string;
  title: string;
  repositoryId: string;
  branch: string;
  ticket: string;
  status: "review" | "completed";
  prompt: string;
  summary: string;
  files: CodeFile[];
  steps: RunStep[];
};
export type ReviewComment = {
  id: string;
  body: string;
  file?: string;
  line?: number;
};
export type DemoPullRequest = {
  id: string;
  title: string;
  status: string;
  diff: string;
  taskId?: string;
  repositoryId?: string;
  comments?: ReviewComment[];
  reviewedFiles?: string[];
};
