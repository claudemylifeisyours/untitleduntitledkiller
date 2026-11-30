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

## Open verses (owner, 2026-11-29) — next, after the collaborator core lands
An **open verse** is a version of a song with a part left open, such as verse 2, for a collaborator to write and record. It lives in the song's folder under **Open verses**. It's built with the Track Menu, as its own version type.

**Making one (owner):**
- Pick the song version.
- Mark the open part: start and end, shown as a region on the waveform and snapped to bars when BPM is known.
- Add notes: theme, key, BPM, what you're after.
- Choose what goes in. Any of these can be left out:
  - the full song with the gap, for reference;
  - the instrumental, for recording;
  - your own vocal stems;
  - a guide/reference vocal for the open part;
  - project files.

**Sending it:**
- Send it through Social or with a link to one person or several. Each person gets their own copy.
- It only gives access to that open verse, nothing else in the project. Rule number one still applies.
- It lands in their Library as **its own project**: "Song name (open verse) · from Artist". It holds the song, your vocals, the reference showing exactly where their part goes, and a fixed folder layout:

```
Song name - Open Verse/
  Reference/       the song with the gap and a count-in click (and guide vocal if given)
  Instrumental/    for recording
  Vocals/          the owner's vocal stems
  Markers/         open part start/end, bars, BPM, key, as metadata + markers.txt + a MIDI/cue marker file for DAWs
  Project Files/   template sessions laid out the same way (one per supported DAW, from the Launcher's DAW list)
  Your Part/       the return folder: what they put here is what comes back
```

**Return naming:**
- Files in Your Part are named `Song - Their name - Open verse - <stem>.wav`.
- They use the same sample rate as the kit and start at the song's 0:00, so they line up with no guessing.
- Files that start at the open part instead are still accepted: the Markers offset is applied.

**Sending it back:**
- They press **Send back** and add a message: what, why, and what it's for.
- It arrives as a **contribution** (a branch) on the owner's song, in Notifications › Projects, and is never overwritten.

**Integrating it (owner):**
- Preview it in place: your song with their part dropped into the open section.
- Then **Commit as a new version**, e.g. "Song (feat. Name) v1", or keep it as a version, or decline it.
- Their stems go to the song's Audio › Open verses › Name, and their project files to Project Files.
- Their profile picture badge marks everything they sent.
- Credits on the song get "feat. Name" and their role (Songwriter / Vocalist) if you accept.

**On their side:**
- They keep their project, and can keep a copy of their own part.
- If the owner declines or closes the open verse, they keep only what they made, unless the owner allowed keeping the reference.

**Plans:** sending open verses uses the owner's storage, the same as collaborator folders.

## Built (desktop and worker, 2026-11-29)
- Worker: `backend/token-server/src/collab.js`, migration `migrations-030-collab.sql`, tests `test/collab.mjs`; admin panel page Collaboration (`src/admin.js`). Every route checks the owner's grid on the server; non-members and removed members get 404 everywhere.
- The data model already allows open verses: a member grant can be scoped to one item (`collab_members.scope_item`, `collab_invites.scope_item`), and a contribution has `source` (`folder` or `openverse`), `src_project`, `item`, `offset_s` and `marker`. Invite, accept, contribution, commit and decline are the same routes.
- Desktop: `index.html`, the block "group projects (bh-collab)" (before `NAV_ACT`). Tests: `desktop/test/collab.e2e.js`.
- Later pass (phone and web): the same routes; see the report in the commit message for what is left.

## Brought onto the new main line (fixes-145, 2026-11-30)
- Same worker, migration and tests as above; the desktop part was adapted to the new menus instead of reverting them.
- **Where Collaborators lives now:** project menu (⋯ or right-click) › **Share › Collaborators…** (Share is a submenu once it has two rows, so the menu stays at 12 rows or fewer), and the Collaborators… button in the project page's Share and export popup. The separate key beside Share is gone.
- **Collaborator folders:** they are drawer folders (Content Drawer, with the person's profile picture badge on the folder and on everything in it). The **Track Menu** now has a **Collaborators** folder: this project's collaborator folders (click to open one in the Content Drawer, + to make one) and the song's project package.
- Rule number one is unchanged: every route checks the owner's grid on the server (`src/collab.js`); the app only publishes, it never decides who sees what.

## Sharing a project's components: zipped loop packages (2026-11-30)
- The unit is a song's linked project file (the Track Menu's Project files, `t.links`). An FL Studio **zipped loop package** (.zip) is preferred; a plain .flp is sent only when the song has no zip (the Track Menu tips to save as a zipped loop package).
- It is published in the **Project files** area as one item per song (item id = the song id, file names as linked), so the area's grid decides who gets it (Hidden: not listed and 404; View: listed, no download; View & export or Contribute: download), and a grant scoped to one song only covers that song. Nothing is uploaded while nobody has Project files access.
- A link that is only a path on the owner's computer can't be read by the app (there is no file bridge), so the Track Menu offers **Keep a copy…**: the owner picks the file once, the app keeps it (hidden in the Content Drawer, as a dropped project file is) and it goes up with the cloud's normal upload. Collaborators upload their own work through the existing signed upload tickets.
- A package a collaborator contributes (Project files, for a song) becomes a new project file link on that song when committed or kept (a branch, never an overwrite); Commit makes it the one Open in… uses.
- Later: the Launcher's drum-kit and project-backup work (docs/plan-launcher-kits.md, branch fx-kits) keeps its own package and kit list; when it lands, `coZips()` should read that list instead of `t.links`. Sending the kits a project uses as separate components (when there is no zip), the phone and web clients, and showing package sizes (the area item says size 0 for now) are not done.

