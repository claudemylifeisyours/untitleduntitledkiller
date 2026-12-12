import SwiftUI

/// Pick albums you own in the iPhone's music library and bring them into Albums (owner). They come in as local albums
/// with the red Apple Music badge. A tap on an album brings it in at once (owner, Dec 8: simpler).
struct ITunesImportView: View {
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    /// Called each time an album has come in; not called on Done without one.
    var done: () -> Void = {}
    @State private var albums: [ITunesLibrary.Album]?
    @State private var denied = false

    var body: some View {
        NavigationStack {
            Group {
                if denied {
                    VStack(spacing: 12) {
                        Text("Compass Music Player cannot see your music library.").font(.compass(18, .bold)).multilineTextAlignment(.center)
                        Text("Turn on Media & Apple Music for it in Settings.").foregroundStyle(t.ink3)
                        Button("Open Settings") { if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) } }.buttonStyle(.key)
                    }.padding(30)
                } else if let albums {
                    if albums.isEmpty {
                        Text("No albums you own are on this iPhone. Songs from Apple Music, and purchases that are not downloaded, cannot come in.")
                            .multilineTextAlignment(.center).foregroundStyle(t.ink3).padding(30)
                    } else {
                        List {
                            Section {
                                ForEach(albums) { a in row(a) }
                            } footer: {
                                Text("Tap an album to add it. Albums you bought on iTunes or synced from your computer come in; Apple Music songs and purchases that are not downloaded cannot.")
                            }
                        }
                    }
                } else { ProgressView() }
            }
            .navigationTitle("From your music library").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() }.buttonStyle(KeyStyle(silver: true)).controlSize(.small) }
            }
            .task {
                if await ITunesLibrary.allow() { albums = ITunesLibrary.albums() } else { denied = true }
            }
        }
    }

    private func row(_ a: ITunesLibrary.Album) -> some View {
        let already = ITunesMarks.colId(forAlbum: a.id).flatMap(lib.col) != nil
        return Button { if !already { go(a) } } label: {
            HStack(spacing: 12) {
                Group { if let i = a.art { Image(uiImage: i).resizable().scaledToFill() } else { t.panel2 } }
                    .frame(width: 54, height: 54).clipShape(RoundedRectangle(cornerRadius: 6))
                VStack(alignment: .leading, spacing: 2) {
                    HStack(alignment: .top, spacing: 6) { Text(a.title).font(.compass(16, .bold)).lineLimit(3).minimumScaleFactor(0.85).fixedSize(horizontal: false, vertical: true); AppleMusicBadge(size: 16) }
                    Text(a.artist).font(.compass(14)).foregroundStyle(t.ink3).lineLimit(2)
                    Text(already ? "Already in your Library" : a.skipped > 0 ? "\(a.songs.count) songs · \(a.skipped) cannot come in" : "\(a.songs.count) songs")
                        .font(.compass(13)).foregroundStyle(t.ink3)
                }
                Spacer()
                Image(systemName: already ? "checkmark" : "plus.circle").font(.system(size: 22)).foregroundStyle(already ? t.ink3 : t.ink)
            }.foregroundStyle(t.ink)
        }.disabled(already)
    }

    /// Brings one album in and closes: its page opens with every song listed, each dimmed until its audio is here
    /// (owner, Dec 12: no island); a notification says it's ready if the app was left.
    private func go(_ a: ITunesLibrary.Album) {
        Uploads.shared.importAlbum(a, lib: lib)
        done()
        dismiss()
    }
}

/// The red Apple Music / iTunes badge: where a verified album has its seal, an album brought in from iTunes has this.
/// Drawn in Apple Music's red with a music note; Apple's own logo needs their badge artwork and terms (swap it in here).
struct AppleMusicBadge: View {
    var size: CGFloat = 18
    var body: some View {
        Image(systemName: "music.note").font(.system(size: size * 0.6, weight: .bold)).foregroundStyle(.white)
            .frame(width: size, height: size)
            .background(RoundedRectangle(cornerRadius: size * 0.26, style: .continuous)
                .fill(LinearGradient(colors: [Color(hex: 0xfa5c70), Color(hex: 0xfa233b)], startPoint: .top, endPoint: .bottom)))
            .accessibilityLabel("From iTunes")
    }
}

/// The green verified seal (digital albums you own from the Compass Store).
struct VerifiedSeal: View {
    var size: CGFloat = 18
    var body: some View {
        Image(systemName: "checkmark.seal.fill").font(.system(size: size)).symbolRenderingMode(.palette).foregroundStyle(.white, Color(hex: 0x2fcf4f)).accessibilityLabel("Verified")
    }
}
