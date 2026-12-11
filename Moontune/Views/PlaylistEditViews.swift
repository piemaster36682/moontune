import SwiftUI

struct SongBatch: Identifiable { let id = UUID(); let songs: [Song]; var title: String? = nil }

/// App-wide sheet requests, so any menu can open "Add to playlist".
@MainActor
final class Sheets: ObservableObject {
    static let shared = Sheets()
    @Published var addToPlaylist: SongBatch?
    func add(_ songs: [Song], title: String? = nil) { if !songs.isEmpty { addToPlaylist = SongBatch(songs: songs, title: title) } }
}

struct PlaylistPicker: View {
    let batch: SongBatch
    @EnvironmentObject var api: API
    @Environment(\.dismiss) var dismiss
    @State private var lists: [Playlist]?
    @State private var newName = ""
    @State private var askName = false
    @State private var busy: String?

    var label: String {
        if let t = batch.title { return t }
        return batch.songs.count == 1 ? "“\(batch.songs[0].title)”" : "\(batch.songs.count) songs"
    }

    var body: some View {
        NavigationStack {
            List {
                Button { askName = true } label: { Label("New playlist", systemImage: "plus").font(.system(size: 16, weight: .bold)) }
                if let lists {
                    ForEach(lists) { p in
                        Button { Task { await add(to: p) } } label: {
                            HStack(spacing: 12) {
                                Cover(id: p.coverArt ?? p.id, size: 100, radius: 8).frame(width: 46, height: 46)
                                VStack(alignment: .leading) {
                                    Text(p.name).font(.system(size: 16, weight: .semibold)).foregroundStyle(Color.ink)
                                    Text("\(p.songCount ?? 0) song\(p.songCount == 1 ? "" : "s")").font(.system(size: 13)).foregroundStyle(Color.dim)
                                }
                                Spacer()
                                if busy == p.id { ProgressView() }
                            }
                        }
                        .disabled(busy != nil)
                    }
                } else { ProgressView() }
            }
            .navigationTitle("Add \(label) to…")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
            .alert("New playlist", isPresented: $askName) {
                TextField("Name", text: $newName)
                Button("Create") { Task { await create() } }
                Button("Cancel", role: .cancel) {}
            }
            .task { lists = (try? await api.myPlaylists()) ?? [] }
        }
        .presentationDetents([.medium, .large])
    }

    func add(to p: Playlist) async {
        busy = p.id
        do {
            let n = try await api.addToPlaylist(p.id, songs: batch.songs)
            Toast.shared.show(n > 0 ? "Added to “\(p.name)”" : "Already in “\(p.name)”")
            dismiss()
        } catch { Toast.shared.show(error.localizedDescription) }
        busy = nil
    }
    func create() async {
        let name = newName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { return }
        do { try await api.createPlaylist(name, songs: batch.songs); Toast.shared.show("Made “\(name)”"); dismiss() }
        catch { Toast.shared.show(error.localizedDescription) }
    }
}

// MARK: - Stats

