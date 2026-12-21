package com.imrantv.astro

import android.annotation.SuppressLint
import android.app.UiModeManager
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.net.Uri
import android.os.Bundle
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ProgressBar
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

/**
 * IMRAN TV ASTRO — Universal Android App (Android 9 / API 28+)
 * Supports Android Phones, Tablets, Foldables & Android TV Boxes (TX6)
 */
class MainActivity : AppCompatActivity() {

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private lateinit var progressBar: ProgressBar
    private var fullscreenView: View? = null
    private var fullscreenCallback: WebChromeClient.CustomViewCallback? = null
    private var isTvDevice = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val uiModeManager = getSystemService(UI_MODE_SERVICE) as? UiModeManager
        isTvDevice = uiModeManager?.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION
        if (isTvDevice) {
            // TV devices stay in landscape automatically
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        }

        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        hideSystemUI()

        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(0xFF07070A.toInt())
        }

        val barHeightPx = (3 * resources.displayMetrics.density).toInt().coerceAtLeast(4)
        progressBar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            progressTintList = ColorStateList.valueOf(0xFF7C3AED.toInt())
            progressBackgroundTintList = ColorStateList.valueOf(0xFF1A1628.toInt())
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                barHeightPx
            )
            visibility = View.VISIBLE
        }

        webView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(0xFF07070A.toInt())
            isFocusable = true
            isFocusableInTouchMode = true

            val cookies = CookieManager.getInstance()
            cookies.setAcceptCookie(true)
            cookies.setAcceptThirdPartyCookies(this, true)

            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                mediaPlaybackRequiresUserGesture = false
                mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
                cacheMode = WebSettings.LOAD_DEFAULT
                useWideViewPort = true
                loadWithOverviewMode = true
                setSupportZoom(false)
                builtInZoomControls = false
                displayZoomControls = false
                allowFileAccess = true
                userAgentString = "$userAgentString ImranTvAstro/1.1 Android"
            }

            setDownloadListener { url, _, _, _, _ ->
                openExternalUrl(url)
            }

            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?
                ): Boolean {
                    val uri = request?.url ?: return false
                    val urlStr = uri.toString()
                    val scheme = uri.scheme?.lowercase() ?: ""
                    if (scheme == "imran-open") {
                        openExternalUrl(BuildConfig.APP_URL)
                        return true
                    }
                    if (scheme != "http" && scheme != "https") {
                        openExternalUrl(urlStr)
                        return true
                    }
                    // Open external broadcaster portals & downloads outside WebView
                    val appHost = Uri.parse(BuildConfig.APP_URL).host ?: ""
                    val targetHost = uri.host ?: ""
                    if (
                        urlStr.contains("/api/downloads/") ||
                        (appHost.isNotEmpty() && targetHost.isNotEmpty() && !targetHost.equals(appHost, ignoreCase = true) && !targetHost.endsWith("google.com"))
                    ) {
                        openExternalUrl(urlStr)
                        return true
                    }
                    return false
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    progressBar.visibility = View.GONE
                    super.onPageFinished(view, url)
                }

                override fun onReceivedError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    error: WebResourceError?
                ) {
                    if (request?.isForMainFrame == true) {
                        showOfflineFallback(view)
                    }
                }

                override fun onReceivedHttpError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    errorResponse: WebResourceResponse?
                ) {
                    if (request?.isForMainFrame == true && (errorResponse?.statusCode ?: 200) >= 500) {
                        showOfflineFallback(view)
                    }
                }
            }

            webChromeClient = object : WebChromeClient() {
                override fun onProgressChanged(view: WebView?, newProgress: Int) {
                    progressBar.progress = newProgress
                    progressBar.visibility = if (newProgress in 1..99) View.VISIBLE else View.GONE
                }

                override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                    if (view == null) return
                    if (fullscreenView != null) {
                        callback?.onCustomViewHidden()
                        return
                    }
                    fullscreenView = view
                    fullscreenCallback = callback
                    rootContainer.addView(
                        view,
                        FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT
                        )
                    )
                    webView.visibility = View.GONE
                    if (!isTvDevice) {
                        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                    }
                    hideSystemUI()
                }

                override fun onHideCustomView() {
                    exitFullscreenVideo()
                }
            }
        }

        rootContainer.addView(webView)
        rootContainer.addView(progressBar)
        setContentView(rootContainer)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (fullscreenView != null) {
                    exitFullscreenVideo()
                } else if (isTvDevice) {
                    webView.evaluateJavascript(
                        "window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));",
                        null
                    )
                } else if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        try {
            webView.loadUrl(BuildConfig.APP_URL)
        } catch (_: Exception) {
            showOfflineFallback(webView)
        }
        webView.requestFocus()
    }

    private fun openExternalUrl(url: String) {
        try {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            startActivity(intent)
        } catch (_: Exception) {
            // No handler available
        }
    }

    private fun exitFullscreenVideo() {
        val view = fullscreenView ?: return
        rootContainer.removeView(view)
        fullscreenView = null
        fullscreenCallback?.onCustomViewHidden()
        fullscreenCallback = null
        webView.visibility = View.VISIBLE
        if (!isTvDevice) {
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR
        }
        hideSystemUI()
    }

    private fun showOfflineFallback(view: WebView?) {
        progressBar.visibility = View.GONE
        val safeUrl = BuildConfig.APP_URL.replace("'", "").replace("\"", "")
        view?.loadDataWithBaseURL(
            null,
            """
            <html>
            <head><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
            <body style="background:#07070A;color:#F5F3FF;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;text-align:center;padding:24px;box-sizing:border-box;">
              <div style="max-width:420px;">
                <h2 style="color:#A78BFA;margin:0 0 10px 0;font-size:24px;">IMRAN TV ASTRO</h2>
                <p style="color:#B0A8C5;font-size:15px;line-height:1.5;margin:0 0 20px 0;">
                  Sambungan internet terputus atau pelayan sedang dimulakan. Sila cuba semula atau buka dalam pelayar.
                </p>
                <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
                  <button onclick="location.href='$safeUrl'" style="padding:12px 24px;border:none;border-radius:10px;background:#7C3AED;color:#fff;font-size:15px;font-weight:bold;">Cuba Semula</button>
                  <a href="imran-open://browser" style="display:inline-block;padding:12px 20px;border:1px solid #7C3AED;border-radius:10px;color:#C4B5FD;font-size:14px;text-decoration:none;">Buka di Pelayar</a>
                </div>
              </div>
            </body>
            </html>
            """.trimIndent(),
            "text/html",
            "UTF-8",
            null
        )
    }

    private fun hideSystemUI() {
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controller.hide(WindowInsetsCompat.Type.systemBars())
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN) {
            when (event.keyCode) {
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> {
                    webView.evaluateJavascript(
                        "window.dispatchEvent(new KeyboardEvent('keydown',{key:'MediaPlayPause',bubbles:true}));",
                        null
                    )
                    return true
                }
                KeyEvent.KEYCODE_HOME -> {
                    webView.evaluateJavascript(
                        "window.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true}));",
                        null
                    )
                    return super.dispatchKeyEvent(event)
                }
            }
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemUI()
    }

    override fun onPause() {
        super.onPause()
        webView.onPause()
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
    }

    override fun onDestroy() {
        fullscreenCallback?.onCustomViewHidden()
        webView.destroy()
        super.onDestroy()
    }
}
