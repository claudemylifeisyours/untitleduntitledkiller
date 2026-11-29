# Content Drawer: project folders and track sorting (owner, 2026-11-29)

Owner: "content drawer needs true track sorting. projects will be organized with preset folders."
Folder names below are Claude's proposal (the owner said "you can come up with the folder naming conventions").

## The tree

```
Projects/
  Night Drive/
    Night Drive (Master)/                 ← always there; the project as it is
      Tracks/
        01 Intro/
          Song/                           ← the song's audio: mixes, masters, the final file
            Project Files/                ← DAW sessions for the song (.als .flp .logicx .ptx .rpp .cpr .song .bwproject …)
          Instrumental/
            Project Files/
          Audio/                          ← everything else: stems, vocals, raw takes, demos, samples
            Project Files/
        02 Second Song/
          …
      Materials/
        Cover Art/                        ← covers, drafts, finals
          Project Files/                  ← .psd .ai .afdesign .xcf .procreate …
        Marketing/                        ← posts, flyers, banners, billboards, videos
          Project Files/
        Project Files/                    ← asset libraries and design files that aren't one cover or one post
          Web Links/                      ← virtual: links to Canva, Picsart, Adobe Express, Figma … projects
    Night Drive (Deluxe)/                 ← a version: right-click the project folder › Create version…
      Tracks/ …
      Materials/ …
```

## Rules
- **Master is automatic.** Every project has "<Project> (Master)". Right-click the project folder › **Create version…** asks for a name and makes "<Project> (<name>)" with the same Tracks and Materials folders. A new version starts with the master's track list. Tracks are shared links, not copies of the audio. Versions can be renamed and deleted; the Master can't be deleted. If the app already has a deluxe or edition idea, a version maps onto it.
- **True track sorting.** The Tracks folders follow the tracklist: numbered "01 Name", in tracklist order (disc 2 continues "2-01 Name" when a project has discs). Reorder, rename, add or remove a song in the tracklist and its folder follows, and the reverse. Undesignated songs sit in "Tracks/Undesignated", instrumentals in their song's "Instrumental" folder when linked.
- **The drawer shows what the app already has.** A song's audio versions, audio folders and DAW project files (Track Menu) appear in its Song / Instrumental / Audio / Project Files folders. Adding a file in the drawer adds it to the track the same way the Track Menu does. There is one store, not two.
- **Auto-filing.** A DAW session dropped on a track folder goes into that part's Project Files. An image dropped on Materials goes to Cover Art. A design file (.psd, .ai …) goes to the Project Files of where it was dropped.
- **Preset folders can't be renamed or deleted.** You can add your own folders and files inside any of them.
- **Web Links** hold links, not files: name, URL, and a service icon (Canva, Picsart, Adobe Express, Figma, other). Add with "Add link…". Double-click opens it in the browser.
- **The old type folders stay** (Albums, Album Covers, CDs, Vinyls). Album Covers also appear in each project's Materials › Cover Art.

## Filters
- Filters gain **Project files**, with sub-choices: Song, Instrumental, Audio, Cover Art, Marketing, Other. Pick any mix, e.g. "only DAW sessions for instrumentals".
- Existing filters (Audio, Images, Covers, CDs, Vinyls, PSDs), search and the path bar keep working across the new tree.
