# Unreleased

Finished work that has no version yet. `desktop/make-page.js` puts these lines at the top of `CHANGELOG.md`.
On release, move them into the page's `CHANGELOG` under the new version and empty this list.

- Calls: voice and video calls in one-to-one chats. Call from a chat's header; an incoming call pops up in the corner with Accept and Decline and its own ringtone (Settings › Notifications › Call ringtone turns it off).
- Calls: while you're on a call a bar stays at the top of every page with the timer, mute, camera, screen sharing, call settings and hang up. Expand it into the call window to see their camera or screen large, yourself small, and go full screen.
- Calls: share your screen or one window, picked from thumbnails. On Windows, "Include computer sound" sends what your computer plays, so producers can play their DAW for the other person in stereo.
- Calls: pick your microphone, camera and speakers in call settings, switch cameras, and turn your camera on or off mid-call.
- Calls: "Missed call", "Call declined" and "Call · 3:12" lines appear in the chat, with Call back on missed calls; a missed call also pops up in the corner.
- Calls are private: voice, video and screens go straight between the two computers, encrypted. Compass's server only rings and passes on the connection details, which are end-to-end encrypted too, and keeps only who called whom, when and for how long.
- Calls follow your message rules: only people you can message can call you, blocks stop calls both ways, and a chat or person you muted rings quietly.
- Group projects: Collaborators… is in the project menu under Share (and in the project page's Share and export popup). Invite people with an expiring link you can revoke, or from Social (a card in your chat with Accept and Decline, plus a notification). Each person gets a role (Engineer, Producer, Graphic Artist, Manager, Label, Songwriter or your own mix) and you can change what they can do in each of the ten areas at any time: Hidden, View, View & export or Contribute. A collaborator only ever receives what you allow; what is hidden is never sent to their computer.
- Group projects: accepted projects show in Library › Shared with me, with the owner's name and your role. It is read-only except where you may contribute.
- Group projects: a collaborator folder in the Content Drawer (right-click › New collaborator folder…) asks who it is for. Everything that person sends carries their round profile picture as a badge on its top-right corner, on drawer tiles, list rows and quick-view tiles.
- Group projects: collaborators send contributions with what, why and what it is for. You review them in Notifications › Projects (Notifications now switches between Social and Projects): Commit all or only some parts, Keep as a version, or Decline. A contribution is always a new version; nothing is overwritten unless you tick Overwrite. Lock someone out of their folder, or remove them (optionally sending them a copy of their contributions).
- Group projects: a collaborator's uploads count against the project owner's cloud storage, and collaboration needs a paid owner once plans are enforced. The admin panel has a Collaboration page (projects, members, roles, invites, storage, revoke a link, remove a member, and an on/off switch).
- Group projects: a song's linked FL Studio zipped loop package (File › Export › Zipped loop package) is shared with collaborators who have Project files access, and the Track Menu has a Collaborators folder showing each collaborator folder with their picture badge. A package that is only a path on your computer asks you to keep a copy first. A package a collaborator sends back becomes a new project file on the song when you commit it.
- The Stream: genre chats. Every genre has an official chat made by Compass Music Player, under Communities › Genre chats. Join as many as you like: they do not count as your community.
- The Stream: an artist can mark their community official (Edit community). It carries a badge and their profile links to it.
- The Stream: Regional shows posts and songs from people in your country or state, which you pick in Settings › The Stream. Global is one live room for everyone, with slow mode and moderation.
- The Stream: For you also brings posts and songs from people your follows follow, and says who follows them.
- Themes: Winter, Spring, Summer and Halloween appear in the theme picker during their dates. A seasonal theme you pick stays yours.
- CMP Veterans: the first 100 verified artists get a CMP Veteran badge and a song on the official CMP Veterans playlist, in the Stream tab. They pick the song in Settings; Compass can pick it for them.
- Admin panel (The Stream page): Global room, Regions, Genre chats, Seasonal themes and CMP Veterans controls. Worker migration 038 (migrations-038-ideas.sql) is needed.