struct StatsView: View {
    @EnvironmentObject var api: API
    @State private var stats: LibraryStats?
    @State private var error: String?
    let cols = [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)]

    var body: some View {
        ScrollView {
            if let s = stats {
                VStack(alignment: .leading, spacing: 14) {
                    if let ls = s.lastScan, let d = ISO8601DateFormatter.flexible(ls) {
                        Text((s.scanning ? "Navidrome is scanning right now. " : "") + "Last scanned " + d.formatted(date: .abbreviated, time: .shortened))
                            .font(.system(size: 14)).foregroundStyle(Color.dim)
                    }
                    LazyVGrid(columns: cols, spacing: 12) {
                        tile(num(s.songs), "Songs", "\(num(s.plays)) plays")
                        tile(num(s.albums), "Albums")
                        tile(num(s.artists), "Artists")
                        tile(hours(s.seconds), "Of music", s.seconds >= 172_800 ? "\(num(Int(s.seconds / 3600))) hours" : nil)
                        tile(ByteCountFormatter.string(fromByteCount: Int64(s.bytes), countStyle: .file), "On disk",
                             s.songs > 0 ? ByteCountFormatter.string(fromByteCount: Int64(s.bytes / Double(s.songs)), countStyle: .file) + " per song" : nil)
                        tile(num(s.playlists), "Playlists", "\(num(s.favorites.songs)) favorite songs")
                    }
                    if let l = s.lidarr {
                        Text("Requests").font(.system(size: 22, weight: .bold)).padding(.top, 10)
                        LazyVGrid(columns: cols, spacing: 12) {
                            tile(num(l.downloading ?? 0), "Downloading now")
                            tile(num(l.missing ?? 0), "Wanted, not found yet")
                            tile(num(l.following ?? 0), "Artists followed", "\(num(l.artists ?? 0)) in Lidarr")
                        }
                    }
                    bars("Top genres", s.genres.map { ($0.name ?? "", $0.songs) })
                    bars("By decade", s.decades.map { ("\($0.decade ?? 0)s", $0.songs) })
                    bars("Formats", s.formats.map { ($0.name ?? "", $0.songs) })
                }
                .padding(18).padding(.bottom, 30)
            } else if let error { ErrorView(message: error) { Task { await load(true) } } } else { Loading().padding(.top, 100) }
        }
        .navigationTitle("Your library")
        .refreshable { await load(true) }
        .task { if stats == nil { await load(false) } }
    }

    func load(_ fresh: Bool) async {
        do { stats = try await api.json("api/stats", query: fresh ? ["fresh": "1"] : [:]); error = nil }
        catch { self.error = error.localizedDescription }
    }
    func num(_ n: Int) -> String { n.formatted() }
    func hours(_ s: Double) -> String {
        let h = s / 3600
        if h >= 48 { return "\(Int((h / 24).rounded()).formatted()) days" }
        if h >= 1 { return h >= 10 ? "\(Int(h.rounded())) hours" : String(format: "%.1f hours", h) }
        return "\(Int((s / 60).rounded())) min"
    }
    func tile(_ n: String, _ label: String, _ sub: String? = nil) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(n).font(.system(size: 28, weight: .heavy).monospacedDigit()).lineLimit(1).minimumScaleFactor(0.6)
            Text(label).font(.system(size: 15, weight: .bold))
            if let sub { Text(sub).font(.system(size: 13)).foregroundStyle(Color.dim) }
        }
        .frame(maxWidth: .infinity, minHeight: 96, alignment: .topLeading)
        .padding(16).glass(20)
    }
    @ViewBuilder func bars(_ title: String, _ rows: [(String, Int)]) -> some View {
        if !rows.isEmpty {
            let mx = Double(max(1, rows.map(\.1).max() ?? 1))
            Text(title).font(.system(size: 22, weight: .bold)).padding(.top, 10)
            VStack(spacing: 10) {
                ForEach(Array(rows.enumerated()), id: \.offset) { _, r in
                    HStack(spacing: 12) {
                        Text(r.0).font(.system(size: 14, weight: .semibold)).lineLimit(1).frame(width: 96, alignment: .leading)
                        GeometryReader { g in
                            ZStack(alignment: .leading) {
                                Capsule().fill(Color.white.opacity(0.08))
                                Capsule().fill(Accent.shared.color).frame(width: max(4, g.size.width * Double(r.1) / mx))
                            }
                        }
                        .frame(height: 10)
                        Text(r.1.formatted()).font(.system(size: 13).monospacedDigit()).foregroundStyle(Color.dim).frame(minWidth: 36, alignment: .trailing)
                    }
                }
            }
        }
    }
}

extension ISO8601DateFormatter {
    static func flexible(_ s: String) -> Date? {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: s) { return d }
        // Navidrome can send nanoseconds; trim to milliseconds
        if let r = s.range(of: #"\.\d+"#, options: .regularExpression) {
            let frac = String(s[r].prefix(4))
            if let d = f.date(from: s.replacingCharacters(in: r, with: frac)) { return d }
        }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: s)
    }
}
