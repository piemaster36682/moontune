import Foundation

// MARK: - Subsonic models (Navidrome, through the Moontune server)

struct Song: Codable, Identifiable, Hashable {
    let id: String
    var title: String
    var artist: String?
    var artistId: String?
    var album: String?
    var albumId: String?
    var coverArt: String?
    var duration: Int?
    var track: Int?
    var discNumber: Int?
    var starred: String?
    var suffix: String?
}

struct Album: Codable, Identifiable, Hashable {
    let id: String
    var name: String
    var artist: String?
    var artistId: String?
    var coverArt: String?
    var songCount: Int?
    var duration: Int?
    var year: Int?
    var genre: String?
    var starred: String?
    var song: [Song]?
}

struct Artist: Codable, Identifiable, Hashable {
    let id: String
    var name: String
    var coverArt: String?
    var albumCount: Int?
    var starred: String?
    var album: [Album]?
}

struct Playlist: Codable, Identifiable, Hashable {
    let id: String
    var name: String
    var songCount: Int?
    var duration: Int?
    var coverArt: String?
    var owner: String?
    var comment: String?
    var entry: [Song]?
}

struct LyricLine: Codable, Hashable { var start: Int?; var value: String }
struct StructuredLyrics: Codable { var synced: Bool?; var offset: Int?; var line: [LyricLine]? }

struct SubsonicError: Codable { var code: Int?; var message: String? }
struct AlbumList: Codable { var album: [Album]? }
struct ArtistIndex: Codable { var artist: [Artist]? }
struct ArtistsResult: Codable { var index: [ArtistIndex]? }
struct PlaylistsResult: Codable { var playlist: [Playlist]? }
struct SearchResult: Codable { var artist: [Artist]?; var album: [Album]?; var song: [Song]? }
struct SongList: Codable { var song: [Song]? }
struct LyricsList: Codable { var structuredLyrics: [StructuredLyrics]? }
struct PlainLyrics: Codable { var value: String? }
struct ArtistInfo: Codable { var biography: String?; var similarArtist: [Artist]? }
struct AlbumInfo: Codable { var notes: String? }

struct SubsonicBody: Codable {
    var status: String
    var error: SubsonicError?
    var albumList2: AlbumList?
    var artists: ArtistsResult?
    var artist: Artist?
    var album: Album?
    var playlists: PlaylistsResult?
    var playlist: Playlist?
    var searchResult3: SearchResult?
    var starred2: SearchResult?
    var topSongs: SongList?
    var similarSongs2: SongList?
    var randomSongs: SongList?
    var lyricsList: LyricsList?
    var lyrics: PlainLyrics?
    var artistInfo2: ArtistInfo?
    var albumInfo: AlbumInfo?
}
struct SubsonicEnvelope: Codable {
    var body: SubsonicBody
    enum CodingKeys: String, CodingKey { case body = "subsonic-response" }
}

// MARK: - Moontune server models (Lidarr requests, playlist import)

struct Me: Codable { var user: String; var lidarr: Bool }
struct ReqAlbum: Codable, Identifiable, Hashable {
    var foreignAlbumId: String?
    var title: String
    var artist: String?
    var year: Int?
    var type: String?
    var cover: String?
    var status: String
    var id: String { foreignAlbumId ?? title }
}
struct ReqArtist: Codable, Identifiable, Hashable {
    var foreignArtistId: String
    var name: String
    var image: String?
    var overview: String?
    var status: String
    var id: String { foreignArtistId }
}
struct ReqSearch: Codable { var albums: [ReqAlbum]; var artists: [ReqArtist] }
struct ReqStatus: Codable { var status: String }

