import SwiftUI

/// Shown while no one is signed in (CompassApp). The Compass logo and the app's name at the top, then the one way in that
/// Compass accounts have on the phone: Google (Auth.signIn, the same sign-in as the phone web app and the desktop).
/// There is no email and password sign-in and no Sign in with Apple on the Compass server, so neither is offered here.
/// Under it, "Use without an account" (Auth.useWithoutAccount): the library stays on this iPhone (LocalLibrary). A build
/// without sign-in set up (Config.signInReady) shows only that, and the copy is one short line (owner, Dec 8: simpler).
struct SignInView: View {
    @EnvironmentObject private var auth: Auth
    @Environment(\.theme) private var t

    var body: some View {
        ZStack {
            t.ground.ignoresSafeArea()
            ScrollView {
                VStack(spacing: 0) {
                    Spacer(minLength: 0).frame(height: 90)
                    LogoDisc().frame(width: 112, height: 112)
                        .accessibilityHidden(true)
                    Text("Compass Music Player")
                        .font(.compass(30, .bold)).foregroundStyle(t.ink)
                        .multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.7)
                        .padding(.top, 22)
                        .accessibilityAddTraits(.isHeader)
                    Text(Config.signInReady ? "Sign in to keep your music in your Compass account." : "Your music stays on this iPhone.")
                        .font(.compass(17)).foregroundStyle(t.ink2)
                        .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
                        .padding(.top, 10).padding(.horizontal, 12)

                    VStack(spacing: 14) {
                        // only when this build can sign in (Auth.signIn checks the same)
                        if Config.signInReady {
                            Button { auth.signIn() } label: {
                                HStack(spacing: 10) {
                                    Image(systemName: "person.crop.circle.fill").font(.system(size: 20, weight: .semibold))
                                    Text("Sign in with Google").font(.compass(18, .bold))
                                }
                                .frame(maxWidth: .infinity, minHeight: 54)
                            }
                            .buttonStyle(.silver)

                            // Use without an account (owner): basic management on this iPhone, no cloud features
                            Button { auth.useWithoutAccount() } label: {
                                Text("Use without an account").font(.compass(17, .bold))
                                    .frame(maxWidth: .infinity, minHeight: 50)
                            }
                            .buttonStyle(.key)
                        } else {
                            Button { auth.useWithoutAccount() } label: {
                                Text("Start").font(.compass(18, .bold))
                                    .frame(maxWidth: .infinity, minHeight: 54)
                            }
                            .buttonStyle(.silver)
                        }

                        if let e = auth.error {
                            Text(e).font(.compass(15)).foregroundStyle(t.danger)
                                .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
                                .frame(maxWidth: .infinity)
                                .accessibilityLabel("Sign-in error: " + e)
                        }
                    }
                    .padding(20)
                    .island(22)
                    .padding(.top, 34)
                }
                .frame(maxWidth: 460)
                .padding(.horizontal, 24).padding(.bottom, 40)
                .frame(maxWidth: .infinity)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
    }
}
