# Typography

Status: initial product baseline. Typography only; retain shadcn's neutral theme and component variants.

Use the existing self-hosted Geist Variable font. The default browser root size stays untouched (normally 16px). Sizes and line heights are in rem; the px equivalents below assume that default.

| Role / class         | Size / line height | Weight | Tracking | Use                                                             |
| -------------------- | ------------------ | ------ | -------- | --------------------------------------------------------------- |
| `type-display`       | 32 / 40px          | 600    | -0.025em | Rare overview or empty-state headline; never routine app chrome |
| `type-page-title`    | 24 / 32px          | 600    | -0.02em  | Page heading: planning, board, chat, docs                       |
| `type-section-title` | 20 / 28px          | 600    | -0.015em | Section heading within a page or document                       |
| `type-title`         | 16 / 24px          | 600    | -0.01em  | Card title, dialog title, document subheading                   |
| `type-body`          | 14 / 22px          | 400    | normal   | Descriptions, chat text, ticket content, general interface copy |
| `type-prose`         | 16 / 28px          | 400    | normal   | Long-form documents and feature briefs                          |
| `type-label`         | 14 / 20px          | 500    | normal   | Field labels and short action labels                            |
| `type-caption`       | 12 / 16px          | 400    | normal   | Timestamps, helper text, secondary metadata                     |

## Usage

```tsx
<h1 className="type-page-title">Feature planning</h1>
<p className="type-body text-muted-foreground">Define the scope.</p>
<CardTitle className="type-title">Acceptance criteria</CardTitle>
<label htmlFor="title" className="type-label">Title</label>
<span className="type-caption text-muted-foreground">Updated 2 minutes ago</span>
```

- Select a role instead of assembling arbitrary font sizes, line heights, weights, and tracking. Change the shared tokens when the scale evolves.
- Choose semantic HTML independently of visual size. Use one page h1, then logical heading levels. A small section can still use an h2 styled with `type-title`.
- Use 14px body for the workspace and 16px prose for sustained reading. Use caption only for secondary metadata, never essential instructions or message content.
- Labels use 500; headings use 600; body uses 400. Avoid all-caps headings, excessive letter spacing, and truncating essential text.
- Typography classes do not set colors, margins, widths, or layout. Pair them with existing shadcn semantic color utilities as needed.
- Keep generated shadcn control defaults (buttons, badges, sidebar labels) intact. These compact components have their own density rules. Use role classes for authored product content and explicit title/description slots.
- Use `document-prose` for editor content. It maps headings and body to the same tokens and restores list markers. Editor text styles must be scoped; never add global h1/p rules that affect controls.
- Do not shrink the scale on narrow screens. Let headings wrap; reserve display for exceptional use. Do not disable browser zoom or set a fixed root font size.
- For metrics, add `tabular-nums`. For code, use `font-mono`. Neither needs a separate size scale.

## Source

`apps/web/src/typography.css` owns sizes, line heights, weights, tracking, role utilities, and document prose styling. It is imported by the main stylesheet. No new package is required.

## Verification when changing typography

Check page headings, card titles, multiline descriptions, and document heading/list content. Verify narrow layouts and browser zoom at 200%; essential content must wrap without clipping. Run the frontend typecheck and build.
