import AuthenticationServices
import Capacitor
import CryptoKit
import Foundation
import Security

// Signing in to a private copy of Writer (docs/private-copy.md). The page in the web view isn't on
// that address, so it has no sign-in cookie to use. This is Cloudflare Access's OAuth for apps
// instead: the sign-in page opens in iOS's own sheet, where passkeys work as they do in Safari, and
// the app gets a token that lasts minutes and another that gets the next one. The tokens stay on this
// side: the web view only hears who is signed in.

/// Who is signed in and where, kept in the Keychain.
private struct Account: Codable {
    var address: String
    var email: String
    var client: String
    var refresh: String
    var tokenURL: URL
    var revokeURL: URL?
}

private struct AccountProblem: LocalizedError {
    let errorDescription: String?
    /// The sign-in is over: only signing in again helps.
    var over = false
    init(_ text: String, over: Bool = false) {
        errorDescription = text
        self.over = over
    }
}

private enum Keychain {
    private static var item: [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: "private-copy", kSecAttrAccount: "account"]
    }

    static func load() -> Account? {
        var query = item
        query[kSecReturnData] = true
        var found: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &found) == errSecSuccess, let data = found as? Data else { return nil }
        return try? JSONDecoder().decode(Account.self, from: data)
    }

    static func save(_ account: Account) throws {
        let data = try JSONEncoder().encode(account)
        // Readable with the phone locked, once it was unlocked after a restart; never in a backup or on another device.
        let values: [CFString: Any] = [kSecValueData: data, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        var status = SecItemUpdate(item as CFDictionary, values as CFDictionary)
        if status == errSecItemNotFound { status = SecItemAdd(item.merging(values) { $1 } as CFDictionary, nil) }
        guard status == errSecSuccess else { throw AccountProblem("The sign-in couldn’t be kept on this iPhone (\(status)).") }
    }

    static func clear() { SecItemDelete(item as CFDictionary) }
}

/// Never follows a redirect: Access answers a stranger with one, and a token must not travel along.
private final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest) async -> URLRequest? { nil }
}

