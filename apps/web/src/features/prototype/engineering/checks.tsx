import { Check, CheckCheck, FlaskConical, ShieldCheck } from "lucide-react";
export function PreviewChecks() {
  return (
    <section className="engineering-checks">
      <div className="flex items-center gap-3">
        <span className="engineering-check-icon">
          <CheckCheck className="size-5" />
        </span>
        <div>
          <h3 className="type-label">Ready for a closer look</h3>
          <p className="type-caption mt-1 text-muted-foreground">
            3 example checks passed
          </p>
        </div>
      </div>
      <div className="mt-5 divide-y">
        {[
          {
            title: "Onboarding behavior",
            detail: "Resume skipped tasks after a reload",
            icon: FlaskConical,
          },
          {
            title: "Existing progress",
            detail: "Completed tasks remain completed",
            icon: CheckCheck,
          },
          {
            title: "Interaction",
            detail: "Resume action supports keyboard navigation",
            icon: ShieldCheck,
          },
        ].map((check) => (
          <div key={check.title} className="flex items-center gap-3 py-4">
            <check.icon className="size-4 text-muted-foreground" />
            <div className="flex-1">
              <p className="type-label">{check.title}</p>
              <p className="type-caption mt-1 text-muted-foreground">
                {check.detail}
              </p>
            </div>
            <Check className="size-4 text-emerald-600 dark:text-emerald-400" />
          </div>
        ))}
      </div>
      <p className="type-caption mt-3 text-muted-foreground">
        Illustrative results. This prototype does not execute code or CI.
      </p>
    </section>
  );
}
