# Frozen judges’ deployment

The public design review site is https://orbital.chavanpratik-pc.workers.dev/.

Cloudflare Worker `orbital` builds from **design-review**, not `main`. The branch and tag `design-review-2026-11-13` preserve commit `f80b778`. This setting was saved and verified in the Cloudflare dashboard.

Do not push product work to `design-review`, deploy product assets to Worker `orbital`, or change this Worker's production branch. Keep it unchanged while judges review it. Product development continues on `main` and requires a separate deployment target.

Build: `npm run build:prototype`. Deploy command: `npm exec --workspace @teamspace/web -- wrangler deploy`. The prototype entry has no backend requirement. `/` opens the landing page; authentication links enter `/demo`.

Restoration verified publicly: landing, Start orbiting navigation and the Home demo rendered successfully. The original incident occurred because prototype mode was changed to build the authenticated product entry.
