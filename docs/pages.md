# Pages

Pages is Orbital's documentation space. The home table lists pages the user owns or can access. Pages are standalone and private by default, with Viewer/Editor sharing for individual users and Teams. This is a Notion-like page concept using our own PostgreSQL model, not Notion's service or database features.

## Schema

| Table            | Purpose                                                                            |
| ---------------- | ---------------------------------------------------------------------------------- |
| pages            | UUID, owner, title, binary Yjs state, metadata version, created/updated timestamps |
| page_user_shares | Page/user composite key; Viewer or Editor grant                                    |
| page_team_shares | Page/Team composite key; Viewer or Editor grant                                    |

```mermaid
erDiagram
  user ||--o{ pages : owns
  pages ||--o{ page_user_shares : grants
  user ||--o{ page_user_shares : receives
  pages ||--o{ page_team_shares : grants
  teams ||--o{ page_team_shares : receives
  teams ||--o{ team_members : includes
  user ||--o{ team_members : joins
```

The legacy project-linked documents table is preserved but unused by Pages. Metadata and body concurrency are separate: title changes require the current version, while Yjs merges body updates. Share records cascade on page deletion. Owner references prevent account deletion while owned pages remain.

## Access policies

| Operation                      | Owner | Editor | Viewer |
| ------------------------------ | ----- | ------ | ------ |
| List, read, join collaboration | Yes   | Yes    | Yes    |
| Edit body or rename            | Yes   | Yes    | No     |
| Manage sharing or delete       | Yes   | No     | No     |

Users without a grant cannot discover or read the page. Effective access is the strongest of ownership, individual grants, and grants inherited through all Teams. Team admins do not implicitly own pages. Owners can share with registered people and Teams they belong to. New members inherit Team grants; removal revokes that path while independent grants remain effective. Viewer restrictions are enforced on the server.

## Collaboration

Tiptap, Yjs, and Hocuspocus run through the authenticated API WebSocket at /api/pages/collaboration. Existing HTTP-only session cookies and an exact origin check authenticate each requested page. The server rechecks sessions and access before processing updates, including passive readers. Presence identities come from authenticated server contexts.

Sharing changes close active page sockets after commit. Team membership changes recheck page connections. Sign-out closes page connections for that session. Clients reconnect using current permissions. Editing is disabled while disconnected, and unsent updates trigger a navigation warning.

PostgreSQL persistence uses a 400 ms debounce with a 1.5 second maximum delay. Saved requires an acknowledgment matching the client's exact state vector; a synchronization acknowledgment alone is insufficient. Last-connection close flushes pending stores, and API shutdown waits for document unload. A process crash before persistence can lose changes still marked Saving. Offline persistence and revision history are not implemented.

This version assumes a single API process owns live documents. Multiple API replicas require shared document synchronization/ownership before deployment. The legacy standalone collaboration service is not launched by npm run dev.

## Routes

| Method           | Route                               | Purpose                                     |
| ---------------- | ----------------------------------- | ------------------------------------------- |
| GET/POST         | /api/pages                          | List accessible pages / create private page |
| GET/PATCH/DELETE | /api/pages/:id                      | Metadata / version-checked rename / delete  |
| GET/POST         | /api/pages/:id/shares               | List / upsert grants                        |
| DELETE           | /api/pages/:id/shares/:kind/:target | Revoke a grant                              |
| POST             | /api/pages/:id/flush                | Retry persistence                           |
| WebSocket        | /api/pages/collaboration            | Collaborative editor protocol               |

The UI uses a Pages table with title search, owner/access/updated columns, direct creation into the Untitled editor, and owner-only deletion confirmation. Detail views offer formatting, rename, sharing, authenticated presence, and save status. The old /docs URL redirects to /pages.

## Verification

Integration tests cover private isolation, user/Team grants, title conflicts, simultaneous edits, persistence, read-only writes, membership removal, sign-out, and deletion. They use disposable users in the dedicated test database.

## Content blocks and images

The editor supports `/` commands at the start of a block, filtered by name/keyword (including multi-word searches), with arrow keys, Enter, and Escape. Initial blocks are Text, H1–H3, bulleted and numbered lists, to-do lists, quote, code block, divider and image. This is content editing, not interactive forms or a full Notion database.

Selecting text opens a contextual shadcn toolbar for bold, italic, underline, strikethrough and inline code. Existing top toolbar shortcuts remain available. View-only readers cannot insert or format blocks or toggle checklist items.

Images can be chosen from the toolbar or slash menu, pasted from the clipboard, or dropped into the editor. Upload positions map through concurrent document transactions. Images live in `page_images`, separately from the Yjs document; the document stores only an authenticated local image URL and alt text. Reloading retains image and checklist nodes through the normal collaboration state.

`POST /api/pages/:id/images` accepts a raw PNG/JPEG/WebP/GIF image body, up to 5 MB. Signature/type checks and a 50 MB per-Page limit apply. Only owners/editors upload. `GET /api/pages/:id/images/:imageId` checks current Page access on each request and serves `private, no-store` with `nosniff`. Page deletion cascades its images. SVG and external image URLs are not supported; only local Page-image endpoints are rendered or pasted as images.

Removing an image block keeps the underlying uploaded asset so collaborative undo can restore it. Unreferenced-asset cleanup is a future retention task; retained assets count toward the Page limit. Storage can move to a self-hosted object store later behind the same authenticated endpoints.

Image uploads participate in the leave-Page warning. Upload failures appear as editor errors, and editing remains disabled while disconnected or after access loss. Browser checks use a disposable private Page; the existing user document is preserved.