struct ImportAlbum: Codable, Hashable { var id: String; var title: String?; var type: String?; var year: Int? }
struct ImportTrack: Codable, Hashable, Identifiable {
    var title: String
    var artist: String?
    var artists: [String]?
    var status: String
    var songId: String?
    var error: String?
    var album: ImportAlbum?
    var id: String { title + "|" + (artist ?? "") }
}
struct ImportCounts: Codable, Hashable { var total: Int; var have: Int; var requested: Int; var ready: Int; var notfound: Int; var pending: Int }
struct ImportJob: Codable, Identifiable, Hashable {
    var id: String
    var name: String
    var owner: String?
    var image: String?
    var source: String?
    var state: String
    var error: String?
    var playlistId: String?
    var tracks: [ImportTrack]?
    var counts: ImportCounts
}

struct StatRow: Codable, Hashable { var name: String?; var decade: Int?; var songs: Int }
struct FavCounts: Codable, Hashable { var songs: Int; var albums: Int; var artists: Int }
struct LidarrCounts: Codable, Hashable { var downloading: Int?; var missing: Int?; var artists: Int?; var following: Int? }
struct LibraryStats: Codable {
    var songs: Int; var albums: Int; var artists: Int; var seconds: Double; var bytes: Double; var plays: Int
    var playlists: Int; var favorites: FavCounts
    var genres: [StatRow]; var formats: [StatRow]; var decades: [StatRow]
    var lastScan: String?; var scanning: Bool; var lidarr: LidarrCounts?
}

struct APIError: LocalizedError { var message: String; var errorDescription: String? { message } }

// MARK: - Client

@MainActor
final class API: ObservableObject {
    static let shared = API()

    @Published var base: URL? = UserDefaults.standard.url(forKey: "server")
    @Published var me: Me?
    @Published var checking = true

    let session: URLSession = {
        let c = URLSessionConfiguration.default
        c.httpCookieStorage = .shared
        c.httpCookieAcceptPolicy = .always
        c.urlCache = URLCache(memoryCapacity: 50_000_000, diskCapacity: 400_000_000)
        c.timeoutIntervalForRequest = 30
        return URLSession(configuration: c)
    }()
    private let decoder = JSONDecoder()

    func url(_ path: String, _ query: [String: String] = [:]) -> URL? {
        guard let base, var c = URLComponents(url: base.appendingPathComponent(path), resolvingAgainstBaseURL: false) else { return nil }
        if !query.isEmpty { c.queryItems = query.map { URLQueryItem(name: $0.key, value: $0.value) }.sorted { $0.name < $1.name } }
        return c.url
    }
    func coverURL(_ id: String?, size: Int = 300) -> URL? {
        guard let id, !id.isEmpty else { return nil }
        return url("rest/getCoverArt", ["id": id, "size": String(size)])
    }
    func streamURL(_ id: String) -> URL? { url("rest/stream", ["id": id]) }
    var cookies: [HTTPCookie] { base.flatMap { HTTPCookieStorage.shared.cookies(for: $0) } ?? [] }

    func rest(_ method: String, _ params: [String: String] = [:], extra: [(String, String)] = []) async throws -> SubsonicBody {
        var p = params; p["f"] = "json"
        guard var u = url("rest/" + method, p) else { throw APIError(message: "Set your server address first.") }
        if !extra.isEmpty, var c = URLComponents(url: u, resolvingAgainstBaseURL: false) {
            c.queryItems = (c.queryItems ?? []) + extra.map { URLQueryItem(name: $0.0, value: $0.1) }
            if let v = c.url { u = v }
        }
        let (data, resp) = try await session.data(from: u)
        if (resp as? HTTPURLResponse)?.statusCode == 401 { me = nil; throw APIError(message: "Signed out") }
        let env = try decoder.decode(SubsonicEnvelope.self, from: data)
        if env.body.status != "ok" { throw APIError(message: env.body.error?.message ?? "Navidrome error") }
        return env.body
    }

