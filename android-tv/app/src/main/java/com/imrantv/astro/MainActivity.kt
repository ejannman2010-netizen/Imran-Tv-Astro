package com.imrantv.astro

import android.app.UiModeManager
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.ActivityInfo
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.StateListDrawable
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.TextUtils
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.annotation.OptIn
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.hls.HlsMediaSource
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * IMRAN TV ASTRO — Native Universal Android Live TV Player (Android 9 / API 28+)
 * Runs directly using Media3 ExoPlayer HLS with zero blank-screen dependency on external WebView URLs.
 * Supports Android TV Box TX6 (D-Pad remote), Phones, Tablets & Foldables.
 */
@OptIn(UnstableApi::class)
class MainActivity : AppCompatActivity() {

    private lateinit var prefs: SharedPreferences
    private var isTvDevice = false
    private var isFullscreen = false
    private var selectedCategory = "Semua"
    private var currentChannel: TvChannel = ChannelCatalog.CHANNELS.first()
    private var usedBackupForCurrent = false
    private var autoRetryUsedForCurrent = false
    private val favoriteIds = mutableSetOf<String>()

    private var player: ExoPlayer? = null
    private lateinit var rootLayout: LinearLayout
    private lateinit var headerBar: LinearLayout
    private lateinit var categoryScroll: HorizontalScrollView
    private lateinit var categoryRow: LinearLayout
    private lateinit var contentContainer: LinearLayout
    private lateinit var sidebarScroll: ScrollView
    private lateinit var channelListLayout: LinearLayout
    private lateinit var mainPane: LinearLayout
    private lateinit var playerFrame: FrameLayout
    private lateinit var playerView: PlayerView
    private lateinit var loadingOverlay: LinearLayout
    private lateinit var statusTitleText: TextView
    private lateinit var statusDescText: TextView
    private lateinit var statusOverlay: LinearLayout
    private lateinit var retryButton: TextView
    private lateinit var portalButton: TextView
    private lateinit var infoPanel: LinearLayout
    private lateinit var infoCodeBadge: TextView
    private lateinit var infoTitle: TextView
    private lateinit var infoMeta: TextView
    private lateinit var infoDesc: TextView
    private lateinit var liveStateBadge: TextView
    private lateinit var favButton: TextView
    private lateinit var fullscreenButton: TextView
    private lateinit var clockText: TextView

