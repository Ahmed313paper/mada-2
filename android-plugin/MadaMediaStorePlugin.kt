package com.mirva.mada

import android.Manifest
import android.app.Activity
import android.app.RecoverableSecurityException
import android.content.BroadcastReceiver
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.database.Cursor
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.media.AudioManager
import android.media.MediaMetadataRetriever
import android.media.MediaScannerConnection
import android.media.ThumbnailUtils
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.provider.Settings
import android.util.Size
import android.view.WindowManager
import android.webkit.WebView
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

@CapacitorPlugin(
    name = "MadaMediaStore",
    permissions = [
        Permission(
            alias = "mediaImagesAndVideo",
            strings = [
                Manifest.permission.READ_MEDIA_VIDEO,
                Manifest.permission.READ_MEDIA_AUDIO
            ]
        ),
        Permission(
            alias = "legacyStorage",
            strings = [
                Manifest.permission.READ_EXTERNAL_STORAGE,
                Manifest.permission.WRITE_EXTERNAL_STORAGE
            ]
        ),
        Permission(
            alias = "notifications",
            strings = [
                Manifest.permission.POST_NOTIFICATIONS
            ]
        )
    ]
)
class MadaMediaStorePlugin : Plugin() {

    private data class PendingTrashDelete(
        val call: PluginCall,
        val stagedFile: File,
        val originalPath: String,
        val contentUri: Uri,
        val retryContentDeleteAfterGrant: Boolean
    )

    companion object {
        private const val MIN_DURATION_MS = 100L // 0.1 seconds up to multi-hour files
        const val REQUEST_CODE_TRASH_DELETE = 9402
        const val REQUEST_CODE_ALL_FILES_ACCESS = 9403
        const val REQUEST_CODE_NATIVE_VIDEO_PLAYER = 9404

        @Volatile
        private var pendingTrashDelete: PendingTrashDelete? = null

        @Volatile
        private var pendingAllFilesCall: PluginCall? = null

        @Volatile
        private var pendingNativeVideoCall: PluginCall? = null

        @Volatile
        private var activeInstance: MadaMediaStorePlugin? = null

        private val externalMediaLock = Any()

        @Volatile
        private var pendingExternalMedia: JSObject? = null

        @JvmStatic
        fun setPendingExternalMedia(payload: JSObject?) {
            synchronized(externalMediaLock) {
                pendingExternalMedia = payload
            }
        }

        private fun extractExtraUri(intent: Intent, vararg keys: String): Uri? {
            for (key in keys) {
                runCatching {
                    val str = intent.getStringExtra(key)?.trim()
                    if (!str.isNullOrEmpty()) {
                        return if (str.startsWith("/")) Uri.fromFile(File(str)) else Uri.parse(str)
                    }
                }
                runCatching {
                    @Suppress("DEPRECATION")
                    val parcel = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        intent.getParcelableExtra(key, Uri::class.java)
                    } else {
                        intent.getParcelableExtra<Uri>(key)
                    }
                    if (parcel != null) return parcel
                }
            }
            return null
        }

        private fun readTextFromUri(context: Context, uri: Uri, maxBytes: Int = 2 * 1024 * 1024): String {
            return runCatching {
                when (uri.scheme?.lowercase()) {
                    "file" -> {
                        val p = uri.path ?: return@runCatching ""
                        val f = File(p)
                        if (!f.exists() || !f.canRead() || f.length() > maxBytes) return@runCatching ""
                        f.readText(Charsets.UTF_8)
                    }
                    "content" -> {
                        context.contentResolver.openInputStream(uri)?.use { input ->
                            val buffer = java.io.ByteArrayOutputStream()
                            val chunk = ByteArray(8192)
                            var total = 0
                            while (total < maxBytes) {
                                val read = input.read(chunk, 0, minOf(chunk.size, maxBytes - total))
                                if (read <= 0) break
                                buffer.write(chunk, 0, read)
                                total += read
                            }
                            buffer.toString("UTF-8")
                        } ?: ""
                    }
                    else -> ""
                }
            }.getOrDefault("").trim()
        }

        private fun readSiblingText(filePath: String, extensions: List<String>): String {
            if (filePath.isBlank()) return ""
            return runCatching {
                val mediaFile = File(filePath)
                val parent = mediaFile.parentFile ?: return@runCatching ""
                val baseName = mediaFile.nameWithoutExtension
                if (baseName.isBlank()) return@runCatching ""
                for (ext in extensions) {
                    val candidate = File(parent, "$baseName.$ext")
                    if (candidate.exists() && candidate.isFile && candidate.canRead() && candidate.length() in 1..(2 * 1024 * 1024)) {
                        return@runCatching candidate.readText(Charsets.UTF_8).trim()
                    }
                }
                ""
            }.getOrDefault("")
        }

        private fun copyContentUriToCacheFile(
            context: Context,
            uri: Uri,
            cacheSubdir: String,
            fileName: String,
            cleanOld: Boolean
        ): File? {
            return runCatching {
                val dir = File(context.cacheDir, cacheSubdir)
                if (!dir.exists()) dir.mkdirs()
                if (cleanOld) {
                    dir.listFiles()?.forEach { old ->
                        runCatching { old.delete() }
                    }
                }
                val safeName = fileName.replace(Regex("[\\\\/:*?\"<>|]+"), "_").ifBlank { "media_tmp" }
                val outFile = File(dir, "${System.currentTimeMillis()}_$safeName")
                context.contentResolver.openInputStream(uri)?.use { input ->
                    FileOutputStream(outFile).use { output ->
                        val buffer = ByteArray(64 * 1024)
                        while (true) {
                            val read = input.read(buffer)
                            if (read <= 0) break
                            output.write(buffer, 0, read)
                        }
                        output.flush()
                    }
                } ?: return@runCatching null
                if (outFile.exists() && outFile.length() > 0L) outFile else null
            }.getOrNull()
        }

        private fun extractDurationMsSafe(context: Context, filePath: String, uri: Uri): Long {
            val retriever = MediaMetadataRetriever()
            return try {
                when {
                    filePath.isNotBlank() && File(filePath).exists() -> retriever.setDataSource(filePath)
                    uri.scheme == "file" && !uri.path.isNullOrBlank() -> retriever.setDataSource(uri.path)
                    else -> retriever.setDataSource(context, uri)
                }
                retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
                    ?.toLongOrNull()
                    ?.coerceAtLeast(0L)
                    ?: 0L
            } catch (_: Exception) {
                0L
            } finally {
                runCatching { retriever.release() }
            }
        }

        private fun parseDurationExtraMs(intent: Intent): Long {
            val extras = intent.extras ?: return 0L
            for (key in arrayOf("duration_ms", "durationMs", "duration")) {
                if (!extras.containsKey(key)) continue
                @Suppress("DEPRECATION")
                val raw = extras.get(key) ?: continue
                val num = when (raw) {
                    is Long -> raw
                    is Int -> raw.toLong()
                    is Double -> Math.round(raw)
                    is Float -> Math.round(raw.toDouble())
                    is String -> raw.trim().toDoubleOrNull()?.let { Math.round(it) } ?: 0L
                    else -> 0L
                }
                if (num > 0L) return num
            }
            return 0L
        }

