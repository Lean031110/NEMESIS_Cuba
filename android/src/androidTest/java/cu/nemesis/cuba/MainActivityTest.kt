package cu.nemesis.cuba

import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.util.Log
import android.view.View
import android.webkit.WebView
import android.webkit.CookieManager
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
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
    private fun launchWithoutExtra(): ActivityScenario<MainActivity> {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            MainActivity::class.java,
        )
        return ActivityScenario.launch(intent)
    }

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

            val title = AtomicReference<String>()
            waitFor {
                scenario.onActivity { activity -> title.set(activity.webView.title) }
                title.get()?.contains("NÉMESIS CUBA") == true
            }

            if (Build.VERSION.SDK_INT >= 30) {
                val body = AtomicReference("")
                waitFor {
                    val rendered = CountDownLatch(1)
                    scenario.onActivity { activity ->
                        activity.webView.evaluateJavascript("document.body.innerText") { value ->
                            body.set(value)
                            rendered.countDown()
                        }
                    }
                    rendered.await(10, TimeUnit.SECONDS) && body.get().length > 10
                }
            } else {
                // La imagen API 26 de CI trae un WebView antiguo que no puede
                // analizar el bundle moderno (SyntaxError: Unexpected token ?).
                // Se comprueba que el portal cargó sin pantalla de error; el
                // render de contenido se valida en API 34/35.
                waitFor { !scenarioShowingError(scenario) }
            }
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
                assertTrue(
                    "la cookie no sobrevivió a la pausa",
                    CookieManager.getInstance().getCookie(server.baseUrl)?.contains("shell_probe=1") == true,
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
    fun reutilizaElServidorGuardadoAlReabrirLaAplicacion() {
        ProbeServer().use { server ->
            launch(server.baseUrl).use { scenario ->
                assertTrue("la primera página no terminó de cargar", scenarioAwaitLoaded(scenario))
                waitFor { scenarioUrl(scenario)?.endsWith("/") == true }
            }
            launchWithoutExtra().use { scenario ->
                waitFor { scenarioUrl(scenario)?.endsWith("/") == true }
                assertFalse(scenarioShowingError(scenario))
            }
        }
    }

    @Test
    fun reintentaLaCargaAlRecibirOnAvailableDelCallbackRegistrado() {
        ProbeServer().use { server ->
            server.fail.set(true)
            launch(server.baseUrl).use { scenario ->
                waitFor { scenarioShowingError(scenario) }
                server.fail.set(false)
                assertTrue(
                    "sin el evento de red la pantalla de error no debe desaparecer sola",
                    scenarioShowingError(scenario),
                )

                val registered = requireNotNull(scenarioNetworkCallback(scenario)) {
                    "la actividad debía registrar el callback de red en el sistema"
                }
                val network = requireNotNull(awaitActiveNetwork()) {
                    "el emulador debe tener una red activa para entregar onAvailable"
                }

                // El sistema entrega onAvailable al callback registrado. La prueba
                // reproduce ese evento y no invoca el reintento directamente.
                scenario.onActivity { registered.onAvailable(network) }

                waitFor(diagnostics = { diagnostics(scenario) }) {
                    scenarioUrl(scenario)?.endsWith("/") == true && !scenarioShowingError(scenario)
                }
            }
        }
    }

    @Test
    fun registraYDaDeBajaElCallbackDeRedConElCicloDeVida() {
        ProbeServer().use { server ->
            launch(server.baseUrl).use { scenario ->
                waitFor { scenarioUrl(scenario)?.endsWith("/") == true }
                assertNotNull(
                    "en primer plano el callback debe estar registrado en el sistema",
                    scenarioNetworkCallback(scenario),
                )
                scenario.moveToState(Lifecycle.State.STARTED)
                assertNull(
                    "en pausa el callback debe quedar dado de baja",
                    scenarioNetworkCallback(scenario),
                )
                scenario.moveToState(Lifecycle.State.RESUMED)
                assertNotNull(
                    "al volver a primer plano debe registrarse de nuevo",
                    scenarioNetworkCallback(scenario),
                )
            }
        }
    }

    @Test
    fun elHelperDeReintentoRecargaSoloConLaPantallaDeErrorVisible() {
        ProbeServer().use { server ->
            launch(server.baseUrl).use { scenario ->
                waitFor { scenarioUrl(scenario)?.endsWith("/") == true }
                val retried = AtomicBoolean(true)
                scenario.onActivity { activity -> retried.set(activity.retryWhenNetworkAvailable()) }
                assertFalse("sin error visible el helper no debe recargar", retried.get())
            }
            server.fail.set(true)
            launch(server.baseUrl).use { scenario ->
                waitFor { scenarioShowingError(scenario) }
                server.fail.set(false)
                val retried = AtomicBoolean(false)
                scenario.onActivity { activity -> retried.set(activity.retryWhenNetworkAvailable()) }
                assertTrue("con error visible el helper debe recargar", retried.get())
                waitFor { scenarioUrl(scenario)?.endsWith("/") == true && !scenarioShowingError(scenario) }
            }
        }
    }

    @Test
    fun conservaLaCookieAlRecrearLaActividad() {
        ProbeServer().use { server ->
            launch(server.baseUrl).use { scenario ->
                waitFor {
                    CookieManager.getInstance().getCookie(server.baseUrl)?.contains("shell_probe=1") == true
                }
                scenario.recreate()
                waitFor { scenarioUrl(scenario)?.endsWith("/") == true }
                assertTrue(
                    "la cookie no sobrevivió a la recreación",
                    CookieManager.getInstance().getCookie(server.baseUrl)?.contains("shell_probe=1") == true,
                )
            }
        }
    }

    @Test
    fun sobreviveAPausaYReanudacion() {
        ProbeServer().use { server ->
            launch(server.baseUrl).use { scenario ->
                waitFor { scenarioUrl(scenario)?.endsWith("/") == true }
                scenario.moveToState(Lifecycle.State.STARTED)
                scenario.moveToState(Lifecycle.State.RESUMED)
                waitFor { scenarioUrl(scenario)?.endsWith("/") == true }
                assertFalse(scenarioShowingError(scenario))
            }
        }
    }

    @Test
    fun mantieneElContenidoDentroDeLosInsetsDelSistema() {
        ProbeServer().use { server ->
            launch(server.baseUrl).use { scenario ->
                waitFor { scenarioUrl(scenario)?.endsWith("/") == true }
                if (Build.VERSION.SDK_INT >= 35) {
                    waitFor {
                        val padding = AtomicReference(intArrayOf())
                        scenario.onActivity { activity ->
                            val root = activity.webView.parent as? View
                            padding.set(
                                intArrayOf(
                                    root?.paddingLeft ?: -1,
                                    root?.paddingTop ?: -1,
                                    root?.paddingRight ?: -1,
                                    root?.paddingBottom ?: -1,
                                ),
                            )
                        }
                        padding.get().sum() > 0
                    }
                }
                scenario.onActivity { activity ->
                    val webView: WebView = activity.webView
                    val root = webView.parent as View
                    assertTrue("el WebView debe caber dentro de la raíz", webView.width <= root.width)
                    assertTrue("el WebView debe caber dentro de la raíz", webView.height <= root.height)
                    assertTrue("padding del sistema no negativo", root.paddingTop >= 0)
                }
            }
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

    private fun scenarioShowingError(scenario: ActivityScenario<MainActivity>): Boolean {
        val showing = AtomicBoolean(false)
        scenario.onActivity { activity -> showing.set(activity.isShowingError()) }
        return showing.get()
    }

    /** Callback que la actividad tiene registrado en el sistema, o `null` si está en pausa. */
    private fun scenarioNetworkCallback(
        scenario: ActivityScenario<MainActivity>,
    ): ConnectivityManager.NetworkCallback? {
        val callback = AtomicReference<ConnectivityManager.NetworkCallback?>()
        scenario.onActivity { activity -> callback.set(activity.registeredNetworkCallback()) }
        return callback.get()
    }

    /** Red que el sistema reporta; `onAvailable` la recibe como parámetro. */
    private fun activeNetwork(): Network? {
        val manager = ApplicationProvider.getApplicationContext<Context>()
            .getSystemService(ConnectivityManager::class.java)
        return manager.activeNetwork ?: manager.allNetworks.firstOrNull()
    }

    /** Espera a que el emulador reporte red; tras el arranque puede tardar unos segundos. */
    private fun awaitActiveNetwork(timeoutMs: Long = 20_000): Network? {
        val deadline = System.currentTimeMillis() + timeoutMs
        while (System.currentTimeMillis() < deadline) {
            activeNetwork()?.let { return it }
            Thread.sleep(100)
        }
        return null
    }

    /**
     * Servidor HTTP mínimo en el propio dispositivo de pruebas. La actividad
     * solo acepta tráfico claro hacia el emulador y el host local.
     */
    private class ProbeServer : Closeable {
        private val socket = ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"))
        private val executor = Executors.newCachedThreadPool()
        private val running = AtomicBoolean(true)
        val fail = AtomicBoolean(false)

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
            if (fail.get()) {
                // Corta la conexión sin respuesta para provocar onReceivedError
                // en todas las versiones del WebView, como una caída de red.
                client.setSoLinger(true, 0)
                client.close()
                return
            }
            val body = if (path.startsWith("/second")) SECOND_PAGE else FIRST_PAGE
            val bytes = body.toByteArray()
            val headers = buildString {
                append("HTTP/1.1 200 OK\r\n")
                append("Content-Type: text/html; charset=utf-8\r\n")
                append("Content-Length: ${bytes.size}\r\n")
                append("Cache-Control: no-store\r\n")
                append("Connection: close\r\n")
                if (path == "/") append("Set-Cookie: shell_probe=1; Path=/\r\n")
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