    private val uiHandler = Handler(Looper.getMainLooper())
    private val clockFormat = SimpleDateFormat("HH:mm", Locale.getDefault())
    private val clockRunnable = object : Runnable {
        override fun run() {
            clockText.text = clockFormat.format(Date())
            uiHandler.postDelayed(this, 15_000L)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        prefs = getSharedPreferences("imran_tv_prefs", Context.MODE_PRIVATE)
        prefs.getStringSet("favorites", emptySet())?.let { favoriteIds.addAll(it) }
        val lastId = prefs.getString("last_channel_id", null)
        currentChannel = ChannelCatalog.CHANNELS.firstOrNull { it.id == lastId }
            ?: ChannelCatalog.CHANNELS.first()

        val uiModeManager = getSystemService(UI_MODE_SERVICE) as? UiModeManager
        isTvDevice = uiModeManager?.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION
        if (isTvDevice) {
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        }

        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        hideSystemUI()

        buildUI()
        initPlayer()
        applyResponsiveLayout()
        renderCategories()
        renderChannelList()
        playChannel(currentChannel, resetRetry = true)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (isFullscreen) {
                    toggleFullscreen(false)
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        uiHandler.post(clockRunnable)
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun roundedBg(
        fillColor: Int,
        radiusDp: Int = 10,
        strokeColor: Int = Color.TRANSPARENT,
        strokeDp: Int = 0
    ): GradientDrawable = GradientDrawable().apply {
        setColor(fillColor)
        cornerRadius = dp(radiusDp).toFloat()
        if (strokeDp > 0 && strokeColor != Color.TRANSPARENT) {
            setStroke(dp(strokeDp), strokeColor)
        }
    }

    private fun focusableBg(
        normalFill: Int,
        focusedFill: Int,
        selectedFill: Int = normalFill,
        radiusDp: Int = 10,
        normalStroke: Int = 0x26A78BFA,
        focusedStroke: Int = 0xFFC4B5FD.toInt()
    ): StateListDrawable = StateListDrawable().apply {
        addState(
            intArrayOf(android.R.attr.state_focused),
            roundedBg(focusedFill, radiusDp, focusedStroke, 2)
        )
        addState(
            intArrayOf(android.R.attr.state_pressed),
            roundedBg(focusedFill, radiusDp, focusedStroke, 2)
        )
        addState(
            intArrayOf(android.R.attr.state_selected),
            roundedBg(selectedFill, radiusDp, 0xFF8B5CF6.toInt(), 1)
        )
        addState(
            intArrayOf(),
            roundedBg(normalFill, radiusDp, normalStroke, 1)
        )
    }

    private fun makeActionButton(
        label: String,
        primary: Boolean = false,
        onClick: () -> Unit
    ): TextView = TextView(this).apply {
        text = label
        setTextColor(Color.WHITE)
        textSize = if (isTvDevice) 13f else 12f
        setTypeface(null, Typeface.BOLD)
        gravity = Gravity.CENTER
        setPadding(dp(12), dp(8), dp(12), dp(8))
        isFocusable = true
        isFocusableInTouchMode = false
        isClickable = true
        background = if (primary) {
            focusableBg(0xFF7C3AED.toInt(), 0xFF6D28D9.toInt(), 0xFF7C3AED.toInt(), 8, 0xFF8B5CF6.toInt(), 0xFFF5F3FF.toInt())
        } else {
            focusableBg(0xFF191526.toInt(), 0xFF2D1E52.toInt(), 0xFF24193D.toInt(), 8, 0x33A78BFA, 0xFFC4B5FD.toInt())
        }
        setOnClickListener { onClick() }
    }

    private fun buildUI() {
        rootLayout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(0xFF07070A.toInt())
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        // Top Header Bar
        headerBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(0xFF0D0B14.toInt())
            setPadding(dp(14), dp(10), dp(14), dp(10))
        }

        val brandBox = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }

        val logoBadge = TextView(this).apply {
            text = "TV"
            setTextColor(Color.WHITE)
            textSize = 13f
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
            background = roundedBg(0xFF7C3AED.toInt(), 8)
            val size = dp(32)
            layoutParams = LinearLayout.LayoutParams(size, size).apply {
                marginEnd = dp(10)
            }
        }

        val titleStack = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }

        val appTitle = TextView(this).apply {
            text = "IMRAN TV ASTRO"
            setTextColor(0xFFF5F3FF.toInt())
            textSize = if (isTvDevice) 18f else 15f
            setTypeface(null, Typeface.BOLD)
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }

        val appSubtitle = TextView(this).apply {
            text = "Your Entertainment, Anytime, Anywhere"
            setTextColor(0xFFA78BFA.toInt())
            textSize = 10f
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }

        titleStack.addView(appTitle)
        titleStack.addView(appSubtitle)
        brandBox.addView(logoBadge)
        brandBox.addView(titleStack)

        clockText = TextView(this).apply {
            text = clockFormat.format(Date())
            setTextColor(0xFFE9E5F5.toInt())
            textSize = if (isTvDevice) 16f else 13f
            setTypeface(Typeface.MONOSPACE, Typeface.BOLD)
            setPadding(dp(8), 0, dp(10), 0)
        }

        val webPortalTopBtn = makeActionButton("EPG / Web", primary = false) {
            openExternalUrl(BuildConfig.APP_URL)
        }

        headerBar.addView(brandBox)
        headerBar.addView(clockText)
        headerBar.addView(webPortalTopBtn)

        // Category Horizontal Bar
        categoryScroll = HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            setBackgroundColor(0xFF0A0810.toInt())
            setPadding(dp(12), dp(8), dp(12), dp(8))
        }
        categoryRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        categoryScroll.addView(categoryRow)