/// The signed-in account and its tokens. An actor, so two requests never use the same refresh token.
private actor AccountTokens {
    static let shared = AccountTokens()
    private let web: URLSession = {
        let settings = URLSessionConfiguration.ephemeral
        settings.timeoutIntervalForRequest = 20
        return URLSession(configuration: settings, delegate: NoRedirects(), delegateQueue: nil)
    }()
    private var token: (value: String, until: Date)?
    private var renewing: Task<String, Error>?

    struct Doors {
        var resource: String
        var authorize: URL
        var token: URL
        var register: URL
        var revoke: URL?
    }

    private struct Tokens: Decodable {
        var access_token: String
        var refresh_token: String?
        var expires_in: Double?
    }

    var account: Account? { Keychain.load() }

    /// `https://` and a host, from what was typed. Plain http only to this Mac, while building the app.
    static func address(from typed: String) throws -> URL {
        let text = typed.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let parts = URLComponents(string: text.contains("://") ? text : "https://\(text)"), let host = parts.host, !host.isEmpty, parts.user == nil else { throw AccountProblem("Type the address of your private copy, such as notes.example.com.") }
        var clean = URLComponents()
        clean.scheme = parts.scheme
        clean.host = host
        clean.port = parts.port
        guard let url = clean.url, isSafe(url) else { throw AccountProblem("The address has to start with https://.") }
        return url
    }

    private static func isSafe(_ url: URL) -> Bool {
        #if DEBUG
        if url.scheme == "http", url.host == "localhost" { return true }
        #endif
        return url.scheme == "https"
    }

    private func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let (data, answer) = try await web.data(for: request)
        guard let answer = answer as? HTTPURLResponse else { throw AccountProblem("That address didn’t answer as a website does.") }
        return (data, answer)
    }

    private func object(at url: URL) async -> [String: Any]? {
        guard Self.isSafe(url), let (data, answer) = try? await send(URLRequest(url: url)), answer.statusCode == 200 else { return nil }
        return try? JSONSerialization.jsonObject(with: data) as? [String: Any]
    }

    /// Asks the copy itself where to sign in, as a stranger.
    func doors(of address: URL) async throws -> Doors {
        var knock = URLRequest(url: address.appendingPathComponent("api/me"))
        knock.setValue("application/json", forHTTPHeaderField: "Accept")
        let (_, answer) = try await send(knock)
        switch answer.statusCode {
        case 401: break
        case 300..<400: throw AccountProblem("Turn on Managed OAuth for this address in Cloudflare Access, then try again.")
        case 200: throw AccountProblem("This address isn’t behind Cloudflare Access, so there is nothing to sign in to.")
        default: throw AccountProblem("There’s no private copy of Writer at this address (it answered \(answer.statusCode)).")
        }
        // The whole address. Access's own answer names only the path that was asked for.
        let resource = address.absoluteString
        var places = [address]
        let asked = answer.value(forHTTPHeaderField: "WWW-Authenticate") ?? ""
        if let found = asked.range(of: #"resource_metadata="[^"]+""#, options: .regularExpression),
           let about = URL(string: String(asked[found].dropFirst(19).dropLast())), about.host == address.host,
           let said = await object(at: about) {
            places = ((said["authorization_servers"] as? [String]) ?? []).compactMap(URL.init(string:)) + places
        }
        for place in places {
            guard let said = await object(at: place.appendingPathComponent(".well-known/oauth-authorization-server")) else { continue }
            let url = { (name: String) in (said[name] as? String).flatMap(URL.init(string:)).flatMap { Self.isSafe($0) ? $0 : nil } }
            if let authorize = url("authorization_endpoint"), let token = url("token_endpoint"), let register = url("registration_endpoint") {
                return Doors(resource: resource, authorize: authorize, token: token, register: register, revoke: url("revocation_endpoint"))
            }
        }
        throw AccountProblem("Cloudflare Access didn’t say where to sign in. Is Managed OAuth turned on for this address?")
    }

    /// Tells Access about this app, which gives it an id. There is no secret: PKCE takes its place.
    func register(at doors: Doors, callback: String) async throws -> String {
        var ask = URLRequest(url: doors.register)
        ask.httpMethod = "POST"
        ask.setValue("application/json", forHTTPHeaderField: "Content-Type")
        ask.httpBody = try JSONSerialization.data(withJSONObject: ["client_name": "Parasol Writer", "client_uri": "https://github.com/TomFrankly/parasol-writer", "redirect_uris": [callback], "token_endpoint_auth_method": "none", "grant_types": ["authorization_code", "refresh_token"], "response_types": ["code"], "resource": doors.resource] as [String: Any])
        let (data, answer) = try await send(ask)
        guard (200..<300).contains(answer.statusCode), let said = try? JSONSerialization.jsonObject(with: data) as? [String: Any], let id = said["client_id"] as? String else {
            throw AccountProblem("Cloudflare Access didn’t accept the app. In the application’s Managed OAuth settings, allow this redirect URI: \(callback)")
        }
        return id
    }

    private func tokens(from url: URL, _ form: [String: String]) async throws -> Tokens {
        var ask = URLRequest(url: url)
        ask.httpMethod = "POST"
        ask.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        ask.httpBody = Self.form(form)
        let (data, answer) = try await send(ask)
        // 400 and 401 are its "no": anything else is a bad moment, and the sign-in still stands.
        if answer.statusCode == 400 || answer.statusCode == 401 { throw AccountProblem("Your sign-in has ended. Sign in again.", over: true) }
        guard answer.statusCode == 200 else { throw AccountProblem("Cloudflare Access didn’t answer (\(answer.statusCode)). Try again in a moment.") }
        return try JSONDecoder().decode(Tokens.self, from: data)
    }

    private static func form(_ values: [String: String]) -> Data {
        let plain = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
        return Data(values.map { "\($0)=\($1.addingPercentEncoding(withAllowedCharacters: plain) ?? "")" }.joined(separator: "&").utf8)
    }

    private func keep(_ tokens: Tokens) {
        token = (tokens.access_token, Date().addingTimeInterval((tokens.expires_in ?? 300)))
    }

    func finish(address: URL, doors: Doors, client: String, code: String, verifier: String, callback: String) async throws -> Account {
        let got = try await tokens(from: doors.token, ["grant_type": "authorization_code", "code": code, "client_id": client, "redirect_uri": callback, "code_verifier": verifier, "resource": doors.resource])
        guard let refresh = got.refresh_token else { throw AccountProblem("Cloudflare Access gave no way to stay signed in. Check the grant session in the application’s Managed OAuth settings.") }
        var ask = URLRequest(url: address.appendingPathComponent("api/me"))
        ask.setValue("Bearer \(got.access_token)", forHTTPHeaderField: "Authorization")
        let (data, answer) = try await send(ask)
        guard answer.statusCode == 200, let said = try? JSONSerialization.jsonObject(with: data) as? [String: Any], let email = said["email"] as? String else {
            throw AccountProblem("You’re signed in to Cloudflare Access, but the private copy didn’t accept it (\(answer.statusCode)). Check its ACCESS_TEAM and ACCESS_AUD.")
        }
        let account = Account(address: address.absoluteString, email: email, client: client, refresh: refresh, tokenURL: doors.token, revokeURL: doors.revoke)
        try Keychain.save(account)
        keep(got)
        return account
    }

    /// A token good for at least the next few seconds; one renewal however many ask.
    func bearer() async throws -> String {
        if let token, token.until.timeIntervalSinceNow > 5 { return token.value }
        if let renewing { return try await renewing.value }
        let task = Task { try await renew() }
        renewing = task
        defer { renewing = nil }
        return try await task.value
    }

    private func renew() async throws -> String {
        guard var account = Keychain.load() else { throw AccountProblem("You’re not signed in.", over: true) }
        let got = try await tokens(from: account.tokenURL, ["grant_type": "refresh_token", "refresh_token": account.refresh, "client_id": account.client])
        // Signed out meanwhile: don't bring the account back.
        guard Keychain.load() != nil else { throw AccountProblem("You’re not signed in.", over: true) }
        if let next = got.refresh_token, next != account.refresh {
            account.refresh = next
            try Keychain.save(account)
        }
        keep(got)
        return got.access_token
    }

    func signOut() async {
        let account = Keychain.load()
        Keychain.clear()
        token = nil
        guard let account, let url = account.revokeURL else { return }
        var ask = URLRequest(url: url)
        ask.httpMethod = "POST"
        ask.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        ask.httpBody = Self.form(["token": account.refresh, "client_id": account.client])
        _ = try? await send(ask)
    }

    /// A request to the private copy's `/api/<path>`, with the token. The address is always the signed-in one: the page can't send the token anywhere else.
    func request(_ path: String, method: String = "GET", body: Data? = nil, type: String? = nil) async throws -> (Data, HTTPURLResponse) {
        var ask = URLRequest(url: try door(path))
        ask.httpMethod = method
        ask.httpBody = body
        if let type { ask.setValue(type, forHTTPHeaderField: "Content-Type") }
        // A recording can take a while on a slow connection.
        if method == "PUT" || path.contains("/media/") { ask.timeoutInterval = 300 }
        ask.setValue("Bearer \(try await bearer())", forHTTPHeaderField: "Authorization")
        return try await send(ask)
    }

    /// A live connection to `/api/<path>`, not started yet.
    func socket(_ path: String) async throws -> URLSessionWebSocketTask {
        var parts = URLComponents(url: try door(path), resolvingAgainstBaseURL: false)!
        parts.scheme = parts.scheme == "http" ? "ws" : "wss"
        var open = URLRequest(url: parts.url!)
        open.setValue("Bearer \(try await bearer())", forHTTPHeaderField: "Authorization")
        // Quiet between the page's pings (engine.ts) isn't a dead line.
        open.timeoutInterval = 300
        return web.webSocketTask(with: open)
    }

    private func door(_ path: String) throws -> URL {
        guard let account = Keychain.load() else { throw AccountProblem("You’re not signed in.", over: true) }
        guard !path.contains(".."), let address = URL(string: account.address), let url = URL(string: "/api/\(path)", relativeTo: address)?.absoluteURL, url.host == address.host, url.port == address.port else { throw AccountProblem("The address can’t be read.") }
        return url
    }

    /// Whether requests and a WebSocket both get through with the token.
    func check() async throws -> String {
        guard let account = Keychain.load(), let address = URL(string: account.address) else { throw AccountProblem("You’re not signed in.", over: true) }
        let token = try await bearer()
        var ask = URLRequest(url: address.appendingPathComponent("api/me"))
        ask.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        let (_, answer) = try await send(ask)
        guard answer.statusCode == 200 else { throw AccountProblem("The private copy answered \(answer.statusCode).") }

        guard var parts = URLComponents(url: address.appendingPathComponent("api/socket"), resolvingAgainstBaseURL: false) else { throw AccountProblem("The address can’t be read.") }
        parts.scheme = parts.scheme == "http" ? "ws" : "wss"
        var open = URLRequest(url: parts.url!)
        open.timeoutInterval = 10
        open.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        let socket = web.webSocketTask(with: open)
        socket.resume()
        // A socket that never answers would wait for good.
        let giveUp = Task { try await Task.sleep(nanoseconds: 10_000_000_000); socket.cancel() }
        defer { giveUp.cancel(); socket.cancel(with: .normalClosure, reason: nil) }
        let hello = UUID().uuidString
        do {
            try await socket.send(.string(hello))
            guard case .string(hello) = try await socket.receive() else { throw AccountProblem("The live connection answered with something else.") }
        } catch let problem as AccountProblem {
            throw problem
        } catch {
            let status = (socket.response as? HTTPURLResponse).map { " (\($0.statusCode))" } ?? ""
            throw AccountProblem("Requests get through, but a live connection doesn’t\(status).")
        }
        return account.email
    }
}