        @JvmStatic
        fun handleExternalViewIntent(context: Context, intent: Intent?, webView: WebView?) {
            if (intent?.action != Intent.ACTION_VIEW) return
            val uri = intent.data ?: intent.clipData?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.uri ?: return
            val uriString = uri.toString().trim()
            if (uriString.isEmpty()) return

            val resolvedMime = runCatching { context.contentResolver.getType(uri) }
                .getOrNull()
                ?.takeIf { it.isNotBlank() }
                ?: intent.type?.takeIf { it.isNotBlank() }
                ?: ""

            val extraTitle = intent.getStringExtra("title")?.trim().orEmpty()
            val extraArtist = (
                intent.getStringExtra("artist")
                    ?: intent.getStringExtra("channel")
                    ?: ""
                ).trim()
            val extraSourceApp = (intent.getStringExtra("source_app") ?: "").trim().lowercase()
            val extraDurationMs = parseDurationExtraMs(intent)
            val lyricsUri = extractExtraUri(intent, "lyrics_uri", "lyricsUri")
            val subtitleUri = extractExtraUri(intent, "subtitle_uri", "subtitleUri")
            val thumbnailUriExtra = extractExtraUri(intent, "thumbnail_uri", "thumbnailUri")

            var displayName = ""
            var sizeBytes = 0L

            if (uri.scheme == "content") {
                runCatching {
                    context.contentResolver.query(
                        uri,
                        arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE),
                        null,
                        null,
                        null
                    )?.use { cursor ->
                        if (cursor.moveToFirst()) {
                            val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                            if (nameIdx >= 0) {
                                displayName = cursor.getString(nameIdx) ?: ""
                            }
                            val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                            if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) {
                                sizeBytes = cursor.getLong(sizeIdx).coerceAtLeast(0L)
                            }
                        }
                    }
                }
                if (sizeBytes <= 0L) {
                    sizeBytes = runCatching {
                        context.contentResolver.openAssetFileDescriptor(uri, "r")?.use { afd ->
                            afd.length.takeIf { it >= 0L } ?: 0L
                        } ?: 0L
                    }.getOrDefault(0L)
                }
            } else if (uri.scheme == "file") {
                val p = uri.path
                if (!p.isNullOrBlank()) {
                    val f = File(p)
                    displayName = f.name
                    if (f.exists()) sizeBytes = f.length().coerceAtLeast(0L)
                }
            }

            if (displayName.isBlank()) {
                displayName = uri.lastPathSegment
                    ?.substringAfterLast('/')
                    ?.substringAfterLast(':')
                    ?.takeIf { it.isNotBlank() }
                    ?: extraTitle.ifBlank { "Media" }
            }

            var resolvedFilePath = ""
            if (uri.scheme == "file") {
                val p = uri.path ?: ""
                if (p.isNotBlank() && File(p).exists() && File(p).canRead()) {
                    resolvedFilePath = p
                }
            } else if (uri.scheme == "content") {
                runCatching {
                    context.contentResolver.query(
                        uri,
                        arrayOf(MediaStore.MediaColumns.DATA),
                        null,
                        null,
                        null
                    )?.use { c ->
                        if (c.moveToFirst()) {
                            val dataIdx = c.getColumnIndex(MediaStore.MediaColumns.DATA)
                            if (dataIdx >= 0) {
                                val candidate = c.getString(dataIdx) ?: ""
                                if (candidate.isNotBlank() && File(candidate).exists() && File(candidate).canRead()) {
                                    resolvedFilePath = candidate
                                }
                            }
                        }
                    }
                }
            }

            val lowerName = displayName.lowercase()
            val lowerMime = resolvedMime.lowercase()
            val isAudio = lowerMime.startsWith("audio/") ||
                lowerMime == "application/ogg" ||
                lowerMime == "application/x-flac" ||
                lowerName.matches(Regex(".*\\.(mp3|m4a|aac|wav|ogg|flac|opus)$"))

            val mediaType = if (isAudio) "audio" else "video"
            val cleanTitle = extraTitle.ifBlank { displayName.substringBeforeLast('.').ifBlank { displayName } }
            val appCtx = context.applicationContext
            val receivedAt = System.currentTimeMillis()

            // Perform content:// stream proxying (for WebView <video>), thumbnail caching, metadata,
            // and companion .lrc/.srt loading off the UI thread so launch stays instant and ANR-free.
            Thread {
                var playableUri = if (resolvedFilePath.isNotEmpty()) {
                    Uri.fromFile(File(resolvedFilePath)).toString()
                } else {
                    uriString
                }
                var finalSizeBytes = sizeBytes
                var cachedPlayPath = ""

                // WebView HTML5 <video> cannot decode content:// URIs directly; copy safely to cacheDir/mada_ext_play/
                // so Capacitor.convertFileSrc serves it smoothly with full HTTP Range seeking.
                if (!isAudio && resolvedFilePath.isEmpty() && uri.scheme == "content") {
                    val cachedFile = copyContentUriToCacheFile(
                        context = appCtx,
                        uri = uri,
                        cacheSubdir = "mada_ext_play",
                        fileName = displayName,
                        cleanOld = true
                    )
                    if (cachedFile != null) {
                        cachedPlayPath = cachedFile.absolutePath
                        playableUri = Uri.fromFile(cachedFile).toString()
                        if (finalSizeBytes <= 0L) {
                            finalSizeBytes = cachedFile.length().coerceAtLeast(0L)
                        }
                    }
                }

                val durationMs = if (extraDurationMs > 0L) {
                    extraDurationMs
                } else {
                    extractDurationMsSafe(appCtx, resolvedFilePath.ifEmpty { cachedPlayPath }, uri)
                }

                var lyricsText = if (lyricsUri != null) readTextFromUri(appCtx, lyricsUri) else ""
                var subtitleText = if (subtitleUri != null) readTextFromUri(appCtx, subtitleUri) else ""

                if (lyricsText.isEmpty() && resolvedFilePath.isNotEmpty()) {
                    lyricsText = readSiblingText(resolvedFilePath, listOf("lrc"))
                }
                if (subtitleText.isEmpty() && resolvedFilePath.isNotEmpty()) {
                    subtitleText = readSiblingText(resolvedFilePath, listOf("srt", "vtt"))
                }

                // If subtitle_uri contains .lrc or lyrics_uri contains .srt, cross-populate cleanly
                if (lyricsText.isEmpty() && subtitleText.contains(Regex("\\[\\d{1,2}:\\d{2}"))) {
                    lyricsText = subtitleText
                }

                var resolvedThumbUri = ""
                if (thumbnailUriExtra != null) {
                    resolvedThumbUri = when (thumbnailUriExtra.scheme?.lowercase()) {
                        "http", "https", "file" -> thumbnailUriExtra.toString()
                        "content" -> {
                            val thumbFile = copyContentUriToCacheFile(
                                context = appCtx,
                                uri = thumbnailUriExtra,
                                cacheSubdir = "mada_ext_thumbs",
                                fileName = "thumb_${receivedAt}.jpg",
                                cleanOld = true
                            )
                            thumbFile?.let { Uri.fromFile(it).toString() } ?: ""
                        }
                        else -> ""
                    }
                }

                val payload = JSObject().apply {
                    put("uri", uriString)
                    put("playableUri", playableUri)
                    put("contentUri", if (uri.scheme == "content") uriString else "")
                    put("filePath", resolvedFilePath)
                    put("displayName", displayName)
                    put("title", cleanTitle)
                    if (extraArtist.isNotEmpty()) put("artist", extraArtist)
                    if (extraSourceApp.isNotEmpty()) put("sourceApp", extraSourceApp)
                    put("mimeType", resolvedMime.ifBlank { if (isAudio) "audio/mpeg" else "video/mp4" })
                    put("sizeBytes", finalSizeBytes)
                    put("durationMs", durationMs)
                    if (resolvedThumbUri.isNotEmpty()) put("thumbnailUri", resolvedThumbUri)
                    if (lyricsText.isNotEmpty()) put("lyricsText", lyricsText)
                    if (subtitleText.isNotEmpty()) put("subtitleText", subtitleText)
                    put("mediaType", mediaType)
                    put("receivedAt", receivedAt)
                }

                setPendingExternalMedia(payload)

                val payloadJson = payload.toString()
                val targetWebView = webView ?: activeInstance?.bridge?.webView
                targetWebView?.post {
                    targetWebView.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('mada:openExternalMedia', { detail: $payloadJson }));",
                        null
                    )
                }
            }.start()
        }

        @JvmStatic
        fun handleAllFilesAccessActivityResult() {
            val pending = pendingAllFilesCall ?: return
            pendingAllFilesCall = null
            val granted = Build.VERSION.SDK_INT < Build.VERSION_CODES.R ||
                Environment.isExternalStorageManager()
            val result = JSObject()
            result.put("granted", granted)
            pending.resolve(result)
        }

        @JvmStatic
        fun handleNativeVideoPlayerActivityResult(resultCode: Int, data: Intent?) {
            val pending = pendingNativeVideoCall ?: return
            pendingNativeVideoCall = null
            val result = JSObject()
            result.put("closed", true)
            result.put("ok", resultCode == Activity.RESULT_OK)
            if (data != null) {
                val posMs = data.getLongExtra(MadaVideoPlayerActivity.RESULT_POSITION_MS, 0L).coerceAtLeast(0L)
                val durMs = data.getLongExtra(MadaVideoPlayerActivity.RESULT_DURATION_MS, 0L).coerceAtLeast(0L)
                val rate = data.getFloatExtra(MadaVideoPlayerActivity.RESULT_PLAYBACK_RATE, 1.0f).toDouble()
                val ended = data.getBooleanExtra(MadaVideoPlayerActivity.RESULT_ENDED, false)
                val trackId = data.getStringExtra(MadaVideoPlayerActivity.RESULT_TRACK_ID).orEmpty()
                val err = data.getStringExtra(MadaVideoPlayerActivity.RESULT_ERROR)
                result.put("positionSec", posMs / 1000.0)
                result.put("durationSec", durMs / 1000.0)
                result.put("playbackRate", rate)
                result.put("ended", ended)
                if (trackId.isNotEmpty()) result.put("trackId", trackId)
                if (!err.isNullOrBlank()) result.put("error", err)
            }
            pending.resolve(result)
        }

        @JvmStatic
        fun handleTrashDeleteActivityResult(resultCode: Int) {
            val pending = pendingTrashDelete ?: return
            pendingTrashDelete = null
            val plugin = activeInstance ?: return

            if (resultCode == Activity.RESULT_OK) {
                if (pending.retryContentDeleteAfterGrant) {
                    try {
                        plugin.context.contentResolver.delete(pending.contentUri, null, null)
                    } catch (_: Exception) {
                        // Best-effort post-grant delete
                    }
                }
                val parentPath = File(pending.originalPath).parent
                val pathsToScan = if (!parentPath.isNullOrBlank()) {
                    arrayOf(pending.originalPath, parentPath)
                } else {
                    arrayOf(pending.originalPath)
                }
                plugin.scanMediaPaths(pathsToScan)

                val result = JSObject()
                result.put("moved", true)
                result.put("mode", "staged")
                result.put("originalPath", pending.originalPath)
                result.put("contentUri", pending.contentUri.toString())
                result.put("trashPath", pending.stagedFile.absolutePath)
                result.put("uri", Uri.fromFile(pending.stagedFile).toString())
                pending.call.resolve(result)
            } else {
                // User cancelled system delete dialog -> remove staged copy so zero duplicate remains
                try {
                    if (pending.stagedFile.exists()) {
                        pending.stagedFile.delete()
                    }
                } catch (_: Exception) {
                    // Ignore cleanup errors
                }
                pending.call.reject("User cancelled system delete confirmation", "USER_CANCELLED")
            }
        }
    }

    private var volumeReceiver: BroadcastReceiver? = null
    private var mediaAddedReceiver: BroadcastReceiver? = null

    @Volatile
    private var lastVibrateAtMs: Long = 0L

    override fun load() {
        super.load()
        activeInstance = this
        bindAudioServiceCallbacks()
        registerVolumeObserver()
        registerMediaAddedObserver()
    }

    override fun handleOnDestroy() {
        MadaAudioService.transportListener = null
        MadaAudioService.stateListener = null
        unregisterVolumeObserver()
        unregisterMediaAddedObserver()
        if (activeInstance === this) {
            activeInstance = null
        }
        super.handleOnDestroy()
    }

    private fun registerMediaAddedObserver() {
        if (mediaAddedReceiver != null) return
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(ctx: Context?, intent: Intent?) {
                if (intent?.action != "app.mirva.action.MEDIA_ADDED") return
                val extraPath = (
                    intent.getStringExtra("path")
                        ?: intent.getStringExtra("filePath")
                        ?: ""
                    ).trim()
                val extraUri = (intent.getStringExtra("uri") ?: intent.dataString ?: "").trim()

                val pathsToScan = mutableListOf<String>()
                if (extraPath.isNotEmpty()) pathsToScan.add(extraPath)
                runCatching {
                    val dlRasid = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "RASID")
                    if (dlRasid.exists()) pathsToScan.add(dlRasid.absolutePath)
                    val movies = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES)
                    if (movies.exists()) pathsToScan.add(movies.absolutePath)
                    val music = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC)
                    if (music.exists()) pathsToScan.add(music.absolutePath)
                }
                if (pathsToScan.isNotEmpty()) {
                    scanMediaPaths(pathsToScan.toTypedArray())
                }

                val detail = JSObject().apply {
                    put("path", extraPath)
                    put("uri", extraUri)
                    put("receivedAt", System.currentTimeMillis())
                }
                val json = detail.toString()
                bridge?.webView?.post {
                    bridge?.webView?.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('mada:mediaAddedBroadcast', { detail: $json }));",
                        null
                    )
                }
            }
        }
        try {
            val filter = IntentFilter("app.mirva.action.MEDIA_ADDED")
            ContextCompat.registerReceiver(
                context,
                receiver,
                filter,
                ContextCompat.RECEIVER_EXPORTED
            )
            mediaAddedReceiver = receiver
        } catch (_: Exception) {
            mediaAddedReceiver = null
        }
    }

    private fun unregisterMediaAddedObserver() {
        val receiver = mediaAddedReceiver ?: return
        mediaAddedReceiver = null
        try {
            context.unregisterReceiver(receiver)
        } catch (_: Exception) {
            // Ignore already unregistered receiver
        }
    }

    @PluginMethod
    fun finishActivity(call: PluginCall) {
        val targetActivity = activity
        call.resolve()
        targetActivity?.runOnUiThread {
            targetActivity.finish()
        }
    }

    private fun registerVolumeObserver() {
        if (volumeReceiver != null) return
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(ctx: Context?, intent: Intent?) {
                if (intent?.action != "android.media.VOLUME_CHANGED_ACTION") return
                val streamType = intent.getIntExtra("android.media.EXTRA_VOLUME_STREAM_TYPE", -1)
                if (streamType != -1 && streamType != AudioManager.STREAM_MUSIC) return
                val am = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
                val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
                val current = am.getStreamVolume(AudioManager.STREAM_MUSIC).coerceIn(0, max)
                val percent = Math.round((current * 100f) / max.toFloat())
                bridge?.webView?.post {
                    bridge?.webView?.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('mada:deviceVolumeChanged', { detail: { percent: $percent, level: $current, maxLevel: $max } }));",
                        null
                    )
                }
            }
        }
        try {
            val filter = IntentFilter("android.media.VOLUME_CHANGED_ACTION")
            ContextCompat.registerReceiver(
                context,
                receiver,
                filter,
                ContextCompat.RECEIVER_EXPORTED
            )
            volumeReceiver = receiver
        } catch (_: Exception) {
            volumeReceiver = null
        }
    }

    private fun unregisterVolumeObserver() {
        val receiver = volumeReceiver ?: return
        volumeReceiver = null
        try {
            context.unregisterReceiver(receiver)
        } catch (_: Exception) {
            // Ignore already unregistered receiver
        }
    }

    @PluginMethod
    fun getDeviceVolume(call: PluginCall) {
        val am = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        if (am == null) {
            val fallback = JSObject()
            fallback.put("level", 10)
            fallback.put("maxLevel", 15)
            fallback.put("percent", 67)
            call.resolve(fallback)
            return
        }
        val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
        val current = am.getStreamVolume(AudioManager.STREAM_MUSIC).coerceIn(0, max)
        val percent = Math.round((current * 100f) / max.toFloat())
        val result = JSObject()
        result.put("level", current)
        result.put("maxLevel", max)
        result.put("percent", percent)
        call.resolve(result)
    }

    @PluginMethod
    fun setDeviceVolume(call: PluginCall) {
        val am = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        if (am == null) {
            call.reject("AudioManager unavailable")
            return
        }
        val rawPercent = (call.getInt("percent") ?: call.getDouble("percent")?.toInt() ?: 50).coerceIn(0, 100)
        val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
        val targetLevel = Math.round((rawPercent / 100f) * max.toFloat()).coerceIn(0, max)
        try {
            // flags = 0 keeps Android's default system volume popup hidden under MADA's vertical edge bar
            am.setStreamVolume(AudioManager.STREAM_MUSIC, targetLevel, 0)
        } catch (_: Exception) {
            // Ignore Do Not Disturb / policy restrictions
        }
        val updatedLevel = am.getStreamVolume(AudioManager.STREAM_MUSIC).coerceIn(0, max)
        val updatedPercent = Math.round((updatedLevel * 100f) / max.toFloat())
        val result = JSObject()
        result.put("level", updatedLevel)
        result.put("maxLevel", max)
        result.put("percent", updatedPercent)
        call.resolve(result)
    }

    private fun bindAudioServiceCallbacks() {
        MadaAudioService.transportListener = { action, seekPositionMs ->
            val data = JSObject()
            data.put("action", action)
            if (seekPositionMs != null) {
                data.put("positionMs", seekPositionMs)
            }
            notifyListeners("musicMediaAction", data)
        }
        MadaAudioService.stateListener = { isPlaying, currentTimeSec, durationSec, trackId, ended ->
            val detail = JSObject()
            detail.put("isPlaying", isPlaying)
            detail.put("currentTime", currentTimeSec)
            detail.put("duration", durationSec)
            detail.put("trackId", trackId)
            detail.put("ended", ended)
            val payloadJson = detail.toString()
            bridge?.webView?.post {
                bridge?.webView?.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('mada:nativeAudioState', { detail: $payloadJson }));",
                    null
                )
            }
        }
    }

    @PluginMethod
    fun openNativeVideoPlayer(call: PluginCall) {
        val targetActivity = activity
        if (targetActivity == null) {
            call.reject("Activity unavailable")
            return
        }

        val rawContentUri = (call.getString("contentUri") ?: "").trim()
        val rawFilePath = (call.getString("filePath") ?: "").trim()
        val rawUri = (call.getString("uri") ?: "").trim()
        val title = (call.getString("title") ?: "").trim()
        val mimeType = (call.getString("mimeType") ?: "video/*").trim().ifBlank { "video/*" }
        val startTimeSec = (call.getDouble("startTimeSec") ?: 0.0).coerceAtLeast(0.0)
        val playbackRate = (call.getDouble("playbackRate") ?: 1.0).toFloat().coerceIn(0.25f, 4.0f)
        val subtitleUri = (call.getString("subtitleUri") ?: "").trim()
        val subtitleText = call.getString("subtitleText") ?: ""
        val trackId = (call.getString("trackId") ?: "").trim()

        // Prefer MediaStore content:// URI over raw POSIX paths to avoid Scoped Storage EACCES
        val resolvedContentUri = resolveMediaContentUri(rawContentUri, rawFilePath, rawUri)
        val contentUriStr = resolvedContentUri?.toString() ?: rawContentUri

        if (contentUriStr.isBlank() && rawFilePath.isBlank() && rawUri.isBlank()) {
            call.reject("No video URI provided")
            return
        }

        pendingNativeVideoCall?.let { previous ->
            val cancelled = JSObject().apply {
                put("closed", true)
                put("ok", false)
            }
            previous.resolve(cancelled)
        }
        pendingNativeVideoCall = call

        targetActivity.runOnUiThread {
            try {
                val launchIntent = Intent(targetActivity, MadaVideoPlayerActivity::class.java).apply {
                    putExtra(MadaVideoPlayerActivity.EXTRA_CONTENT_URI, contentUriStr)
                    putExtra(MadaVideoPlayerActivity.EXTRA_FILE_PATH, rawFilePath)
                    putExtra(MadaVideoPlayerActivity.EXTRA_URI, rawUri)
                    putExtra(MadaVideoPlayerActivity.EXTRA_TITLE, title)
                    putExtra(MadaVideoPlayerActivity.EXTRA_MIME_TYPE, mimeType)
                    putExtra(MadaVideoPlayerActivity.EXTRA_START_POSITION_MS, Math.round(startTimeSec * 1000.0))
                    putExtra(MadaVideoPlayerActivity.EXTRA_PLAYBACK_RATE, playbackRate)
                    putExtra(MadaVideoPlayerActivity.EXTRA_SUBTITLE_URI, subtitleUri)
                    putExtra(MadaVideoPlayerActivity.EXTRA_SUBTITLE_TEXT, subtitleText)
                    putExtra(MadaVideoPlayerActivity.EXTRA_TRACK_ID, trackId)
                }
                @Suppress("DEPRECATION")
                targetActivity.startActivityForResult(launchIntent, REQUEST_CODE_NATIVE_VIDEO_PLAYER)
            } catch (ex: Exception) {
                pendingNativeVideoCall = null
                call.reject("Failed to launch native Media3 player: ${ex.localizedMessage}", ex)
            }
        }
    }

    @PluginMethod
    fun openInSystemPlayer(call: PluginCall) {
        val targetActivity = activity
        if (targetActivity == null) {
            call.reject("Activity unavailable")
            return
        }

        val rawContentUri = (call.getString("contentUri") ?: "").trim()
        val rawFilePath = (call.getString("filePath") ?: "").trim()
        val rawUri = (call.getString("uri") ?: "").trim()
        val mimeType = (call.getString("mimeType") ?: "video/*").trim().ifBlank { "video/*" }

        val resolvedContentUri = resolveMediaContentUri(rawContentUri, rawFilePath, rawUri)
        val playableUri: Uri? = when {
            resolvedContentUri != null -> resolvedContentUri
            rawFilePath.isNotBlank() && File(rawFilePath).exists() -> runCatching {
                FileProvider.getUriForFile(
                    context,
                    "${context.packageName}.fileprovider",
                    File(rawFilePath)
                )
            }.getOrElse { Uri.fromFile(File(rawFilePath)) }
            rawUri.startsWith("content://") || rawUri.startsWith("http://") || rawUri.startsWith("https://") -> Uri.parse(rawUri)
            rawUri.startsWith("file://") -> {
                val p = Uri.parse(rawUri).path
                if (!p.isNullOrBlank() && File(p).exists()) {
                    runCatching {
                        FileProvider.getUriForFile(
                            context,
                            "${context.packageName}.fileprovider",
                            File(p)
                        )
                    }.getOrElse { Uri.parse(rawUri) }
                } else {
                    Uri.parse(rawUri)
                }
            }
            else -> null
        }

        if (playableUri == null) {
            call.reject("Unable to resolve playable URI for system player")
            return
        }

        targetActivity.runOnUiThread {
            try {
                val viewIntent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(playableUri, mimeType)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                val chooser = Intent.createChooser(viewIntent, "فتح بمشغّل النظام")
                targetActivity.startActivity(chooser)
                val res = JSObject().apply { put("opened", true) }
                call.resolve(res)
            } catch (ex: Exception) {
                call.reject("Failed to open system player: ${ex.localizedMessage}", ex)
            }
        }
    }

    @PluginMethod
    fun hasAllFilesAccess(call: PluginCall) {
        val granted = Build.VERSION.SDK_INT < Build.VERSION_CODES.R ||
            Environment.isExternalStorageManager()
        val result = JSObject()
        result.put("granted", granted)
        call.resolve(result)
    }

    @PluginMethod
    fun requestAllFilesAccess(call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R || Environment.isExternalStorageManager()) {
            val result = JSObject()
            result.put("granted", true)
            call.resolve(result)
            return
        }

        val targetActivity = activity
        if (targetActivity == null) {
            val result = JSObject()
            result.put("granted", false)
            call.resolve(result)
            return
        }

        pendingAllFilesCall = call
        targetActivity.runOnUiThread {
            try {
                val appIntent = Intent(
                    Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                    Uri.parse("package:${context.packageName}")
                )
                targetActivity.startActivityForResult(appIntent, REQUEST_CODE_ALL_FILES_ACCESS)
            } catch (_: Exception) {
                try {
                    val fallbackIntent = Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION)
                    targetActivity.startActivityForResult(fallbackIntent, REQUEST_CODE_ALL_FILES_ACCESS)
                } catch (_: Exception) {
                    pendingAllFilesCall = null
                    val result = JSObject()
                    result.put("granted", Environment.isExternalStorageManager())
                    call.resolve(result)
                }
            }
        }
    }

    @PluginMethod
    fun consumePendingExternalMedia(call: PluginCall) {
        val pending = synchronized(externalMediaLock) {
            val current = pendingExternalMedia
            pendingExternalMedia = null
            current
        }
        val result = JSObject()
        if (pending != null) {
            result.put("media", pending)
        } else {
            result.put("media", org.json.JSONObject.NULL)
        }
        call.resolve(result)
    }

    @PluginMethod
    fun nativeAudioLoadAndPlay(call: PluginCall) {
        bindAudioServiceCallbacks()

        val trackId = call.getString("trackId") ?: ""
        val path = call.getString("path") ?: ""
        val contentUri = call.getString("contentUri") ?: ""
        val rawUri = call.getString("uri") ?: ""
        val title = call.getString("title") ?: "MADA"
        val artist = call.getString("artist") ?: "MIRVA"
        val album = call.getString("album") ?: "MADA"
        val artworkUri = call.getString("artworkUri") ?: call.getString("artworkPath") ?: ""
        val startTimeSec = (call.getDouble("startTime") ?: 0.0).coerceAtLeast(0.0)
        val durationSec = (call.getDouble("duration") ?: 0.0).coerceAtLeast(0.0)
        val playbackRate = (call.getDouble("playbackRate") ?: 1.0).toFloat().coerceIn(0.25f, 3.0f)
        val hasNext = call.getBoolean("hasNext") ?: true
        val hasPrev = call.getBoolean("hasPrev") ?: true

        val intent = Intent(context, MadaAudioService::class.java).apply {
            action = MadaAudioService.ACTION_LOAD_AND_PLAY
            if (contentUri.startsWith("content://")) {
                data = Uri.parse(contentUri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            } else if (rawUri.startsWith("content://")) {
                data = Uri.parse(rawUri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            putExtra(MadaAudioService.EXTRA_TRACK_ID, trackId)
            putExtra(MadaAudioService.EXTRA_PATH, path)
            putExtra(MadaAudioService.EXTRA_CONTENT_URI, contentUri)
            putExtra(MadaAudioService.EXTRA_URI, rawUri)
            putExtra(MadaAudioService.EXTRA_TITLE, title)
            putExtra(MadaAudioService.EXTRA_ARTIST, artist)
            putExtra(MadaAudioService.EXTRA_ALBUM, album)
            putExtra(MadaAudioService.EXTRA_ARTWORK_PATH, artworkUri)
            putExtra(MadaAudioService.EXTRA_START_TIME_MS, Math.round(startTimeSec * 1000.0))
            putExtra(MadaAudioService.EXTRA_DURATION_MS, Math.round(durationSec * 1000.0))
            putExtra(MadaAudioService.EXTRA_SPEED, playbackRate)
            putExtra(MadaAudioService.EXTRA_HAS_NEXT, hasNext)
            putExtra(MadaAudioService.EXTRA_HAS_PREV, hasPrev)
        }

        try {
            ContextCompat.startForegroundService(context, intent)
            val res = JSObject()
            res.put("started", true)
            call.resolve(res)
        } catch (ex: Exception) {
            try {
                context.startService(intent)
                val res = JSObject()
                res.put("started", true)
                call.resolve(res)
            } catch (_: Exception) {
                val res = JSObject()
                res.put("started", false)
                res.put("error", ex.localizedMessage ?: "Failed to start native audio playback")
                call.resolve(res)
            }
        }
    }

    @PluginMethod
    fun nativeAudioPause(call: PluginCall) {
        if (MadaAudioService.isServiceRunning) {
            try {
                val intent = Intent(context, MadaAudioService::class.java).apply {
                    action = MadaAudioService.ACTION_PAUSE
                }
                context.startService(intent)
            } catch (_: Exception) {
                // Ignore service errors
            }
        }
        val res = JSObject()
        res.put("paused", true)
        call.resolve(res)
    }

    @PluginMethod
    fun nativeAudioResume(call: PluginCall) {
        bindAudioServiceCallbacks()
        if (MadaAudioService.isServiceRunning) {
            try {
                val intent = Intent(context, MadaAudioService::class.java).apply {
                    action = MadaAudioService.ACTION_RESUME
                }
                context.startService(intent)
            } catch (_: Exception) {
                // Ignore service errors
            }
        }
        val res = JSObject()
        res.put("resumed", true)
        call.resolve(res)
    }

    @PluginMethod
    fun nativeAudioSeek(call: PluginCall) {
        val timeSec = (call.getDouble("time") ?: 0.0).coerceAtLeast(0.0)
        if (MadaAudioService.isServiceRunning) {
            try {
                val intent = Intent(context, MadaAudioService::class.java).apply {
                    action = MadaAudioService.ACTION_SEEK
                    putExtra(MadaAudioService.EXTRA_SEEK_TIME_MS, Math.round(timeSec * 1000.0))
                }
                context.startService(intent)
            } catch (_: Exception) {
                // Ignore service errors
            }
        }
        val res = JSObject()
        res.put("time", timeSec)
        call.resolve(res)
    }

    @PluginMethod
    fun nativeAudioSetRate(call: PluginCall) {
        val rate = (call.getDouble("rate") ?: 1.0).toFloat().coerceIn(0.25f, 3.0f)
        if (MadaAudioService.isServiceRunning) {
            try {
                val intent = Intent(context, MadaAudioService::class.java).apply {
                    action = MadaAudioService.ACTION_SET_RATE
                    putExtra(MadaAudioService.EXTRA_SPEED, rate)
                }
                context.startService(intent)
            } catch (_: Exception) {
                // Ignore service errors
            }
        }
        val res = JSObject()
        res.put("rate", rate.toDouble())
        call.resolve(res)
    }

    @PluginMethod
    fun nativeAudioStop(call: PluginCall) {
        try {
            if (MadaAudioService.isServiceRunning) {
                val intent = Intent(context, MadaAudioService::class.java).apply {
                    action = MadaAudioService.ACTION_STOP
                }
                context.startService(intent)
            } else {
                context.stopService(Intent(context, MadaAudioService::class.java))
            }
        } catch (_: Exception) {
            try {
                context.stopService(Intent(context, MadaAudioService::class.java))
            } catch (_: Exception) {
                // Ignore service stop errors
            }
        }
        val res = JSObject()
        res.put("stopped", true)
        call.resolve(res)
    }

    @PluginMethod
    fun requestNotificationPermission(call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            val res = JSObject()
            res.put("granted", true)
            call.resolve(res)
            return
        }
        val granted = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED
        if (granted) {
            val res = JSObject()
            res.put("granted", true)
            call.resolve(res)
            return
        }
        requestPermissionForAlias("notifications", call, "notificationPermissionCallback")
    }

    @PermissionCallback
    private fun notificationPermissionCallback(call: PluginCall) {
        val granted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        val res = JSObject()
        res.put("granted", granted)
        call.resolve(res)
    }

    @PluginMethod
    fun updateMusicMediaSession(call: PluginCall) {
        bindAudioServiceCallbacks()

        val title = call.getString("title") ?: "MADA"
        val artist = call.getString("artist") ?: "MIRVA"
        val album = call.getString("album") ?: "MADA"
        val durationMs = call.getDouble("durationMs")?.toLong()?.coerceAtLeast(0L) ?: 0L
        val positionMs = call.getDouble("positionMs")?.toLong()?.coerceAtLeast(0L) ?: 0L
        val isPlaying = call.getBoolean("isPlaying") ?: false
        val speed = call.getDouble("speed")?.toFloat() ?: 1.0f
        val artworkPath = call.getString("artworkPath") ?: ""
        val hasNext = call.getBoolean("hasNext") ?: true
        val hasPrev = call.getBoolean("hasPrev") ?: true

        val intent = Intent(context, MadaAudioService::class.java).apply {
            action = MadaAudioService.ACTION_UPDATE
            putExtra(MadaAudioService.EXTRA_TITLE, title)
            putExtra(MadaAudioService.EXTRA_ARTIST, artist)
            putExtra(MadaAudioService.EXTRA_ALBUM, album)
            putExtra(MadaAudioService.EXTRA_DURATION_MS, durationMs)
            putExtra(MadaAudioService.EXTRA_POSITION_MS, positionMs)
            putExtra(MadaAudioService.EXTRA_IS_PLAYING, isPlaying)
            putExtra(MadaAudioService.EXTRA_SPEED, speed)
            putExtra(MadaAudioService.EXTRA_ARTWORK_PATH, artworkPath)
            putExtra(MadaAudioService.EXTRA_HAS_NEXT, hasNext)
            putExtra(MadaAudioService.EXTRA_HAS_PREV, hasPrev)
        }

        try {
            if (isPlaying || !MadaAudioService.isServiceRunning) {
                ContextCompat.startForegroundService(context, intent)
            } else {
                context.startService(intent)
            }
            val res = JSObject()
            res.put("active", true)
            call.resolve(res)
        } catch (ex: Exception) {
            try {
                context.startService(intent)
                val res = JSObject()
                res.put("active", true)
                call.resolve(res)
            } catch (_: Exception) {
                val res = JSObject()
                res.put("active", false)
                res.put("error", ex.localizedMessage ?: "Unable to start audio service")
                call.resolve(res)
            }
        }
    }

    @PluginMethod
    fun clearMusicMediaSession(call: PluginCall) {
        try {
            if (MadaAudioService.isServiceRunning) {
                val intent = Intent(context, MadaAudioService::class.java).apply {
                    action = MadaAudioService.ACTION_CLEAR
                }
                context.startService(intent)
            } else {
                context.stopService(Intent(context, MadaAudioService::class.java))
            }
        } catch (_: Exception) {
            try {
                context.stopService(Intent(context, MadaAudioService::class.java))
            } catch (_: Exception) {
                // Ignore service stop errors
            }
        }
        val res = JSObject()
        res.put("cleared", true)
        call.resolve(res)
    }

    @PluginMethod
    fun scanAllMedia(call: PluginCall) {
        if (!hasRequiredPermissions()) {
            val alias = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                "mediaImagesAndVideo"
            } else {
                "legacyStorage"
            }
            requestPermissionForAlias(alias, call, "mediaPermissionsCallback")
            return
        }
        executeScan(call)
    }

    @PluginMethod
    fun scanMedia(call: PluginCall) {
        scanAllMedia(call)
    }

    @PermissionCallback
    private fun mediaPermissionsCallback(call: PluginCall) {
        if (hasRequiredPermissions()) {
            executeScan(call)
        } else {
            call.reject("Media storage permission denied by user")
        }
    }

    override fun hasRequiredPermissions(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getPermissionState("mediaImagesAndVideo") == PermissionState.GRANTED ||
                (ContextCompat.checkSelfPermission(context, Manifest.permission.READ_MEDIA_VIDEO) == PackageManager.PERMISSION_GRANTED &&
                    ContextCompat.checkSelfPermission(context, Manifest.permission.READ_MEDIA_AUDIO) == PackageManager.PERMISSION_GRANTED)
        } else {
            getPermissionState("legacyStorage") == PermissionState.GRANTED ||
                ContextCompat.checkSelfPermission(context, Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED
        }
    }

    private fun executeScan(call: PluginCall) {
        try {
            // Ensure recently added media from RASID / MIRVA apps is visible promptly in MediaStore
            runCatching {
                val quickDirs = listOfNotNull(
                    File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "RASID").takeIf { it.exists() },
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES).takeIf { it.exists() },
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC).takeIf { it.exists() }
                ).map { it.absolutePath }.toTypedArray()
                if (quickDirs.isNotEmpty()) {
                    scanMediaPaths(quickDirs)
                }
            }

            val items = JSArray()
            queryMediaCollection(
                uri = MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
                kind = "video",
                outArray = items
            )
            queryMediaCollection(
                uri = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
                kind = "audio",
                outArray = items
            )

            val result = JSObject()
            result.put("items", items)
            result.put("totalCount", items.length())
            result.put("scannedAt", System.currentTimeMillis())
            call.resolve(result)
        } catch (ex: Exception) {
            call.reject("Failed to scan MediaStore: ${ex.localizedMessage}", ex)
        }
    }

    private fun queryMediaCollection(uri: Uri, kind: String, outArray: JSArray) {
        val resolver = context.contentResolver
        val isVideo = kind == "video"

        val projection = mutableListOf(
            MediaStore.MediaColumns._ID,
            MediaStore.MediaColumns.TITLE,
            MediaStore.MediaColumns.DISPLAY_NAME,
            MediaStore.MediaColumns.DURATION,
            MediaStore.MediaColumns.SIZE,
            MediaStore.MediaColumns.DATE_ADDED,
            MediaStore.MediaColumns.DATA,
            MediaStore.MediaColumns.MIME_TYPE
        )

        if (isVideo) {
            projection.add(MediaStore.Video.VideoColumns.BUCKET_DISPLAY_NAME)
        } else {
            projection.add(MediaStore.Audio.AudioColumns.ARTIST)
            projection.add(MediaStore.Audio.AudioColumns.ALBUM)
        }

        val selection = "${MediaStore.MediaColumns.DURATION} >= ?"
        val selectionArgs = arrayOf(MIN_DURATION_MS.toString())
        val sortOrder = "${MediaStore.MediaColumns.DATE_ADDED} DESC"

        val cursor: Cursor? = resolver.query(
            uri,
            projection.toTypedArray(),
            selection,
            selectionArgs,
            sortOrder
        )

        cursor?.use { c ->
            val idCol = c.getColumnIndexOrThrow(MediaStore.MediaColumns._ID)
            val titleCol = c.getColumnIndexOrThrow(MediaStore.MediaColumns.TITLE)
            val displayCol = c.getColumnIndexOrThrow(MediaStore.MediaColumns.DISPLAY_NAME)
            val durationCol = c.getColumnIndexOrThrow(MediaStore.MediaColumns.DURATION)
            val sizeCol = c.getColumnIndexOrThrow(MediaStore.MediaColumns.SIZE)
            val dateCol = c.getColumnIndexOrThrow(MediaStore.MediaColumns.DATE_ADDED)
            val dataCol = c.getColumnIndexOrThrow(MediaStore.MediaColumns.DATA)
            val mimeCol = c.getColumnIndexOrThrow(MediaStore.MediaColumns.MIME_TYPE)

            val bucketCol = if (isVideo) c.getColumnIndex(MediaStore.Video.VideoColumns.BUCKET_DISPLAY_NAME) else -1
            val artistCol = if (!isVideo) c.getColumnIndex(MediaStore.Audio.AudioColumns.ARTIST) else -1
            val albumCol = if (!isVideo) c.getColumnIndex(MediaStore.Audio.AudioColumns.ALBUM) else -1

            while (c.moveToNext()) {
                val mediaId = c.getLong(idCol)
                val durationMs = c.getLong(durationCol)
                if (durationMs < MIN_DURATION_MS) continue

                val filePath = c.getString(dataCol) ?: ""
                val parentFile = if (filePath.isNotEmpty()) File(filePath).parentFile else null
                val folderPath = parentFile?.absolutePath ?: "/Storage"
                val bucketName = if (bucketCol >= 0) c.getString(bucketCol) else null
                val folderName = bucketName ?: parentFile?.name ?: "Media"

                val rawTitle = c.getString(titleCol)
                val displayName = c.getString(displayCol) ?: "Untitled"
                val title = if (!rawTitle.isNullOrBlank()) rawTitle else displayName.substringBeforeLast('.')

                val artist = if (artistCol >= 0) (c.getString(artistCol) ?: "Unknown Artist") else "Unknown"
                val album = if (albumCol >= 0) (c.getString(albumCol) ?: folderName) else folderName

                val parsedContentUri = ContentUris.withAppendedId(uri, mediaId)
                val contentUri = parsedContentUri.toString()
                val fileUri = if (filePath.isNotEmpty()) Uri.fromFile(File(filePath)).toString() else contentUri

                val obj = JSObject()
                obj.put("id", "$kind-$mediaId")
                obj.put("title", title)
                obj.put("artist", artist)
                obj.put("album", album)
                obj.put("folderName", folderName)
                obj.put("folderPath", folderPath)
                obj.put("filePath", filePath)
                obj.put("durationMs", durationMs)
                obj.put("sizeBytes", c.getLong(sizeCol))
                obj.put("dateAdded", c.getLong(dateCol))
                obj.put("uri", fileUri)
                obj.put("contentUri", contentUri)
                obj.put("mimeType", c.getString(mimeCol) ?: if (isVideo) "video/mp4" else "audio/mpeg")
                obj.put("kind", kind)

                if (isVideo) {
                    val thumbnailUri = extractVideoThumbnailUri(mediaId, filePath, parsedContentUri)
                    if (!thumbnailUri.isNullOrBlank()) {
                        obj.put("thumbnailUri", thumbnailUri)
                    }
                } else {
                    val artworkUri = extractAudioArtworkUri(mediaId, filePath, parsedContentUri)
                    if (!artworkUri.isNullOrBlank()) {
                        obj.put("artworkUri", artworkUri)
                        val artPath = Uri.parse(artworkUri).path
                        if (!artPath.isNullOrBlank()) {
                            obj.put("artworkFilePath", artPath)
                        }
                    }
                }

                outArray.put(obj)
            }
        }
    }

    @PluginMethod
    fun deleteMediaFile(call: PluginCall) {
        val targetFile = resolveSourceFile(call.getString("filePath"), call.getString("uri"))
        if (targetFile == null) {
            call.reject("Missing or invalid filePath/uri")
            return
        }

        val deleted = deleteSingleLocalFile(targetFile)
        val result = JSObject()
        result.put("deleted", deleted)
        result.put("filePath", targetFile.absolutePath)
        call.resolve(result)
    }

    @PluginMethod
    fun deleteMedia(call: PluginCall) {
        val uris = call.getArray("uris")
        var deletedCount = 0
        if (uris != null) {
            for (i in 0 until uris.length()) {
                val raw = uris.optString(i, "")
                val file = resolveSourceFile(null, raw)
                if (file != null && deleteSingleLocalFile(file)) {
                    deletedCount++
                }
            }
        }
        val result = JSObject()
        result.put("deletedCount", deletedCount)
        call.resolve(result)
    }

    @PluginMethod
    fun renameMediaFile(call: PluginCall) {
        val sourceFile = resolveSourceFile(call.getString("filePath"), call.getString("uri"))
        if (sourceFile == null || !sourceFile.exists()) {
            call.reject("Source media file not found")
            return
        }

        val rawNewName = (call.getString("newTitle") ?: call.getString("newName") ?: "").trim()
        val sanitized = rawNewName.replace(Regex("[\\\\/:*?\"<>|]+"), " ").replace(Regex("\\s+"), " ").trim()
        if (sanitized.isEmpty()) {
            call.reject("Invalid new file name")
            return
        }

        val sourceExt = sourceFile.extension
        val targetName = if (sourceExt.isNotEmpty() && !sanitized.endsWith(".$sourceExt", ignoreCase = true)) {
            "$sanitized.$sourceExt"
        } else {
            sanitized
        }

        val parentDir = sourceFile.parentFile
        if (parentDir == null) {
            call.reject("Cannot determine parent folder")
            return
        }

        val destFile = uniqueTargetFile(parentDir, targetName)
        try {
            val renamed = sourceFile.renameTo(destFile) || copyAndDelete(sourceFile, destFile)
            if (!renamed) {
                call.reject("Unable to rename file on storage")
                return
            }

            scanMediaPaths(arrayOf(sourceFile.absolutePath, destFile.absolutePath))

            val result = JSObject()
            result.put("success", true)
            result.put("filePath", destFile.absolutePath)
            result.put("uri", Uri.fromFile(destFile).toString())
            result.put("title", destFile.nameWithoutExtension)
            call.resolve(result)
        } catch (ex: Exception) {
            call.reject("Failed to rename media file: ${ex.localizedMessage}", ex)
        }
    }

    @PluginMethod
    fun moveMediaFile(call: PluginCall) {
        val sourceFile = resolveSourceFile(call.getString("filePath"), call.getString("uri"))
        if (sourceFile == null || !sourceFile.exists()) {
            call.reject("Source media file not found")
            return
        }

        val targetDir = resolveTargetDirectory(
            call.getString("targetFolderPath") ?: call.getString("targetDir"),
            sourceFile
        )
        if (!targetDir.exists() && !targetDir.mkdirs()) {
            call.reject("Unable to create target directory: ${targetDir.absolutePath}")
            return
        }

        val destFile = uniqueTargetFile(targetDir, sourceFile.name)
        try {
            val moved = sourceFile.renameTo(destFile) || copyAndDelete(sourceFile, destFile)
            if (!moved) {
                call.reject("Unable to move media file")
                return
            }

            scanMediaPaths(arrayOf(sourceFile.absolutePath, destFile.absolutePath))

            val result = JSObject()
            result.put("success", true)
            result.put("filePath", destFile.absolutePath)
            result.put("uri", Uri.fromFile(destFile).toString())
            result.put("folderPath", targetDir.absolutePath)
            result.put("folderName", targetDir.name)
            call.resolve(result)
        } catch (ex: Exception) {
            call.reject("Failed to move media file: ${ex.localizedMessage}", ex)
        }
    }

    @PluginMethod
    fun copyMediaFile(call: PluginCall) {
        val sourceFile = resolveSourceFile(call.getString("filePath"), call.getString("uri"))
        if (sourceFile == null || !sourceFile.exists()) {
            call.reject("Source media file not found")
            return
        }

        val targetDir = resolveTargetDirectory(
            call.getString("targetFolderPath") ?: call.getString("targetDir"),
            sourceFile
        )
        if (!targetDir.exists() && !targetDir.mkdirs()) {
            call.reject("Unable to create target directory: ${targetDir.absolutePath}")
            return
        }

        val destFile = uniqueTargetFile(targetDir, sourceFile.name)
        try {
            copyFileStream(sourceFile, destFile)
            scanMediaPaths(arrayOf(destFile.absolutePath))

            val result = JSObject()
            result.put("success", true)
            result.put("filePath", destFile.absolutePath)
            result.put("uri", Uri.fromFile(destFile).toString())
            result.put("folderPath", targetDir.absolutePath)
            result.put("folderName", targetDir.name)
            call.resolve(result)
        } catch (ex: Exception) {
            call.reject("Failed to copy media file: ${ex.localizedMessage}", ex)
        }
    }

    @PluginMethod
    fun moveToTrash(call: PluginCall) {
        val rawFilePath = (call.getString("filePath") ?: "").trim()
        val rawUri = (call.getString("uri") ?: "").trim()
        val rawContentUri = (call.getString("contentUri") ?: "").trim()
        val originalFile = resolveSourceFile(rawFilePath.ifEmpty { null }, rawUri.ifEmpty { null })
        val originalPath = originalFile?.absolutePath ?: rawFilePath
        val mediaContentUri = resolveMediaContentUri(rawContentUri, originalPath, rawUri)

        val hasAllFiles = Build.VERSION.SDK_INT < Build.VERSION_CODES.R ||
            Environment.isExternalStorageManager()

        // When All-Files Access is not yet enabled on Android 11+, NEVER launch MediaStore.createDeleteRequest.
        // Return needsAllFilesPermission = true so the UI guides the user once to grant MANAGE_EXTERNAL_STORAGE.
        if (!hasAllFiles) {
            val needPerm = JSObject()
            needPerm.put("moved", false)
            needPerm.put("deletedFromDevice", false)
            needPerm.put("needsAllFilesPermission", true)
            needPerm.put("mode", "metadata-hide")
            needPerm.put("originalPath", originalPath)
            needPerm.put("contentUri", mediaContentUri?.toString() ?: rawContentUri)
            needPerm.put("stagedPath", "")
            needPerm.put("trashPath", "")
            needPerm.put("uri", rawUri)
            call.resolve(needPerm)
            return
        }

        if (originalFile == null || !originalFile.exists()) {
            val fallback = JSObject()
            fallback.put("moved", false)
            fallback.put("deletedFromDevice", false)
            fallback.put("needsAllFilesPermission", false)
            fallback.put("mode", "metadata-hide")
            fallback.put("originalPath", originalPath)
            fallback.put("contentUri", mediaContentUri?.toString() ?: rawContentUri)
            fallback.put("stagedPath", "")
            fallback.put("trashPath", "")
            fallback.put("uri", rawUri)
            call.resolve(fallback)
            return
        }

        val trashDir = context.getExternalFilesDir("mada_trash")
            ?: File(context.filesDir, "mada_trash")
        if (!trashDir.exists()) {
            trashDir.mkdirs()
        }
        runCatching {
            val nomedia = File(trashDir, ".nomedia")
            if (!nomedia.exists()) {
                nomedia.createNewFile()
            }
        }

        val rawDisplayName = (call.getString("displayName") ?: "").trim()
        val baseName = when {
            rawDisplayName.isNotEmpty() -> rawDisplayName
            originalFile.name.isNotEmpty() -> originalFile.name
            originalPath.isNotEmpty() -> File(originalPath).name
            else -> "video_${System.currentTimeMillis()}.mp4"
        }.replace(Regex("[\\\\/:*?\"<>|]+"), "_")

        val stagedFile = uniqueTargetFile(trashDir, "${UUID.randomUUID()}_$baseName")
        val originalSize = originalFile.length()

        // Filesystem-first atomic move (zero system delete dialog):
        // 1. Try instant renameTo() on the same storage volume.
        // 2. If cross-volume (e.g. SD card -> internal), stream-copy, verify exact byte size, then delete originalFile.
        var movedToTrash = false
        try {
            if (originalFile.renameTo(stagedFile) && stagedFile.exists() && stagedFile.length() > 0L) {
                movedToTrash = !originalFile.exists()
            } else {
                copyFileStream(originalFile, stagedFile)
                val verified = stagedFile.exists() &&
                    stagedFile.length() > 0L &&
                    (originalSize <= 0L || stagedFile.length() == originalSize)
                if (verified) {
                    originalFile.delete()
                    if (!originalFile.exists()) {
                        movedToTrash = true
                    } else {
                        stagedFile.delete()
                    }
                } else if (stagedFile.exists()) {
                    stagedFile.delete()
                }
            }
        } catch (_: Exception) {
            runCatching {
                if (stagedFile.exists() && originalFile.exists()) {
                    stagedFile.delete()
                }
            }
            movedToTrash = false
        }

        if (!movedToTrash || originalFile.exists()) {
            runCatching {
                if (stagedFile.exists() && originalFile.exists()) {
                    stagedFile.delete()
                }
            }
            call.reject("Unable to move video directly to Recycle Bin")
            return
        }

        // Remove stale MediaStore index row silently — NEVER launch MediaStore.createDeleteRequest
        val pathsToScan = listOfNotNull(
            originalPath.takeIf { it.isNotBlank() },
            originalFile.parent?.takeIf { it.isNotBlank() }
        ).toTypedArray()
        scanMediaPaths(pathsToScan)

        if (mediaContentUri != null) {
            runCatching {
                context.contentResolver.delete(mediaContentUri, null, null)
            }
        }
        if (originalPath.isNotEmpty()) {
            runCatching {
                val selection = "${MediaStore.MediaColumns.DATA} = ?"
                context.contentResolver.delete(
                    MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
                    selection,
                    arrayOf(originalPath)
                )
            }
        }

        val result = JSObject()
        result.put("moved", true)
        result.put("deletedFromDevice", true)
        result.put("needsAllFilesPermission", false)
        result.put("mode", "staged")
        result.put("stagedPath", stagedFile.absolutePath)
        result.put("trashPath", stagedFile.absolutePath)
        result.put("originalPath", originalPath)
        result.put("contentUri", mediaContentUri?.toString() ?: rawContentUri)
        result.put("uri", Uri.fromFile(stagedFile).toString())
        call.resolve(result)
    }

    @PluginMethod
    fun restoreFromTrash(call: PluginCall) {
        val trashPath = (call.getString("trashPath") ?: call.getString("stagedPath") ?: "").trim()
        val originalPath = (call.getString("originalPath") ?: "").trim()

        if (trashPath.isEmpty()) {
            val existingFile = if (originalPath.isNotEmpty()) File(originalPath) else null
            if (existingFile != null && existingFile.exists()) {
                scanMediaPaths(arrayOf(existingFile.absolutePath))
            }
            val result = JSObject()
            result.put("restored", true)
            result.put("filePath", originalPath)
            result.put("uri", if (existingFile != null) Uri.fromFile(existingFile).toString() else "")
            call.resolve(result)
            return
        }

        val stagedFile = File(trashPath)
        if (!stagedFile.exists()) {
            val fallbackOrig = if (originalPath.isNotEmpty()) File(originalPath) else null
            val result = JSObject()
            result.put("restored", fallbackOrig?.exists() == true)
            result.put("filePath", originalPath)
            result.put("uri", if (fallbackOrig != null && fallbackOrig.exists()) Uri.fromFile(fallbackOrig).toString() else "")
            call.resolve(result)
            return
        }

        val cleanDisplayName = if (originalPath.isNotEmpty()) {
            File(originalPath).name
        } else {
            stagedFile.name.replace(Regex("^[0-9a-fA-F-]{36}_"), "")
        }

        val desiredTarget = if (originalPath.isNotEmpty()) {
            File(originalPath)
        } else {
            val moviesDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES)
            File(moviesDir, cleanDisplayName)
        }
        val parentDir = desiredTarget.parentFile
            ?: Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES)

        val hasAllFiles = Build.VERSION.SDK_INT < Build.VERSION_CODES.R ||
            Environment.isExternalStorageManager()

        // 1. Direct filesystem restore to exact original path (primary path when hasAllFiles == true)
        if (hasAllFiles) {
            try {
                if (!parentDir.exists()) {
                    parentDir.mkdirs()
                }
                val destFile = if (desiredTarget.exists()) {
                    uniqueTargetFile(parentDir, desiredTarget.name)
                } else {
                    desiredTarget
                }
                val movedBack = stagedFile.renameTo(destFile) && destFile.exists() && destFile.length() > 0L
                if (!movedBack) {
                    copyFileStream(stagedFile, destFile)
                }
                if (destFile.exists() && destFile.length() > 0L) {
                    if (stagedFile.exists()) {
                        stagedFile.delete()
                    }
                    scanMediaPaths(arrayOf(destFile.absolutePath))
                    val restoredContentUri = resolveMediaContentUri("", destFile.absolutePath, "")
                    val result = JSObject()
                    result.put("restored", true)
                    result.put("filePath", destFile.absolutePath)
                    result.put("uri", Uri.fromFile(destFile).toString())
                    if (restoredContentUri != null) {
                        result.put("contentUri", restoredContentUri.toString())
                    }
                    call.resolve(result)
                    return
                }
            } catch (_: Exception) {
                // Fall through to Android 10+ MediaStore Scoped Storage insertion
            }
        }

        // 2. Android 10+ (API 29+) Scoped Storage MediaStore insert fallback
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                val relativePath = computeRelativeMediaPath(originalPath)
                val mimeType = inferVideoMimeType(cleanDisplayName)
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, cleanDisplayName)
                    put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
                    put(MediaStore.MediaColumns.RELATIVE_PATH, relativePath)
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }
                val resolver = context.contentResolver
                val insertedUri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values)
                if (insertedUri != null) {
                    var writtenBytes = 0L
                    resolver.openOutputStream(insertedUri)?.use { outStream ->
                        FileInputStream(stagedFile).use { inStream ->
                            val buffer = ByteArray(16 * 1024)
                            while (true) {
                                val read = inStream.read(buffer)
                                if (read <= 0) break
                                outStream.write(buffer, 0, read)
                                writtenBytes += read
                            }
                            outStream.flush()
                        }
                    }

                    if (writtenBytes > 0L) {
                        val readyValues = ContentValues().apply {
                            put(MediaStore.MediaColumns.IS_PENDING, 0)
                        }
                        resolver.update(insertedUri, readyValues, null, null)
                        stagedFile.delete()

                        val resolvedRestoredPath = resolveSourceFile(null, insertedUri.toString())?.absolutePath
                            ?: originalPath
                        if (resolvedRestoredPath.isNotEmpty()) {
                            scanMediaPaths(arrayOf(resolvedRestoredPath))
                        }

                        val result = JSObject()
                        result.put("restored", true)
                        result.put("filePath", resolvedRestoredPath)
                        result.put(
                            "uri",
                            if (resolvedRestoredPath.isNotEmpty() && File(resolvedRestoredPath).exists()) {
                                Uri.fromFile(File(resolvedRestoredPath)).toString()
                            } else {
                                insertedUri.toString()
                            }
                        )
                        result.put("contentUri", insertedUri.toString())
                        call.resolve(result)
                        return
                    } else {
                        resolver.delete(insertedUri, null, null)
                    }
                }
            } catch (ex: Exception) {
                call.reject("Failed to restore video via MediaStore: ${ex.localizedMessage}", ex)
                return
            }
        }

        call.reject("Unable to restore video file from Recycle Bin")
    }

    @PluginMethod
    fun permanentlyDeleteMedia(call: PluginCall) {
        val trashPath = (call.getString("trashPath") ?: call.getString("stagedPath") ?: "").trim()
        val originalPath = (call.getString("originalPath") ?: "").trim()
        val rawUri = (call.getString("uri") ?: "").trim()
        val rawContentUri = (call.getString("contentUri") ?: "").trim()

        var deleted = false

        if (trashPath.isNotEmpty()) {
            val stagedFile = File(trashPath)
            if (stagedFile.exists()) {
                deleted = stagedFile.delete() || deleted
            }
        }

        val originalFile = resolveSourceFile(originalPath.ifEmpty { null }, rawUri.ifEmpty { null })
        if (originalFile != null && originalFile.exists()) {
            deleted = runCatching { originalFile.delete() }.getOrDefault(false) || deleted
        }

        val pathsToScan = listOfNotNull(
            originalPath.takeIf { it.isNotBlank() },
            originalFile?.parent?.takeIf { it.isNotBlank() }
        ).toTypedArray()
        scanMediaPaths(pathsToScan)

        val targetContentUri = resolveMediaContentUri(rawContentUri, originalPath, rawUri)
        if (targetContentUri != null) {
            runCatching {
                val rows = context.contentResolver.delete(targetContentUri, null, null)
                if (rows > 0) deleted = true
            }
        }

        val result = JSObject()
        result.put("deleted", deleted)
        call.resolve(result)
    }

    @PluginMethod
    fun vibrateOnce(call: PluginCall) {
        performSingleHapticPulse(call)
    }

    @PluginMethod
    fun triggerHaptic(call: PluginCall) {
        performSingleHapticPulse(call)
    }

    private fun performSingleHapticPulse(call: PluginCall) {
        val now = SystemClock.elapsedRealtime()
        if (now - lastVibrateAtMs < 350L) {
            call.resolve()
            return
        }
        lastVibrateAtMs = now

        val targetActivity = activity
        if (targetActivity == null) {
            call.resolve()
            return
        }
        targetActivity.runOnUiThread {
            // Cancel any pending motor buzz and execute strictly ONE crisp 18ms pulse ("تون")
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                    val v = vm?.defaultVibrator
                    v?.cancel()
                    v?.vibrate(
                        VibrationEffect.createOneShot(18L, VibrationEffect.DEFAULT_AMPLITUDE)
                    )
                } else {
                    @Suppress("DEPRECATION")
                    val vibrator = context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
                    vibrator?.cancel()
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        vibrator?.vibrate(
                            VibrationEffect.createOneShot(18L, VibrationEffect.DEFAULT_AMPLITUDE)
                        )
                    } else {
                        @Suppress("DEPRECATION")
                        vibrator?.vibrate(18L)
                    }
                }
            } catch (_: Exception) {
                // Ignore devices without a vibrator motor
            }
            call.resolve()
        }
    }

    @PluginMethod
    fun downloadAndInstallApk(call: PluginCall) {
        val downloadUrl = (call.getString("url") ?: "").trim()
        val rawVersion = (call.getString("version") ?: "latest").trim()
        val safeVersion = rawVersion.replace(Regex("[^a-zA-Z0-9._-]"), "_").ifBlank { "latest" }

        if (!downloadUrl.startsWith("https://") && !downloadUrl.startsWith("http://")) {
            call.reject("Invalid APK download URL")
            return
        }

        // Android 8.0+ (API 26+): ensure Unknown App Sources install permission is granted
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !context.packageManager.canRequestPackageInstalls()) {
            val targetActivity = activity
            if (targetActivity != null) {
                targetActivity.runOnUiThread {
                    runCatching {
                        val settingsIntent = Intent(
                            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:${context.packageName}")
                        ).apply {
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                        targetActivity.startActivity(settingsIntent)
                    }
                }
            }
            val needPerm = JSObject()
            needPerm.put("started", false)
            needPerm.put("needsInstallPermission", true)
            call.resolve(needPerm)
            return
        }

        Thread {
            var connection: HttpURLConnection? = null
            var apkFile: File? = null
            try {
                val baseCache = context.externalCacheDir ?: context.cacheDir
                val updatesDir = File(baseCache, "updates")
                if (!updatesDir.exists()) {
                    updatesDir.mkdirs()
                }
                // Remove stale APK files in updates/ before downloading the new build
                updatesDir.listFiles()?.forEach { existing ->
                    if (existing.isFile && existing.name.endsWith(".apk", ignoreCase = true)) {
                        runCatching { existing.delete() }
                    }
                }

                val targetFile = File(updatesDir, "MADA-v$safeVersion.apk")
                apkFile = targetFile

                var currentUrl = downloadUrl
                var redirects = 0
                while (redirects < 6) {
                    val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                        connectTimeout = 20_000
                        readTimeout = 30_000
                        instanceFollowRedirects = false
                        setRequestProperty("User-Agent", "MADA-Android-Updater/2.5.0")
                        setRequestProperty("Accept", "application/octet-stream,application/vnd.android.package-archive,*/*")
                    }
                    val code = conn.responseCode
                    if (code in 300..399) {
                        val location = conn.getHeaderField("Location")
                        conn.disconnect()
                        if (location.isNullOrBlank()) {
                            throw IllegalStateException("Redirect without Location header")
                        }
                        currentUrl = URL(URL(currentUrl), location).toString()
                        redirects++
                        continue
                    }
                    connection = conn
                    break
                }

                val activeConn = connection ?: throw IllegalStateException("Too many redirects while downloading APK")
                val statusCode = activeConn.responseCode
                if (statusCode !in 200..299) {
                    throw IllegalStateException("APK download failed with HTTP $statusCode")
                }

                val totalBytes = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    activeConn.contentLengthLong
                } else {
                    activeConn.contentLength.toLong()
                }

                var downloadedBytes = 0L
                var lastReportedProgress = -1
                var lastEmitAtMs = 0L

                fun emitProgress(pct: Int, force: Boolean = false) {
                    val now = SystemClock.elapsedRealtime()
                    if (!force && pct == lastReportedProgress && now - lastEmitAtMs < 150L) return
                    lastReportedProgress = pct
                    lastEmitAtMs = now
                    val detail = JSObject().apply {
                        put("progress", pct.coerceIn(0, 100))
                        put("downloadedBytes", downloadedBytes)
                        put("totalBytes", totalBytes.coerceAtLeast(0L))
                    }
                    val json = detail.toString()
                    bridge?.webView?.post {
                        bridge?.webView?.evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('mada:apkDownloadProgress', { detail: $json }));",
                            null
                        )
                    }
                }

                emitProgress(0, force = true)

                activeConn.inputStream.use { input ->
                    FileOutputStream(targetFile).use { output ->
                        val buffer = ByteArray(16 * 1024)
                        while (true) {
                            val read = input.read(buffer)
                            if (read <= 0) break
                            output.write(buffer, 0, read)
                            downloadedBytes += read
                            val pct = if (totalBytes > 0L) {
                                ((downloadedBytes * 100L) / totalBytes).toInt().coerceIn(0, 99)
                            } else {
                                0
                            }
                            emitProgress(pct)
                        }
                        output.flush()
                    }
                }

                if (!targetFile.exists() || targetFile.length() <= 0L) {
                    throw IllegalStateException("Downloaded APK file is empty")
                }

                emitProgress(100, force = true)

                val contentUri = FileProvider.getUriForFile(
                    context,
                    "${context.packageName}.fileprovider",
                    targetFile
                )
                val installIntent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(contentUri, "application/vnd.android.package-archive")
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }

                val targetActivity = activity
                if (targetActivity != null) {
                    targetActivity.runOnUiThread {
                        try {
                            targetActivity.startActivity(installIntent)
                            val res = JSObject()
                            res.put("started", true)
                            res.put("needsInstallPermission", false)
                            res.put("filePath", targetFile.absolutePath)
                            call.resolve(res)
                        } catch (ex: Exception) {
                            call.reject("Unable to open Android PackageInstaller: ${ex.localizedMessage}", ex)
                        }
                    }
                } else {
                    context.startActivity(installIntent)
                    val res = JSObject()
                    res.put("started", true)
                    res.put("needsInstallPermission", false)
                    res.put("filePath", targetFile.absolutePath)
                    call.resolve(res)
                }
            } catch (ex: Exception) {
                runCatching {
                    if (apkFile != null && apkFile.exists()) {
                        apkFile.delete()
                    }
                }
                call.reject("APK download/install failed: ${ex.localizedMessage}", ex)
            } finally {
                runCatching { connection?.disconnect() }
            }
        }.start()
    }

    @PluginMethod
    fun exitApp(call: PluginCall) {
        val targetActivity = activity
        if (targetActivity == null) {
            call.resolve()
            return
        }
        targetActivity.runOnUiThread {
            call.resolve()
            targetActivity.finishAffinity()
        }
    }

    @PluginMethod
    fun setScreenOrientation(call: PluginCall) {
        val orientation = (call.getString("orientation") ?: "unlock").lowercase()
        val targetActivity = activity
        if (targetActivity == null) {
            call.reject("Activity is not available")
            return
        }

        targetActivity.runOnUiThread {
            try {
                targetActivity.requestedOrientation = when (orientation) {
                    "landscape" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                    "portrait" -> ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                    else -> ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
                }
                val result = JSObject()
                result.put("orientation", orientation)
                call.resolve(result)
            } catch (ex: Exception) {
                call.reject("Failed to set screen orientation: ${ex.localizedMessage}", ex)
            }
        }
    }

    @PluginMethod
    fun setImmersiveMode(call: PluginCall) {
        val enabled = call.getBoolean("enabled") ?: false
        val targetActivity = activity
        if (targetActivity == null) {
            call.reject("Activity is not available")
            return
        }

        targetActivity.runOnUiThread {
            try {
                val window = targetActivity.window
                val decorView = window.decorView
                val controller = WindowCompat.getInsetsController(window, decorView)

                if (enabled) {
                    WindowCompat.setDecorFitsSystemWindows(window, false)
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        val lp = window.attributes
                        lp.layoutInDisplayCutoutMode =
                            WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
                        window.attributes = lp
                    }
                    window.statusBarColor = Color.TRANSPARENT
                    window.navigationBarColor = Color.TRANSPARENT
                    decorView.setBackgroundColor(Color.BLACK)
                    controller.systemBarsBehavior =
                        WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                    controller.hide(WindowInsetsCompat.Type.systemBars())
                } else {
                    WindowCompat.setDecorFitsSystemWindows(window, true)
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        val lp = window.attributes
                        lp.layoutInDisplayCutoutMode =
                            WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT
                        window.attributes = lp
                    }
                    controller.show(WindowInsetsCompat.Type.systemBars())
                }

                val result = JSObject()
                result.put("enabled", enabled)
                call.resolve(result)
            } catch (ex: Exception) {
                call.reject("Failed to set immersive mode: ${ex.localizedMessage}", ex)
            }
        }
    }

    private fun extractVideoThumbnailUri(mediaId: Long, filePath: String, contentUri: Uri): String? {
        return try {
            val thumbDir = File(context.cacheDir, "mada_thumbs")
            if (!thumbDir.exists()) thumbDir.mkdirs()
            val outFile = File(thumbDir, "vid_${mediaId}.jpg")
            if (outFile.exists() && outFile.length() > 0L) {
                return Uri.fromFile(outFile).toString()
            }

            var bitmap: Bitmap? = null

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                try {
                    bitmap = context.contentResolver.loadThumbnail(contentUri, Size(480, 270), null)
                } catch (_: Exception) {
                    // Fall through to ThumbnailUtils / MediaMetadataRetriever
                }
                if (bitmap == null && filePath.isNotEmpty()) {
                    val file = File(filePath)
                    if (file.exists()) {
                        try {
                            bitmap = ThumbnailUtils.createVideoThumbnail(file, Size(480, 270), null)
                        } catch (_: Exception) {
                            // Fall through to MediaMetadataRetriever
                        }
                    }
                }
            } else if (filePath.isNotEmpty()) {
                try {
                    @Suppress("DEPRECATION")
                    bitmap = ThumbnailUtils.createVideoThumbnail(
                        filePath,
                        MediaStore.Images.Thumbnails.MINI_KIND
                    )
                } catch (_: Exception) {
                    // Fall through to MediaMetadataRetriever
                }
            }

            if (bitmap == null) {
                val retriever = MediaMetadataRetriever()
                try {
                    if (filePath.isNotEmpty() && File(filePath).exists()) {
                        retriever.setDataSource(filePath)
                    } else {
                        retriever.setDataSource(context, contentUri)
                    }
                    bitmap = retriever.getFrameAtTime(1_000_000L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                        ?: retriever.getFrameAtTime(0L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                } catch (_: Exception) {
                    bitmap = null
                } finally {
                    try {
                        retriever.release()
                    } catch (_: Exception) {
                        // Ignore release errors
                    }
                }
            }

            if (bitmap != null) {
                saveBitmapAsJpeg(bitmap, outFile, 480)
                if (outFile.exists() && outFile.length() > 0L) {
                    Uri.fromFile(outFile).toString()
                } else {
                    null
                }
            } else {
                null
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun extractAudioArtworkUri(mediaId: Long, filePath: String, contentUri: Uri): String? {
        return try {
            val artDir = File(context.cacheDir, "mada_art")
            if (!artDir.exists()) artDir.mkdirs()
            val outFile = File(artDir, "aud_${mediaId}.jpg")
            if (outFile.exists() && outFile.length() > 0L) {
                return Uri.fromFile(outFile).toString()
            }

            val retriever = MediaMetadataRetriever()
            var artBytes: ByteArray? = null
            try {
                if (filePath.isNotEmpty() && File(filePath).exists()) {
                    retriever.setDataSource(filePath)
                } else {
                    retriever.setDataSource(context, contentUri)
                }
                artBytes = retriever.embeddedPicture
            } catch (_: Exception) {
                artBytes = null
            } finally {
                try {
                    retriever.release()
                } catch (_: Exception) {
                    // Ignore release errors
                }
            }

            if (artBytes != null && artBytes.isNotEmpty()) {
                val decoded = BitmapFactory.decodeByteArray(artBytes, 0, artBytes.size)
                if (decoded != null) {
                    saveBitmapAsJpeg(decoded, outFile, 400)
                    if (outFile.exists() && outFile.length() > 0L) {
                        return Uri.fromFile(outFile).toString()
                    }
                }
            }
            null
        } catch (_: Exception) {
            null
        }
    }

    private fun saveBitmapAsJpeg(source: Bitmap, outFile: File, maxDimension: Int) {
        var scaled: Bitmap = source
        try {
            val width = source.width
            val height = source.height
            val longest = maxOf(width, height)
            if (longest > maxDimension && width > 0 && height > 0) {
                val ratio = maxDimension.toFloat() / longest.toFloat()
                val targetW = maxOf(1, (width * ratio).toInt())
                val targetH = maxOf(1, (height * ratio).toInt())
                scaled = Bitmap.createScaledBitmap(source, targetW, targetH, true)
            }
            FileOutputStream(outFile).use { fos ->
                scaled.compress(Bitmap.CompressFormat.JPEG, 82, fos)
                fos.flush()
            }
        } finally {
            if (scaled !== source && !scaled.isRecycled) {
                scaled.recycle()
            }
            if (!source.isRecycled) {
                source.recycle()
            }
        }
    }

    private fun deleteSingleLocalFile(file: File): Boolean {
        var deleted = false
        if (file.exists()) {
            deleted = file.delete()
        }
        if (!deleted) {
            val resolver = context.contentResolver
            val selection = "${MediaStore.MediaColumns.DATA} = ?"
            val args = arrayOf(file.absolutePath)
            val videoRows = resolver.delete(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, selection, args)
            val audioRows = resolver.delete(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, selection, args)
            deleted = (videoRows + audioRows) > 0
        }
        scanMediaPaths(arrayOf(file.absolutePath))
        return deleted
    }

    private fun resolveSourceFile(filePathParam: String?, uriParam: String?): File? {
        if (!filePathParam.isNullOrBlank()) {
            return File(filePathParam)
        }
        if (uriParam.isNullOrBlank()) return null

        val cleanUri = uriParam.trim()
        if (cleanUri.startsWith("file://")) {
            val decoded = Uri.parse(cleanUri).path
            if (!decoded.isNullOrBlank()) return File(decoded)
        }
        if (cleanUri.startsWith("/")) {
            return File(cleanUri)
        }
        if (cleanUri.startsWith("content://")) {
            val parsed = Uri.parse(cleanUri)
            val projection = arrayOf(MediaStore.MediaColumns.DATA)
            context.contentResolver.query(parsed, projection, null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val idx = cursor.getColumnIndex(MediaStore.MediaColumns.DATA)
                    if (idx >= 0) {
                        val path = cursor.getString(idx)
                        if (!path.isNullOrBlank()) return File(path)
                    }
                }
            }
        }
        return null
    }

    private fun resolveTargetDirectory(rawTargetPath: String?, sourceFile: File): File {
        val trimmed = (rawTargetPath ?: "").trim()
        if (trimmed.startsWith("/storage/") || trimmed.startsWith("/sdcard/") || trimmed.startsWith("/data/")) {
            return File(trimmed)
        }
        val baseRoot = sourceFile.parentFile?.parentFile
            ?: Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES)
        val cleanRelative = trimmed.trimStart('/').ifEmpty { "MADA" }
        return File(baseRoot, cleanRelative)
    }

    private fun uniqueTargetFile(dir: File, desiredName: String): File {
        var candidate = File(dir, desiredName)
        if (!candidate.exists()) return candidate

        val base = candidate.nameWithoutExtension
        val ext = candidate.extension
        var counter = 2
        while (candidate.exists()) {
            val numbered = if (ext.isNotEmpty()) "$base ($counter).$ext" else "$base ($counter)"
            candidate = File(dir, numbered)
            counter++
        }
        return candidate
    }

    private fun copyAndDelete(src: File, dst: File): Boolean {
        copyFileStream(src, dst)
        return src.delete()
    }

    private fun copyFileStream(src: File, dst: File) {
        FileInputStream(src).use { input ->
            FileOutputStream(dst).use { output ->
                val buffer = ByteArray(16 * 1024)
                while (true) {
                    val bytesRead = input.read(buffer)
                    if (bytesRead <= 0) break
                    output.write(buffer, 0, bytesRead)
                }
                output.flush()
            }
        }
    }

    private fun resolveMediaContentUri(
        rawContentUri: String,
        originalPath: String,
        rawUri: String
    ): Uri? {
        if (rawContentUri.startsWith("content://")) {
            return Uri.parse(rawContentUri)
        }
        if (rawUri.startsWith("content://")) {
            return Uri.parse(rawUri)
        }
        if (originalPath.isBlank()) return null

        val collections = arrayOf(
            MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
            MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
        )
        val projection = arrayOf(MediaStore.MediaColumns._ID)
        val selection = "${MediaStore.MediaColumns.DATA} = ?"
        val args = arrayOf(originalPath)

        for (collection in collections) {
            try {
                context.contentResolver.query(collection, projection, selection, args, null)?.use { c ->
                    if (c.moveToFirst()) {
                        val id = c.getLong(c.getColumnIndexOrThrow(MediaStore.MediaColumns._ID))
                        return ContentUris.withAppendedId(collection, id)
                    }
                }
            } catch (_: Exception) {
                // Try next collection
            }
        }
        return null
    }

    private fun mediaUriExists(contentUri: Uri): Boolean {
        return try {
            context.contentResolver.query(
                contentUri,
                arrayOf(MediaStore.MediaColumns._ID),
                null,
                null,
                null
            )?.use { cursor -> cursor.moveToFirst() } ?: false
        } catch (_: Exception) {
            false
        }
    }

    private fun queryContentSize(contentUri: Uri?): Long {
        if (contentUri == null) return 0L
        return try {
            context.contentResolver.query(
                contentUri,
                arrayOf(MediaStore.MediaColumns.SIZE),
                null,
                null,
                null
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    cursor.getLong(cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.SIZE))
                } else {
                    0L
                }
            } ?: 0L
        } catch (_: Exception) {
            0L
        }
    }

    private fun copyContentUriToFile(contentUri: Uri, dst: File): Boolean {
        return try {
            context.contentResolver.openInputStream(contentUri)?.use { input ->
                FileOutputStream(dst).use { output ->
                    val buffer = ByteArray(16 * 1024)
                    while (true) {
                        val read = input.read(buffer)
                        if (read <= 0) break
                        output.write(buffer, 0, read)
                    }
                    output.flush()
                }
            } ?: return false
            dst.exists() && dst.length() > 0L
        } catch (_: Exception) {
            false
        }
    }

    private fun computeRelativeMediaPath(originalPath: String): String {
        val prefixes = arrayOf("/storage/emulated/0/", "/sdcard/")
        for (prefix in prefixes) {
            if (originalPath.startsWith(prefix)) {
                val rel = originalPath.removePrefix(prefix)
                val lastSlash = rel.lastIndexOf('/')
                if (lastSlash > 0) {
                    return rel.substring(0, lastSlash + 1)
                }
            }
        }
        return "${Environment.DIRECTORY_MOVIES}/MADA/"
    }

    private fun inferVideoMimeType(fileName: String): String {
        val lower = fileName.lowercase()
        return when {
            lower.endsWith(".mkv") -> "video/x-matroska"
            lower.endsWith(".webm") -> "video/webm"
            lower.endsWith(".mov") -> "video/quicktime"
            lower.endsWith(".avi") -> "video/x-msvideo"
            lower.endsWith(".3gp") -> "video/3gpp"
            else -> "video/mp4"
        }
    }

    private fun scanMediaPaths(paths: Array<String>) {
        if (paths.isEmpty()) return
        MediaScannerConnection.scanFile(context, paths, null, null)
    }
}