        // Content Container (Side-by-side on Landscape/TV, Stacked on Portrait Phone)
        contentContainer = LinearLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
            setBackgroundColor(0xFF07070A.toInt())
        }

        // Player Pane
        mainPane = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(0xFF07070A.toInt())
        }

        playerFrame = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
        }

        playerView = PlayerView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            useController = true
            keepScreenOn = true
            setShutterBackgroundColor(0xFF07070A.toInt())
            resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
            setShowBuffering(PlayerView.SHOW_BUFFERING_NEVER)
        }

        // Loading Spinner Overlay
        loadingOverlay = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(0xB307070A.toInt())
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }
        val spinner = ProgressBar(this).apply {
            indeterminateTintList = ColorStateList.valueOf(0xFFA78BFA.toInt())
        }
        val loadingLabel = TextView(this).apply {
            text = "Menyambung siaran langsung..."
            setTextColor(0xFFE9E5F5.toInt())
            textSize = 13f
            setPadding(0, dp(10), 0, 0)
        }
        loadingOverlay.addView(spinner)
        loadingOverlay.addView(loadingLabel)

        // Honest "Live tiada" Status Overlay
        statusOverlay = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(0xEE09070F.toInt())
            setPadding(dp(24), dp(20), dp(24), dp(20))
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }
        statusTitleText = TextView(this).apply {
            text = "Live tiada"
            setTextColor(0xFFF5F3FF.toInt())
            textSize = if (isTvDevice) 24f else 20f
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
        }
        statusDescText = TextView(this).apply {
            setTextColor(0xFFB7B0CC.toInt())
            textSize = if (isTvDevice) 14f else 12f
            gravity = Gravity.CENTER
            setPadding(0, dp(8), 0, dp(16))
        }
        val overlayActions = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
        }
        retryButton = makeActionButton("Cuba Semula", primary = true) {
            playChannel(currentChannel, resetRetry = true)
        }
        portalButton = makeActionButton("Buka Portal Rasmi", primary = false) {
            currentChannel.officialPortal?.let { openExternalUrl(it) }
        }.apply {
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { marginStart = dp(10) }
            layoutParams = lp
        }
        overlayActions.addView(retryButton)
        overlayActions.addView(portalButton)
        statusOverlay.addView(statusTitleText)
        statusOverlay.addView(statusDescText)
        statusOverlay.addView(overlayActions)

        playerFrame.addView(playerView)
        playerFrame.addView(loadingOverlay)
        playerFrame.addView(statusOverlay)

        // Channel Info Panel below player
        infoPanel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(0xFF0E0C16.toInt())
            setPadding(dp(14), dp(10), dp(14), dp(12))
        }

        val infoTopRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }

        infoCodeBadge = TextView(this).apply {
            setTextColor(Color.WHITE)
            textSize = 11f
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
            setPadding(dp(10), dp(6), dp(10), dp(6))
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { marginEnd = dp(10) }
        }

        val infoTextCol = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }

        infoTitle = TextView(this).apply {
            setTextColor(0xFFF5F3FF.toInt())
            textSize = if (isTvDevice) 19f else 15f
            setTypeface(null, Typeface.BOLD)
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }

        infoMeta = TextView(this).apply {
            setTextColor(0xFFA59DBF.toInt())
            textSize = 11f
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }

        infoTextCol.addView(infoTitle)
        infoTextCol.addView(infoMeta)

        liveStateBadge = TextView(this).apply {
            text = "LIVE"
            setTextColor(Color.WHITE)
            textSize = 10f
            setTypeface(null, Typeface.BOLD)
            setPadding(dp(8), dp(4), dp(8), dp(4))
            background = roundedBg(0xFFDC2626.toInt(), 6)
        }

        infoTopRow.addView(infoCodeBadge)
        infoTopRow.addView(infoTextCol)
        infoTopRow.addView(liveStateBadge)

        infoDesc = TextView(this).apply {
            setTextColor(0xFFC2BAD8.toInt())
            textSize = if (isTvDevice) 13f else 11f
            maxLines = 2
            ellipsize = TextUtils.TruncateAt.END
            setPadding(0, dp(6), 0, dp(10))
        }

        val controlRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }

        val prevBtn = makeActionButton("◀ Sebelum", primary = false) { switchRelative(-1) }
        val nextBtn = makeActionButton("Seterusnya ▶", primary = false) { switchRelative(1) }.apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { marginStart = dp(8) }
        }
        favButton = makeActionButton("☆ Kegemaran", primary = false) { toggleFavorite() }.apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { marginStart = dp(8) }
        }
        fullscreenButton = makeActionButton("Skrin Penuh", primary = true) {
            toggleFullscreen(!isFullscreen)
        }.apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { marginStart = dp(8) }
        }

        controlRow.addView(prevBtn)
        controlRow.addView(nextBtn)
        controlRow.addView(favButton)
        controlRow.addView(fullscreenButton)

        val controlScroll = HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            addView(controlRow)
        }

        infoPanel.addView(infoTopRow)
        infoPanel.addView(infoDesc)
        infoPanel.addView(controlScroll)

        mainPane.addView(playerFrame)
        mainPane.addView(infoPanel)

        // Channel Sidebar / List
        sidebarScroll = ScrollView(this).apply {
            setBackgroundColor(0xFF0A0812.toInt())
        }
        channelListLayout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(10), dp(10), dp(10), dp(18))
        }
        sidebarScroll.addView(channelListLayout)

        contentContainer.addView(mainPane)
        contentContainer.addView(sidebarScroll)

        rootLayout.addView(headerBar)
        rootLayout.addView(categoryScroll)
        rootLayout.addView(contentContainer)
        setContentView(rootLayout)
    }

    private fun applyResponsiveLayout() {
        val isLandscape = resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
        val sideBySide = isTvDevice || isLandscape

        contentContainer.removeAllViews()
        if (isFullscreen) {
            headerBar.visibility = View.GONE
            categoryScroll.visibility = View.GONE
            infoPanel.visibility = View.GONE
            sidebarScroll.visibility = View.GONE
            mainPane.layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            playerFrame.layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            contentContainer.addView(mainPane)
            return
        }

        headerBar.visibility = View.VISIBLE
        categoryScroll.visibility = View.VISIBLE
        infoPanel.visibility = View.VISIBLE
        sidebarScroll.visibility = View.VISIBLE

        if (sideBySide) {
            contentContainer.orientation = LinearLayout.HORIZONTAL
            val sidebarWidth = dp(if (isTvDevice) 310 else 260)
            sidebarScroll.layoutParams = LinearLayout.LayoutParams(
                sidebarWidth,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            mainPane.layoutParams = LinearLayout.LayoutParams(
                0,
                ViewGroup.LayoutParams.MATCH_PARENT,
                1f
            )
            playerFrame.layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
            contentContainer.addView(sidebarScroll)
            contentContainer.addView(mainPane)
        } else {
            contentContainer.orientation = LinearLayout.VERTICAL
            val playerHeight = (resources.displayMetrics.widthPixels * 9) / 16
            mainPane.layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
            playerFrame.layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                playerHeight
            )
            sidebarScroll.layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
            contentContainer.addView(mainPane)
            contentContainer.addView(sidebarScroll)
        }
    }

    private fun initPlayer() {
        player = ExoPlayer.Builder(this).build().also { exo ->
            playerView.player = exo
            exo.addListener(object : Player.Listener {
                override fun onPlaybackStateChanged(playbackState: Int) {
                    when (playbackState) {
                        Player.STATE_BUFFERING -> {
                            if (statusOverlay.visibility != View.VISIBLE) {
                                loadingOverlay.visibility = View.VISIBLE
                            }
                            setLiveBadgeState("MEMUAT", 0xFF7C3AED.toInt())
                        }
                        Player.STATE_READY -> {
                            loadingOverlay.visibility = View.GONE
                            statusOverlay.visibility = View.GONE
                            setLiveBadgeState("LIVE", 0xFFDC2626.toInt())
                        }
                        Player.STATE_ENDED -> {
                            loadingOverlay.visibility = View.GONE
                            showStreamUnavailable(
                                "Live tiada",
                                "Siaran langsung telah tamat buat masa ini. Cuba semula sebentar lagi."
                            )
                        }
                        else -> Unit
                    }
                }

                override fun onPlayerError(error: PlaybackException) {
                    loadingOverlay.visibility = View.GONE
                    val backup = currentChannel.backupUrl
                    if (!backup.isNullOrBlank() && !usedBackupForCurrent) {
                        usedBackupForCurrent = true
                        startHlsStream(backup, currentChannel.referer)
                        return
                    }
                    if (!autoRetryUsedForCurrent) {
                        autoRetryUsedForCurrent = true
                        uiHandler.postDelayed({
                            if (!isFinishing && !isDestroyed) {
                                startHlsStream(currentChannel.streamUrl, currentChannel.referer)
                            }
                        }, 1500L)
                        return
                    }
                    showStreamUnavailable(
                        "Live tiada",
                        "Saluran ${currentChannel.name} tidak tersedia sekarang, telah tamat siaran atau memerlukan IP Malaysia."
                    )
                }
            })
        }
    }

    private fun startHlsStream(url: String, referer: String?) {
        try {
            val headers = mutableMapOf<String, String>()
            if (!referer.isNullOrBlank()) {
                headers["Referer"] = referer
                val uri = Uri.parse(referer)
                if (!uri.scheme.isNullOrBlank() && !uri.host.isNullOrBlank()) {
                    headers["Origin"] = "${uri.scheme}://${uri.host}"
                }
            }
            val dataSourceFactory = DefaultHttpDataSource.Factory()
                .setUserAgent("ImranTvAstro/1.1 Android")
                .setConnectTimeoutMs(12_000)
                .setReadTimeoutMs(15_000)
                .setAllowCrossProtocolRedirects(true)
                .setDefaultRequestProperties(headers)

            val mediaSource = HlsMediaSource.Factory(dataSourceFactory)
                .setAllowChunklessPreparation(true)
                .createMediaSource(MediaItem.fromUri(url))

            player?.apply {
                stop()
                setMediaSource(mediaSource)
                prepare()
                playWhenReady = true
            }
        } catch (_: Exception) {
            loadingOverlay.visibility = View.GONE
            showStreamUnavailable(
                "Live tiada",
                "Tidak dapat memainkan pautan siaran ini pada peranti semasa."
            )
        }
    }

    private fun playChannel(channel: TvChannel, resetRetry: Boolean) {
        currentChannel = channel
        prefs.edit().putString("last_channel_id", channel.id).apply()

        if (resetRetry) {
            usedBackupForCurrent = false
            autoRetryUsedForCurrent = false
        }

        infoCodeBadge.text = channel.shortCode
        infoCodeBadge.background = roundedBg(channel.accentHex, 8)
        infoTitle.text = "${channel.number}  ${channel.name}"
        infoMeta.text = "${channel.category} • ${channel.country} • ${channel.language} • ${channel.resolution}"
        infoDesc.text = channel.description
        updateFavoriteButtonLabel()
        renderChannelList(focusCurrent = isTvDevice && !isFullscreen)

        if (channel.isPortalOnly) {
            player?.stop()
            loadingOverlay.visibility = View.GONE
            showStreamUnavailable(
                "Live tiada (Portal Rasmi)",
                "${channel.name} disiarkan terus di laman rasmi penyiar. Tekan Buka Portal Rasmi untuk menonton.",
                hideRetry = true
            )
            return
        }

        statusOverlay.visibility = View.GONE
        loadingOverlay.visibility = View.VISIBLE
        setLiveBadgeState("MEMUAT", 0xFF7C3AED.toInt())
        startHlsStream(channel.streamUrl, channel.referer)
    }

    private fun showStreamUnavailable(title: String, message: String, hideRetry: Boolean = false) {
        statusTitleText.text = title
        statusDescText.text = message
        retryButton.visibility = if (hideRetry) View.GONE else View.VISIBLE
        portalButton.visibility = if (!currentChannel.officialPortal.isNullOrBlank()) View.VISIBLE else View.GONE
        statusOverlay.visibility = View.VISIBLE
        setLiveBadgeState("Live tiada", 0xFF475569.toInt())
    }

    private fun setLiveBadgeState(label: String, color: Int) {
        liveStateBadge.text = label
        liveStateBadge.background = roundedBg(color, 6)
    }

    private fun filteredChannels(): List<TvChannel> = when (selectedCategory) {
        "Semua" -> ChannelCatalog.CHANNELS
        "Kegemaran" -> ChannelCatalog.CHANNELS.filter { favoriteIds.contains(it.id) }
        else -> ChannelCatalog.CHANNELS.filter { it.category == selectedCategory }
    }

    private fun switchRelative(delta: Int) {
        val list = filteredChannels().ifEmpty { ChannelCatalog.CHANNELS }
        val idx = list.indexOfFirst { it.id == currentChannel.id }
        val nextIdx = if (idx == -1) 0 else (idx + delta + list.size) % list.size
        playChannel(list[nextIdx], resetRetry = true)
    }

    private fun toggleFavorite() {
        if (favoriteIds.contains(currentChannel.id)) {
            favoriteIds.remove(currentChannel.id)
        } else {
            favoriteIds.add(currentChannel.id)
        }
        prefs.edit().putStringSet("favorites", HashSet(favoriteIds)).apply()
        updateFavoriteButtonLabel()
        if (selectedCategory == "Kegemaran") {
            renderChannelList()
        }
    }

    private fun updateFavoriteButtonLabel() {
        favButton.text = if (favoriteIds.contains(currentChannel.id)) "★ Kegemaran" else "☆ Kegemaran"
    }

    private fun toggleFullscreen(enable: Boolean) {
        isFullscreen = enable
        fullscreenButton.text = if (enable) "Keluar Skrin Penuh" else "Skrin Penuh"
        if (!isTvDevice) {
            requestedOrientation = if (enable) {
                ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            } else {
                ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR
            }
        }
        applyResponsiveLayout()
        hideSystemUI()
    }

    private fun renderCategories() {
        categoryRow.removeAllViews()
        ChannelCatalog.CATEGORIES.forEach { cat ->
            val btn = TextView(this).apply {
                text = cat
                textSize = if (isTvDevice) 13f else 12f
                setTypeface(null, Typeface.BOLD)
                val active = cat == selectedCategory
                setTextColor(if (active) Color.WHITE else 0xFFC5BED9.toInt())
                setPadding(dp(14), dp(7), dp(14), dp(7))
                isFocusable = true
                isClickable = true
                isSelected = active
                background = focusableBg(
                    normalFill = 0xFF14111F.toInt(),
                    focusedFill = 0xFF3B1F7A.toInt(),
                    selectedFill = 0xFF6D28D9.toInt(),
                    radiusDp = 18
                )
                layoutParams = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                ).apply { marginEnd = dp(8) }
                setOnClickListener {
                    selectedCategory = cat
                    renderCategories()
                    renderChannelList()
                }
            }
            categoryRow.addView(btn)
        }
    }

    private fun renderChannelList(focusCurrent: Boolean = false) {
        channelListLayout.removeAllViews()
        var viewToFocus: View? = null
        val list = filteredChannels()
        if (list.isEmpty()) {
            val empty = TextView(this).apply {
                text = "Tiada saluran kegemaran lagi.\nTekan ☆ Kegemaran pada mana-mana saluran."
                setTextColor(0xFFA59DBF.toInt())
                textSize = 13f
                gravity = Gravity.CENTER
                setPadding(dp(16), dp(32), dp(16), dp(32))
            }
            channelListLayout.addView(empty)
            return
        }

        list.forEach { ch ->
            val isCurrent = ch.id == currentChannel.id
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(dp(10), dp(10), dp(10), dp(10))
                isFocusable = true
                isClickable = true
                isSelected = isCurrent
                background = focusableBg(
                    normalFill = 0xFF120F1C.toInt(),
                    focusedFill = 0xFF2B1B54.toInt(),
                    selectedFill = 0xFF221640.toInt(),
                    radiusDp = 10
                )
                layoutParams = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                ).apply { bottomMargin = dp(8) }
                setOnClickListener { playChannel(ch, resetRetry = true) }
            }

            val badge = TextView(this).apply {
                text = ch.shortCode
                setTextColor(Color.WHITE)
                textSize = 9.5f
                setTypeface(null, Typeface.BOLD)
                gravity = Gravity.CENTER
                background = roundedBg(ch.accentHex, 8)
                layoutParams = LinearLayout.LayoutParams(dp(50), dp(36)).apply {
                    marginEnd = dp(10)
                }
            }

            val textCol = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            }

            val nameView = TextView(this).apply {
                text = "${ch.number} • ${ch.name}"
                setTextColor(if (isCurrent) 0xFFE9D5FF.toInt() else 0xFFF5F3FF.toInt())
                textSize = if (isTvDevice) 14f else 13f
                setTypeface(null, Typeface.BOLD)
                maxLines = 1
                ellipsize = TextUtils.TruncateAt.END
            }

            val subView = TextView(this).apply {
                text = if (ch.isPortalOnly) "${ch.category} • Portal Rasmi" else "${ch.category} • ${ch.resolution}"
                setTextColor(0xFF9F96B8.toInt())
                textSize = 11f
                maxLines = 1
                ellipsize = TextUtils.TruncateAt.END
            }

            textCol.addView(nameView)
            textCol.addView(subView)

            val starOrStatus = TextView(this).apply {
                text = if (favoriteIds.contains(ch.id)) "★" else if (ch.isPortalOnly) "WEB" else "LIVE"
                setTextColor(
                    when {
                        favoriteIds.contains(ch.id) -> 0xFFFBBF24.toInt()
                        ch.isPortalOnly -> 0xFF94A3B8.toInt()
                        else -> 0xFFFCA5A5.toInt()
                    }
                )
                textSize = if (favoriteIds.contains(ch.id)) 14f else 9f
                setTypeface(null, Typeface.BOLD)
            }

            card.addView(badge)
            card.addView(textCol)
            card.addView(starOrStatus)
            channelListLayout.addView(card)
            if (isCurrent) {
                viewToFocus = card
            }
        }
        if (focusCurrent) {
            viewToFocus?.post { viewToFocus?.requestFocus() }
        }
    }

    private fun openExternalUrl(url: String) {
        try {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
        } catch (_: Exception) {
            // No external browser available on device
        }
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
                KeyEvent.KEYCODE_CHANNEL_UP, KeyEvent.KEYCODE_PAGE_UP -> {
                    switchRelative(-1)
                    return true
                }
                KeyEvent.KEYCODE_CHANNEL_DOWN, KeyEvent.KEYCODE_PAGE_DOWN -> {
                    switchRelative(1)
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> {
                    player?.let {
                        if (it.isPlaying) it.pause() else it.play()
                    }
                    return true
                }
            }
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        applyResponsiveLayout()
        hideSystemUI()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemUI()
    }

    override fun onStart() {
        super.onStart()
        if (!currentChannel.isPortalOnly && statusOverlay.visibility != View.VISIBLE) {
            player?.playWhenReady = true
        }
    }

    override fun onStop() {
        super.onStop()
        player?.playWhenReady = false
    }

    override fun onDestroy() {
        uiHandler.removeCallbacks(clockRunnable)
        player?.release()
        player = null
        super.onDestroy()
    }
}
