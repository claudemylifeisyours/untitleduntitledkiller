# Group projects: collaborators, roles and contributions (owner, 2026-11-29)

**Rule number one:** a collaborator only sees and touches what the project's owner (the "parent") allows. Nothing else is sent to their device, and the server enforces this. Hiding it in the UI is not enough.

## Joining
- The owner invites people to a project in one of two ways:
  - **an invite link** (expiring, can be revoked);
  - **an invite sent through Social** (a DM card with Accept / Decline, plus a notification).
- Each invite carries a role. The owner can change the role and its permissions at any time.
- Accepted projects show in the collaborator's Library under **Shared with me**, with the owner's name and their own role.

## Areas (what a permission applies to)
- Song folders: Songs (final masters).
- Demos.
- Instrumentals.
- Audio / stems.
- Project files (DAW sessions).
- Cover Art.
- CDs & Vinyls (Creator designs).
- Marketing.
- Tracklist & info: order, titles, credits, release info.
- Lyrics & notes: lyrics, writing notes and voice memos for each song.

Each area has one access level:
- **Hidden:** they can't see that it exists.
- **View:** listen to or look at it in the app.
- **View & export:** download and export it too.
- **Contribute:** add new versions (branches) and new files inside their own collaborator folders.

The owner can set any level for any area, per person. Presets are only starting points.

## Preset roles
| Role | Songs | Demos | Instrumentals | Audio/stems | Project files | Cover Art | CDs & Vinyls | Marketing | Tracklist & info | Lyrics & notes |
|---|---|---|---|---|---|---|---|---|---|---|
| Engineer | Contribute | View | View & export | Contribute | Contribute | Hidden | Hidden | Hidden | View | View |
| Producer | Contribute | Contribute | Contribute | Contribute | Contribute | Hidden | Hidden | Hidden | View | View |
| Graphic Artist | Hidden | Hidden | Hidden | Hidden | Hidden | Contribute | Contribute | Contribute | View | Hidden |
| Manager | View | View | View | Hidden | Hidden | View | View | Contribute | View | View |
| Label | View & export | View | View & export | Hidden | Hidden | View & export | View & export | View & export | View | View |
| Songwriter | View | Contribute | View & export | Hidden | Hidden | Hidden | Hidden | Hidden | View | Contribute |
| Collaborator | Hidden | Hidden | Hidden | Hidden | Hidden | Hidden | Hidden | Hidden | View | Hidden |

The plain Collaborator role starts with nothing, and the owner picks what to allow.

## Collaborator folders
- In any area they can Contribute to, the owner can make a **Collaborator folder**. It asks which collaborator it's for.
  - Producers can also create their own new folders inside Instrumentals.
- Everything in a collaborator's folder carries their **profile picture as a badge in the top-right corner, poking out** like an app notification badge. This applies on tiles, rows and in the quick view.
- The owner controls each collaborator folder:
  - open it and change anything in it;
  - **lock** the collaborator out of it (it stays, read-only for the owner);
  - **remove** the collaborator from the project entirely;
  - optionally **send them away with a copy** of their own contributions. The copy goes into their own Content Drawer or library. The owner chooses whether to do this.

## Contributions are branches, never overwrites
- Whatever a collaborator does is a **new version (branch)** of something. Nothing is ever overwritten. The only exception is when the owner explicitly chooses "Overwrite".
- Each contribution's metadata records:
  - who made it;
  - their role;
  - what changed;
  - why;
  - what it was for (e.g. mixing improvements, arrangement change, new cover idea, mastering, stems).
- The contributor fills in the "what" and "why" when they submit, as a commit message.
- The owner sees contributions in **Notifications › Projects** and on the item itself. For each one the owner can:
  - **Commit:** make it the version the project uses. Optionally commit only some parts, such as some files of a multi-file contribution or only the new tracklist order.
  - **Keep as a version.**
  - **Decline:** it stays in the collaborator's folder, marked declined.
- Every committed contribution keeps its history. Any earlier version can be restored.

## Storage and plans
- A collaborator's uploads count against the **project owner's** cloud storage.
- Collaboration needs a paid plan for the owner once `ENFORCE_PLANS` is on (December). Until then it's open in Alpha.

## Admin panel
The admin panel gets a Collaboration section. Admins can:
- see projects with collaborators, members, roles and pending invites;
- revoke invite links;
- remove a member;
- see contribution counts and storage used.

Admins never get the file contents unless there's a report.

## Clients
- Desktop: everything.
- Web and phone, in a later pass:
  - accept invites;
  - "Shared with me";
  - view and export within permissions;
  - upload a contribution with a message;
  - review and commit contributions for the owner.

## Built (desktop and worker, 2026-11-29)
- Worker: `backend/token-server/src/collab.js`, migration `migrations-030-collab.sql`, tests `test/collab.mjs`; admin panel page Collaboration (`src/admin.js`). Every route checks the owner's grid on the server; non-members and removed members get 404 everywhere.
- The data model already allows open verses: a member grant can be scoped to one item (`collab_members.scope_item`, `collab_invites.scope_item`), and a contribution has `source` (`folder` or `openverse`), `src_project`, `item`, `offset_s` and `marker`. Invite, accept, contribution, commit and decline are the same routes.
- Desktop: `index.html`, the block "group projects (bh-collab)" (before `NAV_ACT`). Tests: `desktop/test/collab.e2e.js`.
- Later pass (phone and web): the same routes; see the report in the commit message for what is left.
