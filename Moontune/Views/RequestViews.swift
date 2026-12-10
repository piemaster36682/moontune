import SwiftUI

struct RequestView: View {
    @EnvironmentObject var api: API
    @State private var mode = 0
    @State private var q = ""
    @State private var res: ReqSearch?
    @State private var error: String?
    @State private var busy = false
    @State private var imports: [ImportJob] = []
    @State private var importInput = ""
    @State private var autoRequest = true
    @State private var makePlaylist = true
    @State private var importError: String?
    @State private var importing = false
    @State private var openJob: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Picker("", selection: $mode) { Text("Search").tag(0); Text("Import a playlist").tag(1) }.pickerStyle(.segmented)
                if mode == 0 { searchSection } else { importSection }
            }
            .padding(18).padding(.bottom, 30)
        }
        .navigationTitle(mode == 0 ? "Find new music" : "Import a playlist")
        .navigationDestination(item: $openJob) { ImportJobView(id: $0) }
        .task(id: mode) { if mode == 1 { await loadImports() } }
    }

    // MARK: search
    var searchSection: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Search for any artist or album. Request it and Lidarr finds and downloads it into your library.").font(.system(size: 14)).foregroundStyle(Color.dim)
            HStack {
                Image(systemName: "magnifyingglass").foregroundStyle(Color.dim)
                TextField("Artist or album name", text: $q).textInputAutocapitalization(.never).autocorrectionDisabled().submitLabel(.search)
                    .onSubmit { Task { await search() } }
                if !q.isEmpty { Button { q = ""; res = nil } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(Color.dim) } }
            }
            .padding(.horizontal, 16).frame(height: 52).background(Color.glass, in: Capsule()).overlay(Capsule().stroke(Color.line))
            if busy { Loading() }
            else if let error { Text(error).foregroundStyle(Color.dim) }
            else if let r = res {
                if !r.artists.isEmpty {
                    Text("Artists").font(.system(size: 20, weight: .bold)).padding(.top, 10)
                    ForEach(r.artists) { a in ReqArtistRow(artist: a) }
                }
                let albums = r.albums.filter { $0.foreignAlbumId != nil }
                if !albums.isEmpty {
                    Text("Albums").font(.system(size: 20, weight: .bold)).padding(.top, 10)
                    ForEach(albums) { a in ReqAlbumRow(album: a) }
                }
                if r.artists.isEmpty && albums.isEmpty { EmptyNote(text: "No matches for “\(q)” on MusicBrainz.") }
            }
        }
        .task(id: q) {
            try? await Task.sleep(nanoseconds: 700_000_000)
            if !Task.isCancelled { await search() }
        }
    }

    func search() async {
        let t = q.trimmingCharacters(in: .whitespaces)
        guard t.count >= 2 else { res = nil; return }
        busy = true; defer { busy = false }
        do {
            let r: ReqSearch = try await api.json("api/request/search", query: ["term": t])
            if q.trimmingCharacters(in: .whitespaces) == t { res = r; error = nil }
        } catch { self.error = "Couldn't search Lidarr: \(error.localizedDescription)" }
    }

    // MARK: import
    var importSection: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Paste a public Spotify playlist or album link, or a list of songs (one “Artist - Title” per line). Songs you already have are matched, and the albums for the rest are requested in Lidarr.")
                .font(.system(size: 14)).foregroundStyle(Color.dim)
            TextField("https://open.spotify.com/playlist/…", text: $importInput, axis: .vertical).lineLimit(2...8)
                .textInputAutocapitalization(.never).autocorrectionDisabled()
                .padding(16).background(Color.glass, in: RoundedRectangle(cornerRadius: 18)).overlay(RoundedRectangle(cornerRadius: 18).stroke(Color.line))
            HStack {
                Button { if let s = UIPasteboard.general.string { importInput = s } } label: { Label("Paste", systemImage: "doc.on.clipboard") }
                Spacer()
            }
            Toggle("Request missing albums automatically", isOn: $autoRequest).font(.system(size: 15, weight: .semibold))
            Toggle("Make a matching playlist in Navidrome", isOn: $makePlaylist).font(.system(size: 15, weight: .semibold))
            if let importError { Text(importError).foregroundStyle(Color(red: 1, green: 0.55, blue: 0.55)).font(.system(size: 14)) }
            Button { Task { await startImport() } } label: {
                Text(importing ? "Reading playlist…" : "Import").font(.system(size: 17, weight: .bold)).foregroundStyle(Color.bg)
                    .frame(maxWidth: .infinity, minHeight: 50).background(Color.ink, in: Capsule())
            }
            .disabled(importing || importInput.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            if !imports.isEmpty {
                Text("Your imports").font(.system(size: 20, weight: .bold)).padding(.top, 14)
                ForEach(imports) { im in
                    NavigationLink(value: Route.importJob(im.id)) { ImportRow(job: im) }.buttonStyle(PressStyle())
                }
            }
        }
    }

    func loadImports() async { imports = (try? await api.json("api/imports")) ?? [] }
    func startImport() async {
        importing = true; importError = nil; defer { importing = false }
        do {
            let job: ImportJob = try await api.json("api/imports", body: ["input": importInput, "autoRequest": autoRequest, "makePlaylist": makePlaylist])
            importInput = ""; await loadImports(); openJob = job.id
        } catch { importError = error.localizedDescription }
    }
}

