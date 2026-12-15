import Foundation
import SystemConfiguration.CaptiveNetwork
import Tauri
import UIKit
import WebKit

class ScanArgs: Decodable {
  let refresh: Bool?
}

class NetwatchMobilePlugin: Plugin {
  @objc public func scanWifiNetworks(_ invoke: Invoke) throws {
    let iso = ISO8601DateFormatter().string(from: Date())
    var ssid: String?
    var bssid: String?

    if let interfaces = CNCopySupportedInterfaces() as? [String] {
      for iface in interfaces {
        if let info = CNCopyCurrentNetworkInfo(iface as CFString) as? [String: Any] {
          ssid = info[kCNNetworkInfoKeySSID as String] as? String
          bssid = info[kCNNetworkInfoKeyBSSID as String] as? String
          break
        }
      }
    }

    var networks: [[String: Any]] = []
    var connectedNetwork: Any = NSNull()
    if let s = ssid, !s.isEmpty {
      let net: [String: Any] = [
        "ssid": s,
        "isHiddenSsid": false,
        "bssid": bssid ?? NSNull(),
        "bssidList": bssid != nil ? [bssid!] : [],
        "signalPercent": NSNull(),
        "rssiDbm": NSNull(),
        "security": "Connected Wi-Fi",
        "cipher": NSNull(),
        "radioType": NSNull(),
        "band": "unknown",
        "frequencyMhz": NSNull(),
        "channel": NSNull(),
        "interfaceName": "en0",
        "isConnected": true
      ]
      networks.append(net)
      connectedNetwork = net
    }

    invoke.resolve([
      "status": "ok",
      "errorMessage": "iOS restricts third-party apps from scanning nearby Wi-Fi SSIDs; enter or verify your router gateway directly.",
      "scannedAt": iso,
      "source": "ios_captive_network",
      "interfaces": [],
      "networks": networks,
      "connectedNetwork": connectedNetwork
    ])
  }

  @objc public func detectLocalNetworkInterfaces(_ invoke: Invoke) throws {
    invoke.resolve(["interfaces": []])
  }

  @objc public func getDeviceTrafficCounters(_ invoke: Invoke) throws {
    invoke.resolve(["counters": NSNull()])
  }

  @objc public func checkWifiPermissions(_ invoke: Invoke) throws {
    invoke.resolve([
      "granted": true,
      "fineLocationGranted": true,
      "nearbyWifiGranted": true,
      "locationEnabled": true,
      "wifiEnabled": true,
      "message": NSNull()
    ])
  }

  @objc public func requestWifiPermissions(_ invoke: Invoke) throws {
    try checkWifiPermissions(invoke)
  }

  @objc public func openWifiSettings(_ invoke: Invoke) throws {
    if let url = URL(string: UIApplication.openSettingsURLString) {
      DispatchQueue.main.async {
        UIApplication.shared.open(url)
      }
      invoke.resolve(["opened": true])
    } else {
      invoke.resolve(["opened": false])
    }
  }

  @objc public func shareOrSaveExport(_ invoke: Invoke) throws {
    invoke.reject("Use native share sheet on iOS")
  }
}

@_cdecl("init_plugin_netwatch_mobile")
func initPlugin() -> Plugin {
  return NetwatchMobilePlugin()
}
