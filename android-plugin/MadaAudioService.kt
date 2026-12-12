package com.mirva.mada

import android.animation.ValueAnimator
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.AudioAttributes as SystemAudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.support.v4.media.MediaMetadataCompat
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.media.app.NotificationCompat.MediaStyle
import androidx.media3.common.AudioAttributes as Media3AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import java.io.File
import kotlin.math.abs

/**
 * Dedicated Native Android Media3 ExoPlayer Background Audio Service + MediaSessionCompat.
 * - Uses generous DefaultLoadControl audio buffers (15s min / 50s max) to survive CPU frequency
 *   scaling during screen lock/unlock and fingerprint wake events with zero stutter.
 * - Combines C.WAKE_MODE_LOCAL with an explicit PARTIAL_WAKE_LOCK ("MADA::ExoAudioWakeLock").
 * - Handles AudioFocus manually with ValueAnimator smooth notification ducking (1.0 -> 0.22 -> 1.0).
 * - Updates MediaSessionCompat / NotificationManager ONLY on discrete state changes (zero 250ms churn).
 * - Gates the 250ms WebView JS position ticker strictly to MainActivity foreground state.
 */
class MadaAudioService : Service() {

    companion object {
        const val CHANNEL_ID = "mada_music_playback"
        const val NOTIFICATION_ID = 2401

        const val ACTION_UPDATE = "com.mirva.mada.action.AUDIO_UPDATE"
        const val ACTION_CLEAR = "com.mirva.mada.action.AUDIO_CLEAR"
        const val ACTION_LOAD_AND_PLAY = "com.mirva.mada.action.AUDIO_LOAD_AND_PLAY"
        const val ACTION_PAUSE = "com.mirva.mada.action.AUDIO_PAUSE"
        const val ACTION_RESUME = "com.mirva.mada.action.AUDIO_RESUME"
        const val ACTION_SEEK = "com.mirva.mada.action.AUDIO_SEEK"
        const val ACTION_SET_RATE = "com.mirva.mada.action.AUDIO_SET_RATE"
        const val ACTION_STOP = "com.mirva.mada.action.AUDIO_STOP"

        const val ACTION_TRANSPORT_PLAY = "com.mirva.mada.action.TRANSPORT_PLAY"
        const val ACTION_TRANSPORT_PAUSE = "com.mirva.mada.action.TRANSPORT_PAUSE"
        const val ACTION_TRANSPORT_NEXT = "com.mirva.mada.action.TRANSPORT_NEXT"
        const val ACTION_TRANSPORT_PREV = "com.mirva.mada.action.TRANSPORT_PREV"

        const val EXTRA_TRACK_ID = "extra_track_id"
        const val EXTRA_PATH = "extra_path"
        const val EXTRA_CONTENT_URI = "extra_content_uri"
        const val EXTRA_URI = "extra_uri"
        const val EXTRA_TITLE = "extra_title"
        const val EXTRA_ARTIST = "extra_artist"
        const val EXTRA_ALBUM = "extra_album"
        const val EXTRA_DURATION_MS = "extra_duration_ms"
        const val EXTRA_POSITION_MS = "extra_position_ms"
        const val EXTRA_START_TIME_MS = "extra_start_time_ms"
        const val EXTRA_SEEK_TIME_MS = "extra_seek_time_ms"
        const val EXTRA_IS_PLAYING = "extra_is_playing"
        const val EXTRA_SPEED = "extra_speed"
        const val EXTRA_ARTWORK_PATH = "extra_artwork_path"
        const val EXTRA_HAS_NEXT = "extra_has_next"
        const val EXTRA_HAS_PREV = "extra_has_prev"

        private const val WAKE_LOCK_TAG = "MADA::ExoAudioWakeLock"
        private const val WAKE_LOCK_TIMEOUT_MS = 4 * 60 * 60 * 1000L // 4 hours safety ceiling
        private const val TICK_INTERVAL_MS = 250L
        private const val DUCK_VOLUME = 0.22f
        private const val FULL_VOLUME = 1.0f
        private const val DUCK_DOWN_DURATION_MS = 200L
        private const val DUCK_UP_DURATION_MS = 400L

        @Volatile
        var transportListener: ((action: String, seekPositionMs: Long?) -> Unit)? = null

        @Volatile
        var stateListener: ((
            isPlaying: Boolean,
            currentTimeSec: Double,
            durationSec: Double,
            trackId: String,
            ended: Boolean
        ) -> Unit)? = null

        @Volatile
        var isServiceRunning: Boolean = false

        @Volatile
        private var isActivityInForeground: Boolean = true

        @Volatile
        private var activeServiceInstance: MadaAudioService? = null

        @JvmStatic
        fun setActivityForeground(inForeground: Boolean) {
            isActivityInForeground = inForeground
            activeServiceInstance?.onActivityForegroundChanged(inForeground)
        }
    }

