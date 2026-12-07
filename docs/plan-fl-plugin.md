# Compass Music Player plug-in for FL Studio (idea, owner 2026-12-07)

Free. Target: spring 2027. Not started; owner has not said go.

Inside an FL Studio plug-in window, without the full Compass window:
- Your exported songs: browse, play through FL's mixer, drag onto the Playlist.
- Your projects: open any project or past version (FL's normal open, so FL asks to save first).
- APM versions of the open project: milestones, tags, notes. Full history, restore and backup need APM.
- Content Drawer: browse your sounds, kits, MIDI and plug-ins and drag them into FL.

Build sketch: VST3 with iPlug2 (no revenue-capped licence), a web view for the UI that reuses Compass's pages,
reading the same local APM store; saving versions runs in a small windowless Compass helper, so a crash in the
plug-in's work never takes FL down. Windows first; Mac after the Mac App Store app (plug-ins ship outside the store).
