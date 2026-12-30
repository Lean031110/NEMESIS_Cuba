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

    /**
     * Mismo origen (esquema, host y puerto efectivo). La navegación interna del
     * WebView se limita a este origen; el resto se delega al navegador.
     */
    fun isSameOrigin(serverUrl: String, candidateUrl: String): Boolean {
        val server = runCatching { URI(serverUrl) }.getOrNull() ?: return false
        val candidate = runCatching { URI(candidateUrl) }.getOrNull() ?: return false
        if (candidate.userInfo != null) return false
        val serverScheme = server.scheme?.lowercase() ?: return false
        if (serverScheme != candidate.scheme?.lowercase()) return false
        val serverHost = server.host?.lowercase() ?: return false
        if (serverHost != candidate.host?.lowercase()) return false
        return effectivePort(server) == effectivePort(candidate)
    }

    private fun effectivePort(uri: URI): Int {
        if (uri.port != -1) return uri.port
        return when (uri.scheme?.lowercase()) {
            "https" -> 443
            "http" -> 80
            else -> -1
        }
    }
}