struct ReqStatusPill: View {
    let status: String
    let kind: String   // "album" or "artist"
    let fid: String
    @State private var state: String? = nil
    @State private var busy = false
    var current: String { state ?? status }
    var body: some View {
        switch current {
        case "have", "partial", "added":
            label(current == "partial" ? "Partly downloaded" : current == "added" ? "In Lidarr" : "In your library", fg: Color.dim, bg: Color.white.opacity(0.1))
        case "requested", "following":
            label(current == "following" ? "Following" : "Requested", icon: "checkmark", fg: Color.bg, bg: Color(red: 0.24, green: 0.81, blue: 0.56))
        default:
            Button {
                busy = true
                Task {
                    do {
                        let r: ReqStatus = try await API.shared.json("api/request/" + kind, body: kind == "album" ? ["foreignAlbumId": fid] : ["foreignArtistId": fid])
                        state = r.status
                        Toast.shared.show(kind == "album" ? "Requested. Lidarr is searching for it now." : "Following. Lidarr will grab their albums.")
                    } catch { Toast.shared.show(error.localizedDescription) }
                    busy = false
                }
            } label: { label(busy ? "Sending…" : kind == "album" ? "Request" : "Follow artist", icon: busy ? nil : "plus", fg: Color.bg, bg: Accent.shared.color) }
            .disabled(busy)
        }
    }
    func label(_ t: String, icon: String? = nil, fg: Color, bg: Color) -> some View {
        HStack(spacing: 6) { if let icon { Image(systemName: icon).font(.system(size: 12, weight: .heavy)) }; Text(t).font(.system(size: 14, weight: .bold)) }
            .foregroundStyle(fg).padding(.horizontal, 14).frame(minHeight: 36).background(bg, in: Capsule())
    }
}

struct ReqAlbumRow: View {
    let album: ReqAlbum
    var body: some View {
        HStack(spacing: 14) {
            RemoteImage(url: album.cover.flatMap(URL.init(string:))).frame(width: 88, height: 88).background(Color.white.opacity(0.08)).clipShape(RoundedRectangle(cornerRadius: 12))
            VStack(alignment: .leading, spacing: 4) {
                Text(album.title).font(.system(size: 16, weight: .bold)).lineLimit(2)
                Text([album.artist, album.year.map(String.init), (album.type ?? "Album") == "Album" ? nil : album.type].compactMap { $0 }.joined(separator: " · "))
                    .font(.system(size: 13)).foregroundStyle(Color.dim).lineLimit(1)
                ReqStatusPill(status: album.status, kind: "album", fid: album.foreignAlbumId ?? "").padding(.top, 4)
            }
            Spacer(minLength: 0)
        }
        .padding(12).glass(18)
    }
}

