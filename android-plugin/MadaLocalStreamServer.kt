package com.mirva.mada

import android.content.Context
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import java.io.BufferedOutputStream
import java.io.BufferedReader
import java.io.File
import java.io.FileInputStream
import java.io.IOException
import java.io.InputStreamReader
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/**
 * Lightweight loopback-only HTTP/1.1 streaming server bound strictly to 127.0.0.1:<free_port>.
 * Serves MediaStore `content://` URIs (via ContentResolver.openFileDescriptor) and readable local
 * files with full HTTP 206 Partial Content byte-range support using ParcelFileDescriptor + FileChannel
 * for instant seeking across multi-GB MP4/MKV files without `_capacitor_file_` or Scoped Storage EACCES.
 */
class MadaLocalStreamServer private constructor(private val appContext: Context) {

    data class StreamEntry(
        val contentUri: Uri?,
        val filePath: String,
        val mimeType: String
    )

    companion object {
        private const val STREAM_CHUNK_BYTES = 128 * 1024 // 128 KB

        @Volatile
        private var instance: MadaLocalStreamServer? = null

        @JvmStatic
        fun getInstance(context: Context): MadaLocalStreamServer {
            return instance ?: synchronized(this) {
                instance ?: MadaLocalStreamServer(context.applicationContext).also { instance = it }
            }
        }
    }

    private val entries = ConcurrentHashMap<String, StreamEntry>()
    private val keyToToken = ConcurrentHashMap<String, String>()
    private val executor = Executors.newCachedThreadPool()

    @Volatile
    private var serverSocket: ServerSocket? = null

    @Volatile
    private var boundPort: Int = -1

    @Synchronized
    private fun ensureStarted(): Int {
        val current = serverSocket
        if (current != null && !current.isClosed && boundPort > 0) {
            return boundPort
        }
        val loopback = InetAddress.getByName("127.0.0.1")
        val socket = ServerSocket(0, 50, loopback)
        serverSocket = socket
        boundPort = socket.localPort

        val acceptThread = Thread({
            while (!socket.isClosed) {
                try {
                    val client = socket.accept()
                    executor.execute { handleClient(client) }
                } catch (_: IOException) {
                    if (socket.isClosed) break
                }
            }
        }, "MadaLocalStreamServer-Accept")
        acceptThread.isDaemon = true
        acceptThread.start()

        return boundPort
    }

    fun register(contentUri: Uri?, filePath: String, mimeType: String): String {
        val port = ensureStarted()
        val normalizedMime = mimeType.trim().ifBlank { "video/mp4" }
        val key = "${contentUri?.toString().orEmpty()}|${filePath.trim()}|$normalizedMime"

        val token = keyToToken.getOrPut(key) {
            val fresh = UUID.randomUUID().toString().replace("-", "")
            entries[fresh] = StreamEntry(
                contentUri = contentUri,
                filePath = filePath.trim(),
                mimeType = normalizedMime
            )
            fresh
        }
        // Keep entry fresh in case it was evicted or updated
        entries[token] = StreamEntry(
            contentUri = contentUri,
            filePath = filePath.trim(),
            mimeType = normalizedMime
        )
        return "http://127.0.0.1:$port/media/$token"
    }

