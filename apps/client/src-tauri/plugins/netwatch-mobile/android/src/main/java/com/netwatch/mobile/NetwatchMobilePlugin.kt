package com.netwatch.mobile

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.LocationManager
import android.net.ConnectivityManager
import android.net.LinkProperties
import android.net.NetworkCapabilities
import android.net.TrafficStats
import android.net.wifi.ScanResult
import android.net.wifi.WifiInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.provider.Settings
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import app.tauri.PermissionState
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import org.json.JSONObject
import java.io.File
import java.net.Inet4Address
import java.net.NetworkInterface
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

@InvokeArg
class ScanArgs {
    var refresh: Boolean = true
}

@InvokeArg
class ShareExportArgs {
    lateinit var filename: String
    lateinit var mimeType: String
    lateinit var contents: String
}

@TauriPlugin(
    permissions = [
        Permission(
            strings = [
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            ],
            alias = "location"
        ),
        Permission(
            strings = [Manifest.permission.NEARBY_WIFI_DEVICES],
            alias = "nearbyWifi"
        )
    ]
)
class NetwatchMobilePlugin(private val activity: Activity) : Plugin(activity) {

    private fun utcNowIso(): String {
        val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US)
        fmt.timeZone = TimeZone.getTimeZone("UTC")
        return fmt.format(Date())
    }

    private fun isLocationEnabled(): Boolean {
        val lm = activity.applicationContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
            ?: return true
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            lm.isLocationEnabled
        } else {
            @Suppress("DEPRECATION")
            Settings.Secure.getInt(
                activity.contentResolver,
                Settings.Secure.LOCATION_MODE,
                Settings.Secure.LOCATION_MODE_OFF
            ) != Settings.Secure.LOCATION_MODE_OFF
        }
    }

    private fun hasFineLocation(): Boolean {
        return ContextCompat.checkSelfPermission(
            activity,
            Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
    }

    private fun hasNearbyWifi(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                activity,
                Manifest.permission.NEARBY_WIFI_DEVICES
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    private fun buildPermissionPayload(wifiManager: WifiManager?): JSObject {
        val fine = hasFineLocation()
        val nearby = hasNearbyWifi()
        val locEnabled = isLocationEnabled()
        val wifiEnabled = wifiManager?.isWifiEnabled ?: false
        val granted = fine && nearby

        val msg = when {
            !wifiEnabled -> "Wi-Fi radio is turned off on this device."
            !fine || !nearby -> "Location and Nearby Wi-Fi permissions are required by Android to read Wi-Fi SSIDs and scan nearby networks."
            !locEnabled -> "Android Location Services must be enabled for Wi-Fi scanning."
            else -> null
        }

        return JSObject().apply {
            put("granted", granted)
            put("fineLocationGranted", fine)
            put("nearbyWifiGranted", nearby)
            put("locationEnabled", locEnabled)
            put("wifiEnabled", wifiEnabled)
            put("message", msg ?: JSONObject.NULL)
        }
    }

    @Command
    fun checkWifiPermissions(invoke: Invoke) {
        val wifiManager = activity.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
        invoke.resolve(buildPermissionPayload(wifiManager))
    }

    @Command
    fun requestWifiPermissions(invoke: Invoke) {
        if (!hasFineLocation() && getPermissionState("location") != PermissionState.GRANTED) {
            requestPermissionForAlias("location", invoke, "onLocationPermissionResult")
            return
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            !hasNearbyWifi() &&
            getPermissionState("nearbyWifi") != PermissionState.GRANTED
        ) {
            requestPermissionForAlias("nearbyWifi", invoke, "onNearbyWifiPermissionResult")
            return
        }
        val wifiManager = activity.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
        invoke.resolve(buildPermissionPayload(wifiManager))
    }

    @PermissionCallback
    private fun onLocationPermissionResult(invoke: Invoke) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            !hasNearbyWifi() &&
            getPermissionState("nearbyWifi") != PermissionState.GRANTED
        ) {
            requestPermissionForAlias("nearbyWifi", invoke, "onNearbyWifiPermissionResult")
            return
        }
        val wifiManager = activity.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
        invoke.resolve(buildPermissionPayload(wifiManager))
    }

    @PermissionCallback
    private fun onNearbyWifiPermissionResult(invoke: Invoke) {
        val wifiManager = activity.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
        invoke.resolve(buildPermissionPayload(wifiManager))
    }

    @Command
    fun openWifiSettings(invoke: Invoke) {
        val opened = try {
            val intent = Intent(Settings.ACTION_WIFI_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            activity.startActivity(intent)
            true
        } catch (_: Exception) {
            false
        }
        invoke.resolve(JSObject().apply { put("opened", opened) })
    }

    private fun freqToBand(freqMhz: Int): String {
        return when (freqMhz) {
            in 2400..2500 -> "2.4 GHz"
            in 5000..5900 -> "5 GHz"
            in 5925..7125 -> "6 GHz"
            else -> "unknown"
        }
    }

    private fun freqToChannel(freqMhz: Int): Int? {
        return when {
            freqMhz == 2484 -> 14
            freqMhz in 2412..2472 -> (freqMhz - 2407) / 5
            freqMhz in 5160..5885 -> (freqMhz - 5000) / 5
            freqMhz in 5955..7115 -> (freqMhz - 5950) / 5
            else -> null
        }
    }

    private fun rssiToPercent(rssi: Int): Int {
        return when {
            rssi <= -100 -> 0
            rssi >= -50 -> 100
            else -> ((rssi + 100) * 2).coerceIn(0, 100)
        }
    }

    private fun parseCapabilitiesSecurity(capabilities: String?): Pair<String, String?> {
        val cap = (capabilities ?: "").uppercase(Locale.US)
        val security = when {
            cap.contains("SAE") || cap.contains("WPA3") -> "WPA3-Personal"
            cap.contains("WPA2") && cap.contains("EAP") -> "WPA2-Enterprise"
            cap.contains("WPA2") || cap.contains("RSN") -> "WPA2-Personal"
            cap.contains("WPA") && cap.contains("EAP") -> "WPA-Enterprise"
            cap.contains("WPA") -> "WPA-Personal"
            cap.contains("WEP") -> "WEP"
            cap.contains("OWE") -> "OWE (Enhanced Open)"
            else -> "Open"
        }
        val cipher = when {
            cap.contains("GCMP-256") -> "GCMP-256"
            cap.contains("GCMP") -> "GCMP-128"
            cap.contains("CCMP-256") -> "CCMP-256"
            cap.contains("CCMP") -> "CCMP (AES)"
            cap.contains("TKIP") -> "TKIP"
            cap.contains("WEP") -> "WEP"
            else -> null
        }
        return security to cipher
    }

    private fun mapWifiStandard(result: ScanResult): String? {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            return when (result.wifiStandard) {
                ScanResult.WIFI_STANDARD_11BE -> "802.11be (Wi-Fi 7)"
                ScanResult.WIFI_STANDARD_11AX -> "802.11ax (Wi-Fi 6)"
                ScanResult.WIFI_STANDARD_11AC -> "802.11ac (Wi-Fi 5)"
                ScanResult.WIFI_STANDARD_11N -> "802.11n (Wi-Fi 4)"
                ScanResult.WIFI_STANDARD_LEGACY -> "802.11a/b/g"
                else -> null
            }
        }
        return null
    }

    private fun mapCurrentSecurity(wifiInfo: WifiInfo): String {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return when (wifiInfo.currentSecurityType) {
                WifiInfo.SECURITY_TYPE_SAE -> "WPA3-Personal"
                WifiInfo.SECURITY_TYPE_PSK -> "WPA2-Personal"
                WifiInfo.SECURITY_TYPE_EAP, WifiInfo.SECURITY_TYPE_EAP_WPA3_ENTERPRISE, WifiInfo.SECURITY_TYPE_EAP_WPA3_ENTERPRISE_192_BIT -> "WPA2/3-Enterprise"
                WifiInfo.SECURITY_TYPE_OWE -> "OWE (Enhanced Open)"
                WifiInfo.SECURITY_TYPE_WEP -> "WEP"
                WifiInfo.SECURITY_TYPE_OPEN -> "Open"
                else -> "Secured"
            }
        }
        return "Secured"
    }

    private fun cleanSsid(raw: String?): Pair<String, Boolean> {
        val stripped = (raw ?: "").trim().removeSurrounding("\"").trim()
        if (stripped.isEmpty() || stripped == "<unknown ssid>" || stripped == "<none>") {
            return "<Hidden Network>" to true
        }
        return stripped to false
    }

    private fun validMacOrNull(raw: String?): String? {
        val mac = (raw ?: "").trim().uppercase(Locale.US)
        if (mac.isEmpty() || mac == "02:00:00:00:00:00" || mac == "00:00:00:00:00:00") {
            return null
        }
        return mac
    }

    @SuppressLint("MissingPermission")
    private fun getConnectedWifiInfo(
        cm: ConnectivityManager?,
        wm: WifiManager?
    ): Pair<WifiInfo?, String> {
        var ifaceName = "wlan0"
        var wifiInfo: WifiInfo? = null

        if (cm != null) {
            val active = cm.activeNetwork
            val caps = if (active != null) cm.getNetworkCapabilities(active) else null
            val lp = if (active != null) cm.getLinkProperties(active) else null
            if (lp?.interfaceName != null) {
                ifaceName = lp.interfaceName!!
            }
            if (caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    wifiInfo = caps.transportInfo as? WifiInfo
                }
            }
        }

        if (wifiInfo == null && wm != null) {
            @Suppress("DEPRECATION")
            val legacy = wm.connectionInfo
            if (legacy != null && legacy.networkId != -1) {
                wifiInfo = legacy
            }
        }

        return wifiInfo to ifaceName
    }

    @SuppressLint("MissingPermission")
    @Command
    fun scanWifiNetworks(invoke: Invoke) {
        val args = invoke.parseArgs(ScanArgs::class.java)
        val scannedAt = utcNowIso()
        val wm = activity.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
        val cm = activity.applicationContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager

        if (wm == null) {
            invoke.resolve(JSObject().apply {
                put("status", "adapter_missing")
                put("errorMessage", "No Wi-Fi hardware service was found on this Android device.")
                put("scannedAt", scannedAt)
                put("source", "android_wifi_manager")
                put("interfaces", JSArray())
                put("networks", JSArray())
                put("connectedNetwork", JSONObject.NULL)
            })
            return
        }

        if (!wm.isWifiEnabled) {
            invoke.resolve(JSObject().apply {
                put("status", "radio_off")
                put("errorMessage", "Wi-Fi is turned off on this device. Enable Wi-Fi to scan networks.")
                put("scannedAt", scannedAt)
                put("source", "android_wifi_manager")
                put("interfaces", JSArray())
                put("networks", JSArray())
                put("connectedNetwork", JSONObject.NULL)
            })
            return
        }

        val permOk = hasFineLocation() && hasNearbyWifi()
        val locationOn = isLocationEnabled()

        if (args.refresh && permOk) {
            try {
                @Suppress("DEPRECATION")
                wm.startScan()
            } catch (_: Exception) {
                // Android 9+ throttles background/frequent startScan; proceed with available scanResults
            }
        }

        val (connInfo, ifaceName) = getConnectedWifiInfo(cm, wm)
        val (connSsid, connHidden) = cleanSsid(connInfo?.ssid)
        val connBssid = validMacOrNull(connInfo?.bssid)
        val connFreq = connInfo?.frequency?.takeIf { it > 0 }
        val connRssi = connInfo?.rssi?.takeIf { it > -127 && it < 0 }

        val ifaceObj = JSObject().apply {
            put("name", ifaceName)
            put("description", "Android Wi-Fi ($ifaceName)")
            put("guid", ifaceName)
            put("macAddress", validMacOrNull(connInfo?.macAddress) ?: JSONObject.NULL)
            put("state", if (connInfo != null) "connected" else "disconnected")
            put("connectedSsid", if (connInfo != null && !connHidden) connSsid else JSONObject.NULL)
            put("connectedBssid", connBssid ?: JSONObject.NULL)
            put("band", connFreq?.let { freqToBand(it) } ?: JSONObject.NULL)
            put("channel", connFreq?.let { freqToChannel(it) } ?: JSONObject.NULL)
            put("signalPercent", connRssi?.let { rssiToPercent(it) } ?: JSONObject.NULL)
            put("radioType", JSONObject.NULL)
            put("authentication", connInfo?.let { mapCurrentSecurity(it) } ?: JSONObject.NULL)
            put("cipher", JSONObject.NULL)
        }

        val networksList = mutableListOf<JSObject>()
        val seenKeys = mutableSetOf<String>()
        var connectedNetworkObj: JSObject? = null

        val scanResults: List<ScanResult> = if (permOk) {
            try {
                wm.scanResults ?: emptyList()
            } catch (_: SecurityException) {
                emptyList()
            }
        } else {
            emptyList()
        }

        for (sr in scanResults) {
            val rawSsid = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                @Suppress("DEPRECATION")
                sr.wifiSsid?.toString() ?: sr.SSID
            } else {
                @Suppress("DEPRECATION")
                sr.SSID
            }
            val (ssid, isHidden) = cleanSsid(rawSsid)
            val bssid = validMacOrNull(sr.BSSID)
            val freq = sr.frequency.takeIf { it > 0 }
            val channel = freq?.let { freqToChannel(it) }
            val band = freq?.let { freqToBand(it) } ?: "unknown"
            val rssi = sr.level
            val signalPercent = rssiToPercent(rssi)
            val (security, cipher) = parseCapabilitiesSecurity(sr.capabilities)
            val radioType = mapWifiStandard(sr)

            val isConnected = (connBssid != null && bssid != null && bssid.equals(connBssid, ignoreCase = true)) ||
                (connInfo != null && !isHidden && !connHidden && ssid == connSsid)

            val dedupKey = if (isHidden) "hidden:${bssid ?: sr.frequency}" else "ssid:$ssid:$band"
            if (!seenKeys.add(dedupKey)) continue

            val obj = JSObject().apply {
                put("ssid", ssid)
                put("isHiddenSsid", isHidden)
                put("bssid", bssid ?: JSONObject.NULL)
                put("bssidList", JSArray().apply { if (bssid != null) put(bssid) })
                put("signalPercent", signalPercent)
                put("rssiDbm", rssi)
                put("security", security)
                put("cipher", cipher ?: JSONObject.NULL)
                put("radioType", radioType ?: JSONObject.NULL)
                put("band", band)
                put("frequencyMhz", freq ?: JSONObject.NULL)
                put("channel", channel ?: JSONObject.NULL)
                put("interfaceName", ifaceName)
                put("isConnected", isConnected)
            }

            if (isConnected && connectedNetworkObj == null) {
                connectedNetworkObj = obj
            }
            networksList.add(obj)
        }

        if (connectedNetworkObj == null && connInfo != null && (!connHidden || connBssid != null)) {
            val fallbackObj = JSObject().apply {
                put("ssid", connSsid)
                put("isHiddenSsid", connHidden)
                put("bssid", connBssid ?: JSONObject.NULL)
                put("bssidList", JSArray().apply { if (connBssid != null) put(connBssid) })
                put("signalPercent", connRssi?.let { rssiToPercent(it) } ?: JSONObject.NULL)
                put("rssiDbm", connRssi ?: JSONObject.NULL)
                put("security", mapCurrentSecurity(connInfo))
                put("cipher", JSONObject.NULL)
                put("radioType", JSONObject.NULL)
                put("band", connFreq?.let { freqToBand(it) } ?: "unknown")
                put("frequencyMhz", connFreq ?: JSONObject.NULL)
                put("channel", connFreq?.let { freqToChannel(it) } ?: JSONObject.NULL)
                put("interfaceName", ifaceName)
                put("isConnected", true)
            }
            connectedNetworkObj = fallbackObj
            networksList.add(0, fallbackObj)
        }

        val (status, errorMessage) = when {
            !permOk -> "permission_denied" to "Grant Location and Nearby Wi-Fi permissions to scan nearby Wi-Fi networks on Android."
            !locationOn && scanResults.isEmpty() -> "permission_denied" to "Enable Android Location Services to discover nearby Wi-Fi networks."
            else -> "ok" to null
        }

        val interfacesArray = JSArray().apply { put(ifaceObj) }
        val networksArray = JSArray().apply {
            networksList.forEach { put(it) }
        }

        invoke.resolve(JSObject().apply {
            put("status", status)
            put("errorMessage", errorMessage ?: JSONObject.NULL)
            put("scannedAt", scannedAt)
            put("source", "android_wifi_manager")
            put("interfaces", interfacesArray)
            put("networks", networksArray)
            put("connectedNetwork", connectedNetworkObj ?: JSONObject.NULL)
        })
    }

    private fun prefixToMaskAndCidr(ip: Inet4Address, prefixLen: Int): Pair<String, String> {
        val prefix = prefixLen.coerceIn(0, 32)
        val maskInt = if (prefix == 0) 0 else (-1 shl (32 - prefix))
        val maskBytes = byteArrayOf(
            ((maskInt ushr 24) and 0xFF).toByte(),
            ((maskInt ushr 16) and 0xFF).toByte(),
            ((maskInt ushr 8) and 0xFF).toByte(),
            (maskInt and 0xFF).toByte()
        )
        val addrBytes = ip.address
        val netBytes = ByteArray(4) { i -> (addrBytes[i].toInt() and maskBytes[i].toInt()).toByte() }
        val maskStr = maskBytes.joinToString(".") { (it.toInt() and 0xFF).toString() }
        val netStr = netBytes.joinToString(".") { (it.toInt() and 0xFF).toString() }
        return maskStr to "$netStr/$prefix"
    }

    private fun readInterfaceFromLinkProperties(
        lp: LinkProperties,
        caps: NetworkCapabilities
    ): JSObject? {
        val name = lp.interfaceName ?: return null
        val isWifi = caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
        val isEth = caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
        val isVpn = caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)
        val ifaceType = when {
            isWifi -> "wifi"
            isEth -> "ethernet"
            else -> "other"
        }

        var ipv4: Inet4Address? = null
        var prefixLen: Int? = null
        for (la in lp.linkAddresses) {
            val addr = la.address
            if (addr is Inet4Address && !addr.isLoopbackAddress && !addr.isLinkLocalAddress) {
                ipv4 = addr
                prefixLen = la.prefixLength
                break
            }
        }

        var gatewayIp: String? = null
        for (route in lp.routes) {
            val gw = route.gateway
            if (gw is Inet4Address && !gw.isAnyLocalAddress && (route.isDefaultRoute || gatewayIp == null)) {
                gatewayIp = gw.hostAddress
                if (route.isDefaultRoute) break
            }
        }

        val dnsServers = JSArray()
        val seenDns = mutableSetOf<String>()
        for (dns in lp.dnsAddresses) {
            if (dns is Inet4Address) {
                val host = dns.hostAddress
                if (host != null && seenDns.add(host)) {
                    dnsServers.put(host)
                }
            }
        }

        val macAddress = try {
            val netIf = NetworkInterface.getByName(name)
            val hw = netIf?.hardwareAddress
            if (hw != null && hw.size >= 6) {
                hw.take(6).joinToString(":") { "%02X".format(it) }
            } else {
                null
            }
        } catch (_: Exception) {
            null
        }

        val maskAndCidr = if (ipv4 != null && prefixLen != null) {
            prefixToMaskAndCidr(ipv4, prefixLen)
        } else {
            null
        }

        return JSObject().apply {
            put("name", name)
            put("description", if (isWifi) "Android Wi-Fi ($name)" else "Android Interface ($name)")
            put("interfaceType", ifaceType)
            put("macAddress", macAddress ?: JSONObject.NULL)
            put("ipv4Address", ipv4?.hostAddress ?: JSONObject.NULL)
            put("prefixLength", prefixLen ?: JSONObject.NULL)
            put("subnetMask", maskAndCidr?.first ?: JSONObject.NULL)
            put("subnetCidr", maskAndCidr?.second ?: JSONObject.NULL)
            put("gatewayIp", gatewayIp ?: JSONObject.NULL)
            put("dnsServers", dnsServers)
            put("isUp", true)
            put("isWireless", isWifi)
            put("isVirtual", isVpn || name.startsWith("tun") || name.startsWith("ppp"))
        }
    }

    @SuppressLint("MissingPermission")
    @Command
    fun detectLocalNetworkInterfaces(invoke: Invoke) {
        val cm = activity.applicationContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        val list = mutableListOf<JSObject>()
        val seenNames = mutableSetOf<String>()

        if (cm != null) {
            @Suppress("DEPRECATION")
            val networks = cm.allNetworks.toMutableList()
            val active = cm.activeNetwork
            if (active != null) {
                networks.remove(active)
                networks.add(0, active)
            }

            for (net in networks) {
                val caps = cm.getNetworkCapabilities(net) ?: continue
                val lp = cm.getLinkProperties(net) ?: continue
                val name = lp.interfaceName ?: continue
                if (!seenNames.add(name)) continue
                val obj = readInterfaceFromLinkProperties(lp, caps) ?: continue
                list.add(obj)
            }
        }

        list.sortWith(
            compareBy<JSObject>(
                { it.optBoolean("isVirtual", false) },
                { !it.optBoolean("isWireless", false) },
                { it.optString("gatewayIp", "").isEmpty() },
                { it.optString("name", "") }
            )
        )

        val interfacesArray = JSArray().apply { list.forEach { put(it) } }
        invoke.resolve(JSObject().apply { put("interfaces", interfacesArray) })
    }

    @Command
    fun getDeviceTrafficCounters(invoke: Invoke) {
        val totalRx = TrafficStats.getTotalRxBytes()
        val totalTx = TrafficStats.getTotalTxBytes()
        if (totalRx == TrafficStats.UNSUPPORTED.toLong() || totalTx == TrafficStats.UNSUPPORTED.toLong()) {
            invoke.resolve(JSObject().apply { put("counters", JSONObject.NULL) })
            return
        }

        val mobileRx = TrafficStats.getMobileRxBytes().takeIf { it >= 0 } ?: 0L
        val mobileTx = TrafficStats.getMobileTxBytes().takeIf { it >= 0 } ?: 0L
        val wifiRx = (totalRx - mobileRx).coerceAtLeast(0L)
        val wifiTx = (totalTx - mobileTx).coerceAtLeast(0L)

        val cm = activity.applicationContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        val ifaceName = cm?.activeNetwork?.let { cm.getLinkProperties(it)?.interfaceName } ?: "wlan0"

        val counters = JSObject().apply {
            put("interfaceName", ifaceName)
            put("rxBytes", wifiRx)
            put("txBytes", wifiTx)
            put("measurementSource", "android_traffic_stats:$ifaceName")
            put("measuredAt", utcNowIso())
        }
        invoke.resolve(JSObject().apply { put("counters", counters) })
    }

    @Command
    fun shareOrSaveExport(invoke: Invoke) {
        val args = invoke.parseArgs(ShareExportArgs::class.java)
        try {
            val safeName = args.filename.replace(Regex("[^a-zA-Z0-9._-]"), "_")
            val exportDir = File(activity.cacheDir, "exports").apply { mkdirs() }
            val outFile = File(exportDir, safeName)
            outFile.writeText(args.contents, Charsets.UTF_8)

            val uri = FileProvider.getUriForFile(
                activity,
                "${activity.packageName}.netwatch.fileprovider",
                outFile
            )
            val shareIntent = Intent(Intent.ACTION_SEND).apply {
                type = args.mimeType
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_SUBJECT, safeName)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            val chooser = Intent.createChooser(shareIntent, "Export $safeName").apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            activity.startActivity(chooser)

            invoke.resolve(JSObject().apply {
                put("savedPath", outFile.absolutePath)
                put("shared", true)
            })
        } catch (ex: Exception) {
            invoke.reject("Failed to export file on Android: ${ex.message ?: "unknown error"}")
        }
    }
}
