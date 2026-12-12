package com.mirva.mada

import android.Manifest
import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.database.Cursor
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.media.MediaMetadataRetriever
import android.media.MediaScannerConnection
import android.media.ThumbnailUtils
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.MediaStore
import android.util.Size
import android.view.HapticFeedbackConstants
import android.view.WindowManager
import androidx.core.content.ContextCompat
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

    companion object {
        private const val MIN_DURATION_MS = 100L // 0.1 seconds up to multi-hour files
    }

    override fun load() {
        super.load()
        bindAudioServiceCallbacks()
    }

    override fun handleOnDestroy() {
        MadaAudioService.transportListener = null
        super.handleOnDestroy()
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
        val rawFilePath = call.getString("filePath")
        val rawUri = call.getString("uri")
        val rawId = call.getString("id") ?: "media"
        val sourceFile = resolveSourceFile(rawFilePath, rawUri)

        if (sourceFile == null || !sourceFile.exists()) {
            val fallback = JSObject()
            fallback.put("moved", false)
            fallback.put("mode", "metadata-hide")
            fallback.put("originalPath", rawFilePath ?: "")
            fallback.put("trashPath", "")
            fallback.put("uri", rawUri ?: "")
            call.resolve(fallback)
            return
        }

        val trashDir = context.getExternalFilesDir("mada_trash")
            ?: File(context.filesDir, "mada_trash")
        if (!trashDir.exists()) {
            trashDir.mkdirs()
        }
        try {
            val nomedia = File(trashDir, ".nomedia")
            if (!nomedia.exists()) {
                nomedia.createNewFile()
            }
        } catch (_: Exception) {
            // Best-effort .nomedia marker
        }

        val safeId = rawId.replace(Regex("[^a-zA-Z0-9_-]"), "_")
        val stagedName = "${safeId}_${System.currentTimeMillis()}_${sourceFile.name}"
        val destFile = uniqueTargetFile(trashDir, stagedName)
        val originalPath = sourceFile.absolutePath

        try {
            val moved = sourceFile.renameTo(destFile) || copyAndDelete(sourceFile, destFile)
            if (moved && destFile.exists()) {
                // Remove old MediaStore entry so it disappears from system galleries immediately
                try {
                    val resolver = context.contentResolver
                    val selection = "${MediaStore.MediaColumns.DATA} = ?"
                    val args = arrayOf(originalPath)
                    resolver.delete(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, selection, args)
                    resolver.delete(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, selection, args)
                } catch (_: Exception) {
                    // Ignore MediaStore cleanup restrictions
                }
                scanMediaPaths(arrayOf(originalPath))

                val result = JSObject()
                result.put("moved", true)
                result.put("mode", "staged")
                result.put("originalPath", originalPath)
                result.put("trashPath", destFile.absolutePath)
                result.put("uri", Uri.fromFile(destFile).toString())
                call.resolve(result)
                return
            }
        } catch (_: Exception) {
            // Fall through to scoped-storage metadata-hide fallback
            if (destFile.exists() && sourceFile.exists()) {
                try {
                    destFile.delete()
                } catch (_: Exception) {
                    // Ignore cleanup error
                }
            }
        }

        val fallback = JSObject()
        fallback.put("moved", false)
        fallback.put("mode", "metadata-hide")
        fallback.put("originalPath", originalPath)
        fallback.put("trashPath", "")
        fallback.put("uri", rawUri ?: Uri.fromFile(sourceFile).toString())
        call.resolve(fallback)
    }

    @PluginMethod
    fun restoreFromTrash(call: PluginCall) {
        val trashPath = (call.getString("trashPath") ?: "").trim()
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

        val desiredTarget = if (originalPath.isNotEmpty()) {
            File(originalPath)
        } else {
            val moviesDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES)
            File(moviesDir, stagedFile.name)
        }
        val parentDir = desiredTarget.parentFile
            ?: Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES)
        if (!parentDir.exists()) {
            parentDir.mkdirs()
        }

        val destFile = if (desiredTarget.exists()) {
            uniqueTargetFile(parentDir, desiredTarget.name)
        } else {
            desiredTarget
        }

        try {
            val restored = stagedFile.renameTo(destFile) || copyAndDelete(stagedFile, destFile)
            if (restored && destFile.exists()) {
                scanMediaPaths(arrayOf(destFile.absolutePath))
                val result = JSObject()
                result.put("restored", true)
                result.put("filePath", destFile.absolutePath)
                result.put("uri", Uri.fromFile(destFile).toString())
                call.resolve(result)
            } else {
                call.reject("Unable to restore video file from trash")
            }
        } catch (ex: Exception) {
            call.reject("Failed to restore media from trash: ${ex.localizedMessage}", ex)
        }
    }

    @PluginMethod
    fun permanentlyDeleteMedia(call: PluginCall) {
        val trashPath = (call.getString("trashPath") ?: "").trim()
        val originalPath = (call.getString("originalPath") ?: "").trim()
        val rawUri = (call.getString("uri") ?: "").trim()

        var deleted = false

        if (trashPath.isNotEmpty()) {
            val stagedFile = File(trashPath)
            if (stagedFile.exists()) {
                deleted = stagedFile.delete() || deleted
            }
        }

        val originalFile = resolveSourceFile(originalPath.ifEmpty { null }, rawUri.ifEmpty { null })
        if (originalFile != null && (originalFile.exists() || originalPath.isNotEmpty())) {
            deleted = deleteSingleLocalFile(originalFile) || deleted
        } else if (rawUri.startsWith("content://")) {
            try {
                val rows = context.contentResolver.delete(Uri.parse(rawUri), null, null)
                if (rows > 0) deleted = true
            } catch (_: Exception) {
                // Ignore content delete failures
            }
        }

        val result = JSObject()
        result.put("deleted", deleted)
        call.resolve(result)
    }

    @PluginMethod
    fun triggerHaptic(call: PluginCall) {
        val targetActivity = activity
        if (targetActivity == null) {
            call.resolve()
            return
        }
        targetActivity.runOnUiThread {
            try {
                bridge?.webView?.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
            } catch (_: Exception) {
                // Ignore WebView haptic restrictions
            }
            try {
                if (ContextCompat.checkSelfPermission(
                        context,
                        Manifest.permission.VIBRATE
                    ) == PackageManager.PERMISSION_GRANTED
                ) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                        vm?.defaultVibrator?.vibrate(
                            VibrationEffect.createOneShot(25L, VibrationEffect.DEFAULT_AMPLITUDE)
                        )
                    } else {
                        @Suppress("DEPRECATION")
                        val vibrator = context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            vibrator?.vibrate(
                                VibrationEffect.createOneShot(25L, VibrationEffect.DEFAULT_AMPLITUDE)
                            )
                        } else {
                            @Suppress("DEPRECATION")
                            vibrator?.vibrate(25L)
                        }
                    }
                }
            } catch (_: Exception) {
                // Ignore device vibrator unavailability
            }
            call.resolve()
        }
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

    private fun scanMediaPaths(paths: Array<String>) {
        if (paths.isEmpty()) return
        MediaScannerConnection.scanFile(context, paths, null, null)
    }
}
