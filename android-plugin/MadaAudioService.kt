package com.mirva.mada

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
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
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
import java.io.File

/**
 * Native Android Background Audio Engine + Foreground MediaPlayback Service + MediaSessionCompat.
 * Runs hardware/OS-level MediaPlayer decoding with a PARTIAL_WAKE_LOCK and single stable AudioFocus
 * so screen lock/unlock (ACTION_SCREEN_OFF / ACTION_USER_PRESENT) never stutters or glitches.
 * Feeds standard Android MediaStyle notifications, Lock Screen transport controls, and OEM
 * Dynamic Island / Dynamic Port capsules (e.g., Tecno HiOS) without drawing any custom overlay.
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

        private const val WAKE_LOCK_TAG = "MADA::NativeAudioWakeLock"
        private const val WAKE_LOCK_TIMEOUT_MS = 4 * 60 * 60 * 1000L // 4 hours safety ceiling
        private const val TICK_INTERVAL_MS = 250L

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
    }

    private var mediaSession: MediaSessionCompat? = null
    private var mediaPlayer: MediaPlayer? = null
    private var isPlayerPrepared: Boolean = false
    private var isNativeEngineActive: Boolean = false
    private var wakeLock: PowerManager.WakeLock? = null

    private var audioManager: AudioManager? = null
    private var audioFocusRequest: AudioFocusRequest? = null
    private var hasAudioFocus: Boolean = false
    private var pausedByTransientFocusLoss: Boolean = false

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
    private var pendingStartTimeMs: Long = 0L
    private var lastIsPlaying: Boolean = false

    private val mainHandler = Handler(Looper.getMainLooper())
    private val positionTicker = object : Runnable {
        override fun run() {
            if (!isNativeEngineActive || !isPlayerPrepared) return
            val mp = mediaPlayer ?: return
            try {
                val playing = mp.isPlaying
                val posMs = mp.currentPosition.toLong().coerceAtLeast(0L)
                val durMs = mp.duration.toLong().coerceAtLeast(currentDurationMs)
                currentPositionMs = posMs
                if (durMs > 0L) currentDurationMs = durMs
                lastIsPlaying = playing

                emitNativeAudioState(
                    isPlaying = playing,
                    positionMs = posMs,
                    durationMs = currentDurationMs,
                    ended = false
                )

                if (playing) {
                    mainHandler.postDelayed(this, TICK_INTERVAL_MS)
                }
            } catch (_: Exception) {
                // Ignore transient MediaPlayer state errors
            }
        }
    }

    private val musicAudioAttributes: AudioAttributes by lazy {
        AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
            .build()
    }

    private val audioFocusChangeListener = AudioManager.OnAudioFocusChangeListener { focusChange ->
        when (focusChange) {
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> {
                // Smoothly duck volume without pausing or stuttering
                try {
                    mediaPlayer?.setVolume(0.25f, 0.25f)
                } catch (_: Exception) {
                    // Ignore
                }
            }
            AudioManager.AUDIOFOCUS_GAIN -> {
                hasAudioFocus = true
                try {
                    mediaPlayer?.setVolume(1.0f, 1.0f)
                } catch (_: Exception) {
                    // Ignore
                }
                if (pausedByTransientFocusLoss && isNativeEngineActive && isPlayerPrepared) {
                    pausedByTransientFocusLoss = false
                    resumeNativePlayback(notifyTransport = true)
                }
            }
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> {
                if (isNativeEngineActive && isPlayerPrepared && isCurrentlyPlaying()) {
                    pausedByTransientFocusLoss = true
                    pauseNativePlayback(notifyTransport = true)
                }
            }
            AudioManager.AUDIOFOCUS_LOSS -> {
                hasAudioFocus = false
                pausedByTransientFocusLoss = false
                if (isNativeEngineActive && isPlayerPrepared && isCurrentlyPlaying()) {
                    pauseNativePlayback(notifyTransport = true)
                }
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        isServiceRunning = true
        audioManager = getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        createNotificationChannel()
        initMediaSession()
    }

    private fun initMediaSession() {
        if (mediaSession != null) return
        val session = MediaSessionCompat(this, "MadaMusicSession")
        session.setCallback(object : MediaSessionCompat.Callback() {
            override fun onPlay() {
                if (isNativeEngineActive && isPlayerPrepared) {
                    resumeNativePlayback(notifyTransport = true)
                } else {
                    transportListener?.invoke("play", null)
                }
            }

            override fun onPause() {
                if (isNativeEngineActive && isPlayerPrepared) {
                    pauseNativePlayback(notifyTransport = true)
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
                if (isNativeEngineActive && isPlayerPrepared) {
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
                pauseNativePlayback(notifyTransport = false)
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
                if (isNativeEngineActive && isPlayerPrepared) {
                    resumeNativePlayback(notifyTransport = true)
                } else {
                    transportListener?.invoke("play", null)
                }
                return START_NOT_STICKY
            }
            ACTION_TRANSPORT_PAUSE -> {
                if (isNativeEngineActive && isPlayerPrepared) {
                    pauseNativePlayback(notifyTransport = true)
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
        val contentUriStr = (intent.getStringExtra(EXTRA_CONTENT_URI) ?: "").trim()
        val rawUriStr = (intent.getStringExtra(EXTRA_URI) ?: "").trim()

        currentTrackId = trackId
        currentTitle = intent.getStringExtra(EXTRA_TITLE)?.takeIf { it.isNotBlank() } ?: "MADA"
        currentArtist = intent.getStringExtra(EXTRA_ARTIST)?.takeIf { it.isNotBlank() } ?: "MIRVA"
        currentAlbum = intent.getStringExtra(EXTRA_ALBUM)?.takeIf { it.isNotBlank() } ?: "MADA"
        currentArtworkPath = intent.getStringExtra(EXTRA_ARTWORK_PATH) ?: ""
        currentDurationMs = intent.getLongExtra(EXTRA_DURATION_MS, 0L).coerceAtLeast(0L)
        pendingStartTimeMs = intent.getLongExtra(EXTRA_START_TIME_MS, 0L).coerceAtLeast(0L)
        currentPositionMs = pendingStartTimeMs
        currentRate = intent.getFloatExtra(EXTRA_SPEED, 1.0f).coerceIn(0.25f, 3.0f)
        currentHasNext = intent.getBooleanExtra(EXTRA_HAS_NEXT, true)
        currentHasPrev = intent.getBooleanExtra(EXTRA_HAS_PREV, true)
        isNativeEngineActive = true
        pausedByTransientFocusLoss = false

        stopPositionTicker()
        releaseMediaPlayerOnly()

        // Ensure foreground service & MediaSession activate immediately to satisfy Android 12+ FG timing
        publishMediaSessionAndNotification(isPlaying = true, positionMs = currentPositionMs)

        val mp = MediaPlayer()
        mediaPlayer = mp
        isPlayerPrepared = false

        try {
            mp.setAudioAttributes(musicAudioAttributes)
            mp.setWakeMode(applicationContext, PowerManager.PARTIAL_WAKE_LOCK)

            val dataSourceSet = configureDataSource(mp, filePath, contentUriStr, rawUriStr)
            if (!dataSourceSet) {
                releaseWakeLock()
                lastIsPlaying = false
                publishMediaSessionAndNotification(isPlaying = false, positionMs = 0L)
                emitNativeAudioState(isPlaying = false, positionMs = 0L, durationMs = currentDurationMs, ended = false)
                return
            }

            mp.setOnPreparedListener { preparedPlayer ->
                if (mediaPlayer !== preparedPlayer) return@setOnPreparedListener
                isPlayerPrepared = true
                val realDur = preparedPlayer.duration.toLong()
                if (realDur > 0L) {
                    currentDurationMs = realDur
                }
                if (pendingStartTimeMs > 0L && (currentDurationMs <= 0L || pendingStartTimeMs < currentDurationMs)) {
                    try {
                        preparedPlayer.seekTo(pendingStartTimeMs.toInt())
                    } catch (_: Exception) {
                        // Ignore initial seek errors
                    }
                }
                pendingStartTimeMs = 0L

                applyPlaybackSpeedToPlayer(preparedPlayer, currentRate)
                requestStableAudioFocus()
                acquireWakeLock()

                try {
                    preparedPlayer.setVolume(1.0f, 1.0f)
                    preparedPlayer.start()
                    lastIsPlaying = true
                } catch (_: Exception) {
                    lastIsPlaying = false
                    releaseWakeLock()
                }

                val posNow = try {
                    preparedPlayer.currentPosition.toLong().coerceAtLeast(0L)
                } catch (_: Exception) {
                    currentPositionMs
                }
                currentPositionMs = posNow
                publishMediaSessionAndNotification(isPlaying = lastIsPlaying, positionMs = posNow)
                emitNativeAudioState(
                    isPlaying = lastIsPlaying,
                    positionMs = posNow,
                    durationMs = currentDurationMs,
                    ended = false
                )
                if (lastIsPlaying) {
                    startPositionTicker()
                }
            }

            mp.setOnCompletionListener { completedPlayer ->
                if (mediaPlayer !== completedPlayer) return@setOnCompletionListener
                stopPositionTicker()
                lastIsPlaying = false
                releaseWakeLock()
                val finalPos = currentDurationMs.coerceAtLeast(currentPositionMs)
                currentPositionMs = finalPos
                publishMediaSessionAndNotification(isPlaying = false, positionMs = finalPos)
                emitNativeAudioState(
                    isPlaying = false,
                    positionMs = finalPos,
                    durationMs = currentDurationMs,
                    ended = true
                )
            }

            mp.setOnErrorListener { erroredPlayer, _, _ ->
                if (mediaPlayer !== erroredPlayer) return@setOnErrorListener true
                stopPositionTicker()
                isPlayerPrepared = false
                lastIsPlaying = false
                releaseWakeLock()
                publishMediaSessionAndNotification(isPlaying = false, positionMs = currentPositionMs)
                emitNativeAudioState(
                    isPlaying = false,
                    positionMs = currentPositionMs,
                    durationMs = currentDurationMs,
                    ended = false
                )
                true
            }

            mp.prepareAsync()
        } catch (_: Exception) {
            stopPositionTicker()
            isPlayerPrepared = false
            lastIsPlaying = false
            releaseWakeLock()
            publishMediaSessionAndNotification(isPlaying = false, positionMs = 0L)
            emitNativeAudioState(isPlaying = false, positionMs = 0L, durationMs = currentDurationMs, ended = false)
        }
    }

    private fun configureDataSource(
        mp: MediaPlayer,
        filePath: String,
        contentUriStr: String,
        rawUriStr: String
    ): Boolean {
        if (filePath.isNotEmpty()) {
            val f = File(filePath)
            if (f.exists() && f.canRead()) {
                try {
                    mp.setDataSource(f.absolutePath)
                    return true
                } catch (_: Exception) {
                    // Fall through to contentUri / rawUri
                }
            }
        }
        if (contentUriStr.startsWith("content://")) {
            try {
                mp.setDataSource(applicationContext, Uri.parse(contentUriStr))
                return true
            } catch (_: Exception) {
                // Fall through to rawUri
            }
        }
        if (rawUriStr.isNotEmpty()) {
            try {
                when {
                    rawUriStr.startsWith("content://") -> {
                        mp.setDataSource(applicationContext, Uri.parse(rawUriStr))
                        return true
                    }
                    rawUriStr.startsWith("file://") -> {
                        val decoded = Uri.parse(rawUriStr).path
                        if (!decoded.isNullOrBlank() && File(decoded).exists()) {
                            mp.setDataSource(decoded)
                            return true
                        }
                    }
                    rawUriStr.startsWith("http://") || rawUriStr.startsWith("https://") -> {
                        mp.setDataSource(rawUriStr)
                        return true
                    }
                    File(rawUriStr).exists() -> {
                        mp.setDataSource(rawUriStr)
                        return true
                    }
                }
            } catch (_: Exception) {
                return false
            }
        }
        return false
    }

    private fun pauseNativePlayback(notifyTransport: Boolean) {
        stopPositionTicker()
        pausedByTransientFocusLoss = false
        val mp = mediaPlayer
        if (mp != null && isPlayerPrepared) {
            try {
                if (mp.isPlaying) {
                    mp.pause()
                }
                currentPositionMs = mp.currentPosition.toLong().coerceAtLeast(0L)
            } catch (_: Exception) {
                // Ignore pause errors
            }
        }
        lastIsPlaying = false
        releaseWakeLock()
        publishMediaSessionAndNotification(isPlaying = false, positionMs = currentPositionMs)
        emitNativeAudioState(
            isPlaying = false,
            positionMs = currentPositionMs,
            durationMs = currentDurationMs,
            ended = false
        )
        if (notifyTransport) {
            transportListener?.invoke("pause", null)
        }
    }

    private fun resumeNativePlayback(notifyTransport: Boolean) {
        val mp = mediaPlayer
        if (mp == null || !isPlayerPrepared) {
            if (notifyTransport) {
                transportListener?.invoke("play", null)
            }
            return
        }
        pausedByTransientFocusLoss = false
        requestStableAudioFocus()
        acquireWakeLock()
        try {
            mp.setVolume(1.0f, 1.0f)
            applyPlaybackSpeedToPlayer(mp, currentRate)
            if (!mp.isPlaying) {
                mp.start()
            }
            lastIsPlaying = true
            currentPositionMs = mp.currentPosition.toLong().coerceAtLeast(0L)
        } catch (_: Exception) {
            lastIsPlaying = false
            releaseWakeLock()
        }
        publishMediaSessionAndNotification(isPlaying = lastIsPlaying, positionMs = currentPositionMs)
        emitNativeAudioState(
            isPlaying = lastIsPlaying,
            positionMs = currentPositionMs,
            durationMs = currentDurationMs,
            ended = false
        )
        if (lastIsPlaying) {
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
        val mp = mediaPlayer
        if (mp != null && isPlayerPrepared) {
            try {
                mp.seekTo(clampedMs.toInt())
            } catch (_: Exception) {
                // Ignore seek errors
            }
        } else {
            pendingStartTimeMs = clampedMs
        }
        publishMediaSessionAndNotification(isPlaying = lastIsPlaying, positionMs = clampedMs)
        emitNativeAudioState(
            isPlaying = lastIsPlaying,
            positionMs = clampedMs,
            durationMs = currentDurationMs,
            ended = false
        )
    }

    private fun setNativePlaybackRate(rate: Float) {
        currentRate = rate.coerceIn(0.25f, 3.0f)
        val mp = mediaPlayer
        if (mp != null && isPlayerPrepared) {
            val wasPlaying = isCurrentlyPlaying()
            applyPlaybackSpeedToPlayer(mp, currentRate)
            // On some OEMs setting playbackParams resumes a paused player; restore paused state if needed
            if (!wasPlaying && isCurrentlyPlaying()) {
                try {
                    mp.pause()
                } catch (_: Exception) {
                    // Ignore
                }
            }
        }
        publishMediaSessionAndNotification(isPlaying = lastIsPlaying, positionMs = currentPositionMs)
    }

    private fun applyPlaybackSpeedToPlayer(mp: MediaPlayer, rate: Float) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                val params = mp.playbackParams
                params.speed = rate
                mp.playbackParams = params
            } catch (_: Exception) {
                // Ignore OEM playbackParams exceptions
            }
        }
    }

    private fun isCurrentlyPlaying(): Boolean {
        return try {
            mediaPlayer?.isPlaying == true
        } catch (_: Exception) {
            false
        }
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
        mainHandler.postDelayed(positionTicker, TICK_INTERVAL_MS)
    }

    private fun stopPositionTicker() {
        mainHandler.removeCallbacks(positionTicker)
    }

    private fun emitNativeAudioState(
        isPlaying: Boolean,
        positionMs: Long,
        durationMs: Long,
        ended: Boolean
    ) {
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
                    .setAudioAttributes(musicAudioAttributes)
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
        pausedByTransientFocusLoss = false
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

    private fun releaseMediaPlayerOnly() {
        val mp = mediaPlayer
        mediaPlayer = null
        isPlayerPrepared = false
        if (mp != null) {
            try {
                if (mp.isPlaying) {
                    mp.stop()
                }
            } catch (_: Exception) {
                // Ignore stop errors
            }
            try {
                mp.reset()
                mp.release()
            } catch (_: Exception) {
                // Ignore release errors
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
        releaseMediaPlayerOnly()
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
        isServiceRunning = false
        isForegroundActive = false
        isNativeEngineActive = false
        stopPositionTicker()
        releaseMediaPlayerOnly()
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
