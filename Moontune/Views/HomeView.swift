import SwiftUI

struct HomeView: View {
    @EnvironmentObject var api: API
    @EnvironmentObject var player: Player
    @State private var newest: [Album] = []
    @State private var recent: [Album] = []
    @State private var frequent: [Album] = []
    @State private var random: [Album] = []
    @State private var artists: [Artist] = []
    @State private var playlists: [Playlist] = []
    @State private var loaded = false
    @State private var error: String?
    @State private var hero: Int? = 0

    var body: some View {
        ScrollView {
            if let error { ErrorView(message: error) { Task { await load() } } }
            else if !loaded { Loading().padding(.top, 120) }
            else if newest.isEmpty { EmptyNote(text: "Your library is empty. Once Navidrome finishes scanning your music, it shows up here.") }
            else {
                VStack(alignment: .leading, spacing: 0) {
                    heroCarousel
                    if !recent.isEmpty { Rail(title: "Jump back in", more: .albums) { ForEach(recent) { AlbumCard(album: $0) } } }
                    Rail(title: "Recently added", more: .albums) { ForEach(newest) { AlbumCard(album: $0) } }
                    if !frequent.isEmpty { Rail(title: "Most played", more: .albums) { ForEach(frequent) { AlbumCard(album: $0) } } }
                    if !artists.isEmpty { Rail(title: "Artists", more: .artists) { ForEach(artists) { ArtistCard(artist: $0) } } }
                    if !playlists.isEmpty { Rail(title: "Playlists", more: .playlists) { ForEach(playlists) { PlaylistCard(playlist: $0) } } }
                    if !random.isEmpty { Rail(title: "Rediscover") { ForEach(random) { AlbumCard(album: $0) } } }
                }
                .padding(.bottom, 30)
            }
        }
        .refreshable { await load() }
        .navigationTitle("Home")
        .toolbar(.hidden, for: .navigationBar)
        .task { if !loaded { await load() } }
    }

    var feat: [Album] { Array(newest.prefix(6)) }

    var heroCarousel: some View {
        VStack(spacing: 10) {
            ScrollView(.horizontal, showsIndicators: false) {
                LazyHStack(spacing: 12) {
                    ForEach(Array(feat.enumerated()), id: \.element.id) { i, a in
                        HeroCard(album: a).containerRelativeFrame(.horizontal).id(i)
                    }
                }
                .scrollTargetLayout()
            }
            .scrollTargetBehavior(.paging)
            .scrollPosition(id: $hero)
            .frame(height: 470)
            HStack(spacing: 6) {
                ForEach(0..<feat.count, id: \.self) { i in
                    Capsule().fill(Color.white.opacity(i == (hero ?? 0) ? 1 : 0.3)).frame(width: 22, height: 4)
                }
            }
        }
        .padding(.top, 8)
        .onChange(of: hero) { _, v in if player.current == nil, let v, feat.indices.contains(v) { Accent.shared.from(feat[v].coverArt) } }
        .task {
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 8_000_000_000)
                if feat.count > 1 { withAnimation(.easeInOut(duration: 0.6)) { hero = ((hero ?? 0) + 1) % feat.count } }
            }
        }
    }

    func load() async {
        do {
            async let n = api.albums("newest")
            async let r = api.albums("recent")
            async let f = api.albums("frequent")
            async let x = api.albums("random")
            async let ar = api.allArtists()
            async let pl = api.rest("getPlaylists")
            newest = try await n; recent = (try? await r) ?? []; frequent = (try? await f) ?? []; random = (try? await x) ?? []
            artists = Array(((try? await ar) ?? []).shuffled().prefix(20))
            playlists = (try? await pl)?.playlists?.playlist ?? []
            error = nil; loaded = true
            if player.current == nil { Accent.shared.from(newest.first?.coverArt) }
        } catch { self.error = error.localizedDescription }
    }
}

struct HeroCard: View {
    let album: Album
    @EnvironmentObject var player: Player
    var body: some View {
        NavigationLink(value: Route.album(album.id)) {
            ZStack(alignment: .bottomLeading) {
                RemoteImage(url: API.shared.coverURL(album.coverArt, size: 600)).blur(radius: 30).saturation(1.3).opacity(0.75)
                    .frame(maxWidth: .infinity, maxHeight: .infinity).clipped()
                LinearGradient(colors: [.clear, Color.bg.opacity(0.95)], startPoint: .top, endPoint: .bottom)
                VStack(alignment: .leading, spacing: 8) {
                    Cover(id: album.coverArt, size: 600, radius: 18).frame(width: 190).shadow(color: .black.opacity(0.6), radius: 24, y: 14)
                        .frame(maxWidth: .infinity, alignment: .center).padding(.bottom, 8)
                    Text("New in your library").font(.system(size: 13, weight: .semibold)).foregroundStyle(Color.dim)
                    Text(album.name).font(.system(size: 32, weight: .heavy)).lineLimit(2).foregroundStyle(Color.ink)
                    Text([album.artist, album.year.map(String.init), album.genre].compactMap { $0 }.joined(separator: "  ·  "))
                        .font(.system(size: 14, weight: .medium)).foregroundStyle(Color.dim).lineLimit(1)
                    HStack(spacing: 10) {
                        PillButton(title: "Play", icon: "play.fill", primary: true) { Task { player.play((try? await API.shared.album(album.id).song) ?? []) } }
                        PillButton(title: "Shuffle", icon: "shuffle") { Task { player.play((try? await API.shared.album(album.id).song) ?? [], shuffle: true) } }
                    }
                    .padding(.top, 6)
                }
                .padding(22)
            }
            .clipShape(RoundedRectangle(cornerRadius: 28, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 28, style: .continuous).stroke(Color.line, lineWidth: 1))
            .padding(.horizontal, 16)
        }
        .buttonStyle(.plain)
    }
}