@objc(AccountPlugin)
final class AccountPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    let identifier = "AccountPlugin"
    let jsName = "Account"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "signOut", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "check", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openLive", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sendLive", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "closeLive", returnType: CAPPluginReturnPromise),
    ]
    /// Sync's live connection (lib/sync/engine.ts), and the number the page knows it by. Only one is ever open.
    @MainActor private var live: (id: Int, socket: URLSessionWebSocketTask)?
    private var page: ASWebAuthenticationSession?

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    private func reject(_ call: CAPPluginCall, _ error: Error) {
        call.reject(error.localizedDescription, (error as? AccountProblem)?.over == true ? "over" : nil)
    }

    /// `{ address, email }`, or nothing when nobody is signed in.
    @objc func status(_ call: CAPPluginCall) {
        Task {
            let account = await AccountTokens.shared.account
            call.resolve(account.map { ["address": $0.address, "email": $0.email] } ?? [:])
        }
    }

    /// `{ address }`: opens Access's page over the app. Answers as `status` does; nothing when the page was put away.
    @objc func signIn(_ call: CAPPluginCall) {
        let typed = call.getString("address") ?? ""
        // A private-use scheme is the app's own id (RFC 8252). Access has to have it on its list, exactly like this.
        let scheme = Bundle.main.bundleIdentifier ?? "parasolwriter"
        let callback = "\(scheme):/oauth/callback"
        Task {
            do {
                let tokens = AccountTokens.shared
                let address = try AccountTokens.address(from: typed)
                let doors = try await tokens.doors(of: address)
                let client = try await tokens.register(at: doors, callback: callback)
                let (verifier, challenge) = Self.proof()
                let state = Self.random()
                var ask = URLComponents(url: doors.authorize, resolvingAgainstBaseURL: false)!
                ask.queryItems = (ask.queryItems ?? []) + [
                    URLQueryItem(name: "client_id", value: client), URLQueryItem(name: "redirect_uri", value: callback), URLQueryItem(name: "response_type", value: "code"),
                    URLQueryItem(name: "code_challenge", value: challenge), URLQueryItem(name: "code_challenge_method", value: "S256"),
                    URLQueryItem(name: "resource", value: doors.resource), URLQueryItem(name: "state", value: state),
                ]
                guard let back = try await open(ask.url!, scheme: scheme) else { return call.resolve([:]) }
                let said = URLComponents(url: back, resolvingAgainstBaseURL: false)?.queryItems ?? []
                let value = { (name: String) in said.first { $0.name == name }?.value }
                guard value("state") == state else { throw AccountProblem("The answer wasn’t for this sign-in. Try again.") }
                guard let code = value("code") else { throw AccountProblem(value("error_description") ?? value("error") ?? "Cloudflare Access didn’t sign you in.") }
                let account = try await tokens.finish(address: address, doors: doors, client: client, code: code, verifier: verifier, callback: callback)
                call.resolve(["address": account.address, "email": account.email])
            } catch {
                self.reject(call, error)
            }
        }
    }

    @objc func signOut(_ call: CAPPluginCall) {
        Task {
            await AccountTokens.shared.signOut()
            call.resolve()
        }
    }

    /// A request and a WebSocket to the private copy; rejects with what went wrong.
    @objc func check(_ call: CAPPluginCall) {
        Task {
            do { call.resolve(["email": try await AccountTokens.shared.check()]) } catch { self.reject(call, error) }
        }
    }

    /// `{ method, path, body | data, file }`: a request to the private copy, for sync. Answers `{ status, text | data }`; `data` is base64.
    @objc func request(_ call: CAPPluginCall) {
        let path = call.getString("path") ?? ""
        let method = call.getString("method") ?? "GET"
        let file = call.getBool("file") ?? false
        let data = call.getString("data").flatMap { Data(base64Encoded: $0) }
        let body = data ?? call.getString("body").map { Data($0.utf8) }
        let type = body == nil ? nil : data == nil ? "application/json" : "application/octet-stream"
        Task {
            // Leaving the app right after typing: what's on its way still gets there.
            let grace = await UIApplication.shared.beginBackgroundTask(withName: "Sync")
            defer { Task { @MainActor in UIApplication.shared.endBackgroundTask(grace) } }
            do {
                let (got, answer) = try await AccountTokens.shared.request(path, method: method, body: body, type: type)
                let whole = file && answer.statusCode == 200
                call.resolve(["status": answer.statusCode, whole ? "data" : "text": whole ? got.base64EncodedString() : String(decoding: got, as: UTF8.self)])
            } catch {
                self.reject(call, error)
            }
        }
    }

    /// `{ path, id }`: opens the live connection in place of the last. What it says comes as `live` events: `{ id, text }`, and `{ id, closed }` once.
    @objc func openLive(_ call: CAPPluginCall) {
        let path = call.getString("path") ?? ""
        let id = call.getInt("id") ?? 0
        Task { @MainActor in
            do {
                let socket = try await AccountTokens.shared.socket(path)
                live?.socket.cancel(with: .normalClosure, reason: nil)
                live = (id, socket)
                socket.resume()
                call.resolve()
                listen(to: socket, as: id)
            } catch {
                self.reject(call, error)
            }
        }
    }

    @MainActor private func listen(to socket: URLSessionWebSocketTask, as id: Int) {
        Task { @MainActor [weak self] in
            do {
                while true {
                    if case .string(let text) = try await socket.receive() { self?.notifyListeners("live", data: ["id": id, "text": text]) }
                }
            } catch {
                self?.notifyListeners("live", data: ["id": id, "closed": socket.closeCode == .invalid ? 1006 : socket.closeCode.rawValue])
                if self?.live?.id == id { self?.live = nil }
            }
        }
    }

    @objc func sendLive(_ call: CAPPluginCall) {
        let text = call.getString("text") ?? ""
        let id = call.getInt("id") ?? 0
        Task { @MainActor in
            if let live, live.id == id { try? await live.socket.send(.string(text)) }
            call.resolve()
        }
    }

    @objc func closeLive(_ call: CAPPluginCall) {
        let id = call.getInt("id") ?? 0
        Task { @MainActor in
            if let live, live.id == id {
                live.socket.cancel(with: .normalClosure, reason: nil)
                self.live = nil
            }
            call.resolve()
        }
    }

    @MainActor private func open(_ url: URL, scheme: String) async throws -> URL? {
        try await withCheckedThrowingContinuation { done in
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme) { [weak self] back, error in
                self?.page = nil
                if let back { return done.resume(returning: back) }
                if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin { return done.resume(returning: nil) }
                done.resume(throwing: error ?? AccountProblem("The sign-in page couldn’t open."))
            }
            session.presentationContextProvider = self
            page = session
            // Not started: it has no window, and never calls back.
            if !session.start() {
                page = nil
                done.resume(throwing: AccountProblem("The sign-in page couldn’t open."))
            }
        }
    }

    private static func base64url(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    private static func random() -> String {
        base64url(SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) })
    }

    /// PKCE: what the token request must show, and its hash for the page. Access misreads a hash that starts with - or _.
    private static func proof() -> (verifier: String, challenge: String) {
        while true {
            let verifier = random()
            let challenge = base64url(Data(SHA256.hash(data: Data(verifier.utf8))))
            if let first = challenge.first, first != "-", first != "_" { return (verifier, challenge) }
        }
    }
}
