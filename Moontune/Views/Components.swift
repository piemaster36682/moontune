import SwiftUI

struct AlbumCard: View {
    let album: Album
    var width: CGFloat? = 160
    var body: some View {
        NavigationLink(value: Route.album(album.id)) {
            VStack(alignment: .leading, spacing: 4) {
                Cover(id: album.coverArt, size: 300)
                    .shadow(color: .black.opacity(0.5), radius: 12, y: 8)
                Text(album.name).font(.system(size: 15, weight: .bold)).lineLimit(1).padding(.top, 6)
                Text([album.artist, album.year.map(String.init)].compactMap { $0 }.joined(separator: " · "))
                    .font(.system(size: 13)).foregroundStyle(Color.dim).lineLimit(1)
            }
            .frame(width: width)
        }
        .buttonStyle(PressStyle())
        .contextMenu { CollectionMenu(kind: .album, id: album.id) }
    }
}

struct ArtistCard: View {
    let artist: Artist
    var width: CGFloat? = 140
    var body: some View {
        NavigationLink(value: Route.artist(artist.id)) {
            VStack(spacing: 4) {
                Cover(id: artist.coverArt ?? "ar-" + artist.id, size: 300, round: true, placeholder: artist.name)
                    .shadow(color: .black.opacity(0.5), radius: 12, y: 8)
                Text(artist.name).font(.system(size: 15, weight: .bold)).lineLimit(1).padding(.top, 6)
                if let n = artist.albumCount { Text(n == 1 ? "1 album" : "\(n) albums").font(.system(size: 13)).foregroundStyle(Color.dim) }
            }
            .frame(width: width)
        }
        .buttonStyle(PressStyle())
        .contextMenu { CollectionMenu(kind: .artist, id: artist.id) }
    }
}

struct PlaylistCard: View {
    let playlist: Playlist
    var width: CGFloat? = 160
    var body: some View {
        NavigationLink(value: Route.playlist(playlist.id)) {
            VStack(alignment: .leading, spacing: 4) {
                Cover(id: playlist.coverArt ?? playlist.id, size: 300).shadow(color: .black.opacity(0.5), radius: 12, y: 8)
                Text(playlist.name).font(.system(size: 15, weight: .bold)).lineLimit(1).padding(.top, 6)
                Text("\(playlist.songCount ?? 0) songs").font(.system(size: 13)).foregroundStyle(Color.dim)
            }
            .frame(width: width)
        }
        .buttonStyle(PressStyle())
        .contextMenu { CollectionMenu(kind: .playlist, id: playlist.id) }
    }
}

struct Rail<Content: View>: View {
    let title: String
    var more: Route? = nil
    @ViewBuilder let content: () -> Content
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text(title).font(.system(size: 22, weight: .bold))
                Spacer()
                if let more { NavigationLink("See all", value: more).font(.system(size: 14, weight: .semibold)).foregroundStyle(Color.dim) }
            }
            .padding(.horizontal, 18)
            ScrollView(.horizontal, showsIndicators: false) {
                LazyHStack(alignment: .top, spacing: 16) { content() }
                    .padding(.horizontal, 18).padding(.bottom, 8)
                    .scrollTargetLayout()
            }
            .scrollTargetBehavior(.viewAligned)
        }
        .padding(.top, 26)
    }
}

enum CollectionKind { case album, artist, playlist }

struct CollectionMenu: View {
    let kind: CollectionKind
    let id: String
    @EnvironmentObject var player: Player
    var body: some View {
        Button { run { player.play($0) } } label: { Label("Play", systemImage: "play.fill") }
        Button { run { player.play($0, shuffle: true) } } label: { Label("Shuffle", systemImage: "shuffle") }
        Button { run { player.playNext($0); Toast.shared.show("Plays next") } } label: { Label("Play next", systemImage: "text.line.first.and.arrowtriangle.forward") }
        Button { run { player.add($0); Toast.shared.show("Added to the queue") } } label: { Label("Add to queue", systemImage: "text.badge.plus") }
        Button { run { Sheets.shared.add($0) } } label: { Label("Add to playlist…", systemImage: "music.note.list") }
    }
    func run(_ f: @escaping ([Song]) -> Void) {
        Task {
            let songs: [Song]
            switch kind {
            case .album: songs = (try? await API.shared.album(id).song) ?? []
            case .artist: songs = (try? await API.shared.artistSongs(id)) ?? []
            case .playlist: songs = (try? await API.shared.playlistSongs(id)) ?? []
            }
            f(songs)
        }
    }
}

struct TrackRow: View {
    let song: Song
    let number: String?
    var showArt = false
    var showAlbum = false
    var onRemove: (() -> Void)? = nil
    let onTap: () -> Void
    @EnvironmentObject var player: Player
    var isNow: Bool { player.current?.id == song.id }

