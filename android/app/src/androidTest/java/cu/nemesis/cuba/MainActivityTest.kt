package cu.nemesis.cuba

import android.content.Intent
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/**
 * Prueba de humo real: el contenedor carga el portal servido por el host del
 * emulador en 10.0.2.2 y el WebView termina con el título de la aplicación.
 */
@RunWith(AndroidJUnit4::class)
class MainActivityTest {
    @Test
    fun cargaElPortalConfigurado() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            MainActivity::class.java,
        ).apply {
            putExtra(MainActivity.EXTRA_SERVER_URL, "http://10.0.2.2:4173/")
        }

        ActivityScenario.launch<MainActivity>(intent).use { scenario ->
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
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            MainActivity::class.java,
        ).apply {
            putExtra(MainActivity.EXTRA_SERVER_URL, "http://10.0.2.2:4173/")
        }

        ActivityScenario.launch<MainActivity>(intent).use { scenario ->
            scenario.onActivity { activity ->
                assertTrue(activity.webView.settings.javaScriptEnabled)
                assertTrue(activity.webView.settings.domStorageEnabled)
                assertTrue(activity.webView.settings.databaseEnabled)
            }
        }
    }
}
