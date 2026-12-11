import SwiftUI

/// Frosted glass header shared by album and playlist pages.
struct FrostHeader<Actions: View>: View {
    let coverId: String?
    let kicker: String
    let title: String
    let meta: [String]
    var artistLink: (String, String)? = nil   // (artist id, name)
    var notes: String? = nil
    @ViewBuilder let actions: () -> Actions
    @State private var notesOpen = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Cover(id: coverId, size: 600, radius: 18)
                .frame(maxWidth: 280).shadow(color: .black.opacity(0.6), radius: 26, y: 16)
                .frame(maxWidth: .infinity)
                .padding(.bottom, 8)
            Text(kicker).font(.system(size: 13, weight: .semibold)).foregroundStyle(Color.dim)
            Text(title).font(.system(size: 30, weight: .heavy)).fixedSize(horizontal: false, vertical: true)
            HStack(spacing: 10) {
                if let artistLink {
                    NavigationLink(value: Route.artist(artistLink.0)) { Text(artistLink.1).font(.system(size: 15, weight: .bold)).foregroundStyle(Color.ink) }
                }
                Text(meta.joined(separator: "  ·  ")).font(.system(size: 14)).foregroundStyle(Color.dim).lineLimit(2)
            }
            if let notes, !notes.isEmpty {
                Text(notes).font(.system(size: 14)).foregroundStyle(Color.dim).lineLimit(notesOpen ? nil : 3)
                    .onTapGesture { withAnimation { notesOpen.toggle() } }
            }
            HStack(spacing: 10) { actions() }.padding(.top, 6)
        }
        .padding(22)
        .glass(28)
    }
}

func stripHTML(_ s: String?) -> String {
    guard let s else { return "" }
    return s.replacingOccurrences(of: "<a [^>]*>.*?</a>", with: "", options: .regularExpression)
        .replacingOccurrences(of: "<[^>]+>", with: "", options: .regularExpression)
        .trimmingCharacters(in: .whitespacesAndNewlines)
}

struct StarButton: View {
    let key: String
    let id: String
    @State var on: Bool
    var body: some View {
        PillButton(title: "", icon: on ? "heart.fill" : "heart") {
            let next = !on
            Task {
                do { try await API.shared.setStar(next, key, id); on = next; Toast.shared.show(next ? "Added to favorites" : "Removed from favorites") }
                catch { Toast.shared.show(error.localizedDescription) }
            }
        }
        .foregroundStyle(on ? Accent.shared.color : Color.ink)
    }
}

struct AlbumView: View {
    let id: String
    @EnvironmentObject var player: Player
    @State private var album: Album?
    @State private var notes: String?
    @State private var error: String?

    var body: some View {
        ScrollView {
            if let a = album {
                let songs = a.song ?? []
                VStack(spacing: 18) {
                    FrostHeader(coverId: a.coverArt, kicker: "Album", title: a.name,
                                meta: [a.year.map(String.init), a.genre, "\(songs.count) songs, \(fmtLong(a.duration))", songs.first?.suffix?.uppercased()].compactMap { $0 },
                                artistLink: a.artistId.map { ($0, a.artist ?? "") }, notes: notes) {
                        PillButton(title: "Play", icon: "play.fill", primary: true) { player.play(songs) }
                        PillButton(title: "Shuffle", icon: "shuffle") { player.play(songs, shuffle: true) }
                        StarButton(key: "albumId", id: a.id, on: a.starred != nil)
                        Menu { CollectionMenu(kind: .album, id: a.id) } label: {
                            Image(systemName: "ellipsis").font(.system(size: 16, weight: .bold)).frame(width: 46, height: 46)
                                .background(.ultraThinMaterial, in: Circle()).overlay(Circle().stroke(Color.line))
                        }
                    }
                    TrackList(songs: songs, discs: true)
                }
                .padding(16).padding(.bottom, 20)
            } else if let error { ErrorView(message: error) } else { Loading().padding(.top, 120) }
        }
        .background(ArtBackdrop(coverId: album?.coverArt))
        .navigationBarTitleDisplayMode(.inline)
        .task {
            guard album == nil else { return }
            do {
                let a = try await API.shared.album(id); album = a; Accent.shared.from(a.coverArt)
                notes = stripHTML(try? await API.shared.rest("getAlbumInfo2", ["id": id]).albumInfo?.notes)
            } catch { self.error = error.localizedDescription }
        }
    }
}

