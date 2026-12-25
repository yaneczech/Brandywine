// Screenshots of pages with the system's WebKit, so that no browser has to be
// downloaded. Used by seed.mjs: shoot <shots.json>
import AppKit
import WebKit

struct Cookie: Decodable { let name, value: String }
struct Shot: Decodable { let name, path, script: String; let width, height: Double; let admin: Bool }
struct Job: Decodable { let base, out: String; let cookies: [Cookie]; let shots: [Shot] }

@MainActor final class Shooter: NSObject, WKNavigationDelegate {
	private var loaded: CheckedContinuation<Void, Error>?
	func webView(_ view: WKWebView, didFinish _: WKNavigation!) { loaded?.resume(); loaded = nil }
	func webView(_ view: WKWebView, didFail _: WKNavigation!, withError error: Error) { loaded?.resume(throwing: error); loaded = nil }
	func webView(_ view: WKWebView, didFailProvisionalNavigation _: WKNavigation!, withError error: Error) { loaded?.resume(throwing: error); loaded = nil }

	func take(_ shot: Shot, _ job: Job) async throws {
		let base = URL(string: job.base)!
		let config = WKWebViewConfiguration()
		config.websiteDataStore = .nonPersistent()
		if shot.admin {
			for c in job.cookies {
				await config.websiteDataStore.httpCookieStore.setCookie(HTTPCookie(properties: [.name: c.name, .value: c.value, .domain: base.host!, .path: "/"])!)
			}
		}
		// Twice the size at twice the zoom: sharp on every display, same layout
		let frame = NSRect(x: 0, y: 0, width: shot.width * 2, height: shot.height * 2)
		let view = WKWebView(frame: frame, configuration: config)
		view.appearance = NSAppearance(named: .aqua)
		view.pageZoom = 2
		view.navigationDelegate = self
		let window = NSWindow(contentRect: frame, styleMask: .borderless, backing: .buffered, defer: false)
		window.contentView = view
		try await withCheckedThrowingContinuation { (c: CheckedContinuation<Void, Error>) in
			loaded = c
			view.load(URLRequest(url: URL(string: shot.path, relativeTo: base)!))
		}
		try await Task.sleep(for: .seconds(1.5))
		if !shot.script.isEmpty {
			_ = try await view.callAsyncJavaScript(shot.script, contentWorld: .page)
			try await Task.sleep(for: .seconds(1))
		}
		_ = try await view.callAsyncJavaScript("await document.fonts.ready; await Promise.all([...document.images].filter(i => i.getBoundingClientRect().top < innerHeight).map(i => i.decode().catch(() => {}))); document.activeElement?.blur()", contentWorld: .page)
		try await Task.sleep(for: .seconds(0.5))
		let image = try await view.takeSnapshot(configuration: nil)
		let png = NSBitmapImageRep(data: image.tiffRepresentation!)!.representation(using: .png, properties: [:])!
		try png.write(to: URL(fileURLWithPath: "\(job.out)/\(shot.name).png"))
		print("\(shot.name): \(view.url?.path ?? "?")")
	}
}

let job = try JSONDecoder().decode(Job.self, from: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])))
NSApplication.shared.setActivationPolicy(.prohibited)
Task { @MainActor in
	let shooter = Shooter()
	do { for shot in job.shots { try await shooter.take(shot, job) }; exit(0) }
	catch { FileHandle.standardError.write(Data("\(error)\n".utf8)); exit(1) }
}
NSApplication.shared.run()
