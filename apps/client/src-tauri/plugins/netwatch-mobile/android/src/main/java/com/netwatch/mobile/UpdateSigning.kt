package com.netwatch.mobile

import android.util.Base64
import java.security.KeyFactory
import java.security.MessageDigest
import java.security.Signature
import java.security.spec.X509EncodedKeySpec

object UpdateSigning {
    private const val SIGNATURE_DOMAIN = "netwatch-android-update-v1"
    const val UPDATE_PUBLIC_KEY_SPKI_BASE64 = "MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEA8R5XGqKbm7XSzBfmTaNLbURe8M2DpFRyW8iWj4jUaofLPsBzScy+AKxPt9eQcmVdtXQ6T/+6TaQNizwqQf6YxOKOxEie6kRp9ciLRa3Sx9u4AgEoy90wJjXI3iKieRMLmGk7QLCaYNuiBvMniuxvUr8iOtlyq06P+GRLHTFdh+7gnn57gefue2JRCVl7c29Ygz/yhNPJw3fzNPvxtHGHKR5yJ+2x85/QsTz/5WEaPSxdKX2zW7hS2j/LZNdz5mXxCgGRyqNVlfEeq5cD+VFt/fOgn9QPoIjwNxSwOW+tgPUzP6/7VRIlGgcWwNfGZSqqRGHcdLZx5l9EmwdkTniI9/+7JM0n2otj1jAIKMxlvfPJKjbuguzo60LfISIgr12cSwGFgAwo7UHjmYleUFKcl38di9KuqlU4xTOSwatbXuz06BjT/yXbQ99VDIPIjjjUCRkwMsCY09lTqfjDcggEJFnmEYxwHwdeYbs1Uj0iA5x9pdXuNAPK5eT2ERbiHnoTAgMBAAE="

    private const val SIGNATURE_ALGORITHM = "SHA256withRSA"

    fun buildPayload(
        applicationId: String,
        platform: String,
        versionCode: Long,
        minSupportedVersionCode: Long,
        versionName: String,
        mandatory: Boolean,
        apkUrl: String,
        apkSha256: String
    ): String {
        return listOf(
            SIGNATURE_DOMAIN,
            applicationId,
            platform,
            versionCode.toString(),
            minSupportedVersionCode.toString(),
            versionName,
            mandatory.toString(),
            apkUrl,
            apkSha256.lowercase(),
            ""
        ).joinToString("\n")
    }

    fun verifyReleaseSignature(
        applicationId: String,
        platform: String,
        versionCode: Long,
        minSupportedVersionCode: Long,
        versionName: String,
        mandatory: Boolean,
        apkUrl: String,
        apkSha256: String,
        signatureBase64: String
    ): Boolean {
        if (UPDATE_PUBLIC_KEY_SPKI_BASE64.isBlank()) return false
        return try {
            val keyBytes = Base64.decode(UPDATE_PUBLIC_KEY_SPKI_BASE64, Base64.DEFAULT)
            val publicKey = KeyFactory.getInstance("RSA").generatePublic(X509EncodedKeySpec(keyBytes))
            val verifier = Signature.getInstance(SIGNATURE_ALGORITHM)
            verifier.initVerify(publicKey)
            val payload = buildPayload(
                applicationId,
                platform,
                versionCode,
                minSupportedVersionCode,
                versionName,
                mandatory,
                apkUrl,
                apkSha256
            )
            verifier.update(payload.toByteArray(Charsets.UTF_8))
            verifier.verify(Base64.decode(signatureBase64, Base64.DEFAULT))
        } catch (_: Exception) {
            false
        }
    }

    fun sha256Hex(file: java.io.File, onProgress: ((Long) -> Unit)? = null): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(64 * 1024)
        var total = 0L
        java.io.FileInputStream(file).use { input ->
            while (true) {
                val read = input.read(buffer)
                if (read <= 0) break
                digest.update(buffer, 0, read)
                total += read
                onProgress?.invoke(total)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }
}