    func json<T: Decodable>(_ path: String, query: [String: String] = [:], body: [String: Any]? = nil, method: String? = nil) async throws -> T {
        guard let u = url(path, query) else { throw APIError(message: "Set your server address first.") }
        var r = URLRequest(url: u)
        if let body {
            r.httpMethod = method ?? "POST"
            r.setValue("application/json", forHTTPHeaderField: "Content-Type")
            r.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let (data, resp) = try await session.data(for: r)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        if code == 401 && !path.contains("login") { me = nil; throw APIError(message: "Signed out") }
        if !(200..<300).contains(code) {
            let msg = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["error"] as? String
            throw APIError(message: msg ?? "Error \(code)")
        }
        return try decoder.decode(T.self, from: data)
    }

    // MARK: auth
    func checkSession() async {
        defer { checking = false }
        guard base != nil else { return }
        me = try? await json("api/me")
    }
    func login(server: String, user: String, password: String) async throws {
        var s = server.trimmingCharacters(in: .whitespacesAndNewlines)
        if !s.lowercased().hasPrefix("http") { s = "http://" + s }
        while s.hasSuffix("/") { s.removeLast() }
        guard let u = URL(string: s) else { throw APIError(message: "That server address doesn't look right.") }
        base = u
        UserDefaults.standard.set(u, forKey: "server")
        me = try await json("api/login", body: ["username": user, "password": password])
    }
    func logout() async {
        let _: [String: Bool]? = try? await json("api/logout", body: [:])
        for c in cookies { HTTPCookieStorage.shared.deleteCookie(c) }
        me = nil
    }

    // MARK: helpers
    func albums(_ type: String, size: Int = 20, offset: Int = 0) async throws -> [Album] {
        try await rest("getAlbumList2", ["type": type, "size": String(size), "offset": String(offset)]).albumList2?.album ?? []
    }
    func allArtists() async throws -> [Artist] {
        (try await rest("getArtists").artists?.index ?? []).flatMap { $0.artist ?? [] }
    }
    func album(_ id: String) async throws -> Album {
        guard let a = try await rest("getAlbum", ["id": id]).album else { throw APIError(message: "Album not found") }
        return a
    }
    func artistSongs(_ id: String) async throws -> [Song] {
        let a = try await rest("getArtist", ["id": id]).artist
        var out: [Song] = []
        for al in (a?.album ?? []).sorted(by: { ($0.year ?? 0) < ($1.year ?? 0) }) { out += (try? await album(al.id).song) ?? [] }
        return out
    }
    func playlistSongs(_ id: String) async throws -> [Song] { try await rest("getPlaylist", ["id": id]).playlist?.entry ?? [] }
    func setStar(_ on: Bool, _ key: String, _ id: String) async throws { _ = try await rest(on ? "star" : "unstar", [key: id]) }

    // MARK: playlists
    func myPlaylists() async throws -> [Playlist] {
        (try await rest("getPlaylists").playlists?.playlist ?? []).filter { $0.owner == nil || $0.owner == me?.user }
    }
    @discardableResult
    func createPlaylist(_ name: String, songs: [Song] = []) async throws -> String? {
        try await rest("createPlaylist", ["name": name], extra: songs.map { ("songId", $0.id) }).playlist?.id
    }
    /// Adds the songs that aren't already in the playlist; returns how many were added.
    func addToPlaylist(_ id: String, songs: [Song]) async throws -> Int {
        let have = Set((try await playlistSongs(id)).map(\.id))
        let add = songs.filter { !have.contains($0.id) }
        if !add.isEmpty { _ = try await rest("updatePlaylist", ["playlistId": id], extra: add.map { ("songIdToAdd", $0.id) }) }
        return add.count
    }
    func removeFromPlaylist(_ id: String, index: Int) async throws { _ = try await rest("updatePlaylist", ["playlistId": id, "songIndexToRemove": String(index)]) }
    func renamePlaylist(_ id: String, name: String) async throws { _ = try await rest("updatePlaylist", ["playlistId": id, "name": name]) }
    func deletePlaylist(_ id: String) async throws { _ = try await rest("deletePlaylist", ["id": id]) }
}