    private var mediaSession: MediaSessionCompat? = null
    private var exoPlayer: ExoPlayer? = null
    private var isNativeEngineActive: Boolean = false
    private var wakeLock: PowerManager.WakeLock? = null
    private var volumeAnimator: ValueAnimator? = null

    private var audioManager: AudioManager? = null
    private var audioFocusRequest: AudioFocusRequest? = null
    private var hasAudioFocus: Boolean = false
    private var wasPausedByTransientLoss: Boolean = false

    private var cachedArtworkKey: String? = null
    private var cachedArtworkBitmap: Bitmap? = null
    private var isForegroundActive: Boolean = false

    private var currentTrackId: String = ""
    private var currentTitle: String = "MADA"
    private var currentArtist: String = "MIRVA"
    private var currentAlbum: String = "MADA"
    private var currentArtworkPath: String = ""
    private var currentDurationMs: Long = 0L
    private var currentPositionMs: Long = 0L
    private var currentRate: Float = 1.0f
    private var currentHasNext: Boolean = true
    private var currentHasPrev: Boolean = true
    private var lastIsPlaying: Boolean = false

    private val mainHandler = Handler(Looper.getMainLooper())
    private val positionTicker = object : Runnable {
        override fun run() {
            if (!isActivityInForeground || !isNativeEngineActive) return
            val player = exoPlayer ?: return
            val playing = player.isPlaying
            val posMs = player.currentPosition.coerceAtLeast(0L)
            val realDur = player.duration
            if (realDur != C.TIME_UNSET && realDur > 0L) {
                currentDurationMs = realDur
            }
            currentPositionMs = posMs
            lastIsPlaying = playing

            emitNativeAudioState(
                isPlaying = playing,
                positionMs = posMs,
                durationMs = currentDurationMs,
                ended = false,
                forceEmit = false
            )

            if (playing && isActivityInForeground) {
                mainHandler.postDelayed(this, TICK_INTERVAL_MS)
            }
        }
    }

    private val systemAudioAttributes: SystemAudioAttributes by lazy {
        SystemAudioAttributes.Builder()
            .setUsage(SystemAudioAttributes.USAGE_MEDIA)
            .setContentType(SystemAudioAttributes.CONTENT_TYPE_MUSIC)
            .build()
    }

