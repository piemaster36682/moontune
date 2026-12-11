import SwiftUI

struct MiniPlayer: View {
    @EnvironmentObject var player: Player
    var body: some View {
        if let s = player.current {
            HStack(spacing: 12) {
                Cover(id: s.coverArt, size: 120, radius: 10).frame(width: 48, height: 48)
                VStack(alignment: .leading, spacing: 2) {
                    Text(s.title).font(.system(size: 15, weight: .bold)).lineLimit(1)
                    Text(s.artist ?? "").font(.system(size: 13)).foregroundStyle(Color.dim).lineLimit(1)
                }
                Spacer(minLength: 4)
                Button { player.toggle() } label: {
                    Image(systemName: player.isPlaying ? "pause.fill" : "play.fill").font(.system(size: 18, weight: .bold))
                        .foregroundStyle(Color.bg).frame(width: 44, height: 44).background(Color.ink, in: Circle())
                }
                Button { player.next() } label: {
                    Image(systemName: "forward.fill").font(.system(size: 18)).frame(width: 40, height: 44)
                }
            }
            .padding(.leading, 8).padding(.trailing, 10).padding(.vertical, 8)
            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).stroke(Color.line))
            .overlay(alignment: .bottom) {
                GeometryReader { g in
                    Capsule().fill(Accent.shared.color).frame(width: g.size.width * (player.duration > 0 ? min(1, player.time / player.duration) : 0), height: 3)
                }
                .frame(height: 3).padding(.horizontal, 18)
            }
            .shadow(color: .black.opacity(0.5), radius: 20, y: 10)
            .contentShape(Rectangle())
            .onTapGesture { player.showNowPlaying = true }
            .gesture(DragGesture(minimumDistance: 20).onEnded { v in if v.translation.height < -30 { player.showNowPlaying = true } })
        }
    }
}

struct NowPlayingView: View {
    @EnvironmentObject var player: Player
    @EnvironmentObject var accent: Accent
    @State private var tab = "main"
    @State private var scrub: Double?
    @Environment(\.horizontalSizeClass) var hSize

    var body: some View {
        ZStack {
            Color.bg.ignoresSafeArea()
            RemoteImage(url: API.shared.coverURL(player.current?.coverArt, size: 600)).blur(radius: 80).saturation(1.4).opacity(0.6)
                .ignoresSafeArea()
            Color.black.opacity(0.25).ignoresSafeArea()
            if let s = player.current {
                VStack(spacing: 0) {
                    HStack {
                        Button { player.showNowPlaying = false } label: { Image(systemName: "chevron.down").font(.system(size: 18, weight: .bold)).frame(width: 44, height: 44).background(Color.glass, in: Circle()) }
                        Spacer()
                        Text(player.queue.count > 1 ? "Playing \(player.index + 1) of \(player.queue.count)" : "Now playing").font(.system(size: 14, weight: .semibold)).foregroundStyle(Color.dim)
                        Spacer()
                        Menu { SongMenu(song: s) } label: { Image(systemName: "ellipsis").font(.system(size: 18, weight: .bold)).frame(width: 44, height: 44).background(Color.glass, in: Circle()) }
                    }
                    .padding(.horizontal, 20).padding(.top, 8)
                    if hSize == .regular {
                        HStack(spacing: 40) { main(s).frame(maxWidth: 460); side.frame(maxWidth: .infinity) }.padding(30)
                    } else {
                        TabView(selection: $tab) {
                            main(s).tag("main")
                            side.tag("lyrics")
                        }
                        .tabViewStyle(.page(indexDisplayMode: .always))
                    }
                }
            }
        }
        .foregroundStyle(Color.ink)
        .gesture(DragGesture(minimumDistance: 40).onEnded { v in if v.translation.height > 120 && abs(v.translation.width) < 80 { player.showNowPlaying = false } })
        .task(id: player.current?.id) { await player.loadLyrics() }
    }

