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
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.support.v4.media.MediaMetadataCompat
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.media.app.NotificationCompat.MediaStyle
import java.io.File

/**
 * Standard Android Foreground MediaPlayback Service + MediaSessionCompat for Music-only playback.
 * Feeds native Android MediaStyle notifications, Lock Screen transport controls, and OEM
 * Dynamic Island / Dynamic Port capsules (e.g., Tecno HiOS) without drawing any custom overlay.
 */
class MadaAudioService : Service() {

    companion object {
        const val CHANNEL_ID = "mada_music_playback"
        const val NOTIFICATION_ID = 2401

        const val ACTION_UPDATE = "com.mirva.mada.action.AUDIO_UPDATE"
        const val ACTION_CLEAR = "com.mirva.mada.action.AUDIO_CLEAR"
        const val ACTION_TRANSPORT_PLAY = "com.mirva.mada.action.TRANSPORT_PLAY"
        const val ACTION_TRANSPORT_PAUSE = "com.mirva.mada.action.TRANSPORT_PAUSE"
        const val ACTION_TRANSPORT_NEXT = "com.mirva.mada.action.TRANSPORT_NEXT"
        const val ACTION_TRANSPORT_PREV = "com.mirva.mada.action.TRANSPORT_PREV"

        const val EXTRA_TITLE = "extra_title"
        const val EXTRA_ARTIST = "extra_artist"
        const val EXTRA_ALBUM = "extra_album"
        const val EXTRA_DURATION_MS = "extra_duration_ms"
        const val EXTRA_POSITION_MS = "extra_position_ms"
        const val EXTRA_IS_PLAYING = "extra_is_playing"
        const val EXTRA_SPEED = "extra_speed"
        const val EXTRA_ARTWORK_PATH = "extra_artwork_path"
        const val EXTRA_HAS_NEXT = "extra_has_next"
        const val EXTRA_HAS_PREV = "extra_has_prev"

        @Volatile
        var transportListener: ((action: String, seekPositionMs: Long?) -> Unit)? = null

        @Volatile
        var isServiceRunning: Boolean = false
    }

    private var mediaSession: MediaSessionCompat? = null
    private var cachedArtworkKey: String? = null
    private var cachedArtworkBitmap: Bitmap? = null
    private var isForegroundActive: Boolean = false
    private var lastIsPlaying: Boolean = false

    override fun onCreate() {
        super.onCreate()
        isServiceRunning = true
        createNotificationChannel()
        initMediaSession()
    }

    private fun initMediaSession() {
        if (mediaSession != null) return
        val session = MediaSessionCompat(this, "MadaMusicSession")
        session.setCallback(object : MediaSessionCompat.Callback() {
            override fun onPlay() {
                transportListener?.invoke("play", null)
            }

            override fun onPause() {
                transportListener?.invoke("pause", null)
            }

            override fun onSkipToNext() {
                transportListener?.invoke("next", null)
            }

            override fun onSkipToPrevious() {
                transportListener?.invoke("previous", null)
            }

            override fun onSeekTo(pos: Long) {
                transportListener?.invoke("seekto", pos.coerceAtLeast(0L))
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
            ACTION_CLEAR -> {
                clearAndStop()
                return START_NOT_STICKY
            }
            ACTION_TRANSPORT_PLAY -> {
                transportListener?.invoke("play", null)
                return START_NOT_STICKY
            }
            ACTION_TRANSPORT_PAUSE -> {
                transportListener?.invoke("pause", null)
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

    private fun handleUpdateIntent(intent: Intent) {
        initMediaSession()
        val session = mediaSession ?: return

        val title = intent.getStringExtra(EXTRA_TITLE)?.takeIf { it.isNotBlank() } ?: "MADA"
        val artist = intent.getStringExtra(EXTRA_ARTIST)?.takeIf { it.isNotBlank() } ?: "MIRVA"
        val album = intent.getStringExtra(EXTRA_ALBUM)?.takeIf { it.isNotBlank() } ?: "MADA"
        val durationMs = intent.getLongExtra(EXTRA_DURATION_MS, 0L).coerceAtLeast(0L)
        val positionMs = intent.getLongExtra(EXTRA_POSITION_MS, 0L).coerceAtLeast(0L)
        val isPlaying = intent.getBooleanExtra(EXTRA_IS_PLAYING, false)
        val speed = intent.getFloatExtra(EXTRA_SPEED, 1.0f).coerceAtLeast(0.25f)
        val artworkPath = intent.getStringExtra(EXTRA_ARTWORK_PATH) ?: ""
        val hasNext = intent.getBooleanExtra(EXTRA_HAS_NEXT, true)
        val hasPrev = intent.getBooleanExtra(EXTRA_HAS_PREV, true)

        lastIsPlaying = isPlaying

        val artworkBitmap = resolveArtworkBitmap(artworkPath)

        val metadataBuilder = MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, title)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, artist)
            .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, album)
            .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, durationMs)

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
        if (hasNext) actions = actions or PlaybackStateCompat.ACTION_SKIP_TO_NEXT
        if (hasPrev) actions = actions or PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS

        val stateCode = if (isPlaying) {
            PlaybackStateCompat.STATE_PLAYING
        } else {
            PlaybackStateCompat.STATE_PAUSED
        }

        val playbackState = PlaybackStateCompat.Builder()
            .setActions(actions)
            .setState(stateCode, positionMs, if (isPlaying) speed else 0f)
            .build()

        session.setPlaybackState(playbackState)
        if (!session.isActive) {
            session.isActive = true
        }

        val notification = buildMediaNotification(
            session = session,
            title = title,
            artist = artist,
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
