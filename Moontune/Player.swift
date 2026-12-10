import Foundation
import AVFoundation
import MediaPlayer
import UIKit

enum RepeatMode: String { case off, all, one }

@MainActor
final class Player: ObservableObject {
    static let shared = Player()

    @Published var queue: [Song] = []
    @Published var index: Int = -1
    @Published var isPlaying = false
    @Published var time: Double = 0
    @Published var duration: Double = 0
    @Published var shuffled = false
    @Published var repeatMode: RepeatMode = RepeatMode(rawValue: UserDefaults.standard.string(forKey: "repeat") ?? "") ?? .off
    @Published var lyrics: [LyricLine] = []
    @Published var lyricsSynced = false
    @Published var lyricsLoading = false
    @Published var showNowPlaying = false

    private let player = AVPlayer()
    private var original: [Song]?
    private var timeObs: Any?
    private var endObs: NSObjectProtocol?
    private var scrobbled = false
    private var artwork: MPMediaItemArtwork?

    var current: Song? { queue.indices.contains(index) ? queue[index] : nil }
    var upNext: [Song] { index + 1 < queue.count ? Array(queue[(index + 1)...]) : [] }

    init() {
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, policy: .longFormAudio)
        player.automaticallyWaitsToMinimizeStalling = true
        timeObs = player.addPeriodicTimeObserver(forInterval: CMTime(seconds: 0.5, preferredTimescale: 600), queue: .main) { [weak self] t in
            Task { @MainActor in self?.tick(t.seconds) }
        }
        endObs = NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: nil, queue: .main) { [weak self] n in
            Task { @MainActor in
                guard let self, (n.object as? AVPlayerItem) === self.player.currentItem else { return }
                self.next(auto: true)
            }
        }
        setupRemote()
        restore()
    }

    // MARK: queue control
    func play(_ songs: [Song], at i: Int = 0, shuffle: Bool = false) {
        guard !songs.isEmpty else { return }
        if shuffle { original = songs; queue = songs.shuffled(); shuffled = true; load(0) }
        else { original = nil; shuffled = false; queue = songs; load(min(max(i, 0), songs.count - 1)) }
    }
    func load(_ i: Int, autoplay: Bool = true, at start: Double = 0) {
        guard queue.indices.contains(i), let url = API.shared.streamURL(queue[i].id) else { return }
        index = i; scrobbled = false; time = start; duration = Double(queue[i].duration ?? 0)
        let asset = AVURLAsset(url: url, options: ["AVURLAssetHTTPCookiesKey": API.shared.cookies])
        player.replaceCurrentItem(with: AVPlayerItem(asset: asset))
        if start > 0 { player.seek(to: CMTime(seconds: start, preferredTimescale: 600)) }
        if autoplay {
            try? AVAudioSession.sharedInstance().setActive(true)
            player.play(); isPlaying = true
            if let s = current { Task { _ = try? await API.shared.rest("scrobble", ["id": s.id, "submission": "false"]) } }
        } else { isPlaying = false }
        lyrics = []; lyricsSynced = false
        artwork = nil; updateNowPlaying(); loadArtwork(); save()
        if showNowPlaying { Task { await loadLyrics() } }
    }
    func toggle() {
        guard current != nil else { return }
        if isPlaying { player.pause(); isPlaying = false } else { try? AVAudioSession.sharedInstance().setActive(true); player.play(); isPlaying = true }
        updateNowPlaying(); save()
    }
    func next(auto: Bool = false) {
        if auto && repeatMode == .one { seek(0); player.play(); return }
        if index + 1 < queue.count { load(index + 1) }
        else if repeatMode == .all && !queue.isEmpty { load(0) }
        else if auto { player.pause(); isPlaying = false; updateNowPlaying() }
    }
    func previous() { if time > 4 || index == 0 { seek(0) } else { load(index - 1) } }
    func seek(_ t: Double) { player.seek(to: CMTime(seconds: t, preferredTimescale: 600)); time = t; updateNowPlaying() }
    func playNext(_ songs: [Song]) { if current == nil { play(songs) } else { queue.insert(contentsOf: songs, at: index + 1); save() } }
    func add(_ songs: [Song]) { if current == nil { play(songs) } else { queue.append(contentsOf: songs); save() } }
    func jump(toUpNext offset: Int) { load(index + 1 + offset) }
    func toggleShuffle() {
        guard let c = current else { return }
        if shuffled, let o = original { queue = o; index = o.firstIndex(of: c) ?? 0; original = nil; shuffled = false }
        else { original = queue; var rest = queue; rest.remove(at: index); queue = [c] + rest.shuffled(); index = 0; shuffled = true }
        save()
    }
    func cycleRepeat() {
        repeatMode = repeatMode == .off ? .all : repeatMode == .all ? .one : .off
        UserDefaults.standard.set(repeatMode.rawValue, forKey: "repeat")
    }
    func instantMix(from song: Song) async {
        let r = try? await API.shared.rest("getSimilarSongs2", ["id": song.id, "count": "60"])
        var songs = r?.similarSongs2?.song ?? []
        songs.removeAll { $0.id == song.id }
        if songs.count < 2 { songs = (try? await API.shared.rest("getRandomSongs", ["size": "60"]).randomSongs?.song) ?? [] }
        play([song] + songs)
    }

    // MARK: time + scrobble
    private func tick(_ t: Double) {
        guard t.isFinite else { return }
        time = t
        if let d = player.currentItem?.duration.seconds, d.isFinite, d > 0 { duration = d }
        if !scrobbled, duration > 0, t > duration / 2 || t > 240, let s = current {
            scrobbled = true
            Task { _ = try? await API.shared.rest("scrobble", ["id": s.id, "submission": "true"]) }
        }
    }

    // MARK: lyrics
    func loadLyrics() async {
        guard let s = current, lyrics.isEmpty else { return }
        lyricsLoading = true; defer { lyricsLoading = false }
        if let r = try? await API.shared.rest("getLyricsBySongId", ["id": s.id]), let all = r.lyricsList?.structuredLyrics, !all.isEmpty {
            let pick = all.first(where: { $0.synced == true }) ?? all[0]
            let off = pick.offset ?? 0
            if current?.id == s.id {
                lyrics = (pick.line ?? []).map { LyricLine(start: ($0.start ?? 0) + off, value: $0.value) }
                lyricsSynced = pick.synced == true
            }
            if !lyrics.isEmpty { return }
        }
        if let r = try? await API.shared.rest("getLyrics", ["artist": s.artist ?? "", "title": s.title]), let v = r.lyrics?.value, !v.isEmpty, current?.id == s.id {
            lyrics = v.components(separatedBy: .newlines).map { LyricLine(start: nil, value: $0) }
            lyricsSynced = false
        }
    }
    var currentLyricIndex: Int? {
        guard lyricsSynced else { return nil }
        let ms = Int(time * 1000) + 150
        return lyrics.lastIndex(where: { ($0.start ?? 0) <= ms })
    }

    // MARK: lock screen
    private func setupRemote() {
        let c = MPRemoteCommandCenter.shared()
        c.playCommand.addTarget { [weak self] _ in Task { @MainActor in if self?.isPlaying == false { self?.toggle() } }; return .success }
        c.pauseCommand.addTarget { [weak self] _ in Task { @MainActor in if self?.isPlaying == true { self?.toggle() } }; return .success }
        c.togglePlayPauseCommand.addTarget { [weak self] _ in Task { @MainActor in self?.toggle() }; return .success }
        c.nextTrackCommand.addTarget { [weak self] _ in Task { @MainActor in self?.next() }; return .success }
        c.previousTrackCommand.addTarget { [weak self] _ in Task { @MainActor in self?.previous() }; return .success }
        c.changePlaybackPositionCommand.addTarget { [weak self] e in
            if let e = e as? MPChangePlaybackPositionCommandEvent { Task { @MainActor in self?.seek(e.positionTime) } }
            return .success
        }
    }
    private func updateNowPlaying() {
        guard let s = current else { MPNowPlayingInfoCenter.default().nowPlayingInfo = nil; return }
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: s.title,
            MPMediaItemPropertyArtist: s.artist ?? "",
            MPMediaItemPropertyAlbumTitle: s.album ?? "",
            MPMediaItemPropertyPlaybackDuration: duration,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: time,
            MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? 1.0 : 0.0,
        ]
        if let artwork { info[MPMediaItemPropertyArtwork] = artwork }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }
    private func loadArtwork() {
        guard let s = current, let u = API.shared.coverURL(s.coverArt, size: 600) else { return }
        Task {
            guard let img = await ImageCache.shared.image(for: u), current?.id == s.id else { return }
            artwork = MPMediaItemArtwork(boundsSize: img.size) { _ in img }
            updateNowPlaying()
        }
    }

    // MARK: persistence
    private struct Saved: Codable { var queue: [Song]; var index: Int; var time: Double; var shuffled: Bool }
    func save() {
        let lo = max(0, index - 100), hi = min(queue.count, index + 400)
        guard lo < hi else { return }
        let s = Saved(queue: Array(queue[lo..<hi]), index: index - lo, time: time, shuffled: shuffled)
        if let d = try? JSONEncoder().encode(s) { UserDefaults.standard.set(d, forKey: "queue") }
    }
    private func restore() {
        guard let d = UserDefaults.standard.data(forKey: "queue"), let s = try? JSONDecoder().decode(Saved.self, from: d), !s.queue.isEmpty else { return }
        queue = s.queue; shuffled = s.shuffled
        Task { @MainActor in
            while API.shared.checking { try? await Task.sleep(nanoseconds: 200_000_000) }
            if API.shared.me != nil { load(s.index, autoplay: false, at: s.time) }
        }
    }
}
