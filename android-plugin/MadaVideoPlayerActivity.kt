package com.mirva.mada

import android.app.Activity
import android.content.Intent
import android.content.pm.ActivityInfo
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.annotation.OptIn
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import java.io.File

/**
 * Native AndroidX Media3 (ExoPlayer) fullscreen video player Activity.
 * - Accepts MediaStore `content://` URIs directly (zero `_capacitor_file_` / EACCES failures).
 * - Supports multi-GB range seeking, moov-at-end MP4s, MKV, and hardware H.264/HEVC decoding.
 * - Supports sidecar `.srt` / `.vtt` subtitles and clean Back navigation returning resume state.
 * - Provides a one-tap "فتح بمشغّل النظام" fallback for exotic audio codecs (AC3/EAC3/DTS).
 */
@OptIn(UnstableApi::class)
class MadaVideoPlayerActivity : AppCompatActivity() {

    companion object {
        const val EXTRA_URI = "extra_video_uri"
        const val EXTRA_CONTENT_URI = "extra_video_content_uri"
        const val EXTRA_FILE_PATH = "extra_video_file_path"
        const val EXTRA_TITLE = "extra_video_title"
        const val EXTRA_MIME_TYPE = "extra_video_mime_type"
        const val EXTRA_START_POSITION_MS = "extra_video_start_position_ms"
        const val EXTRA_PLAYBACK_RATE = "extra_video_playback_rate"
        const val EXTRA_SUBTITLE_URI = "extra_video_subtitle_uri"
        const val EXTRA_SUBTITLE_TEXT = "extra_video_subtitle_text"
        const val EXTRA_TRACK_ID = "extra_video_track_id"

        const val RESULT_TRACK_ID = "result_track_id"
        const val RESULT_POSITION_MS = "result_position_ms"
        const val RESULT_DURATION_MS = "result_duration_ms"
        const val RESULT_PLAYBACK_RATE = "result_playback_rate"
        const val RESULT_ENDED = "result_ended"
        const val RESULT_ERROR = "result_error"
    }

    private var player: ExoPlayer? = null
    private lateinit var playerView: PlayerView
    private lateinit var topBar: LinearLayout
    private lateinit var errorOverlay: LinearLayout
    private lateinit var errorDetailText: TextView

    private var activeUri: Uri? = null
    private var activeMimeType: String = "video/*"
    private var activeTitle: String = ""
    private var activeTrackId: String = ""
    private var startPositionMs: Long = 0L
    private var currentPlaybackRate: Float = 1.0f

    private var lastPositionMs: Long = 0L
    private var lastDurationMs: Long = 0L
    private var didEnd: Boolean = false
    private var lastErrorMessage: String? = null
    private var hasFinishedWithResult: Boolean = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        window.statusBarColor = Color.BLACK
        window.navigationBarColor = Color.BLACK
        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        hideSystemBars()

        activeTrackId = intent.getStringExtra(EXTRA_TRACK_ID).orEmpty()
        activeTitle = intent.getStringExtra(EXTRA_TITLE).orEmpty().ifBlank { "MADA Video" }
        activeMimeType = intent.getStringExtra(EXTRA_MIME_TYPE).orEmpty().ifBlank { "video/*" }
        startPositionMs = intent.getLongExtra(EXTRA_START_POSITION_MS, 0L).coerceAtLeast(0L)
        currentPlaybackRate = intent.getFloatExtra(EXTRA_PLAYBACK_RATE, 1.0f).coerceIn(0.25f, 4.0f)
        lastPositionMs = startPositionMs

        val contentUriStr = intent.getStringExtra(EXTRA_CONTENT_URI).orEmpty().trim()
        val rawUriStr = intent.getStringExtra(EXTRA_URI).orEmpty().trim()
        val filePath = intent.getStringExtra(EXTRA_FILE_PATH).orEmpty().trim()

        activeUri = resolvePlayableUri(contentUriStr, filePath, rawUriStr)