    private fun handleClient(socket: Socket) {
        try {
            socket.soTimeout = 15_000
            val reader = BufferedReader(InputStreamReader(socket.getInputStream(), Charsets.UTF_8))
            val requestLine = reader.readLine() ?: return
            val parts = requestLine.split(" ")
            if (parts.size < 2) return

            val method = parts[0].uppercase()
            val rawPath = parts[1].substringBefore('?')

            var rangeHeader: String? = null
            while (true) {
                val line = reader.readLine() ?: break
                if (line.isEmpty()) break
                val colon = line.indexOf(':')
                if (colon <= 0) continue
                val name = line.substring(0, colon).trim().lowercase()
                val value = line.substring(colon + 1).trim()
                if (name == "range") rangeHeader = value
            }

            val allowOrigin = "*"

            val out = BufferedOutputStream(socket.getOutputStream(), STREAM_CHUNK_BYTES)

            if (method == "OPTIONS") {
                val resp = buildString {
                    append("HTTP/1.1 204 No Content\r\n")
                    append("Access-Control-Allow-Origin: $allowOrigin\r\n")
                    append("Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n")
                    append("Access-Control-Allow-Headers: Range, Content-Type\r\n")
                    append("Access-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges\r\n")
                    append("Access-Control-Max-Age: 86400\r\n")
                    append("Connection: close\r\n\r\n")
                }
                out.write(resp.toByteArray(Charsets.UTF_8))
                out.flush()
                return
            }

            if (method != "GET" && method != "HEAD") {
                writeSimpleStatus(out, 405, "Method Not Allowed", allowOrigin)
                return
            }

            if (!rawPath.startsWith("/media/")) {
                writeSimpleStatus(out, 404, "Not Found", allowOrigin)
                return
            }

            val token = rawPath.removePrefix("/media/").trim()
            val entry = entries[token]
            if (entry == null) {
                writeSimpleStatus(out, 404, "Not Found", allowOrigin)
                return
            }

            val pfd = openParcelFileDescriptor(entry)
            if (pfd == null) {
                writeSimpleStatus(out, 404, "File Not Accessible", allowOrigin)
                return
            }

            pfd.use { descriptor ->
                val resolvedMime = resolveMimeType(entry)
                FileInputStream(descriptor.fileDescriptor).use { fis ->
                    val channel = fis.channel
                    val totalSize = resolveTotalSize(descriptor, entry, channel.size())

                    if (totalSize <= 0L) {
                        val header = buildString {
                            append("HTTP/1.1 200 OK\r\n")
                            append("Content-Type: $resolvedMime\r\n")
                            append("Accept-Ranges: none\r\n")
                            append("Access-Control-Allow-Origin: $allowOrigin\r\n")
                            append("Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n")
                            append("Access-Control-Allow-Headers: Range, Content-Type\r\n")
                            append("Access-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges\r\n")
                            append("Connection: close\r\n\r\n")
                        }
                        out.write(header.toByteArray(Charsets.UTF_8))
                        out.flush()
                        if (method == "GET") {
                            val buf = ByteArray(STREAM_CHUNK_BYTES)
                            while (true) {
                                val read = fis.read(buf)
                                if (read <= 0) break
                                out.write(buf, 0, read)
                            }
                            out.flush()
                        }
                        return
                    }

                    val parsedRange = parseByteRange(rangeHeader, totalSize)
                    if (parsedRange == ByteRangeResult.Invalid) {
                        val resp = buildString {
                            append("HTTP/1.1 416 Range Not Satisfiable\r\n")
                            append("Content-Range: bytes */$totalSize\r\n")
                            append("Accept-Ranges: bytes\r\n")
                            append("Access-Control-Allow-Origin: $allowOrigin\r\n")
                            append("Connection: close\r\n\r\n")
                        }
                        out.write(resp.toByteArray(Charsets.UTF_8))
                        out.flush()
                        return
                    }

                    val (statusCode, statusText, start, end) = when (parsedRange) {
                        is ByteRangeResult.Valid -> Quad(206, "Partial Content", parsedRange.start, parsedRange.end)
                        ByteRangeResult.None -> Quad(200, "OK", 0L, totalSize - 1L)
                        ByteRangeResult.Invalid -> return
                    }

                    val contentLength = (end - start) + 1L
                    val header = buildString {
                        append("HTTP/1.1 $statusCode $statusText\r\n")
                        append("Content-Type: $resolvedMime\r\n")
                        append("Accept-Ranges: bytes\r\n")
                        append("Content-Length: $contentLength\r\n")
                        if (statusCode == 206) {
                            append("Content-Range: bytes $start-$end/$totalSize\r\n")
                        }
                        append("Access-Control-Allow-Origin: $allowOrigin\r\n")
                        append("Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n")
                        append("Access-Control-Allow-Headers: Range, Content-Type\r\n")
                        append("Access-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges\r\n")
                        append("Cache-Control: no-store\r\n")
                        append("Connection: close\r\n\r\n")
                    }
                    out.write(header.toByteArray(Charsets.UTF_8))
                    out.flush()

                    if (method == "HEAD") return

                    channel.position(start)
                    val buffer = java.nio.ByteBuffer.allocate(STREAM_CHUNK_BYTES)
                    var remaining = contentLength
                    while (remaining > 0L) {
                        buffer.clear()
                        val toRead = minOf(remaining, STREAM_CHUNK_BYTES.toLong()).toInt()
                        buffer.limit(toRead)
                        val bytesRead = channel.read(buffer)
                        if (bytesRead <= 0) break
                        out.write(buffer.array(), 0, bytesRead)
                        remaining -= bytesRead.toLong()
                    }
                    out.flush()
                }
            }
        } catch (_: IOException) {
            // Expected on fast scrub when WebView cancels an in-flight Range request (Broken pipe / reset)
        } catch (_: Exception) {
            // Protect accept loop from unexpected client errors
        } finally {
            runCatching { socket.close() }
        }
    }

