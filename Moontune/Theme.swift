import SwiftUI
import UIKit

extension Color {
    static let bg = Color(red: 11 / 255, green: 13 / 255, blue: 18 / 255)
    static let ink = Color(red: 243 / 255, green: 244 / 255, blue: 248 / 255)
    static let dim = Color(red: 163 / 255, green: 168 / 255, blue: 184 / 255)
    static let glass = Color.white.opacity(0.07)
    static let line = Color.white.opacity(0.12)
}

func fmtTime(_ s: Double) -> String {
    guard s.isFinite else { return "0:00" }
    let t = max(0, Int(s)); let h = t / 3600, m = t % 3600 / 60, x = t % 60
    return h > 0 ? String(format: "%d:%02d:%02d", h, m, x) : String(format: "%d:%02d", m, x)
}
func fmtLong(_ s: Int?) -> String {
    let m = Int((Double(s ?? 0) / 60).rounded())
    return m >= 60 ? "\(m / 60) hr \(m % 60) min" : "\(m) min"
}

// MARK: - Image cache (uses the API session so the sign-in cookie goes along)

actor ImageCache {
    static let shared = ImageCache()
    private let cache = NSCache<NSURL, UIImage>()
    private var running: [URL: Task<UIImage?, Never>] = [:]
    init() { cache.countLimit = 400 }

    func image(for url: URL) async -> UIImage? {
        if let i = cache.object(forKey: url as NSURL) { return i }
        if let t = running[url] { return await t.value }
        let t = Task<UIImage?, Never> {
            let session = await API.shared.session
            guard let (d, _) = try? await session.data(from: url), let img = UIImage(data: d) else { return nil }
            return img.preparingForDisplay() ?? img
        }
        running[url] = t
        let img = await t.value
        running[url] = nil
        if let img { cache.setObject(img, forKey: url as NSURL) }
        return img
    }
}

struct RemoteImage: View {
    let url: URL?
    var contentMode: ContentMode = .fill
    @State private var img: UIImage?
    var body: some View {
        ZStack {
            if let img { Image(uiImage: img).resizable().aspectRatio(contentMode: contentMode).transition(.opacity) }
        }
        .task(id: url) {
            img = nil
            guard let url else { return }
            let i = await ImageCache.shared.image(for: url)
            withAnimation(.easeOut(duration: 0.3)) { img = i }
        }
    }
}

struct Cover: View {
    let id: String?
    var size: Int = 300
    var radius: CGFloat = 16
    var round = false
    var placeholder: String? = nil
    var body: some View {
        ZStack {
            LinearGradient(colors: [Color(white: 0.17), Color(white: 0.09)], startPoint: .topLeading, endPoint: .bottomTrailing)
            if let placeholder { Text(placeholder.prefix(1).uppercased()).font(.system(size: 40, weight: .heavy)).foregroundStyle(.white.opacity(0.35)) }
            RemoteImage(url: API.shared.coverURL(id, size: size))
        }
        .aspectRatio(1, contentMode: .fit)
        .clipShape(round ? AnyShape(Circle()) : AnyShape(RoundedRectangle(cornerRadius: radius, style: .continuous)))
    }
}

// MARK: - Accent colour from artwork

@MainActor
final class Accent: ObservableObject {
    static let shared = Accent()
    @Published var color = Color(red: 0.55, green: 0.48, blue: 1)
    @Published var second = Color(red: 0.25, green: 0.2, blue: 0.5)
    private var lastId: String?

    func from(_ coverId: String?) {
        guard let coverId, coverId != lastId, let u = API.shared.coverURL(coverId, size: 64) else { return }
        lastId = coverId
        Task {
            guard let img = await ImageCache.shared.image(for: u), let (a, b) = Self.colors(img) else { return }
            withAnimation(.easeInOut(duration: 1)) { color = a; second = b }
        }
    }

