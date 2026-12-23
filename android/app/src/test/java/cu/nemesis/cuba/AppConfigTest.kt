package cu.nemesis.cuba

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class AppConfigTest {
    @Test
    fun normalizaHttpsYConservaRuta() {
        assertEquals(
            "https://juego.ejemplo.com/portal/",
            AppConfig.normalizeServerUrl("https://juego.ejemplo.com/portal", allowHttp = false),
        )
    }

    @Test
    fun anadeHttpsCuandoFaltaElEsquema() {
        assertEquals(
            "https://juego.ejemplo.com/",
            AppConfig.normalizeServerUrl("juego.ejemplo.com", allowHttp = false),
        )
    }

    @Test
    fun rechazaHttpEnProduccion() {
        assertNull(AppConfig.normalizeServerUrl("http://juego.ejemplo.com", allowHttp = false))
    }

    @Test
    fun aceptaHttpSoloEnDebug() {
        assertEquals(
            "http://10.0.2.2:4173/",
            AppConfig.normalizeServerUrl("http://10.0.2.2:4173", allowHttp = true),
        )
    }

    @Test
    fun rechazaEsquemasPeligrosos() {
        assertNull(AppConfig.normalizeServerUrl("javascript:alert(1)", allowHttp = false))
        assertNull(AppConfig.normalizeServerUrl("file:///sdcard/index.html", allowHttp = false))
    }

    @Test
    fun rechazaCredencialesConsultaYFragmento() {
        assertNull(AppConfig.normalizeServerUrl("https://user:pass@juego.ejemplo.com", allowHttp = false))
        assertNull(AppConfig.normalizeServerUrl("https://juego.ejemplo.com/?x=1", allowHttp = false))
        assertNull(AppConfig.normalizeServerUrl("https://juego.ejemplo.com/#inicio", allowHttp = false))
    }

    @Test
    fun rechazaVacioYEspacios() {
        assertNull(AppConfig.normalizeServerUrl("", allowHttp = true))
        assertNull(AppConfig.normalizeServerUrl("https://juego ejemplo.com", allowHttp = false))
    }
}
