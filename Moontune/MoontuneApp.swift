import SwiftUI

@main
struct MoontuneApp: App {
    @StateObject private var api = API.shared
    @StateObject private var player = Player.shared
    @StateObject private var accent = Accent.shared
    @StateObject private var toast = Toast.shared
    @StateObject private var sheets = Sheets.shared

    var body: some Scene {
        WindowGroup {
            Group {
                if api.checking {
                    ZStack { Color.bg.ignoresSafeArea(); ProgressView().tint(.white) }
                } else if api.me == nil {
                    LoginView()
                } else {
                    RootView()
                }
            }
            .environmentObject(api)
            .environmentObject(player)
            .environmentObject(accent)
            .environmentObject(toast)
            .environmentObject(sheets)
            .preferredColorScheme(.dark)
            .tint(accent.color)
            .task { await api.checkSession() }
        }
    }
}

enum Route: Hashable {
    case album(String)
    case artist(String)
    case playlist(String)
    case importJob(String)
    case albums
    case artists
    case playlists
    case favorites
    case stats
}

struct RouteViews: ViewModifier {
    func body(content: Content) -> some View {
        content.navigationDestination(for: Route.self) { r in
            switch r {
            case .album(let id): AlbumView(id: id)
            case .artist(let id): ArtistView(id: id)
            case .playlist(let id): PlaylistView(id: id)
            case .importJob(let id): ImportJobView(id: id)
            case .albums: AlbumsView()
            case .artists: ArtistsView()
            case .playlists: PlaylistsView()
            case .favorites: FavoritesView()
            case .stats: StatsView()
            }
        }
    }
}
extension View { func routes() -> some View { modifier(RouteViews()) } }

struct RootView: View {
    @EnvironmentObject var player: Player
    @EnvironmentObject var toast: Toast
    @EnvironmentObject var api: API
    @EnvironmentObject var sheets: Sheets
    @State private var tab = 0

    var body: some View {
        TabView(selection: $tab) {
            tabStack { HomeView() }
                .tabItem { Label("Home", systemImage: "house.fill") }.tag(0)
            tabStack { LibraryView() }
                .tabItem { Label("Library", systemImage: "square.stack.fill") }.tag(1)
            tabStack { SearchView() }
                .tabItem { Label("Search", systemImage: "magnifyingglass") }.tag(2)
            if api.me?.lidarr == true {
                tabStack { RequestView() }
                    .tabItem { Label("Request", systemImage: "plus.circle.fill") }.tag(3)
            }
        }
        .fullScreenCover(isPresented: $player.showNowPlaying) {
            NowPlayingView()
                .sheet(item: $sheets.addToPlaylist) { PlaylistPicker(batch: $0).environmentObject(api).environmentObject(player).preferredColorScheme(.dark) }
        }
        .sheet(item: Binding(get: { player.showNowPlaying ? nil : sheets.addToPlaylist }, set: { sheets.addToPlaylist = $0 })) {
            PlaylistPicker(batch: $0).environmentObject(api).environmentObject(player).preferredColorScheme(.dark)
        }
        .overlay(alignment: .top) {
            if let m = toast.message {
                Text(m).font(.system(size: 15, weight: .semibold)).padding(.horizontal, 18).padding(.vertical, 12)
                    .background(Color(white: 0.16), in: Capsule()).shadow(radius: 12).padding(.top, 8)
                    .transition(.move(edge: .top).combined(with: .opacity))
            }
        }
    }

    func tabStack<V: View>(@ViewBuilder _ content: () -> V) -> some View {
        NavigationStack {
            content()
                .routes()
                .background(GlowBackground())
        }
        .safeAreaInset(edge: .bottom) { if player.current != nil { MiniPlayer().padding(.horizontal, 10).padding(.bottom, 4) } }
    }
}