    nonisolated static func colors(_ img: UIImage) -> (Color, Color)? {
        let n = 24
        guard let cg = img.cgImage, let ctx = CGContext(data: nil, width: n, height: n, bitsPerComponent: 8, bytesPerRow: n * 4,
                                                       space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        ctx.draw(cg, in: CGRect(x: 0, y: 0, width: n, height: n))
        guard let data = ctx.data else { return nil }
        let p = data.bindMemory(to: UInt8.self, capacity: n * n * 4)
        var best: (Double, Double, Double) = (0.5, 0.5, 0.5), bestScore = -1.0
        var sum = (0.0, 0.0, 0.0)
        for i in 0..<(n * n) {
            let r = Double(p[i * 4]), g = Double(p[i * 4 + 1]), b = Double(p[i * 4 + 2])
            let mx = max(r, g, b), mn = min(r, g, b)
            let sat = mx > 0 ? (mx - mn) / mx : 0
            let score = sat * (mx / 255) * (mx > 60 ? 1 : 0.2)
            sum = (sum.0 + r, sum.1 + g, sum.2 + b)
            if score > bestScore { bestScore = score; best = (r, g, b) }
        }
        let cnt = Double(n * n)
        let avg = (sum.0 / cnt, sum.1 / cnt, sum.2 / cnt)
        var c = bestScore > 0.25 ? best : avg
        let mx = max(c.0, c.1, c.2)
        if mx < 150, mx > 0 { let k = 150 / mx; c = (min(255, c.0 * k), min(255, c.1 * k), min(255, c.2 * k)) }
        return (Color(red: c.0 / 255, green: c.1 / 255, blue: c.2 / 255), Color(red: avg.0 / 255, green: avg.1 / 255, blue: avg.2 / 255))
    }
}

struct GlowBackground: View {
    @EnvironmentObject var accent: Accent
    var body: some View {
        ZStack {
            Color.bg
            RadialGradient(colors: [accent.color.opacity(0.45), .clear], center: UnitPoint(x: 0.15, y: 0.0), startRadius: 0, endRadius: 520)
            RadialGradient(colors: [accent.second.opacity(0.4), .clear], center: UnitPoint(x: 0.95, y: 0.85), startRadius: 0, endRadius: 600)
        }
        .ignoresSafeArea()
    }
}

// MARK: - Buttons

struct PillButton: View {
    let title: String
    var icon: String? = nil
    var primary = false
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                if let icon { Image(systemName: icon).font(.system(size: 15, weight: .bold)) }
                if !title.isEmpty { Text(title).font(.system(size: 16, weight: .bold)) }
            }
            .padding(.horizontal, title.isEmpty ? 0 : 20)
            .frame(minWidth: 46, minHeight: 46)
            .foregroundStyle(primary ? Color.bg : Color.ink)
            .background(primary ? AnyShapeStyle(Color.ink) : AnyShapeStyle(.ultraThinMaterial), in: Capsule())
            .overlay(Capsule().stroke(primary ? Color.clear : Color.line, lineWidth: 1))
        }
        .buttonStyle(PressStyle())
    }
}

struct PressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.scaleEffect(configuration.isPressed ? 0.96 : 1).animation(.easeOut(duration: 0.15), value: configuration.isPressed)
    }
}

struct Glass: ViewModifier {
    var radius: CGFloat = 24
    func body(content: Content) -> some View {
        content
            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: radius, style: .continuous).stroke(Color.line, lineWidth: 1))
    }
}
extension View { func glass(_ r: CGFloat = 24) -> some View { modifier(Glass(radius: r)) } }

// MARK: - Toast

@MainActor
final class Toast: ObservableObject {
    static let shared = Toast()
    @Published var message: String?
    private var task: Task<Void, Never>?
    func show(_ m: String) {
        withAnimation { message = m }
        task?.cancel()
        task = Task { try? await Task.sleep(nanoseconds: 2_600_000_000); if !Task.isCancelled { withAnimation { message = nil } } }
    }
}