struct ReqArtistRow: View {
    let artist: ReqArtist
    var body: some View {
        HStack(spacing: 14) {
            RemoteImage(url: artist.image.flatMap(URL.init(string:))).frame(width: 88, height: 88).background(Color.white.opacity(0.08)).clipShape(Circle())
            VStack(alignment: .leading, spacing: 4) {
                Text(artist.name).font(.system(size: 16, weight: .bold)).lineLimit(2)
                Text("Follow to get every album, now and future").font(.system(size: 13)).foregroundStyle(Color.dim).lineLimit(2)
                ReqStatusPill(status: artist.status, kind: "artist", fid: artist.foreignArtistId).padding(.top, 4)
            }
            Spacer(minLength: 0)
        }
        .padding(12).glass(18)
    }
}

struct ImportRow: View {
    let job: ImportJob
    var body: some View {
        HStack(spacing: 14) {
            RemoteImage(url: job.image.flatMap(URL.init(string:))).frame(width: 72, height: 72).background(Color.white.opacity(0.08)).clipShape(RoundedRectangle(cornerRadius: 12))
            VStack(alignment: .leading, spacing: 3) {
                Text(job.name).font(.system(size: 16, weight: .bold)).lineLimit(1).foregroundStyle(Color.ink)
                Text("\(job.counts.total) songs · \(job.counts.have) in library · \(job.counts.requested) requested").font(.system(size: 13)).foregroundStyle(Color.dim)
                Text(importStateText(job)).font(.system(size: 13)).foregroundStyle(Color.dim)
            }
            Spacer(minLength: 0)
            Image(systemName: "chevron.right").foregroundStyle(Color.dim)
        }
        .padding(12).glass(18)
    }
}

func importStateText(_ j: ImportJob) -> String {
    switch j.state {
    case "queued": return "Starting…"
    case "matching": return "Matching songs…"
    case "requesting": return "Requesting albums…"
    case "paused": return "Paused"
    case "error": return "Stopped: " + (j.error ?? "")
    default: return "Done"
    }
}

struct ImportJobView: View {
    let id: String
    @EnvironmentObject var player: Player
    @EnvironmentObject var api: API
    @Environment(\.dismiss) var dismiss
    @State private var job: ImportJob?
    @State private var error: String?
    @State private var acting = false

    var busy: Bool { ["matching", "requesting", "queued"].contains(job?.state ?? "") }

