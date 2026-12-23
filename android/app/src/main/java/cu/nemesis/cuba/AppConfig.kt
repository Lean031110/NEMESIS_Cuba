package cu.nemesis.cuba

import java.net.URI

/**
 * Normaliza la dirección del servidor web. La APK no guarda credenciales ni
 * rutas internas: solo el origen público que el propietario configure.
 */
object AppConfig {
    fun normalizeServerUrl(raw: String, allowHttp: Boolean): String? {
        val trimmed = raw.trim()
        if (trimmed.isEmpty() || trimmed.any(Char::isWhitespace)) return null

        val declaredScheme = Regex("^[a-zA-Z][a-zA-Z0-9+.-]*:").find(trimmed)
        if (declaredScheme != null) {
            val scheme = declaredScheme.value.dropLast(1).lowercase()
            if (scheme != "https" && scheme != "http") return null
        }

        val candidate =
            if (trimmed.startsWith("https://", ignoreCase = true) ||
                trimmed.startsWith("http://", ignoreCase = true)
            ) {
                trimmed
            } else {
                "https://$trimmed"
            }

        val uri = try {
            URI(candidate)
        } catch (_: Exception) {
            return null
        }

        val scheme = uri.scheme?.lowercase() ?: return null
        if (scheme != "https" && scheme != "http") return null
        if (scheme == "http" && !allowHttp) return null
        if (uri.host.isNullOrBlank()) return null
        if (uri.userInfo != null || uri.query != null || uri.fragment != null) return null

        return candidate.trimEnd('/') + "/"
    }
}
