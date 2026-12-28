package cu.nemesis.cuba

import android.content.Intent
import android.util.Log
import android.webkit.CookieManager
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.Closeable
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/**
 * Pruebas reales del contenedor: carga del portal servido por el host del
 * emulador, persistencia de cookies al pausar, navegación atrás, pantalla de
 * error sin red y restauración tras recrear la actividad.
 */
@RunWith(AndroidJUnit4::class)
class MainActivityTest {
    private fun launch(url: String): ActivityScenario<MainActivity> {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            MainActivity::class.java,
        ).apply {
            putExtra(MainActivity.EXTRA_SERVER_URL, url)
        }
        return ActivityScenario.launch(intent)
    }

    private fun waitFor(
        timeoutMs: Long = 15_000,
        diagnostics: () -> String = { "" },
        condition: () -> Boolean,
    ) {
        val deadline = System.currentTimeMillis() + timeoutMs
        while (System.currentTimeMillis() < deadline) {
            if (condition()) return
            Thread.sleep(50)
        }
        assertTrue("condición no alcanzada en $timeoutMs ms: ${diagnostics()}", condition())
    }

    private fun diagnostics(scenario: ActivityScenario<MainActivity>): String {
        val url = scenarioUrl(scenario)
        val canGoBack = scenarioCanGoBack(scenario)
        val showingError = scenarioShowingError(scenario)
        return "url=$url canGoBack=$canGoBack error=$showingError"
    }

    @Test
    fun cargaElPortalConfigurado() {
        launch("http://10.0.2.2:4173/").use { scenario ->
            val loaded = CountDownLatch(1)
            scenario.onActivity { activity ->
                activity.setOnPageLoadedListener { loaded.countDown() }
            }
            assertTrue("el portal no terminó de cargar", loaded.await(60, TimeUnit.SECONDS))

            Thread.sleep(1_000)

            val title = AtomicReference<String>()
            scenario.onActivity { activity -> title.set(activity.webView.title) }
            assertTrue("título inesperado: ${title.get()}", title.get().contains("NÉMESIS CUBA"))

            val body = AtomicReference("")
            val rendered = CountDownLatch(1)
            scenario.onActivity { activity ->
                activity.webView.evaluateJavascript("document.body.innerText") { value ->
                    body.set(value)
                    rendered.countDown()
                }
            }
            assertTrue("el WebView no respondió al JavaScript", rendered.await(10, TimeUnit.SECONDS))
            assertTrue("la página no renderizó contenido visible", body.get().length > 10)
        }
    }

    @Test
    fun elWebViewTieneJavaScriptYAlmacenamientoActivos() {
        launch("http://10.0.2.2:4173/").use { scenario ->
            scenario.onActivity { activity ->
                assertTrue(activity.webView.settings.javaScriptEnabled)
                assertTrue(activity.webView.settings.domStorageEnabled)
                assertTrue(activity.webView.settings.databaseEnabled)
                assertEquals(false, activity.webView.settings.allowFileAccess)
            }
        }
    }

    @Test
    fun conservaLaCookieDelPortalAlPausarLaAplicacion() {
        ProbeServer().use { server ->
            launch(server.baseUrl).use { scenario ->
                waitFor { scenarioUrl(scenario) != null }
                waitFor {
                    CookieManager.getInstance().getCookie(server.baseUrl)?.contains("shell_probe=1") == true
                }

                scenario.moveToState(Lifecycle.State.STARTED)
                val cookies = CookieManager.getInstance()
                val afterPause = cookies.getCookie(server.baseUrl).orEmpty()
                // getCookie() no devuelve cookies Secure para una URL http.
                val secureJar = cookies
                    .getCookie(server.baseUrl.replaceFirst("http://", "https://"))
                    .orEmpty()
                Log.d("ProbeServer", "cookies=$afterPause secure=$secureJar")
                assertTrue("la cookie no sobrevivió a la pausa", afterPause.contains("shell_probe=1"))
                assertTrue(
                    "la cookie __Host- de sesión no se guardó en el WebView",
                    afterPause.contains("__Host-nemesis_session=probe") ||
                        secureJar.contains("__Host-nemesis_session=probe"),
                )
                assertFalse(
                    "una cookie HttpOnly no debe ser legible desde JavaScript",
                    scenarioDocumentCookie(scenario).contains("__Host-nemesis_session"),
                )
                scenario.moveToState(Lifecycle.State.RESUMED)
            }
        }
    }

    @Test
    fun laNavegacionAtrasVuelveAlPortal() {
        ProbeServer().use { server ->
            launch(server.baseUrl).use { scenario ->
                // Sin esperar al fin de la primera carga, Chromium reemplaza la
                // entrada provisional y no queda historial hacia atrás.
                assertTrue("la primera página no terminó de cargar", scenarioAwaitLoaded(scenario))
                waitFor { scenarioUrl(scenario)?.endsWith("/") == true }
                assertFalse(scenarioCanGoBack(scenario))

                // Una navegación lanzada por script se considera redirección de
                // cliente y reemplaza la entrada; se usa una navegación de la app.
                scenario.onActivity { activity -> activity.webView.loadUrl(server.baseUrl + "second") }
                waitFor { scenarioUrl(scenario)?.endsWith("/second") == true }
                // El historial se confirma al terminar la carga, no al iniciarla.
                waitFor(diagnostics = { diagnostics(scenario) }) { scenarioCanGoBack(scenario) }

                scenario.onActivity { activity -> activity.onBackPressed() }
                waitFor { scenarioUrl(scenario)?.endsWith("/") == true }
                waitFor { !scenarioCanGoBack(scenario) }
            }
        }
    }

    @Test
    fun muestraLaPantallaDeErrorSinServidor() {
        launch("http://127.0.0.1:1/").use { scenario ->
            waitFor { scenarioShowingError(scenario) }
        }
    }

    @Test
    fun restauraLaPaginaAlRecrearLaActividad() {
        ProbeServer().use { server ->
            launch(server.baseUrl).use { scenario ->
                waitFor { scenarioUrl(scenario)?.endsWith("/") == true }

                scenario.recreate()

                waitFor { scenarioUrl(scenario)?.endsWith("/") == true }
                assertFalse(scenarioShowingError(scenario))
            }
        }
    }

    private fun scenarioUrl(scenario: ActivityScenario<MainActivity>): String? {
        val url = AtomicReference<String?>(null)
        scenario.onActivity { activity -> url.set(activity.currentUrl()) }
        return url.get()
    }

    private fun scenarioAwaitLoaded(scenario: ActivityScenario<MainActivity>): Boolean {
        val loaded = CountDownLatch(1)
        scenario.onActivity { activity -> activity.setOnPageLoadedListener { loaded.countDown() } }
        return loaded.await(20, TimeUnit.SECONDS)
    }

    private fun scenarioCanGoBack(scenario: ActivityScenario<MainActivity>): Boolean {
        val canGoBack = AtomicBoolean(false)
        scenario.onActivity { activity -> canGoBack.set(activity.canNavigateBack()) }
        return canGoBack.get()
    }

    private fun scenarioDocumentCookie(scenario: ActivityScenario<MainActivity>): String {
        val cookie = AtomicReference("")
        val latch = CountDownLatch(1)
        scenario.onActivity { activity ->
            activity.webView.evaluateJavascript("document.cookie") { value ->
                cookie.set(value.orEmpty())
                latch.countDown()
            }
        }
        assertTrue("document.cookie no respondió", latch.await(10, TimeUnit.SECONDS))
        return cookie.get()
    }

    private fun scenarioShowingError(scenario: ActivityScenario<MainActivity>): Boolean {
        val showing = AtomicBoolean(false)
        scenario.onActivity { activity -> showing.set(activity.isShowingError()) }
        return showing.get()
    }

    /**
     * Servidor HTTP mínimo en el propio dispositivo de pruebas. La actividad
     * solo acepta tráfico claro hacia el emulador y el host local.
     */
    private class ProbeServer : Closeable {
        private val socket = ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"))
        private val executor = Executors.newCachedThreadPool()
        private val running = AtomicBoolean(true)

        val baseUrl: String
            get() = "http://127.0.0.1:${socket.localPort}/"

        init {
            executor.execute {
                while (running.get()) {
                    val client = try {
                        socket.accept()
                    } catch (_: Exception) {
                        if (!running.get()) break else continue
                    }
                    // Chromium abre conexiones especulativas; cada una se atiende
                    // aparte para no bloquear la siguiente petición.
                    executor.execute {
                        try {
                            client.use(::respond)
                        } catch (_: Exception) {
                            runCatching { client.close() }
                        }
                    }
                }
            }
        }

        private fun respond(client: Socket) {
            client.soTimeout = 5_000
            val reader = client.getInputStream().bufferedReader()
            val requestLine = reader.readLine() ?: return
            while (true) {
                val line = reader.readLine() ?: break
                if (line.isEmpty()) break
            }
            val path = requestLine.split(' ').getOrNull(1) ?: "/"
            Log.d("ProbeServer", "GET $path")
            val body = if (path.startsWith("/second")) SECOND_PAGE else FIRST_PAGE
            val bytes = body.toByteArray()
            val headers = buildString {
                append("HTTP/1.1 200 OK\r\n")
                append("Content-Type: text/html; charset=utf-8\r\n")
                append("Content-Length: ${bytes.size}\r\n")
                append("Cache-Control: no-store\r\n")
                append("Connection: close\r\n")
                if (path == "/") {
                    append("Set-Cookie: shell_probe=1; Path=/\r\n")
                    // Mismo contrato que la sesión real: __Host-, Secure y HttpOnly.
                    append(
                        "Set-Cookie: __Host-nemesis_session=probe; Path=/; Secure; " +
                            "HttpOnly; SameSite=Lax\r\n",
                    )
                }
                append("\r\n")
            }
            client.getOutputStream().apply {
                write(headers.toByteArray())
                write(bytes)
                flush()
            }
        }

        override fun close() {
            running.set(false)
            runCatching { socket.close() }
            executor.shutdownNow()
        }

        companion object {
            private const val FIRST_PAGE =
                "<!doctype html><html><head><meta charset=\"utf-8\"><title>SHELL PROBE</title></head>" +
                    "<body><h1>Portal de prueba</h1><a id=\"next\" href=\"/second\">Segundo</a></body></html>"
            private const val SECOND_PAGE =
                "<!doctype html><html><head><meta charset=\"utf-8\"><title>SEGUNDA</title></head>" +
                    "<body><h1>Segunda página</h1></body></html>"
        }
    }
}