    var body: some View {
        ScrollView {
            if let j = job {
                let c = j.counts
                VStack(alignment: .leading, spacing: 16) {
                    VStack(alignment: .leading, spacing: 10) {
                        RemoteImage(url: j.image.flatMap(URL.init(string:))).frame(width: 180, height: 180).background(Color.white.opacity(0.08))
                            .clipShape(RoundedRectangle(cornerRadius: 18)).frame(maxWidth: .infinity)
                        Text(j.source != nil ? "Spotify import" : "Imported list").font(.system(size: 13, weight: .semibold)).foregroundStyle(Color.dim)
                        Text(j.name).font(.system(size: 28, weight: .heavy))
                        Text([j.owner, "\(c.total) songs", "\(c.have) in library", "\(c.requested) requested", c.ready > 0 ? "\(c.ready) ready" : nil, c.notfound > 0 ? "\(c.notfound) not found" : nil]
                            .compactMap { $0 }.joined(separator: " · ")).font(.system(size: 14)).foregroundStyle(Color.dim)
                        ProgressView(value: Double(c.total - c.pending), total: Double(max(c.total, 1))).tint(Accent.shared.color)
                        Text(importStateText(j) + (busy ? " \(c.total - c.pending) of \(c.total)" : "")).font(.system(size: 13)).foregroundStyle(Color.dim)
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 10) {
                                if c.ready > 0 && !busy { PillButton(title: "Request \(c.ready)", icon: "plus", primary: true) { act("request", "Requested. Lidarr is searching now.") } }
                                if busy { PillButton(title: "Pause") { act("stop") } } else if c.pending > 0 { PillButton(title: "Resume") { act("resume") } }
                                if let pid = j.playlistId { NavigationLink(value: Route.playlist(pid)) { Label("Open playlist", systemImage: "music.note.list").font(.system(size: 16, weight: .bold)).padding(.horizontal, 20).frame(minHeight: 46).glass(23) } }
                                else if c.have > 0 && !busy { PillButton(title: "Save as playlist", icon: "music.note.list") { act("playlist", "Playlist saved in Navidrome") } }
                                if !busy { PillButton(title: "Check library again") { act("recheck") } }
                                PillButton(title: "", icon: "trash") { act("delete") }
                            }
                        }
                    }
                    .padding(20).glass(26)
                    Text("Lidarr downloads whole albums, so each missing song brings in the album it's on. Songs show up in the playlist on their own as downloads finish.")
                        .font(.system(size: 13)).foregroundStyle(Color.dim)
                    LazyVStack(spacing: 0) {
                        ForEach(Array((j.tracks ?? []).enumerated()), id: \.offset) { i, t in
                            HStack(spacing: 12) {
                                Text("\(i + 1)").font(.system(size: 13).monospacedDigit()).foregroundStyle(Color.dim).frame(width: 28)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(t.title).font(.system(size: 15, weight: .semibold)).lineLimit(1)
                                    Text([t.artists?.joined(separator: ", ") ?? t.artist, t.album?.title, t.error].compactMap { $0 }.joined(separator: " · "))
                                        .font(.system(size: 12)).foregroundStyle(Color.dim).lineLimit(2)
                                }
                                Spacer(minLength: 6)
                                chip(t.status)
                            }
                            .padding(.horizontal, 12).padding(.vertical, 9)
                            .contentShape(Rectangle())
                            .onTapGesture { playFrom(t) }
                        }
                    }
                    .glass(20)
                }
                .padding(16).padding(.bottom, 20)
            } else if let error { ErrorView(message: error) } else { Loading().padding(.top, 100) }
        }
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load() }
        .task {
            await load()
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: busy ? 2_000_000_000 : 60_000_000_000)
                if Task.isCancelled { break }
                await load()
            }
        }
    }

    func load() async {
        do { job = try await api.json("api/imports/" + id); error = nil } catch { if job == nil { self.error = error.localizedDescription } }
    }
    func act(_ what: String, _ ok: String? = nil) {
        guard !acting else { return }
        acting = true
        Task {
            do {
                if what == "delete" { let _: [String: Bool] = try await api.json("api/imports/\(id)/delete", body: [:]); dismiss(); return }
                job = try await api.json("api/imports/\(id)/\(what)", body: [:])
                if let ok { Toast.shared.show(ok) }
            } catch { Toast.shared.show(error.localizedDescription) }
            acting = false
        }
    }
    func playFrom(_ t: ImportTrack) {
        guard let j = job, t.songId != nil else { return }
        let have = (j.tracks ?? []).filter { $0.songId != nil }
        let songs = have.map { Song(id: $0.songId!, title: $0.title, artist: $0.artist) }
        player.play(songs, at: have.firstIndex(of: t) ?? 0)
    }
    func chip(_ s: String) -> some View {
        let (t, fg, bg): (String, Color, Color) = {
            switch s {
            case "have": return ("In library", Color(red: 0.43, green: 0.9, blue: 0.72), Color(red: 0.24, green: 0.81, blue: 0.56).opacity(0.15))
            case "requested": return ("Requested", Color.ink, Accent.shared.color.opacity(0.25))
            case "ready": return ("Album found", Color(red: 0.99, green: 0.83, blue: 0.54), Color.orange.opacity(0.15))
            case "notfound", "error": return ("Not found", Color(red: 1, green: 0.6, blue: 0.6), Color.red.opacity(0.12))
            default: return ("Checking…", Color.dim, Color.white.opacity(0.08))
            }
        }()
        return Text(t).font(.system(size: 12, weight: .bold)).foregroundStyle(fg).padding(.horizontal, 10).padding(.vertical, 5).background(bg, in: Capsule())
    }
}
