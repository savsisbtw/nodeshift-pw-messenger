import WebKit
import NearbyConnections

final class NearbyLink: NSObject, WKScriptMessageHandler, AdvertiserDelegate, DiscovererDelegate, ConnectionManagerDelegate {
    weak var web: WKWebView?
    private var manager: ConnectionManager?
    private var advertiser: Advertiser?
    private var discoverer: Discoverer?
    private var proofs: [EndpointID:(Bool)->Void] = [:]
    private var peers = Set<EndpointID>()
    private var requested = Set<EndpointID>()
    private var name = ""
    private let limit = 6
    private let mediums: Set<Medium> = [.ble, .bluetooth, .wifiLAN]

    private func emit(_ kind: String, _ id: String = "", _ value: String = "") {
        guard let json = try? JSONSerialization.data(withJSONObject: [kind,id,value]),
              let args = String(data: json, encoding: .utf8) else { return }
        web?.evaluateJavaScript("window.onMesh?.(..." + args + ")")
    }
    private func stop() {
        let old = manager
        manager = nil
        old?.delegate = nil
        advertiser?.stopAdvertising()
        discoverer?.stopDiscovery()
        for reply in proofs.values { reply(false) }
        for id in peers.union(requested) { old?.disconnect(from:id) }
        peers.removeAll()
        requested.removeAll()
        proofs.removeAll()
        advertiser = nil
        discoverer = nil
    }
    private func valid(_ text: String) -> Bool {
        text.count == 19 && text.hasPrefix("ns5") && text.dropFirst(3).allSatisfy { $0.isHexDigit }
    }
    private func start(_ label: String) {
        guard valid(label) else { return }
        stop()
        name = label
        let core = ConnectionManager(serviceID:"pw.nodeshift.messenger", strategy:.cluster)
        manager = core
        core.delegate = self
        core.enableBLEV2()
        advertiser = Advertiser(connectionManager:core)
        discoverer = Discoverer(connectionManager:core)
        advertiser?.delegate = self
        discoverer?.delegate = self
        let completion: (Error?) -> Void = { [weak self,weak core] error in
            DispatchQueue.main.async {
                guard let self, let core, self.manager === core, error != nil else { return }
                self.stop()
                self.emit("error")
            }
        }
        advertiser?.startAdvertising(using:Data(name.utf8), mediums:mediums, completionHandler:completion)
        discoverer?.startDiscovery(mediums:mediums, completionHandler:completion)
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.isFileURL == true,
              let info = message.body as? [String:String], let cmd = info["cmd"],
              let id = info["id"], let value = info["value"] else { return }
        switch cmd {
        case "start": start(value)
        case "stop": stop()
        case "accept","reject":
            proofs.removeValue(forKey:id)?(cmd == "accept")
            if cmd == "reject" { requested.remove(id) }
        case "send":
            if peers.contains(id), value.count <= 11000, let data = Data(base64Encoded:value), data.count <= 8192 {
                _ = manager?.send(data,to:[id])
            }
        default: break
        }
    }
    func discoverer(_ source: Discoverer, didFind id: EndpointID, with context: Data) {
        guard source === discoverer, let remote = String(data:context,encoding:.utf8),
              valid(remote), name < remote, peers.count + requested.count < limit,
              !peers.contains(id), requested.insert(id).inserted else { return }
        source.requestConnection(to:id, using:Data(name.utf8), mediums:mediums) { [weak self] error in
            if error != nil { DispatchQueue.main.async { self?.requested.remove(id) } }
        }
    }
    func discoverer(_ source: Discoverer, didLose id: EndpointID) {
        if source === discoverer && proofs[id] == nil { requested.remove(id) }
    }
    func advertiser(_ source: Advertiser, didReceiveConnectionRequestFrom id: EndpointID,
                    with context: Data, connectionRequestHandler reply: @escaping (Bool)->Void) {
        reply(source === advertiser && peers.count + proofs.count < limit && valid(String(decoding:context,as:UTF8.self)))
    }
    func connectionManager(_ core: ConnectionManager, didReceive code: String, from id: EndpointID,
                           verificationHandler reply: @escaping (Bool)->Void) {
        guard core === manager, proofs[id] == nil else { reply(false); return }
        proofs[id] = reply
        emit("verify",id,code)
    }
    func connectionManager(_ core: ConnectionManager, didChangeTo state: ConnectionState, for id: EndpointID) {
        guard core === manager else { return }
        switch state {
        case .connected:
            requested.remove(id)
            peers.insert(id)
            emit("connected",id)
        case .disconnected,.rejected:
            requested.remove(id)
            peers.remove(id)
            proofs.removeValue(forKey:id)
            emit("lost",id)
        default: break
        }
    }
    func connectionManager(_ core: ConnectionManager, didReceive data: Data, withID payloadID: PayloadID, from id: EndpointID) {
        if core === manager && peers.contains(id) && data.count <= 8192 { emit("data",id,data.base64EncodedString()) }
    }
    func connectionManager(_ core: ConnectionManager, didReceive stream: InputStream, withID payloadID: PayloadID,
                           from id: EndpointID, cancellationToken token: CancellationToken) { token.cancel() }
    func connectionManager(_ core: ConnectionManager, didStartReceivingResourceWithID payloadID: PayloadID,
                           from id: EndpointID, at localURL: URL, withName name: String,
                           cancellationToken token: CancellationToken) { token.cancel() }
    func connectionManager(_ core: ConnectionManager, didReceiveTransferUpdate update: TransferUpdate,
                           from id: EndpointID, forPayload payloadID: PayloadID) {}
}