struct PlaylistView: View {
    let id: String
    @EnvironmentObject var player: Player
    @EnvironmentObject var api: API
    @Environment(\.dismiss) var dismiss
    @State private var pl: Playlist?
    @State private var error: String?
    @State private var askRename = false
    @State private var newName = ""
    @State private var askDelete = false
    var mine: Bool { pl != nil && (pl?.owner == nil || pl?.owner == api.me?.user) }
    var body: some View {
        ScrollView {
            if let p = pl {
                let songs = p.entry ?? []
                VStack(spacing: 18) {
                    FrostHeader(coverId: p.coverArt ?? p.id, kicker: "Playlist", title: p.name,
                                meta: ["\(songs.count) songs, \(fmtLong(p.duration))", p.owner.map { "by " + $0 }].compactMap { $0 }, notes: p.comment) {
                        PillButton(title: "Play", icon: "play.fill", primary: true) { player.play(songs) }
                        PillButton(title: "Shuffle", icon: "shuffle") { player.play(songs, shuffle: true) }
                    }
                    if songs.isEmpty { EmptyNote(text: "This playlist is empty. Add songs from any song's ⋯ menu, or from an album's menu.") }
                    else {
                        TrackList(songs: songs, showArt: true, showAlbum: true, useIndex: true, onRemove: mine ? { i in
                            Task { do { try await api.removeFromPlaylist(id, index: i); await reload(); Toast.shared.show("Removed from playlist") } catch { Toast.shared.show(error.localizedDescription) } }
                        } : nil)
                    }
                }
                .padding(16).padding(.bottom, 20)
            } else if let error { ErrorView(message: error) } else { Loading().padding(.top, 120) }
        }
        .toolbar {
            if mine {
                Menu {
                    Button { newName = pl?.name ?? ""; askRename = true } label: { Label("Rename", systemImage: "pencil") }
                    Button(role: .destructive) { askDelete = true } label: { Label("Delete playlist", systemImage: "trash") }
                } label: { Image(systemName: "ellipsis.circle") }
            }
        }
        .alert("Rename playlist", isPresented: $askRename) {
            TextField("Name", text: $newName)
            Button("Save") {
                let n = newName.trimmingCharacters(in: .whitespacesAndNewlines); guard !n.isEmpty else { return }
                Task { do { try await api.renamePlaylist(id, name: n); await reload() } catch { Toast.shared.show(error.localizedDescription) } }
            }
            Button("Cancel", role: .cancel) {}
        }
        .confirmationDialog("Delete “\(pl?.name ?? "")”? The songs stay in your library.", isPresented: $askDelete, titleVisibility: .visible) {
            Button("Delete playlist", role: .destructive) {
                Task { do { try await api.deletePlaylist(id); Toast.shared.show("Playlist deleted"); dismiss() } catch { Toast.shared.show(error.localizedDescription) } }
            }
        }
        .background(ArtBackdrop(coverId: pl?.coverArt ?? id))
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await reload() }
        .task {
            guard pl == nil else { return }
            do { pl = try await API.shared.rest("getPlaylist", ["id": id]).playlist; Accent.shared.from(pl?.coverArt ?? id) }
            catch { self.error = error.localizedDescription }
        }
    }
    func reload() async { if let p = try? await API.shared.rest("getPlaylist", ["id": id]).playlist { pl = p } }
}

struct ArtistView: View {
    let id: String
    @EnvironmentObject var player: Player
    @State private var artist: Artist?
    @State private var bio = ""
    @State private var top: [Song] = []
    @State private var similar: [Artist] = []
    @State private var bioOpen = false
    @State private var error: String?

