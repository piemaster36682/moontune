import SwiftUI

struct LibraryView: View {
    @EnvironmentObject var api: API
    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                ForEach([("Albums", "square.stack", Route.albums), ("Artists", "music.mic", Route.artists),
                         ("Playlists", "music.note.list", Route.playlists), ("Favorites", "heart", Route.favorites), ("Stats", "chart.bar", Route.stats)], id: \.0) { item in
                    NavigationLink(value: item.2) {
                        HStack(spacing: 14) {
                            Image(systemName: item.1).font(.system(size: 20, weight: .semibold)).foregroundStyle(Accent.shared.color).frame(width: 30)
                            Text(item.0).font(.system(size: 18, weight: .semibold))
                            Spacer()
                            Image(systemName: "chevron.right").foregroundStyle(Color.dim)
                        }
                        .padding(.horizontal, 18).frame(height: 62).glass(18)
                    }
                    .buttonStyle(PressStyle())
                }
                Button { Task { await api.logout() } } label: {
                    Text("Sign out \(api.me?.user ?? "")").foregroundStyle(Color.dim).frame(maxWidth: .infinity, minHeight: 44)
                }
                .padding(.top, 20)
            }
            .padding(18)
        }
        .navigationTitle("Library")
    }
}

let gridCols = [GridItem(.adaptive(minimum: 150, maximum: 220), spacing: 16, alignment: .top)]

struct AlbumsView: View {
    @EnvironmentObject var api: API
    @AppStorage("albumSort") private var sort = "newest"
    @State private var albums: [Album] = []
    @State private var done = false
    @State private var busy = false
    let sorts = [("newest", "Recently added"), ("alphabeticalByName", "A to Z"), ("alphabeticalByArtist", "By artist"),
                 ("recent", "Recently played"), ("frequent", "Most played"), ("random", "Random")]

    var body: some View {
        ScrollView {
            LazyVGrid(columns: gridCols, spacing: 22) {
                ForEach(albums) { a in
                    AlbumCard(album: a, width: nil).onAppear { if a.id == albums.last?.id { Task { await more() } } }
                }
            }
            .padding(18)
            if busy { Loading() }
        }
        .navigationTitle("Albums")
        .toolbar {
            Menu {
                Picker("Sort", selection: $sort) { ForEach(sorts, id: \.0) { Text($0.1).tag($0.0) } }
            } label: { Image(systemName: "arrow.up.arrow.down") }
        }
        .task(id: sort) { albums = []; done = false; await more() }
    }

    func more() async {
        guard !busy, !done else { return }
        busy = true; defer { busy = false }
        let page = (try? await api.albums(sort, size: 60, offset: albums.count)) ?? []
        albums += page.filter { p in !albums.contains(where: { $0.id == p.id }) }
        if page.count < 60 || sort == "random" { done = true }
    }
}

struct ArtistsView: View {
    @EnvironmentObject var api: API
    @State private var artists: [Artist]?
    @State private var filter = ""
    var body: some View {
        ScrollView {
            if let artists {
                LazyVGrid(columns: gridCols, spacing: 22) {
                    ForEach(artists.filter { filter.isEmpty || $0.name.localizedCaseInsensitiveContains(filter) }) { ArtistCard(artist: $0, width: nil) }
                }
                .padding(18)
            } else { Loading() }
        }
        .searchable(text: $filter, prompt: "Filter artists")
        .navigationTitle("Artists")
        .task { if artists == nil { artists = (try? await api.allArtists()) ?? [] } }
    }
}

struct PlaylistsView: View {
    @EnvironmentObject var api: API
    @State private var lists: [Playlist]?
    @State private var askName = false
    @State private var newName = ""
    @State private var open: String?
    var body: some View {
        ScrollView {
            if let lists {
                if lists.isEmpty { EmptyNote(text: "No playlists yet. Tap + to make one, add songs from any song's ⋯ menu, or import one from Spotify on the Request tab.") }
                LazyVGrid(columns: gridCols, spacing: 22) { ForEach(lists) { PlaylistCard(playlist: $0, width: nil) } }.padding(18)
            } else { Loading() }
        }
        .navigationTitle("Playlists")
        .toolbar { Button { newName = ""; askName = true } label: { Image(systemName: "plus") } }
        .alert("New playlist", isPresented: $askName) {
            TextField("Name", text: $newName)
            Button("Create") {
                let name = newName.trimmingCharacters(in: .whitespacesAndNewlines)
                guard !name.isEmpty else { return }
                Task {
                    do { let id = try await api.createPlaylist(name); lists = try? await api.rest("getPlaylists").playlists?.playlist ?? []; open = id }
                    catch { Toast.shared.show(error.localizedDescription) }
                }
            }
            Button("Cancel", role: .cancel) {}
        }
        .navigationDestination(item: $open) { PlaylistView(id: $0) }
        .refreshable { lists = try? await api.rest("getPlaylists").playlists?.playlist ?? [] }
        .task { if lists == nil { lists = (try? await api.rest("getPlaylists").playlists?.playlist) ?? [] } }
    }
}

struct FavoritesView: View {
    @EnvironmentObject var api: API
    @EnvironmentObject var player: Player
    @State private var data: SearchResult?
    var body: some View {
        ScrollView {
            if let d = data {
                VStack(alignment: .leading, spacing: 0) {
                    if let s = d.song, !s.isEmpty {
                        HStack(spacing: 10) {
                            PillButton(title: "Play songs", icon: "play.fill", primary: true) { player.play(s) }
                            PillButton(title: "Shuffle", icon: "shuffle") { player.play(s, shuffle: true) }
                        }
                        .padding(.horizontal, 18).padding(.top, 8)
                    }
                    if let a = d.album, !a.isEmpty { Rail(title: "Albums") { ForEach(a) { AlbumCard(album: $0) } } }
                    if let a = d.artist, !a.isEmpty { Rail(title: "Artists") { ForEach(a) { ArtistCard(artist: $0) } } }
                    if let s = d.song, !s.isEmpty {
                        Text("Songs").font(.system(size: 22, weight: .bold)).padding(.horizontal, 18).padding(.top, 26).padding(.bottom, 12)
                        TrackList(songs: s, showArt: true, showAlbum: true, useIndex: true).padding(.horizontal, 16)
                    }
                    if (d.song ?? []).isEmpty && (d.album ?? []).isEmpty && (d.artist ?? []).isEmpty {
                        EmptyNote(text: "Tap the heart on any song, album or artist to keep it here.")
                    }
                }
                .padding(.bottom, 30)
            } else { Loading() }
        }
        .navigationTitle("Favorites")
        .refreshable { data = try? await api.rest("getStarred2").starred2 }
        .task { data = (try? await api.rest("getStarred2").starred2) ?? SearchResult() }
    }
}
