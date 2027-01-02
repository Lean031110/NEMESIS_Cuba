package cu.nemesis.cuba

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Contenedor nativo del portal. Carga la URL pública configurada en el mismo
 * WebView, sin barra de navegador ni pestañas, y conserva cookies de sesión.
 * El servidor sigue siendo la única autoridad del juego.
 */
class MainActivity : Activity() {
    companion object {
        const val EXTRA_SERVER_URL = "serverUrl"
        const val ACTION_CONFIGURE = "cu.nemesis.cuba.action.CONFIGURE"

        private const val PREFS = "nemesis"
        private const val KEY_SERVER_URL = "server_url"
        private const val STATE_SERVER_URL = "state_server_url"
        private const val TAG = "NemesisWeb"
    }

    lateinit var webView: WebView
        private set

    private lateinit var loadingOverlay: FrameLayout
    private lateinit var errorPanel: LinearLayout
    private lateinit var errorText: TextView
    private lateinit var progress: ProgressBar
    private var serverUri: Uri? = null
    private var hadMainFrameError = false
    private val pageLoadFinished = AtomicBoolean(false)
    private val pageLoadLatch = CountDownLatch(1)
    private var networkCallbackRegistered = false

    private val connectivityManager by lazy {
        getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    }

    /** Reintenta la carga cuando vuelve la red y la pantalla de error está visible. */
    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            runOnUiThread { retryWhenNetworkAvailable() }
        }
    }

    @Volatile
    private var onPageLoadedListener: (() -> Unit)? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        buildContentView()
        configureWebView()
        if (BuildConfig.DEBUG) {
            Log.i(TAG, "APK ${BuildConfig.VERSION_NAME} commit=${BuildConfig.BUILD_COMMIT}")
        }

        intent?.getStringExtra(EXTRA_SERVER_URL)?.let(::saveServerUrl)

        val restored = savedInstanceState
            ?.getString(STATE_SERVER_URL)
            ?.let { url ->
                serverUri = Uri.parse(url)
                webView.restoreState(savedInstanceState) != null
            }
            ?: false

        if (!restored) {
            val saved = savedServerUrl() ?: BuildConfig.SERVER_URL.takeIf { it.isNotBlank() }
            when {
                intent?.action == ACTION_CONFIGURE -> showServerDialog(saved, exitOnCancel = false)
                saved == null -> showServerDialog(null, exitOnCancel = true)
                else -> loadServer(saved)
            }
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,
            ) { handleBack() }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        if (this::webView.isInitialized) {
            webView.saveState(outState)
        }
        serverUri?.let { outState.putString(STATE_SERVER_URL, it.toString()) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        intent.getStringExtra(EXTRA_SERVER_URL)?.let {
            saveServerUrl(it)
            loadServer(it)
        }
        if (intent.action == ACTION_CONFIGURE) {
            showServerDialog(savedServerUrl(), exitOnCancel = false)
        }
    }

    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        handleBack()
    }

    private fun handleBack() {
        if (this::webView.isInitialized && webView.canGoBack()) {
            webView.goBack()
        } else {
            finish()
        }
    }

    override fun onResume() {
        super.onResume()
        if (this::webView.isInitialized) {
            webView.onResume()
            webView.resumeTimers()
        }
        registerConnectivity()
    }

    override fun onPause() {
        unregisterConnectivity()
        if (this::webView.isInitialized) {
            webView.onPause()
            webView.pauseTimers()
        }
        CookieManager.getInstance().flush()
        super.onPause()
    }

    private fun registerConnectivity() {
        if (networkCallbackRegistered) return
        val request = NetworkRequest.Builder()
            .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            .build()
        networkCallbackRegistered = runCatching {
            connectivityManager.registerNetworkCallback(request, networkCallback)
        }.isSuccess
    }

    private fun unregisterConnectivity() {
        if (!networkCallbackRegistered) return
        runCatching { connectivityManager.unregisterNetworkCallback(networkCallback) }
        networkCallbackRegistered = false
    }

    override fun onDestroy() {
        if (this::webView.isInitialized) {
            webView.stopLoading()
            webView.destroy()
        }
        super.onDestroy()
    }

    /** Punto de espera para la prueba instrumentada; no se usa en producción. */
    fun awaitPageLoaded(timeoutMs: Long): Boolean =
        pageLoadLatch.await(timeoutMs, TimeUnit.MILLISECONDS)

    /** Solo para pruebas instrumentadas: estado de la pantalla de error. */
    fun isShowingError(): Boolean = errorPanel.visibility == View.VISIBLE

    /**
     * Reintenta la carga si la pantalla de error está visible. La invoca el
     * callback de red al recuperar conectividad y también la prueba instrumentada.
     */
    fun retryWhenNetworkAvailable(): Boolean {
        val uri = serverUri ?: return false
        if (errorPanel.visibility != View.VISIBLE) return false
        loadServer(uri.toString())
        return true
    }

    /**
     * Solo para pruebas instrumentadas: callback que el sistema tiene registrado
     * ahora mismo, o `null` si la actividad está en pausa o el registro falló.
     * La prueba entrega `onAvailable` a este objeto, nunca llama al reintento.
     */
    fun registeredNetworkCallback(): ConnectivityManager.NetworkCallback? =
        if (networkCallbackRegistered) networkCallback else null

    /** Solo para pruebas instrumentadas: URL actual del WebView. */
    fun currentUrl(): String? = if (this::webView.isInitialized) webView.url else null

    /** Solo para pruebas instrumentadas: hay historial hacia atrás. */
    fun canNavigateBack(): Boolean = this::webView.isInitialized && webView.canGoBack()

    /**
     * Registra un observador de la primera carga. Si la página ya terminó,
     * invoca el observador de inmediato para no perder la carrera.
     */
    fun setOnPageLoadedListener(listener: () -> Unit) {
        onPageLoadedListener = listener
        if (pageLoadFinished.get()) listener()
    }

    private fun buildContentView() {
        val root = FrameLayout(this)
        root.setBackgroundColor(getColor(R.color.nemesis_canvas))
        applySystemBarInsets(root)

        webView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            setBackgroundColor(getColor(R.color.nemesis_canvas))
            overScrollMode = View.OVER_SCROLL_NEVER
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
        }
        root.addView(webView)

        loadingOverlay = FrameLayout(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            setBackgroundColor(getColor(R.color.nemesis_canvas))
        }
        val loadingBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER,
            )
        }
        progress = ProgressBar(this).apply { isIndeterminate = true }
        loadingBox.addView(progress)
        loadingBox.addView(
            TextView(this).apply {
                text = getString(R.string.loading)
                setTextColor(getColor(R.color.nemesis_text))
                textSize = 16f
                gravity = Gravity.CENTER
                setPadding(0, 24, 0, 0)
            },
        )
        loadingOverlay.addView(loadingBox)
        root.addView(loadingOverlay)

        errorPanel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(48, 48, 48, 48)
            setBackgroundColor(getColor(R.color.nemesis_canvas))
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        }
        errorPanel.addView(
            TextView(this).apply {
                text = getString(R.string.error_title)
                setTextColor(getColor(R.color.nemesis_text))
                textSize = 20f
                gravity = Gravity.CENTER
            },
        )
        errorText = TextView(this).apply {
            setTextColor(getColor(R.color.nemesis_text_muted))
            textSize = 14f
            gravity = Gravity.CENTER
            setPadding(0, 16, 0, 24)
        }
        errorPanel.addView(errorText)
        errorPanel.addView(
            Button(this).apply {
                text = getString(R.string.retry)
                setOnClickListener { serverUri?.let { loadServer(it.toString()) } }
            },
        )
        errorPanel.addView(
            Button(this).apply {
                text = getString(R.string.change_server)
                setOnClickListener { showServerDialog(savedServerUrl(), exitOnCancel = false) }
            },
        )
        root.addView(errorPanel)

        setContentView(root)
    }

    /**
     * Con `targetSdk 35` la actividad es edge-to-edge en Android 15: el
     * `WebView` se dibujaría bajo las barras del sistema y el teclado dejaría de
     * redimensionar la ventana. El relleno del contenedor mantiene el contenido
     * en el área visible e incluye el teclado y el recorte de pantalla.
     */
    @Suppress("DEPRECATION")
    private fun applySystemBarInsets(root: View) {
        root.setOnApplyWindowInsetsListener { view, insets ->
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                val visible = insets.getInsets(
                    WindowInsets.Type.systemBars() or
                        WindowInsets.Type.displayCutout() or
                        WindowInsets.Type.ime(),
                )
                view.setPadding(visible.left, visible.top, visible.right, visible.bottom)
            } else {
                view.setPadding(
                    insets.systemWindowInsetLeft,
                    insets.systemWindowInsetTop,
                    insets.systemWindowInsetRight,
                    insets.systemWindowInsetBottom,
                )
            }
            insets
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Suppress("DEPRECATION")
    private fun configureWebView() {
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, false)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            setGeolocationEnabled(false)
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            loadWithOverviewMode = false
            useWideViewPort = true
            mediaPlaybackRequiresUserGesture = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            cacheMode = WebSettings.LOAD_DEFAULT
            safeBrowsingEnabled = true
            userAgentString = "$userAgentString NemesisAndroid/${BuildConfig.VERSION_NAME}"
        }

        webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
        webView.settings.offscreenPreRaster = true
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)

        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView, newProgress: Int) {
                progress.progress = newProgress
                if (newProgress < 100 && !hadMainFrameError) {
                    loadingOverlay.visibility = View.VISIBLE
                }
            }

            override fun onConsoleMessage(consoleMessage: android.webkit.ConsoleMessage): Boolean {
                if (BuildConfig.DEBUG) {
                    Log.d(TAG, "${consoleMessage.message()} @${consoleMessage.lineNumber()}")
                }
                return true
            }
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest,
            ): Boolean = shouldOpenExternally(request.url)

            @Deprecated("Compatibilidad con WebView anteriores a API 24")
            override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean =
                shouldOpenExternally(Uri.parse(url))

            override fun onPageStarted(
                view: WebView,
                url: String,
                favicon: android.graphics.Bitmap?,
            ) {
                hadMainFrameError = false
                loadingOverlay.visibility = View.VISIBLE
                errorPanel.visibility = View.GONE
            }

            override fun onPageFinished(view: WebView, url: String) {
                if (!hadMainFrameError) {
                    loadingOverlay.visibility = View.GONE
                }
                pageLoadFinished.set(true)
                pageLoadLatch.countDown()
                onPageLoadedListener?.invoke()
            }

            override fun onReceivedError(
                view: WebView,
                request: WebResourceRequest,
                error: WebResourceError,
            ) {
                if (request.isForMainFrame) {
                    hadMainFrameError = true
                    showError(getString(R.string.error_network, error.description))
                }
            }

            override fun onReceivedHttpError(
                view: WebView,
                request: WebResourceRequest,
                errorResponse: WebResourceResponse,
            ) {
                if (request.isForMainFrame && errorResponse.statusCode >= 400) {
                    hadMainFrameError = true
                    showError(getString(R.string.error_http, errorResponse.statusCode))
                }
            }

            override fun onReceivedSslError(
                view: WebView,
                handler: SslErrorHandler,
                error: android.net.http.SslError,
            ) {
                handler.cancel()
                hadMainFrameError = true
                showError(getString(R.string.error_tls))
            }

            override fun onRenderProcessGone(
                view: WebView,
                detail: RenderProcessGoneDetail,
            ): Boolean {
                recreate()
                return true
            }
        }

        webView.setDownloadListener { url, _, _, _, _ ->
            runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
        }
    }

    private fun shouldOpenExternally(uri: Uri): Boolean {
        val current = serverUri ?: return true
        if (AppConfig.isSameOrigin(current.toString(), uri.toString())) return false
        val scheme = uri.scheme?.lowercase()
        if (scheme == "http" || scheme == "https") {
            runCatching { startActivity(Intent(Intent.ACTION_VIEW, uri)) }
        }
        return true
    }

    private fun loadServer(rawUrl: String) {
        val normalized = AppConfig.normalizeServerUrl(rawUrl, allowHttp = BuildConfig.DEBUG)
        if (normalized == null) {
            showError(getString(R.string.invalid_server))
            return
        }
        saveServerUrl(normalized)
        serverUri = Uri.parse(normalized)
        hadMainFrameError = false
        errorPanel.visibility = View.GONE
        loadingOverlay.visibility = View.VISIBLE
        webView.loadUrl(normalized)
    }

    private fun showError(message: String) {
        loadingOverlay.visibility = View.GONE
        errorPanel.visibility = View.VISIBLE
        errorText.text = message
    }

    private fun showServerDialog(current: String?, exitOnCancel: Boolean) {
        val input = EditText(this).apply {
            setText(current.orEmpty())
            hint = getString(R.string.server_hint)
            inputType = android.text.InputType.TYPE_TEXT_VARIATION_URI
            isSingleLine = true
        }
        val dialog = AlertDialog.Builder(this)
            .setTitle(R.string.server_title)
            .setMessage(R.string.server_message)
            .setView(input)
            .setPositiveButton(R.string.save, null)
            .setNegativeButton(if (exitOnCancel) R.string.exit else R.string.cancel) { _, _ ->
                if (exitOnCancel) finish() else current?.let(::loadServer)
            }
            .setCancelable(false)
            .create()
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val normalized = AppConfig.normalizeServerUrl(
                    input.text.toString(),
                    allowHttp = BuildConfig.DEBUG,
                )
                if (normalized == null) {
                    input.error = getString(R.string.invalid_server)
                    return@setOnClickListener
                }
                dialog.dismiss()
                loadServer(normalized)
            }
        }
        dialog.show()
    }

    private fun prefs() = getSharedPreferences(PREFS, MODE_PRIVATE)

    private fun savedServerUrl(): String? =
        prefs().getString(KEY_SERVER_URL, null)?.takeIf { it.isNotBlank() }

    private fun saveServerUrl(url: String) {
        val normalized = AppConfig.normalizeServerUrl(url, allowHttp = BuildConfig.DEBUG) ?: return
        prefs().edit().putString(KEY_SERVER_URL, normalized).apply()
    }
}
