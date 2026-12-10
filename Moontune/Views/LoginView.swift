import SwiftUI

struct LoginView: View {
    @EnvironmentObject var api: API
    @State private var server = UserDefaults.standard.url(forKey: "server")?.absoluteString ?? ""
    @State private var user = ""
    @State private var pass = ""
    @State private var error: String?
    @State private var busy = false

    var body: some View {
        ZStack {
            GlowBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    (Text("Moon").foregroundStyle(Color.ink) + Text("tune").foregroundStyle(Accent.shared.color))
                        .font(.system(size: 40, weight: .heavy))
                    Text("Sign in with your Navidrome account.").foregroundStyle(Color.dim)
                    field("Server", text: $server, keyboard: .URL)
                    field("Username", text: $user)
                    VStack(alignment: .leading, spacing: 6) {
                        Text("Password").font(.system(size: 14, weight: .semibold))
                        SecureField("", text: $pass).textContentType(.password).padding(.horizontal, 16).frame(height: 50)
                            .background(Color.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 14)).onSubmit(go)
                    }
                    if let error { Text(error).foregroundStyle(Color(red: 1, green: 0.55, blue: 0.55)).font(.system(size: 14)) }
                    Button(action: go) {
                        Text(busy ? "Signing in…" : "Sign in").font(.system(size: 17, weight: .bold)).foregroundStyle(Color.bg)
                            .frame(maxWidth: .infinity, minHeight: 50).background(Color.ink, in: Capsule())
                    }
                    .disabled(busy || user.isEmpty || pass.isEmpty)
                    Text("Server is your Moontune address, like http://your-server-ip:4545. You need to be on your home Wi-Fi or VPN.")
                        .font(.system(size: 13)).foregroundStyle(Color.dim)
                }
                .padding(28)
                .glass(28)
                .padding(20)
                .padding(.top, 60)
                .frame(maxWidth: 460)
                .frame(maxWidth: .infinity)
            }
        }
        .preferredColorScheme(.dark)
    }

    func field(_ label: String, text: Binding<String>, keyboard: UIKeyboardType = .default) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.system(size: 14, weight: .semibold))
            TextField("", text: text).keyboardType(keyboard).textInputAutocapitalization(.never).autocorrectionDisabled()
                .padding(.horizontal, 16).frame(height: 50)
                .background(Color.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 14))
        }
    }

    func go() {
        guard !busy else { return }
        busy = true; error = nil
        Task {
            do { try await api.login(server: server, user: user, password: pass) }
            catch { self.error = error.localizedDescription }
            busy = false
        }
    }
}
