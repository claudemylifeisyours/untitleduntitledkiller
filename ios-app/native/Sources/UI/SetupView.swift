import SwiftUI

/// First run, after sign-in (owner): "Do you make music, or just listen?" A listener gets Albums only; the Projects
/// shelf comes back from Settings (ProjectsSetting below).
struct SetupView: View {
    @EnvironmentObject private var mode: AppMode
    @Environment(\.theme) private var t
    @State private var pick: Bool?
    var body: some View {
        // The choices scroll on a small screen; Continue stays at the bottom.
        GeometryReader { g in
            ScrollView {
                VStack(spacing: 22) {
                    Spacer(minLength: 0)
                    LogoDisc().frame(width: 92, height: 92)
                    // the app's name stays on one line (owner)
                    VStack(spacing: 2) {
                        Text("How will you use")
                        Text("Compass Music Player?").lineLimit(1).minimumScaleFactor(0.6)
                    }.font(.compass(28, .heavy)).multilineTextAlignment(.center)
                    VStack(spacing: 12) {
                        choice(true, "I make music", "Projects for your songs in progress, plus your albums.", "square.stack")
                        choice(false, "I just listen", "Your albums only. No projects.", "headphones")
                    }
                    Text("You can change this later in Settings.").font(.compass(15)).foregroundStyle(t.ink3)
                    Spacer(minLength: 0)
                }
                .padding(.horizontal, 24).padding(.vertical, 24)
                .frame(maxWidth: .infinity, minHeight: g.size.height)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
        .safeAreaInset(edge: .bottom) {
            Button { if let p = pick { mode.projects = p; mode.setupDone = true } } label: {
                Text("Continue").font(.compass(18, .heavy)).frame(maxWidth: .infinity, minHeight: 52)
            }
            .buttonStyle(.silver).disabled(pick == nil).opacity(pick == nil ? 0.5 : 1)
            .padding(.horizontal, 24).padding(.top, 8).padding(.bottom, 24)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(t.ground.ignoresSafeArea())
    }
    private func choice(_ maker: Bool, _ title: String, _ sub: String, _ sym: String) -> some View {
        Button { pick = maker; UISelectionFeedbackGenerator().selectionChanged() } label: {
            HStack(spacing: 14) {
                IconKey(symbol: sym, size: 44)
                VStack(alignment: .leading, spacing: 3) {
                    Text(title).font(.compass(19, .heavy))
                    Text(sub).font(.compass(15)).foregroundStyle(t.ink3).multilineTextAlignment(.leading)
                }
                Spacer(minLength: 0)
                Image(systemName: pick == maker ? "checkmark.circle.fill" : "circle").font(.system(size: 24)).foregroundStyle(pick == maker ? t.ink : t.ink3)
            }
            .foregroundStyle(t.ink).padding(16)
            .island(18)
            .overlay(RoundedRectangle(cornerRadius: 18).stroke(t.ink.opacity(pick == maker ? 0.6 : 0), lineWidth: 2))
        }.buttonStyle(.plain)
    }
}

/// The Settings switch that turns Projects back on (or off). Goes in the app settings screen.
struct ProjectsSetting: View {
    @EnvironmentObject private var mode: AppMode
    @Environment(\.theme) private var t
    var body: some View {
        Toggle(isOn: $mode.projects) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Projects").font(.compass(17, .bold))
                Text("For making music: projects, recording and publishing. Off if you only listen.").font(.compass(14)).foregroundStyle(t.ink3)
            }
        }
    }
}