    private val media3AudioAttributes: Media3AudioAttributes by lazy {
        Media3AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.CONTENT_TYPE_MUSIC)
            .build()
    }

    private val audioFocusChangeListener = AudioManager.OnAudioFocusChangeListener { focusChange ->
        when (focusChange) {
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> {
                // Incoming notification: keep ExoPlayer playing continuously and ramp smoothly to 22%
                animatePlayerVolume(DUCK_VOLUME, DUCK_DOWN_DURATION_MS)
            }
            AudioManager.AUDIOFOCUS_GAIN -> {
                hasAudioFocus = true
                // Notification finished / focus restored: ramp smoothly back to 100% over 400ms
                animatePlayerVolume(FULL_VOLUME, DUCK_UP_DURATION_MS)
                if (wasPausedByTransientLoss && isNativeEngineActive) {
                    wasPausedByTransientLoss = false
                    resumeNativePlayback(notifyTransport = true)
                }
            }
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> {
                // Incoming call / external video: pause cleanly and remember to resume afterward
                if (isNativeEngineActive && isCurrentlyPlaying()) {
                    wasPausedByTransientLoss = true
                    pauseNativePlayback(notifyTransport = true, clearTransientFlag = false)
                }
            }
            AudioManager.AUDIOFOCUS_LOSS -> {
                // Another media app took permanent focus: pause and clear transient resume flag
                hasAudioFocus = false
                wasPausedByTransientLoss = false
                if (isNativeEngineActive && isCurrentlyPlaying()) {
                    pauseNativePlayback(notifyTransport = true, clearTransientFlag = true)
                }
            }
        }
    }

    private val exoPlayerListener = object : Player.Listener {
        override fun onPlaybackStateChanged(playbackState: Int) {
            val player = exoPlayer ?: return
            when (playbackState) {
                Player.STATE_READY -> {
                    val realDur = player.duration
                    if (realDur != C.TIME_UNSET && realDur > 0L && realDur != currentDurationMs) {
                        currentDurationMs = realDur
                        publishMediaSessionAndNotification(
                            isPlaying = player.isPlaying || player.playWhenReady,
                            positionMs = player.currentPosition.coerceAtLeast(0L)
                        )
                    }
                    currentPositionMs = player.currentPosition.coerceAtLeast(0L)
                    emitNativeAudioState(
                        isPlaying = player.isPlaying,
                        positionMs = currentPositionMs,
                        durationMs = currentDurationMs,
                        ended = false,
                        forceEmit = false
                    )
                }
                Player.STATE_ENDED -> {
                    stopPositionTicker()
                    lastIsPlaying = false
                    releaseWakeLock()
                    val finalPos = currentDurationMs.coerceAtLeast(player.currentPosition.coerceAtLeast(0L))
                    currentPositionMs = finalPos
                    publishMediaSessionAndNotification(isPlaying = false, positionMs = finalPos)
                    // Always emit discrete STATE_ENDED even when screen is locked so playlist auto-advances
                    emitNativeAudioState(
                        isPlaying = false,
                        positionMs = finalPos,
                        durationMs = currentDurationMs,
                        ended = true,
                        forceEmit = true
                    )
                }
                Player.STATE_IDLE, Player.STATE_BUFFERING -> {
                    // Handled smoothly without triggering notification churn
                }
            }
        }

        override fun onIsPlayingChanged(isPlaying: Boolean) {
            val player = exoPlayer ?: return
            val posMs = player.currentPosition.coerceAtLeast(0L)
            currentPositionMs = posMs

            if (isPlaying) {
                lastIsPlaying = true
                acquireWakeLock()
                if (isActivityInForeground) {
                    startPositionTicker()
                }
            } else {
                val wasPlaying = lastIsPlaying
                lastIsPlaying = false
                stopPositionTicker()
                if (player.playbackState != Player.STATE_BUFFERING) {
                    releaseWakeLock()
                }
                // Sync discrete pause (e.g. wired headphones unplugged / Bluetooth disconnected)
                if (wasPlaying && player.playbackState != Player.STATE_ENDED && !player.playWhenReady) {
                    publishMediaSessionAndNotification(isPlaying = false, positionMs = posMs)
                    emitNativeAudioState(
                        isPlaying = false,
                        positionMs = posMs,
                        durationMs = currentDurationMs,
                        ended = false,
                        forceEmit = true
                    )
                }
            }
        }

        override fun onPlayerError(error: PlaybackException) {
            stopPositionTicker()
            lastIsPlaying = false
            releaseWakeLock()
            publishMediaSessionAndNotification(isPlaying = false, positionMs = currentPositionMs)
            emitNativeAudioState(
                isPlaying = false,
                positionMs = currentPositionMs,
                durationMs = currentDurationMs,
                ended = false,
                forceEmit = true
            )
        }
    }

    override fun onCreate() {
        super.onCreate()
        isServiceRunning = true
        activeServiceInstance = this
        audioManager = getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        createNotificationChannel()
        initMediaSession()
    }

    private fun ensureExoPlayer(): ExoPlayer {
        val existing = exoPlayer
        if (existing != null) return existing

        val loadControl = DefaultLoadControl.Builder()
            .setBufferDurationsMs(
                15_000, // minBufferMs
                50_000, // maxBufferMs
                1_500,  // bufferForPlaybackMs
                3_000   // bufferForPlaybackAfterRebufferMs
            )
            .build()

        val player = ExoPlayer.Builder(this)
            .setLoadControl(loadControl)
            .build()

        // Manage AudioFocus manually so incoming notifications duck smoothly instead of abrupt pauses
        player.setAudioAttributes(media3AudioAttributes, /* handleAudioFocus= */ false)
        player.setWakeMode(C.WAKE_MODE_LOCAL)
        player.setHandleAudioBecomingNoisy(true)
        player.volume = FULL_VOLUME
        player.addListener(exoPlayerListener)
        exoPlayer = player
        return player
    }

    private fun onActivityForegroundChanged(inForeground: Boolean) {
        mainHandler.post {
            if (!isNativeEngineActive) return@post
            if (!inForeground) {
                // Stop periodic WebView JS evaluations immediately while screen is locked / backgrounded
                stopPositionTicker()
            } else {
                val player = exoPlayer ?: return@post
                val playing = player.isPlaying
                val posMs = player.currentPosition.coerceAtLeast(0L)
                val realDur = player.duration
                if (realDur != C.TIME_UNSET && realDur > 0L) {
                    currentDurationMs = realDur
                }
                currentPositionMs = posMs
                lastIsPlaying = playing

                // Immediate sync upon MainActivity.onResume() so seekbar jumps cleanly to live position
                emitNativeAudioState(
                    isPlaying = playing,
                    positionMs = posMs,
                    durationMs = currentDurationMs,
                    ended = false,
                    forceEmit = true
                )
                if (playing) {
                    startPositionTicker()
                }
            }
        }
    }

    private fun animatePlayerVolume(targetVolume: Float, durationMs: Long) {
        mainHandler.post {
            val player = exoPlayer ?: return@post
            volumeAnimator?.cancel()
            volumeAnimator = null
            val startVol = player.volume.coerceIn(0f, 1f)
            val endVol = targetVolume.coerceIn(0f, 1f)
            if (abs(startVol - endVol) < 0.01f || durationMs <= 0L) {
                player.volume = endVol
                return@post
            }
            volumeAnimator = ValueAnimator.ofFloat(startVol, endVol).apply {
                duration = durationMs
                addUpdateListener { anim ->
                    val nextVol = (anim.animatedValue as? Float) ?: endVol
                    exoPlayer?.volume = nextVol
                }
                start()
            }
        }
    }

    private fun initMediaSession() {
        if (mediaSession != null) return
        val session = MediaSessionCompat(this, "MadaMusicSession")
        session.setCallback(object : MediaSessionCompat.Callback() {
            override fun onPlay() {
                if (isNativeEngineActive && exoPlayer != null) {
                    resumeNativePlayback(notifyTransport = true)
                } else {
                    transportListener?.invoke("play", null)
                }
            }

            override fun onPause() {
                if (isNativeEngineActive && exoPlayer != null) {
                    pauseNativePlayback(notifyTransport = true, clearTransientFlag = true)
                } else {
                    transportListener?.invoke("pause", null)
                }
            }

            override fun onSkipToNext() {
                transportListener?.invoke("next", null)
            }

            override fun onSkipToPrevious() {
                transportListener?.invoke("previous", null)
            }

            override fun onSeekTo(pos: Long) {
                val targetMs = pos.coerceAtLeast(0L)
                if (isNativeEngineActive && exoPlayer != null) {
                    seekNativePlayback(targetMs)
                }
                transportListener?.invoke("seekto", targetMs)
            }

            override fun onStop() {
                transportListener?.invoke("stop", null)
                clearAndStop()
            }
        })
        session.isActive = true
        mediaSession = session
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action ?: return START_NOT_STICKY

        when (action) {
            ACTION_LOAD_AND_PLAY -> {
                handleLoadAndPlayIntent(intent)
                return START_NOT_STICKY
            }
            ACTION_PAUSE -> {
                pauseNativePlayback(notifyTransport = false, clearTransientFlag = true)
                return START_NOT_STICKY
            }
            ACTION_RESUME -> {
                resumeNativePlayback(notifyTransport = false)
                return START_NOT_STICKY
            }
            ACTION_SEEK -> {
                val targetMs = intent.getLongExtra(EXTRA_SEEK_TIME_MS, 0L).coerceAtLeast(0L)
                seekNativePlayback(targetMs)
                return START_NOT_STICKY
            }
            ACTION_SET_RATE -> {
                val nextRate = intent.getFloatExtra(EXTRA_SPEED, 1.0f).coerceIn(0.25f, 3.0f)
                setNativePlaybackRate(nextRate)
                return START_NOT_STICKY
            }
            ACTION_STOP, ACTION_CLEAR -> {
                clearAndStop()
                return START_NOT_STICKY
            }
            ACTION_TRANSPORT_PLAY -> {
                if (isNativeEngineActive && exoPlayer != null) {
                    resumeNativePlayback(notifyTransport = true)
                } else {
                    transportListener?.invoke("play", null)
                }
                return START_NOT_STICKY
            }
            ACTION_TRANSPORT_PAUSE -> {
                if (isNativeEngineActive && exoPlayer != null) {
                    pauseNativePlayback(notifyTransport = true, clearTransientFlag = true)
                } else {
                    transportListener?.invoke("pause", null)
                }
                return START_NOT_STICKY
            }
            ACTION_TRANSPORT_NEXT -> {
                transportListener?.invoke("next", null)
                return START_NOT_STICKY
            }
            ACTION_TRANSPORT_PREV -> {
                transportListener?.invoke("previous", null)
                return START_NOT_STICKY
            }
            ACTION_UPDATE -> {
                handleUpdateIntent(intent)
                return START_NOT_STICKY
            }
        }

        return START_NOT_STICKY
    }

    private fun handleLoadAndPlayIntent(intent: Intent) {
        initMediaSession()

        val trackId = intent.getStringExtra(EXTRA_TRACK_ID) ?: ""
        val filePath = (intent.getStringExtra(EXTRA_PATH) ?: "").trim()
        val contentUriStr = (intent.getStringExtra(EXTRA_CONTENT_URI) ?: intent.dataString ?: "").trim()
        val rawUriStr = (intent.getStringExtra(EXTRA_URI) ?: "").trim()

        currentTrackId = trackId
        currentTitle = intent.getStringExtra(EXTRA_TITLE)?.takeIf { it.isNotBlank() } ?: "MADA"
        currentArtist = intent.getStringExtra(EXTRA_ARTIST)?.takeIf { it.isNotBlank() } ?: "MIRVA"
        currentAlbum = intent.getStringExtra(EXTRA_ALBUM)?.takeIf { it.isNotBlank() } ?: "MADA"
        currentArtworkPath = intent.getStringExtra(EXTRA_ARTWORK_PATH) ?: ""
        currentDurationMs = intent.getLongExtra(EXTRA_DURATION_MS, 0L).coerceAtLeast(0L)
        val startTimeMs = intent.getLongExtra(EXTRA_START_TIME_MS, 0L).coerceAtLeast(0L)
        currentPositionMs = startTimeMs
        currentRate = intent.getFloatExtra(EXTRA_SPEED, 1.0f).coerceIn(0.25f, 3.0f)
        currentHasNext = intent.getBooleanExtra(EXTRA_HAS_NEXT, true)
        currentHasPrev = intent.getBooleanExtra(EXTRA_HAS_PREV, true)
        isNativeEngineActive = true
        wasPausedByTransientLoss = false

        stopPositionTicker()

        // Activate foreground service immediately to comply with Android 12+ foreground timing
        publishMediaSessionAndNotification(isPlaying = true, positionMs = currentPositionMs)

        val mediaUri = resolvePlayableUri(filePath, contentUriStr, rawUriStr)
        if (mediaUri == null) {
            releaseWakeLock()
            lastIsPlaying = false
            publishMediaSessionAndNotification(isPlaying = false, positionMs = 0L)
            emitNativeAudioState(
                isPlaying = false,
                positionMs = 0L,
                durationMs = currentDurationMs,
                ended = false,
                forceEmit = true
            )
            return
        }

        val player = ensureExoPlayer()
        requestStableAudioFocus()
        acquireWakeLock()

        volumeAnimator?.cancel()
        volumeAnimator = null
        player.volume = FULL_VOLUME
        player.playbackParameters = PlaybackParameters(currentRate)
        player.setMediaItem(MediaItem.fromUri(mediaUri), startTimeMs)
        player.prepare()
        player.playWhenReady = true
        lastIsPlaying = true

        emitNativeAudioState(
            isPlaying = true,
            positionMs = startTimeMs,
            durationMs = currentDurationMs,
            ended = false,
            forceEmit = true
        )
        if (isActivityInForeground) {
            startPositionTicker()
        }
    }

    private fun resolvePlayableUri(
        filePath: String,
        contentUriStr: String,
        rawUriStr: String
    ): Uri? {
        if (filePath.isNotEmpty()) {
            val f = File(filePath)
            if (f.exists() && f.canRead()) {
                return Uri.fromFile(f)
            }
        }
        if (contentUriStr.startsWith("content://")) {
            return Uri.parse(contentUriStr)
        }
        if (rawUriStr.isNotEmpty()) {
            return when {
                rawUriStr.startsWith("content://") -> Uri.parse(rawUriStr)
                rawUriStr.startsWith("file://") -> Uri.parse(rawUriStr)
                rawUriStr.startsWith("http://") || rawUriStr.startsWith("https://") -> Uri.parse(rawUriStr)
                File(rawUriStr).exists() -> Uri.fromFile(File(rawUriStr))
                else -> null
            }
        }
        return null
    }

    private fun pauseNativePlayback(notifyTransport: Boolean, clearTransientFlag: Boolean) {
        stopPositionTicker()
        if (clearTransientFlag) {
            wasPausedByTransientLoss = false
        }
        val player = exoPlayer
        if (player != null) {
            player.playWhenReady = false
            player.pause()
            currentPositionMs = player.currentPosition.coerceAtLeast(0L)
        }
        lastIsPlaying = false
        releaseWakeLock()
        publishMediaSessionAndNotification(isPlaying = false, positionMs = currentPositionMs)
        emitNativeAudioState(
            isPlaying = false,
            positionMs = currentPositionMs,
            durationMs = currentDurationMs,
            ended = false,
            forceEmit = true
        )
        if (notifyTransport) {
            transportListener?.invoke("pause", null)
        }
    }

    private fun resumeNativePlayback(notifyTransport: Boolean) {
        val player = exoPlayer
        if (player == null) {
            if (notifyTransport) {
                transportListener?.invoke("play", null)
            }
            return
        }
        wasPausedByTransientLoss = false
        requestStableAudioFocus()
        acquireWakeLock()
        player.playbackParameters = PlaybackParameters(currentRate)
        if (player.playbackState == Player.STATE_ENDED) {
            player.seekTo(0L)
        }
        player.playWhenReady = true
        player.play()
        lastIsPlaying = true
        currentPositionMs = player.currentPosition.coerceAtLeast(0L)

        publishMediaSessionAndNotification(isPlaying = true, positionMs = currentPositionMs)
        emitNativeAudioState(
            isPlaying = true,
            positionMs = currentPositionMs,
            durationMs = currentDurationMs,
            ended = false,
            forceEmit = true
        )
        if (isActivityInForeground) {
            startPositionTicker()
        }
        if (notifyTransport) {
            transportListener?.invoke("play", null)
        }
    }

    private fun seekNativePlayback(targetMs: Long) {
        val clampedMs = if (currentDurationMs > 0L) {
            targetMs.coerceIn(0L, currentDurationMs)
        } else {
            targetMs.coerceAtLeast(0L)
        }
        currentPositionMs = clampedMs
        exoPlayer?.seekTo(clampedMs)
        publishMediaSessionAndNotification(isPlaying = lastIsPlaying, positionMs = clampedMs)
        emitNativeAudioState(
            isPlaying = lastIsPlaying,
            positionMs = clampedMs,
            durationMs = currentDurationMs,
            ended = false,
            forceEmit = true
        )
    }

    private fun setNativePlaybackRate(rate: Float) {
        currentRate = rate.coerceIn(0.25f, 3.0f)
        exoPlayer?.playbackParameters = PlaybackParameters(currentRate)
        publishMediaSessionAndNotification(isPlaying = lastIsPlaying, positionMs = currentPositionMs)
    }

    private fun isCurrentlyPlaying(): Boolean {
        val player = exoPlayer ?: return false
        return player.isPlaying || player.playWhenReady
    }

    private fun handleUpdateIntent(intent: Intent) {
        initMediaSession()

        currentTitle = intent.getStringExtra(EXTRA_TITLE)?.takeIf { it.isNotBlank() } ?: "MADA"
        currentArtist = intent.getStringExtra(EXTRA_ARTIST)?.takeIf { it.isNotBlank() } ?: "MIRVA"
        currentAlbum = intent.getStringExtra(EXTRA_ALBUM)?.takeIf { it.isNotBlank() } ?: "MADA"
        val incomingDuration = intent.getLongExtra(EXTRA_DURATION_MS, 0L).coerceAtLeast(0L)
        if (incomingDuration > 0L) currentDurationMs = incomingDuration
        val incomingPos = intent.getLongExtra(EXTRA_POSITION_MS, 0L).coerceAtLeast(0L)
        if (!isNativeEngineActive) {
            currentPositionMs = incomingPos
            lastIsPlaying = intent.getBooleanExtra(EXTRA_IS_PLAYING, false)
        }
        currentRate = intent.getFloatExtra(EXTRA_SPEED, 1.0f).coerceIn(0.25f, 3.0f)
        currentArtworkPath = intent.getStringExtra(EXTRA_ARTWORK_PATH) ?: currentArtworkPath
        currentHasNext = intent.getBooleanExtra(EXTRA_HAS_NEXT, true)
        currentHasPrev = intent.getBooleanExtra(EXTRA_HAS_PREV, true)

        publishMediaSessionAndNotification(isPlaying = lastIsPlaying, positionMs = currentPositionMs)
    }

    private fun publishMediaSessionAndNotification(isPlaying: Boolean, positionMs: Long) {
        initMediaSession()
        val session = mediaSession ?: return
        val artworkBitmap = resolveArtworkBitmap(currentArtworkPath)

        val metadataBuilder = MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, currentTitle)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, currentArtist)
            .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, currentAlbum)
            .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, currentDurationMs)

        if (artworkBitmap != null && !artworkBitmap.isRecycled) {
            metadataBuilder.putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, artworkBitmap)
            metadataBuilder.putBitmap(MediaMetadataCompat.METADATA_KEY_DISPLAY_ICON, artworkBitmap)
        }
        session.setMetadata(metadataBuilder.build())

        var actions = PlaybackStateCompat.ACTION_PLAY or
            PlaybackStateCompat.ACTION_PAUSE or
            PlaybackStateCompat.ACTION_PLAY_PAUSE or
            PlaybackStateCompat.ACTION_SEEK_TO or
            PlaybackStateCompat.ACTION_STOP
        if (currentHasNext) actions = actions or PlaybackStateCompat.ACTION_SKIP_TO_NEXT
        if (currentHasPrev) actions = actions or PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS

        val stateCode = if (isPlaying) {
            PlaybackStateCompat.STATE_PLAYING
        } else {
            PlaybackStateCompat.STATE_PAUSED
        }

        val playbackState = PlaybackStateCompat.Builder()
            .setActions(actions)
            .setState(stateCode, positionMs.coerceAtLeast(0L), if (isPlaying) currentRate else 0f)
            .build()

        session.setPlaybackState(playbackState)
        if (!session.isActive) {
            session.isActive = true
        }

        val notification = buildMediaNotification(
            session = session,
            title = currentTitle,
            artist = currentArtist,
            artwork = artworkBitmap,
            isPlaying = isPlaying
        )

        try {
            if (!isForegroundActive) {
                val fgType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                } else {
                    0
                }
                ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, fgType)
                isForegroundActive = true
            } else {
                val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
                nm?.notify(NOTIFICATION_ID, notification)
            }
        } catch (_: Exception) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            try {
                nm?.notify(NOTIFICATION_ID, notification)
            } catch (_: Exception) {
                // Ignore if notifications are denied on Android 13+
            }
        }
    }

    private fun startPositionTicker() {
        mainHandler.removeCallbacks(positionTicker)
        if (isActivityInForeground) {
            mainHandler.postDelayed(positionTicker, TICK_INTERVAL_MS)
        }
    }

    private fun stopPositionTicker() {
        mainHandler.removeCallbacks(positionTicker)
    }

    private fun emitNativeAudioState(
        isPlaying: Boolean,
        positionMs: Long,
        durationMs: Long,
        ended: Boolean,
        forceEmit: Boolean
    ) {
        if (!forceEmit && !isActivityInForeground) return
        stateListener?.invoke(
            isPlaying,
            positionMs.coerceAtLeast(0L) / 1000.0,
            durationMs.coerceAtLeast(0L) / 1000.0,
            currentTrackId,
            ended
        )
    }

    private fun requestStableAudioFocus() {
        if (hasAudioFocus) return
        val am = audioManager ?: return
        try {
            val res = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val req = audioFocusRequest ?: AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(systemAudioAttributes)
                    .setAcceptsDelayedFocusGain(true)
                    .setWillPauseWhenDucked(false)
                    .setOnAudioFocusChangeListener(audioFocusChangeListener, mainHandler)
                    .build().also { audioFocusRequest = it }
                am.requestAudioFocus(req)
            } else {
                @Suppress("DEPRECATION")
                am.requestAudioFocus(
                    audioFocusChangeListener,
                    AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN
                )
            }
            hasAudioFocus = (res == AudioManager.AUDIOFOCUS_REQUEST_GRANTED)
        } catch (_: Exception) {
            // Ignore audio focus request failures
        }
    }

    private fun abandonStableAudioFocus() {
        val am = audioManager ?: return
        if (!hasAudioFocus && audioFocusRequest == null) return
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                audioFocusRequest?.let { am.abandonAudioFocusRequest(it) }
            } else {
                @Suppress("DEPRECATION")
                am.abandonAudioFocus(audioFocusChangeListener)
            }
        } catch (_: Exception) {
            // Ignore abandon errors
        }
        hasAudioFocus = false
        wasPausedByTransientLoss = false
    }

    private fun acquireWakeLock() {
        try {
            if (wakeLock == null) {
                val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, WAKE_LOCK_TAG).apply {
                    setReferenceCounted(false)
                }
            }
            wakeLock?.let { wl ->
                if (!wl.isHeld) {
                    wl.acquire(WAKE_LOCK_TIMEOUT_MS)
                }
            }
        } catch (_: Exception) {
            // Ignore wake lock permission errors
        }
    }

    private fun releaseWakeLock() {
        try {
            wakeLock?.let { wl ->
                if (wl.isHeld) {
                    wl.release()
                }
            }
        } catch (_: Exception) {
            // Ignore already-released wake lock
        }
    }

    private fun releaseExoPlayer() {
        volumeAnimator?.cancel()
        volumeAnimator = null
        val player = exoPlayer
        exoPlayer = null
        if (player != null) {
            try {
                player.removeListener(exoPlayerListener)
                player.stop()
                player.clearMediaItems()
                player.release()
            } catch (_: Exception) {
                // Ignore ExoPlayer release errors
            }
        }
    }

    private fun buildMediaNotification(
        session: MediaSessionCompat,
        title: String,
        artist: String,
        artwork: Bitmap?,
        isPlaying: Boolean
    ): Notification {
        val prevIntent = createServicePendingIntent(ACTION_TRANSPORT_PREV, 101)
        val playPauseAction = if (isPlaying) ACTION_TRANSPORT_PAUSE else ACTION_TRANSPORT_PLAY
        val playPauseIcon = if (isPlaying) {
            android.R.drawable.ic_media_pause
        } else {
            android.R.drawable.ic_media_play
        }
        val playPauseLabel = if (isPlaying) "Pause" else "Play"
        val playPauseIntent = createServicePendingIntent(playPauseAction, 102)
        val nextIntent = createServicePendingIntent(ACTION_TRANSPORT_NEXT, 103)

        val launchIntent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val contentIntent = if (launchIntent != null) {
            val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0
            PendingIntent.getActivity(this, 100, launchIntent, piFlags)
        } else {
            null
        }

        val smallIconRes = if (applicationInfo.icon != 0) {
            applicationInfo.icon
        } else {
            android.R.drawable.ic_media_play
        }

        val builder = NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(artist)
            .setSmallIcon(smallIconRes)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOngoing(isPlaying)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .addAction(android.R.drawable.ic_media_previous, "Previous", prevIntent)
            .addAction(playPauseIcon, playPauseLabel, playPauseIntent)
            .addAction(android.R.drawable.ic_media_next, "Next", nextIntent)
            .setStyle(
                MediaStyle()
                    .setMediaSession(session.sessionToken)
                    .setShowActionsInCompactView(0, 1, 2)
            )

        if (contentIntent != null) {
            builder.setContentIntent(contentIntent)
        }
        if (artwork != null && !artwork.isRecycled) {
            builder.setLargeIcon(artwork)
        }

        return builder.build()
    }

    private fun createServicePendingIntent(action: String, requestCode: Int): PendingIntent {
        val intent = Intent(this, MadaAudioService::class.java).apply {
            this.action = action
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0
        return PendingIntent.getService(this, requestCode, intent, flags)
    }

    private fun resolveArtworkBitmap(rawPath: String): Bitmap? {
        val key = rawPath.trim()
        if (key == cachedArtworkKey && cachedArtworkBitmap != null && !cachedArtworkBitmap!!.isRecycled) {
            return cachedArtworkBitmap
        }

        var decoded: Bitmap? = null
        if (key.isNotEmpty()) {
            try {
                when {
                    key.startsWith("content://") -> {
                        contentResolver.openInputStream(Uri.parse(key))?.use { stream ->
                            decoded = BitmapFactory.decodeStream(stream)
                        }
                    }
                    key.startsWith("file://") -> {
                        val parsedPath = Uri.parse(key).path
                        if (!parsedPath.isNullOrBlank() && File(parsedPath).exists()) {
                            decoded = BitmapFactory.decodeFile(parsedPath)
                        }
                    }
                    File(key).exists() -> {
                        decoded = BitmapFactory.decodeFile(key)
                    }
                }
            } catch (_: Exception) {
                decoded = null
            }
        }

        if (decoded == null && applicationInfo.icon != 0) {
            try {
                decoded = BitmapFactory.decodeResource(resources, applicationInfo.icon)
            } catch (_: Exception) {
                decoded = null
            }
        }

        cachedArtworkKey = key
        cachedArtworkBitmap = decoded
        return decoded
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        if (nm.getNotificationChannel(CHANNEL_ID) != null) return

        val channel = NotificationChannel(
            CHANNEL_ID,
            "MADA Music Playback",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Music playback controls and Dynamic Port session"
            setShowBadge(false)
            setSound(null, null)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        nm.createNotificationChannel(channel)
    }

    private fun clearAndStop() {
        stopPositionTicker()
        isNativeEngineActive = false
        lastIsPlaying = false
        releaseExoPlayer()
        releaseWakeLock()
        abandonStableAudioFocus()

        try {
            mediaSession?.isActive = false
            mediaSession?.release()
        } catch (_: Exception) {
            // Ignore release errors
        }
        mediaSession = null

        try {
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        } catch (_: Exception) {
            // Ignore stopForeground errors
        }
        isForegroundActive = false

        try {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            nm?.cancel(NOTIFICATION_ID)
        } catch (_: Exception) {
            // Ignore cancel errors
        }

        stopSelf()
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        if (!lastIsPlaying) {
            clearAndStop()
        }
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        if (activeServiceInstance === this) {
            activeServiceInstance = null
        }
        isServiceRunning = false
        isForegroundActive = false
        isNativeEngineActive = false
        stopPositionTicker()
        releaseExoPlayer()
        releaseWakeLock()
        abandonStableAudioFocus()
        try {
            mediaSession?.isActive = false
            mediaSession?.release()
        } catch (_: Exception) {
            // Ignore release errors
        }
        mediaSession = null
        cachedArtworkBitmap = null
        cachedArtworkKey = null
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