    private fun openParcelFileDescriptor(entry: StreamEntry): ParcelFileDescriptor? {
        if (entry.contentUri != null) {
            runCatching {
                val pfd = appContext.contentResolver.openFileDescriptor(entry.contentUri, "r")
                if (pfd != null) return pfd
            }
        }
        if (entry.filePath.isNotBlank()) {
            val f = File(entry.filePath)
            if (f.exists() && f.isFile && f.canRead()) {
                runCatching {
                    return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY)
                }
            }
        }
        return null
    }

    private fun resolveTotalSize(
        pfd: ParcelFileDescriptor,
        entry: StreamEntry,
        channelSize: Long
    ): Long {
        if (channelSize > 0L) return channelSize
        val stat = pfd.statSize
        if (stat > 0L) return stat
        if (entry.contentUri != null) {
            runCatching {
                appContext.contentResolver.query(
                    entry.contentUri,
                    arrayOf(OpenableColumns.SIZE),
                    null,
                    null,
                    null
                )?.use { c ->
                    if (c.moveToFirst()) {
                        val idx = c.getColumnIndex(OpenableColumns.SIZE)
                        if (idx >= 0 && !c.isNull(idx)) {
                            val sz = c.getLong(idx)
                            if (sz > 0L) return sz
                        }
                    }
                }
            }
        }
        if (entry.filePath.isNotBlank()) {
            val f = File(entry.filePath)
            if (f.exists() && f.length() > 0L) return f.length()
        }
        return -1L
    }

    private fun resolveMimeType(entry: StreamEntry): String {
        if (entry.contentUri != null) {
            val resolved = runCatching { appContext.contentResolver.getType(entry.contentUri) }.getOrNull()
            if (!resolved.isNullOrBlank()) return resolved
        }
        val lower = entry.filePath.lowercase()
        return when {
            lower.endsWith(".mp4") || lower.endsWith(".m4v") -> "video/mp4"
            lower.endsWith(".mkv") -> "video/x-matroska"
            lower.endsWith(".webm") -> "video/webm"
            lower.endsWith(".mov") -> "video/quicktime"
            lower.endsWith(".avi") -> "video/x-msvideo"
            lower.endsWith(".ts") -> "video/mp2t"
            lower.endsWith(".3gp") -> "video/3gpp"
            entry.mimeType.isNotBlank() && entry.mimeType != "video/*" -> entry.mimeType
            else -> "video/mp4"
        }
    }

    private fun writeSimpleStatus(
        out: BufferedOutputStream,
        code: Int,
        message: String,
        allowOrigin: String
    ) {
        val resp = buildString {
            append("HTTP/1.1 $code $message\r\n")
            append("Content-Type: text/plain\r\n")
            append("Content-Length: ${message.toByteArray(Charsets.UTF_8).size}\r\n")
            append("Access-Control-Allow-Origin: $allowOrigin\r\n")
            append("Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n")
            append("Access-Control-Allow-Headers: Range, Content-Type\r\n")
            append("Connection: close\r\n\r\n")
            append(message)
        }
        out.write(resp.toByteArray(Charsets.UTF_8))
        out.flush()
    }

    private data class Quad(val status: Int, val text: String, val start: Long, val end: Long)

    private sealed class ByteRangeResult {
        object None : ByteRangeResult()
        object Invalid : ByteRangeResult()
        data class Valid(val start: Long, val end: Long) : ByteRangeResult()
    }

    private fun parseByteRange(rangeHeader: String?, totalSize: Long): ByteRangeResult {
        if (rangeHeader.isNullOrBlank()) return ByteRangeResult.None
        if (!rangeHeader.startsWith("bytes=", ignoreCase = true)) return ByteRangeResult.None
        val spec = rangeHeader.substring(6).substringBefore(',').trim()
        val dash = spec.indexOf('-')
        if (dash < 0) return ByteRangeResult.Invalid

        val startStr = spec.substring(0, dash).trim()
        val endStr = spec.substring(dash + 1).trim()

        return try {
            when {
                startStr.isEmpty() && endStr.isNotEmpty() -> {
                    val suffix = endStr.toLong()
                    if (suffix <= 0L) return ByteRangeResult.Invalid
                    val start = (totalSize - suffix).coerceAtLeast(0L)
                    ByteRangeResult.Valid(start, totalSize - 1L)
                }
                startStr.isNotEmpty() && endStr.isEmpty() -> {
                    val start = startStr.toLong()
                    if (start < 0L || start >= totalSize) return ByteRangeResult.Invalid
                    ByteRangeResult.Valid(start, totalSize - 1L)
                }
                startStr.isNotEmpty() && endStr.isNotEmpty() -> {
                    val start = startStr.toLong()
                    val end = endStr.toLong().coerceAtMost(totalSize - 1L)
                    if (start < 0L || start > end || start >= totalSize) return ByteRangeResult.Invalid
                    ByteRangeResult.Valid(start, end)
                }
                else -> ByteRangeResult.Invalid
            }
        } catch (_: NumberFormatException) {
            ByteRangeResult.Invalid
        }
    }
}