    var body: some View {
        HStack(spacing: 12) {
            if showArt {
                Cover(id: song.coverArt, size: 100, radius: 8).frame(width: 46, height: 46)
                    .overlay { if isNow { Equalizer(playing: player.isPlaying).padding(10).background(.black.opacity(0.45), in: RoundedRectangle(cornerRadius: 8)) } }
            } else {
                ZStack {
                    if isNow { Equalizer(playing: player.isPlaying) } else { Text(number ?? "").font(.system(size: 14).monospacedDigit()).foregroundStyle(Color.dim) }
                }
                .frame(width: 28)
            }
            VStack(alignment: .leading, spacing: 2) {
                Text(song.title).font(.system(size: 16, weight: .semibold)).foregroundStyle(isNow ? Accent.shared.color : Color.ink).lineLimit(1)
                Text([song.artist, showAlbum ? song.album : nil].compactMap { $0 }.joined(separator: " · ")).font(.system(size: 13)).foregroundStyle(Color.dim).lineLimit(1)
            }
            Spacer(minLength: 8)
            Text(fmtTime(Double(song.duration ?? 0))).font(.system(size: 13).monospacedDigit()).foregroundStyle(Color.dim)
            Menu { SongMenu(song: song); if let onRemove { Button(role: .destructive, action: onRemove) { Label("Remove from this playlist", systemImage: "minus.circle") } } } label: {
                Image(systemName: "ellipsis").font(.system(size: 16, weight: .bold)).foregroundStyle(Color.dim).frame(width: 36, height: 44)
            }
        }
        .padding(.horizontal, 14).padding(.vertical, 6)
        .contentShape(Rectangle())
        .onTapGesture(perform: onTap)
        .contextMenu { SongMenu(song: song); if let onRemove { Button(role: .destructive, action: onRemove) { Label("Remove from this playlist", systemImage: "minus.circle") } } }
    }
}

struct SongMenu: View {
    let song: Song
    @EnvironmentObject var player: Player
    var body: some View {
        Button { player.playNext([song]); Toast.shared.show("Plays next") } label: { Label("Play next", systemImage: "text.line.first.and.arrowtriangle.forward") }
        Button { player.add([song]); Toast.shared.show("Added to the queue") } label: { Label("Add to queue", systemImage: "text.badge.plus") }
        Button { Sheets.shared.add([song]) } label: { Label("Add to playlist…", systemImage: "music.note.list") }
        Button { Task { await player.instantMix(from: song) } } label: { Label("Instant mix", systemImage: "waveform") }
        Button {
            let on = song.starred == nil
            Task { try? await API.shared.setStar(on, "id", song.id); Toast.shared.show(on ? "Added to favorites" : "Removed from favorites") }
        } label: { Label(song.starred == nil ? "Add to favorites" : "Remove from favorites", systemImage: song.starred == nil ? "heart" : "heart.slash") }
    }
}

struct TrackList: View {
    let songs: [Song]
    var showArt = false
    var showAlbum = false
    var useIndex = false
    var discs = false
    var onRemove: ((Int) -> Void)? = nil
    @EnvironmentObject var player: Player
    var body: some View {
        let multi = discs && Set(songs.map { $0.discNumber ?? 1 }).count > 1
        LazyVStack(alignment: .leading, spacing: 0) {
            ForEach(Array(songs.enumerated()), id: \.offset) { i, s in
                if multi && (i == 0 || (songs[i - 1].discNumber ?? 1) != (s.discNumber ?? 1)) {
                    Text("Disc \(s.discNumber ?? 1)").font(.system(size: 14, weight: .bold)).foregroundStyle(Color.dim).padding(.horizontal, 18).padding(.top, 14).padding(.bottom, 4)
                }
                TrackRow(song: s, number: useIndex ? "\(i + 1)" : "\(s.track ?? i + 1)", showArt: showArt, showAlbum: showAlbum,
                         onRemove: onRemove.map { f -> (() -> Void) in { f(i) } }) { player.play(songs, at: i) }
                if i < songs.count - 1 { Divider().overlay(Color.white.opacity(0.05)).padding(.leading, 14) }
            }
        }
        .padding(.vertical, 4)
        .glass(20)
    }
}

struct Equalizer: View {
    let playing: Bool
    @State private var phase = false
    var body: some View {
        HStack(alignment: .bottom, spacing: 2) {
            ForEach(0..<3, id: \.self) { i in
                Capsule().fill(Accent.shared.color)
                    .frame(width: 3, height: playing ? (phase ? [14, 6, 10][i] : [5, 13, 7][i]) : 4)
            }
        }
        .frame(height: 14)
        .onAppear { withAnimation(.easeInOut(duration: 0.45).repeatForever()) { phase.toggle() } }
    }
}

struct Loading: View {
    var body: some View { ProgressView().tint(.white).frame(maxWidth: .infinity, minHeight: 200) }
}

struct ErrorView: View {
    let message: String
    var retry: (() -> Void)? = nil
    var body: some View {
        VStack(spacing: 12) {
            Text("Something went wrong").font(.title3.bold())
            Text(message).foregroundStyle(Color.dim).multilineTextAlignment(.center)
            if let retry { PillButton(title: "Try again", action: retry) }
        }
        .padding(40).frame(maxWidth: .infinity)
    }
}

struct EmptyNote: View {
    let text: String
    var body: some View { Text(text).foregroundStyle(Color.dim).multilineTextAlignment(.center).padding(40).frame(maxWidth: .infinity) }
}

/// Large blurred artwork backdrop used behind detail pages.
struct ArtBackdrop: View {
    let coverId: String?
    var body: some View {
        GeometryReader { g in
            RemoteImage(url: API.shared.coverURL(coverId, size: 600))
                .frame(width: g.size.width, height: g.size.height)
                .blur(radius: 60).opacity(0.55).saturation(1.3)
                .clipped()
        }
        .ignoresSafeArea()
        .background(Color.bg)
        .overlay(LinearGradient(colors: [.clear, Color.bg.opacity(0.85)], startPoint: .top, endPoint: .bottom).ignoresSafeArea())
    }
}