        val root = FrameLayout(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.BLACK)
        }

        playerView = PlayerView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.BLACK)
            useController = true
            setShowSubtitleButton(true)
            setShowFastForwardButton(true)
            setShowRewindButton(true)
            setControllerAutoShow(true)
            controllerShowTimeoutMs = 3500
            setControllerVisibilityListener(PlayerView.ControllerVisibilityListener { visibility ->
                if (::topBar.isInitialized && errorOverlay.visibility != View.VISIBLE) {
                    topBar.visibility = visibility
                }
            })
        }
        root.addView(playerView)

        topBar = buildTopBar(activeTitle)
        root.addView(topBar)

        errorOverlay = buildErrorOverlay()
        root.addView(errorOverlay)

        setContentView(root)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                finishWithResult()
            }
        })

        val uriToPlay = activeUri
        if (uriToPlay == null) {
            showPlaybackError("NO_PLAYABLE_URI", "تعذر تحديد رابط قابل للتشغيل لهذا الملف.")
            return
        }

        initPlayer(
            uri = uriToPlay,
            filePath = filePath,
            subtitleUriStr = intent.getStringExtra(EXTRA_SUBTITLE_URI).orEmpty().trim(),
            subtitleText = intent.getStringExtra(EXTRA_SUBTITLE_TEXT).orEmpty()
        )
    }

    private fun resolvePlayableUri(contentUriStr: String, filePath: String, rawUriStr: String): Uri? {
        if (contentUriStr.startsWith("content://")) {
            return Uri.parse(contentUriStr)
        }
        if (rawUriStr.startsWith("content://")) {
            return Uri.parse(rawUriStr)
        }
        if (filePath.isNotBlank()) {
            val f = File(filePath)
            if (f.exists() && f.canRead()) {
                return Uri.fromFile(f)
            }
        }
        if (rawUriStr.startsWith("file://") || rawUriStr.startsWith("http://") || rawUriStr.startsWith("https://")) {
            return Uri.parse(rawUriStr)
        }
        return null
    }

    private fun buildTopBar(title: String): LinearLayout {
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(12), dp(10), dp(12), dp(12))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.TOP
            )
            background = GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                intArrayOf(Color.argb(215, 0, 0, 0), Color.TRANSPARENT)
            )
        }

        val backBtn = makePillButton("←", Color.argb(150, 24, 24, 27), Color.WHITE, dp(14), dp(8)).apply {
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            contentDescription = "Back"
            setOnClickListener { finishWithResult() }
        }
        bar.addView(backBtn)

        val titleView = TextView(this).apply {
            text = title
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            typeface = Typeface.DEFAULT_BOLD
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            setPadding(dp(12), 0, dp(12), 0)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        bar.addView(titleView)

        val openExternalBtn = makePillButton(
            "فتح بمشغّل النظام",
            Color.argb(180, 16, 185, 129),
            Color.WHITE,
            dp(12),
            dp(7)
        ).apply {
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setOnClickListener { openInSystemPlayer() }
        }
        bar.addView(openExternalBtn)

        return bar
    }

    private fun buildErrorOverlay(): LinearLayout {
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            visibility = View.GONE
            setBackgroundColor(Color.argb(235, 9, 9, 11))
            setPadding(dp(24), dp(24), dp(24), dp(24))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        val heading = TextView(this).apply {
            text = "تعذر تشغيل هذا الفيديو داخل المشغّل الأصلي (Media3)"
            setTextColor(Color.rgb(251, 113, 133))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
        }
        container.addView(heading)

        errorDetailText = TextView(this).apply {
            setTextColor(Color.rgb(212, 212, 216))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            gravity = Gravity.CENTER
            setPadding(0, dp(10), 0, dp(18))
        }
        container.addView(errorDetailText)

        val buttonsRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
        }

        val systemBtn = makePillButton(
            "فتح بمشغّل النظام",
            Color.rgb(16, 185, 129),
            Color.WHITE,
            dp(18),
            dp(10)
        ).apply {
            setOnClickListener { openInSystemPlayer() }
        }
        buttonsRow.addView(systemBtn)

        val spacer = View(this).apply {
            layoutParams = LinearLayout.LayoutParams(dp(12), 1)
        }
        buttonsRow.addView(spacer)

        val backBtn = makePillButton(
            "رجوع إلى مدى",
            Color.rgb(39, 39, 42),
            Color.WHITE,
            dp(18),
            dp(10)
        ).apply {
            setOnClickListener { finishWithResult() }
        }
        buttonsRow.addView(backBtn)

        container.addView(buttonsRow)
        return container
    }

    private fun makePillButton(
        label: String,
        bgColor: Int,
        fgColor: Int,
        padH: Int,
        padV: Int
    ): TextView {
        return TextView(this).apply {
            text = label
            setTextColor(fgColor)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setPadding(padH, padV, padH, padV)
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = dp(999).toFloat()
                setColor(bgColor)
            }
            isClickable = true
            isFocusable = true
        }
    }

    private fun initPlayer(
        uri: Uri,
        filePath: String,
        subtitleUriStr: String,
        subtitleText: String
    ) {
        val loadControl = DefaultLoadControl.Builder()
            .setBufferDurationsMs(15_000, 60_000, 1_500, 3_000)
            .build()

        val exo = ExoPlayer.Builder(this)
            .setLoadControl(loadControl)
            .build()

        exo.setAudioAttributes(
            AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
                .build(),
            true
        )
        exo.setHandleAudioBecomingNoisy(true)

        val mediaItemBuilder = MediaItem.Builder().setUri(uri)
        if (activeMimeType.isNotBlank() && activeMimeType != "video/*") {
            mediaItemBuilder.setMimeType(activeMimeType)
        }

        val subtitleConfigs = buildSubtitleConfigurations(filePath, subtitleUriStr, subtitleText)
        if (subtitleConfigs.isNotEmpty()) {
            mediaItemBuilder.setSubtitleConfigurations(subtitleConfigs)
        }

        exo.setMediaItem(mediaItemBuilder.build())
        exo.playbackParameters = PlaybackParameters(currentPlaybackRate)
        if (startPositionMs > 0L) {
            exo.seekTo(startPositionMs)
        }

        exo.addListener(object : Player.Listener {
            override fun onPlaybackStateChanged(playbackState: Int) {
                val dur = exo.duration
                if (dur > 0L && dur != C.TIME_UNSET) {
                    lastDurationMs = dur
                }
                if (playbackState == Player.STATE_ENDED) {
                    didEnd = true
                    lastPositionMs = 0L
                }
            }

            override fun onPlaybackParametersChanged(playbackParameters: PlaybackParameters) {
                currentPlaybackRate = playbackParameters.speed
            }

            override fun onPlayerError(error: PlaybackException) {
                val codeName = error.errorCodeName
                val msg = error.cause?.localizedMessage
                    ?: error.localizedMessage
                    ?: "Unknown ExoPlayer error"
                lastErrorMessage = "$codeName: $msg"
                showPlaybackError(codeName, "$msg\nURI: $uri")
            }
        })

        player = exo
        playerView.player = exo
        exo.prepare()
        exo.playWhenReady = true
    }

    private fun buildSubtitleConfigurations(
        filePath: String,
        subtitleUriStr: String,
        subtitleText: String
    ): List<MediaItem.SubtitleConfiguration> {
        val configs = mutableListOf<MediaItem.SubtitleConfiguration>()

        fun addSubUri(subUri: Uri, fileNameHint: String) {
            val lower = fileNameHint.lowercase()
            val mime = if (lower.endsWith(".vtt")) MimeTypes.TEXT_VTT else MimeTypes.APPLICATION_SUBRIP
            configs.add(
                MediaItem.SubtitleConfiguration.Builder(subUri)
                    .setMimeType(mime)
                    .setSelectionFlags(C.SELECTION_FLAG_DEFAULT)
                    .build()
            )
        }

        if (subtitleUriStr.isNotEmpty()) {
            runCatching {
                addSubUri(Uri.parse(subtitleUriStr), subtitleUriStr)
            }
        } else if (subtitleText.isNotBlank()) {
            runCatching {
                val dir = File(cacheDir, "mada_subtitles").apply { mkdirs() }
                val isVtt = subtitleText.trimStart().startsWith("WEBVTT")
                val ext = if (isVtt) "vtt" else "srt"
                val subFile = File(dir, "active_sub.$ext")
                subFile.writeText(subtitleText, Charsets.UTF_8)
                addSubUri(Uri.fromFile(subFile), subFile.name)
            }
        } else if (filePath.isNotBlank()) {
            runCatching {
                val mediaFile = File(filePath)
                val parent = mediaFile.parentFile ?: return@runCatching
                val base = mediaFile.nameWithoutExtension
                for (ext in listOf("srt", "vtt")) {
                    val sibling = File(parent, "$base.$ext")
                    if (sibling.exists() && sibling.isFile && sibling.canRead()) {
                        addSubUri(Uri.fromFile(sibling), sibling.name)
                        break
                    }
                }
            }
        }

        return configs
    }

    private fun showPlaybackError(code: String, detail: String) {
        topBar.visibility = View.VISIBLE
        errorOverlay.visibility = View.VISIBLE
        errorDetailText.text = "$code\n$detail"
    }

    private fun openInSystemPlayer() {
        val uri = activeUri ?: return
        runCatching {
            val viewIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, activeMimeType.ifBlank { "video/*" })
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivity(Intent.createChooser(viewIntent, "فتح بمشغّل النظام"))
        }.onFailure { err ->
            showPlaybackError("NO_SYSTEM_PLAYER", err.localizedMessage ?: "لا يوجد مشغّل خارجي متاح.")
        }
    }

    private fun hideSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controller.hide(WindowInsetsCompat.Type.systemBars())
    }

    private fun capturePlaybackState() {
        val exo = player ?: return
        val pos = exo.currentPosition.coerceAtLeast(0L)
        val dur = exo.duration
        if (dur > 0L && dur != C.TIME_UNSET) {
            lastDurationMs = dur
        }
        if (!didEnd) {
            lastPositionMs = pos
        }
        currentPlaybackRate = exo.playbackParameters.speed
    }

    private fun finishWithResult() {
        if (hasFinishedWithResult) return
        hasFinishedWithResult = true
        capturePlaybackState()

        val data = Intent().apply {
            putExtra(RESULT_TRACK_ID, activeTrackId)
            putExtra(RESULT_POSITION_MS, lastPositionMs)
            putExtra(RESULT_DURATION_MS, lastDurationMs)
            putExtra(RESULT_PLAYBACK_RATE, currentPlaybackRate)
            putExtra(RESULT_ENDED, didEnd)
            if (!lastErrorMessage.isNullOrBlank()) {
                putExtra(RESULT_ERROR, lastErrorMessage)
            }
        }
        setResult(Activity.RESULT_OK, data)
        finish()
    }

    override fun onPause() {
        super.onPause()
        capturePlaybackState()
        player?.pause()
    }

    override fun onResume() {
        super.onResume()
        hideSystemBars()
    }

    override fun onDestroy() {
        capturePlaybackState()
        playerView.player = null
        player?.release()
        player = null
        super.onDestroy()
    }

    private fun dp(value: Int): Int {
        return TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics
        ).toInt()
    }
}
