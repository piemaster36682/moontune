import SwiftUI

struct SearchView: View {
    @EnvironmentObject var api: API
    @State private var q = ""
    @State private var res: SearchResult?
    @State private var busy = false

    var body: some View {
        ScrollView {
            if q.trimmingCharacters(in: .whitespaces).count < 2 {
                EmptyNote(text: "Search your songs, albums and artists.").padding(.top, 60)
            } else if let r = res {
                VStack(alignment: .leading, spacing: 0) {
                    if let a = r.artist, !a.isEmpty { Rail(title: "Artists") { ForEach(a) { ArtistCard(artist: $0) } } }
                    if let a = r.album, !a.isEmpty { Rail(title: "Albums") { ForEach(a) { AlbumCard(album: $0) } } }
                    if let s = r.song, !s.isEmpty {
                        Text("Songs").font(.system(size: 22, weight: .bold)).padding(.horizontal, 18).padding(.top, 26).padding(.bottom, 12)
                        TrackList(songs: s, showArt: true, showAlbum: true, useIndex: true).padding(.horizontal, 16)
                    }
                    if (r.song ?? []).isEmpty && (r.album ?? []).isEmpty && (r.artist ?? []).isEmpty {
                        EmptyNote(text: "Nothing in your library matches “\(q)”.\(api.me?.lidarr == true ? " Try the Request tab to get it." : "")")
                    }
                }
                .padding(.bottom, 30)
            } else if busy { Loading() }
        }
        .navigationTitle("Search")
        .searchable(text: $q, placement: .navigationBarDrawer(displayMode: .always), prompt: "Songs, albums, artists")
        .autocorrectionDisabled()
        .task(id: q) {
            let t = q.trimmingCharacters(in: .whitespaces)
            guard t.count >= 2 else { res = nil; return }
            try? await Task.sleep(nanoseconds: 300_000_000)
            if Task.isCancelled { return }
            busy = true; defer { busy = false }
            if let r = try? await api.rest("search3", ["query": t, "artistCount": "12", "albumCount": "24", "songCount": "40"]).searchResult3, !Task.isCancelled { res = r }
        }
    }
}