    var albums: [Album] { (artist?.album ?? []).sorted { ($0.year ?? 0) > ($1.year ?? 0) } }

    var body: some View {
        ScrollView {
            if let a = artist {
                VStack(alignment: .leading, spacing: 0) {
                    ZStack(alignment: .bottomLeading) {
                        RemoteImage(url: API.shared.coverURL(albums.first?.coverArt, size: 600)).blur(radius: 24).opacity(0.7)
                            .frame(maxWidth: .infinity).frame(height: 340).clipped()
                        LinearGradient(colors: [.clear, Color.bg.opacity(0.95)], startPoint: .top, endPoint: .bottom)
                        VStack(alignment: .leading, spacing: 10) {
                            Cover(id: a.coverArt ?? "ar-" + a.id, size: 400, round: true, placeholder: a.name).frame(width: 120)
                                .shadow(color: .black.opacity(0.6), radius: 20, y: 10)
                            Text("Artist").font(.system(size: 13, weight: .semibold)).foregroundStyle(Color.dim)
                            Text(a.name).font(.system(size: 34, weight: .heavy)).lineLimit(2)
                            Text(albums.count == 1 ? "1 album" : "\(albums.count) albums").font(.system(size: 14)).foregroundStyle(Color.dim)
                            HStack(spacing: 10) {
                                PillButton(title: "Play", icon: "play.fill", primary: true) { Task { player.play((try? await API.shared.artistSongs(id)) ?? []) } }
                                PillButton(title: "Shuffle", icon: "shuffle") { Task { player.play((try? await API.shared.artistSongs(id)) ?? [], shuffle: true) } }
                                StarButton(key: "artistId", id: id, on: a.starred != nil)
                            }
                            .padding(.top, 6)
                        }
                        .padding(22)
                    }
                    .frame(height: 340)
                    .clipShape(RoundedRectangle(cornerRadius: 28, style: .continuous))
                    .padding(.horizontal, 16)

                    if !bio.isEmpty {
                        Text(bio).font(.system(size: 15)).foregroundStyle(Color.dim).lineLimit(bioOpen ? nil : 3)
                            .padding(.horizontal, 18).padding(.top, 18).onTapGesture { withAnimation { bioOpen.toggle() } }
                    }
                    if !top.isEmpty {
                        Text("Popular").font(.system(size: 22, weight: .bold)).padding(.horizontal, 18).padding(.top, 26).padding(.bottom, 12)
                        TrackList(songs: Array(top.prefix(10)), showArt: true, showAlbum: true, useIndex: true).padding(.horizontal, 16)
                    }
                    Text("Albums").font(.system(size: 22, weight: .bold)).padding(.horizontal, 18).padding(.top, 26).padding(.bottom, 12)
                    LazyVGrid(columns: gridCols, spacing: 22) { ForEach(albums) { AlbumCard(album: $0, width: nil) } }.padding(.horizontal, 18)
                    if !similar.isEmpty { Rail(title: "Similar artists in your library") { ForEach(similar) { ArtistCard(artist: $0) } } }
                }
                .padding(.bottom, 30)
            } else if let error { ErrorView(message: error) } else { Loading().padding(.top, 120) }
        }
        .navigationBarTitleDisplayMode(.inline)
        .task {
            guard artist == nil else { return }
            do {
                guard let a = try await API.shared.rest("getArtist", ["id": id]).artist else { throw APIError(message: "Artist not found") }
                artist = a; Accent.shared.from(albums.first?.coverArt)
                let info = try? await API.shared.rest("getArtistInfo2", ["id": id, "count": "12"]).artistInfo2
                bio = stripHTML(info?.biography); similar = (info?.similarArtist ?? []).filter { !$0.id.isEmpty }
                top = (try? await API.shared.rest("getTopSongs", ["artist": a.name, "count": "10"]).topSongs?.song) ?? []
            } catch { self.error = error.localizedDescription }
        }
    }
}