    func main(_ s: Song) -> some View {
        VStack(spacing: 0) {
            Spacer(minLength: 10)
            Cover(id: s.coverArt, size: 800, radius: 22).shadow(color: .black.opacity(0.6), radius: 40, y: 24).padding(.horizontal, 28)
                .scaleEffect(player.isPlaying ? 1 : 0.92).animation(.spring(response: 0.45, dampingFraction: 0.75), value: player.isPlaying)
            Spacer(minLength: 20)
            VStack(alignment: .leading, spacing: 4) {
                Text(s.title).font(.system(size: 26, weight: .heavy)).lineLimit(2)
                Text([s.artist, s.album].compactMap { $0 }.joined(separator: "  ·  ")).font(.system(size: 15, weight: .medium)).foregroundStyle(Color.dim).lineLimit(1)
            }
            .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 28)
            VStack(spacing: 4) {
                Slider(value: Binding(get: { scrub ?? player.time }, set: { scrub = $0 }), in: 0...max(player.duration, 1)) { editing in
                    if !editing, let v = scrub { player.seek(v); scrub = nil }
                }
                .tint(.white)
                HStack { Text(fmtTime(scrub ?? player.time)); Spacer(); Text(fmtTime(player.duration)) }
                    .font(.system(size: 12).monospacedDigit()).foregroundStyle(Color.dim)
            }
            .padding(.horizontal, 28).padding(.top, 14)
            HStack(spacing: 0) {
                ctl("shuffle", on: player.shuffled) { player.toggleShuffle() }
                Spacer(); ctl("backward.fill", size: 26) { player.previous() }
                Spacer()
                Button { player.toggle() } label: {
                    Image(systemName: player.isPlaying ? "pause.fill" : "play.fill").font(.system(size: 30, weight: .bold)).foregroundStyle(Color.bg)
                        .frame(width: 74, height: 74).background(Color.ink, in: Circle())
                }
                .buttonStyle(PressStyle())
                Spacer(); ctl("forward.fill", size: 26) { player.next() }
                Spacer(); ctl(player.repeatMode == .one ? "repeat.1" : "repeat", on: player.repeatMode != .off) { player.cycleRepeat() }
            }
            .padding(.horizontal, 28).padding(.top, 10)
            HStack(spacing: 12) {
                StarButton(key: "id", id: s.id, on: s.starred != nil).id(s.id)
                PillButton(title: "Instant mix", icon: "waveform") { Task { await player.instantMix(from: s) } }
            }
            .padding(.top, 14)
            Spacer(minLength: 40)
        }
    }

    func ctl(_ icon: String, size: CGFloat = 20, on: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) { Image(systemName: icon).font(.system(size: size, weight: .semibold)).foregroundStyle(on ? accent.color : Color.ink).frame(width: 48, height: 48) }
    }

    @State private var sideTab = "lyrics"
    var side: some View {
        VStack(alignment: .leading, spacing: 14) {
            Picker("", selection: $sideTab) { Text("Lyrics").tag("lyrics"); Text("Up next").tag("queue") }.pickerStyle(.segmented).padding(.horizontal, 24)
            if sideTab == "lyrics" { LyricsView() } else { QueueView() }
        }
        .padding(.top, 14).padding(.bottom, 40)
    }
}

struct LyricsView: View {
    @EnvironmentObject var player: Player
    var body: some View {
        Group {
            if player.lyricsLoading && player.lyrics.isEmpty { Loading() }
            else if player.lyrics.isEmpty {
                VStack(spacing: 8) {
                    Text("No lyrics for this song.").font(.headline)
                    Text("Add .lrc files next to your music, or embed lyrics in the tags, and Navidrome serves them.").font(.footnote).foregroundStyle(Color.dim).multilineTextAlignment(.center)
                }
                .padding(30).frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                let cur = player.currentLyricIndex
                ScrollViewReader { proxy in
                    ScrollView(showsIndicators: false) {
                        VStack(alignment: .leading, spacing: 18) {
                            Color.clear.frame(height: 120)
                            ForEach(Array(player.lyrics.enumerated()), id: \.offset) { i, l in
                                Text(l.value.isEmpty ? "♪" : l.value)
                                    .font(.system(size: player.lyricsSynced ? 28 : 21, weight: .heavy))
                                    .foregroundStyle(!player.lyricsSynced ? Color.ink.opacity(0.85) : (i == cur ? Color.ink : Color.ink.opacity(0.28)))
                                    .scaleEffect(i == cur ? 1.03 : 1, anchor: .leading)
                                    .animation(.easeOut(duration: 0.3), value: cur)
                                    .id(i)
                                    .onTapGesture { if let st = l.start, player.lyricsSynced { player.seek(Double(st) / 1000) } }
                            }
                            Color.clear.frame(height: 240)
                        }
                        .padding(.horizontal, 26)
                    }
                    .mask(LinearGradient(stops: [.init(color: .clear, location: 0), .init(color: .black, location: 0.12), .init(color: .black, location: 0.82), .init(color: .clear, location: 1)], startPoint: .top, endPoint: .bottom))
                    .onChange(of: cur) { _, v in if let v { withAnimation(.easeInOut(duration: 0.5)) { proxy.scrollTo(v, anchor: UnitPoint(x: 0, y: 0.38)) } } }
                }
            }
        }
    }
}

struct QueueView: View {
    @EnvironmentObject var player: Player
    var body: some View {
        let up = Array(player.upNext.prefix(150))
        if up.isEmpty {
            Text("Nothing else queued. Instant mix keeps the music going.").foregroundStyle(Color.dim).multilineTextAlignment(.center).padding(30).frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            ScrollView {
                Button { Sheets.shared.add(player.queue, title: "the queue") } label: {
                    Label("Save queue as playlist", systemImage: "music.note.list").font(.system(size: 15, weight: .bold))
                        .padding(.horizontal, 18).frame(minHeight: 42).glass(21)
                }
                .padding(.bottom, 10)
                LazyVStack(spacing: 0) {
                    ForEach(Array(up.enumerated()), id: \.offset) { i, s in
                        TrackRow(song: s, number: "\(i + 1)", showArt: true) { player.jump(toUpNext: i) }
                    }
                }
                .glass(20).padding(.horizontal, 16)
            }
        }
    }
}
