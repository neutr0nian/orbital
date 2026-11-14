# Product UI parity audit

Compared the production feature modules with `features/prototype` on 2026-11-13. This is a source comparison; browser layout validation remains required.

| Area | Confirmed difference | Next implementation |
| --- | --- | --- |
| Orb | Product uses shared ChatHeader, ChatMessageLayout and ChatComposer already, but lacks prototype thread, message stars, conversation search and menu controls | Add controls with persistent product data contracts |
| Engineering | Repository setup, code changes pane and pull request UI exist only under prototype/engineering | Port reusable presentation components and connect product routes |
| Settings | Product has profile/password/guest settings; repository management exists only in prototype | Add settings navigation and repository view |
| Pages | Product has sharing and delete icon actions; lacks prototype bulk selection and page favorites | Add selection toolbar and favorites persistence |
| Home | Stat cards declared destinations but rendered noninteractive divs | Fixed: render router links with hover and focus states |
| Board | Product cards lacked the prototype hover treatment | Fixed: add hover/focus accent |
| Board | Product priority is plain text despite shared TicketPriorityBadge | Reuse priority badge |
| Calls | Product already has participant actions and All/Scheduled/Missed filters; prototype adds sidebar favorites/date grouping | Add grouping after choosing persisted favorites contract |

Do not port prototype-only local state as if it were persisted product functionality. Profile editing already exists in the product; the prototype's read-only fields are intentional and are not a product gap.
