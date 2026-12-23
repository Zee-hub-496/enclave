package app.baithak

import android.content.res.AssetManager
import android.net.Uri
import android.webkit.WebResourceResponse
import java.io.ByteArrayInputStream
import java.io.FileNotFoundException

/**
 * App ka code hamesha APK se aata hai, server se nahi. Is liye agar server kisi
 * ghalat haath mein bhi chala jaye to woh app ka code badal kar messages nahi parh sakta.
 */
class WebAssets(private val assets: AssetManager, server: String) {
    private val origin: Uri = Uri.parse(server)
    private val csp = assets.open("web/csp.txt").bufferedReader().use { it.readText().trim() }

    /** null ka matlab: request server par jane dein. */
    fun respond(url: Uri): WebResourceResponse? {
        if (url.scheme != origin.scheme || url.authority != origin.authority) return empty(403, "Forbidden")
        val path = url.path ?: "/"
        if (path.startsWith("/api/") || path == "/ws") return null
        val file = if (path == "/") "index.html" else path.removePrefix("/")
        val type = TYPES[file.substringAfterLast('.', "")] ?: return empty(404, "Not Found")
        return try {
            WebResourceResponse(
                type, if (type.startsWith("image/") || type.startsWith("font/")) null else "utf-8", 200, "OK",
                mapOf("Content-Security-Policy" to csp, "X-Content-Type-Options" to "nosniff", "Referrer-Policy" to "no-referrer"),
                assets.open("web/$file"),
            )
        } catch (_: FileNotFoundException) {
            empty(404, "Not Found")
        }
    }

    private fun empty(status: Int, reason: String) =
        WebResourceResponse("text/plain", "utf-8", status, reason, emptyMap(), ByteArrayInputStream(ByteArray(0)))

    private companion object {
        val TYPES = mapOf(
            "html" to "text/html", "js" to "text/javascript", "css" to "text/css", "svg" to "image/svg+xml",
            "png" to "image/png", "woff2" to "font/woff2", "webmanifest" to "application/manifest+json",
        )
    }
}
