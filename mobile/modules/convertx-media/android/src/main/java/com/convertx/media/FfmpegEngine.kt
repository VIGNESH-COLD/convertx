package com.convertx.media

import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import com.arthenica.ffmpegkit.FFmpegKit
import com.arthenica.ffmpegkit.FFmpegSession
import com.arthenica.ffmpegkit.ReturnCode
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.atomic.AtomicReference

/**
 * Full on-device FFmpeg 7.1.5 engine powered by dev.ffmpegkit-maintained:ffmpeg-kit-full-gpl.
 * Supports:
 *  - Video cross-conversion: MP4 <-> MKV <-> AVI <-> MOV <-> WebM
 *  - Video -> GIF (palettegen/paletteuse), GIF -> MP4
 *  - Audio extraction & full Audio <-> Audio: MP3 <-> WAV <-> AAC <-> FLAC <-> OGG <-> M4A
 *  - Image formats: AVIF (libaom-av1 still picture), TIFF (LZW), ICO decode
 */
object FfmpegEngine {
  @Volatile
  private var activeSessionId: Long? = null

  fun cancelActive() {
    val id = activeSessionId
    if (id != null) {
      try {
        FFmpegKit.cancel(id)
      } catch (_: Exception) {
      }
      activeSessionId = null
    }
  }

  /**
   * Copies content:// URIs to a temp file so FFmpeg can seek freely (essential for
   * multi-stream containers, palettegen, and probing). Caller deletes if tempCopy != null.
   */
  private fun resolveReadablePath(context: Context, rawUri: String): Pair<String, File?> {
    if (rawUri.startsWith("file://")) {
      val parsed = Uri.parse(rawUri).path
      val stripped = rawUri.removePrefix("file://")
      val path = if (parsed != null && File(parsed).exists()) parsed else stripped
      return path to null
    }
    if (!rawUri.startsWith("content://")) {
      return rawUri to null
    }
    val uri = Uri.parse(rawUri)
    val mime = context.contentResolver.getType(uri) ?: ""
    val ext = when {
      mime.contains("webm") -> "webm"
      mime.contains("matroska") || mime.contains("mkv") -> "mkv"
      mime.contains("quicktime") -> "mov"
      mime.contains("avi") -> "avi"
      mime.contains("gif") -> "gif"
      mime.contains("mpeg") || mime.contains("mp3") -> "mp3"
      mime.contains("wav") -> "wav"
      mime.contains("flac") -> "flac"
      mime.contains("ogg") -> "ogg"
      mime.contains("aac") -> "aac"
      mime.contains("icon") || mime.contains("ico") -> "ico"
      mime.contains("tiff") -> "tiff"
      mime.contains("avif") -> "avif"
      mime.contains("webp") -> "webp"
      mime.contains("png") -> "png"
      mime.contains("jpeg") -> "jpg"
      mime.contains("mp4") -> "mp4"
      else -> "bin"
    }
    val tempFile = File(context.cacheDir, "cx_ff_in_${System.nanoTime()}.$ext")
    context.contentResolver.openInputStream(uri)?.use { input ->
      FileOutputStream(tempFile).use { output ->
        input.copyTo(output, bufferSize = 64 * 1024)
      }
    } ?: throw IllegalStateException("Unable to read input file from device storage.")
    return tempFile.absolutePath to tempFile
  }

  private fun probeDurationMs(inputPath: String): Long {
    val retriever = MediaMetadataRetriever()
    return try {
      retriever.setDataSource(inputPath)
      retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
    } catch (_: Exception) {
      0L
    } finally {
      try {
        retriever.release()
      } catch (_: Exception) {
      }
    }
  }

  private fun hasAudioStream(inputPath: String): Boolean? {
    val retriever = MediaMetadataRetriever()
    return try {
      retriever.setDataSource(inputPath)
      when (retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO)) {
        "yes" -> true
        "no" -> false
        else -> null
      }
    } catch (_: Exception) {
      null
    } finally {
      try {
        retriever.release()
      } catch (_: Exception) {
      }
    }
  }

  private fun verifyDecodedFrame(outputFile: File) {
    if (Thread.currentThread().isInterrupted) {
      outputFile.delete()
      throw InterruptedException("Conversion cancelled.")
    }
    try {
      runSession(
        arrayOf(
          "-v", "error", "-xerror", "-i", outputFile.absolutePath,
          "-map", "0:v:0", "-frames:v", "1", "-f", "null", "-"
        ),
        0L,
        { _, _ -> },
        "Checking WebM"
      )
    } catch (error: Exception) {
      outputFile.delete()
      if (error.message?.contains("matches no streams", ignoreCase = true) == true) {
        throw RuntimeException("This file does not contain a video stream to encode as WebM.", error)
      }
      throw error
    }
  }

  private fun runSession(
    args: Array<String>,
    totalDurationMs: Long,
    onProgress: (Double, String) -> Unit,
    stageLabel: String
  ) {
    val latch = CountDownLatch(1)
    val finishedRef = AtomicReference<FFmpegSession?>(null)

    val session = FFmpegKit.executeWithArgumentsAsync(
      args,
      { completedSession ->
        finishedRef.set(completedSession)
        activeSessionId = null
        latch.countDown()
      },
      null,
      { stats ->
        if (totalDurationMs > 0) {
          val pct = ((stats.time.toDouble() / totalDurationMs.toDouble()) * 96.0).coerceIn(1.0, 96.0)
          onProgress(pct, "$stageLabel (${pct.toInt()}%)")
        } else {
          onProgress(50.0, stageLabel)
        }
      }
    )
    activeSessionId = session.sessionId
    latch.await()

    val done = finishedRef.get()
    val rc = done?.returnCode
    if (ReturnCode.isCancel(rc)) {
      throw InterruptedException("Conversion cancelled.")
    }
    if (!ReturnCode.isSuccess(rc)) {
      val fullLogs = done?.allLogsAsString.orEmpty()
      if (Regex("""Output file(?:\s+#\d+)?\s+does not contain any stream""", RegexOption.IGNORE_CASE).containsMatchIn(fullLogs)) {
        throw RuntimeException("This file does not contain an audio track to extract.")
      }
      val logs = done?.failStackTrace ?: fullLogs.takeLast(600).ifBlank { "Unknown FFmpeg error" }
      throw RuntimeException("FFmpeg conversion failed: ${logs.trim()}")
    }
  }

  private fun buildVideoScaleFilter(targetHeight: Int, aspectRatio: String): String? {
    val filters = mutableListOf<String>()
    if (aspectRatio.isNotEmpty() && aspectRatio != "original") {
      val parts = aspectRatio.split(":")
      if (parts.size == 2) {
        val wRatio = parts[0].toDoubleOrNull()
        val hRatio = parts[1].toDoubleOrNull()
        if (wRatio != null && hRatio != null && wRatio > 0 && hRatio > 0) {
          val ratio = wRatio / hRatio
          filters.add("crop='if(gt(iw/ih,$ratio),ih*$ratio,iw)':'if(gt(iw/ih,$ratio),ih,iw/$ratio)'")
        }
      }
    }
    if (targetHeight > 0) {
      val evenH = (if (targetHeight % 2 == 0) targetHeight else targetHeight - 1).coerceAtLeast(2)
      filters.add("scale=-2:$evenH")
    } else {
      filters.add("scale=trunc(iw/2)*2:trunc(ih/2)*2")
    }
    return if (filters.isEmpty()) null else filters.joinToString(",")
  }

  private fun crfForPreset(preset: String): String = when (preset) {
    "high_quality" -> "19"
    "small_size" -> "29"
    else -> "23"
  }

  private fun x264PresetFor(preset: String): String = when (preset) {
    "high_quality" -> "slow"
    "small_size" -> "veryfast"
    else -> "fast"
  }

  fun convertVideo(
    context: Context,
    inputUri: String,
    outputFile: File,
    targetFormat: String,
    preset: String,
    targetHeight: Int,
    aspectRatio: String,
    fps: Int,
    videoBitrateKbps: Int,
    audioBitrate: String,
    onProgress: (Double, String) -> Unit
  ) {
    val (inputPath, tempCopy) = resolveReadablePath(context, inputUri)
    try {
      val fmt = targetFormat.lowercase()
      val audioPresent = hasAudioStream(inputPath)
      val durationMs = probeDurationMs(inputPath)
      val crf = crfForPreset(preset)
      val ab = audioBitrate.ifBlank { if (preset == "high_quality") "192k" else if (preset == "small_size") "96k" else "128k" }
      val args = mutableListOf("-y", "-i", inputPath, "-map_metadata", "0", "-map", "0:v:0")
      if (audioPresent != false) {
        args.addAll(listOf("-map", "0:a:0?"))
      }

      val scaleVf = buildVideoScaleFilter(targetHeight, aspectRatio)
      if (scaleVf != null) {
        args.addAll(listOf("-vf", scaleVf))
      }
      if (fps > 0) {
        args.addAll(listOf("-r", fps.coerceIn(1, 120).toString()))
      }

      when (fmt) {
        "mp4", "mov", "mkv" -> {
          args.addAll(listOf("-c:v", "libx264", "-preset", x264PresetFor(preset)))
          if (videoBitrateKbps > 0) {
            args.addAll(listOf("-b:v", "${videoBitrateKbps}k"))
          } else {
            args.addAll(listOf("-crf", crf))
          }
          args.addAll(listOf("-pix_fmt", "yuv420p"))
          if (fmt != "mkv") {
            args.addAll(listOf("-movflags", "+faststart"))
          } else {
            args.addAll(listOf("-map", "0:s?", "-c:s", "copy"))
          }
          if (audioPresent != false) {
            args.addAll(listOf("-c:a", "aac", "-b:a", ab))
          } else {
            args.add("-an")
          }
        }
        "avi" -> {
          val qScale = when (preset) {
            "high_quality" -> "3"
            "small_size" -> "9"
            else -> "5"
          }
          args.addAll(listOf("-c:v", "mpeg4", "-q:v", qScale))
          if (audioPresent != false) {
            args.addAll(listOf("-c:a", "libmp3lame", "-b:a", ab))
          } else {
            args.add("-an")
          }
        }
        "webm" -> {
          // libvpx uses Constrained Quality (CQ) mode: -b:v acts as the upper bitrate ceiling.
          val vp8Crf = when (preset) {
            "high_quality" -> "8"
            "small_size" -> "20"
            else -> "12"
          }
          val vp8Bitrate = if (videoBitrateKbps > 0) {
            "${videoBitrateKbps}k"
          } else {
            when (preset) {
              "high_quality" -> "2M"
              "small_size" -> "500k"
              else -> "1M"
            }
          }
          args.addAll(
            listOf(
              "-c:v", "libvpx",
              "-pix_fmt", "yuv420p",
              "-crf", vp8Crf,
              "-b:v", vp8Bitrate,
              "-deadline", "good",
              "-cpu-used", "4"
            )
          )
          if (audioPresent != false) {
            args.addAll(listOf("-c:a", "libopus", "-b:a", ab))
          } else {
            args.add("-an")
          }
        }
        else -> throw IllegalArgumentException("Unsupported video output format: $fmt")
      }

      args.add(outputFile.absolutePath)
      onProgress(4.0, "Starting FFmpeg (${fmt.uppercase()})...")
      runSession(args.toTypedArray(), durationMs, onProgress, "Encoding ${fmt.uppercase()}")
      if (fmt == "webm") {
        onProgress(97.0, "Checking the WebM video...")
        verifyDecodedFrame(outputFile)
      }
      onProgress(100.0, "${fmt.uppercase()} ready")
    } finally {
      tempCopy?.delete()
    }
  }

  fun convertGifToMp4(
    context: Context,
    inputUri: String,
    outputFile: File,
    preset: String,
    onProgress: (Double, String) -> Unit
  ) {
    val (inputPath, tempCopy) = resolveReadablePath(context, inputUri)
    try {
      val args = arrayOf(
        "-y",
        "-i", inputPath,
        "-movflags", "faststart",
        "-pix_fmt", "yuv420p",
        "-c:v", "libx264",
        "-preset", x264PresetFor(preset),
        "-crf", crfForPreset(preset),
        "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2",
        outputFile.absolutePath
      )
      onProgress(10.0, "Converting animated GIF to MP4...")
      runSession(args, 0L, onProgress, "Encoding MP4 from GIF")
      onProgress(100.0, "MP4 ready")
    } finally {
      tempCopy?.delete()
    }
  }

  fun convertVideoToGif(
    context: Context,
    inputUri: String,
    outputFile: File,
    fps: Int,
    maxWidth: Int,
    maxDurationSec: Int,
    trimStartSec: Double = 0.0,
    trimEndSec: Double = 0.0,
    loopCount: Int = 0,
    onProgress: (Double, String) -> Unit
  ) {
    val (inputPath, tempCopy) = resolveReadablePath(context, inputUri)
    try {
      val safeFps = fps.coerceIn(2, 24)
      val safeW = if (maxWidth > 0) maxWidth.coerceIn(1, 10000) else 0
      val safeStart = trimStartSec.coerceAtLeast(0.0)
      val safeEnd = trimEndSec.coerceAtLeast(0.0)
      val safeDuration = if (safeEnd > safeStart) {
        (safeEnd - safeStart).coerceIn(0.1, 60.0)
      } else {
        (if (maxDurationSec > 0) maxDurationSec else 60).toDouble().coerceIn(0.1, 60.0)
      }
      val safeLoop = loopCount.coerceIn(0, 10000)
      val scalePart = if (safeW > 0) "scale='min($safeW,iw)':-1:flags=lanczos," else ""
      val vf = "fps=$safeFps,${scalePart}split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer"
      val args = mutableListOf("-y")
      if (safeStart > 0.0) {
        args.addAll(listOf("-ss", String.format(java.util.Locale.US, "%.3f", safeStart)))
      }
      args.addAll(listOf(
        "-t", String.format(java.util.Locale.US, "%.3f", safeDuration),
        "-i", inputPath,
        "-vf", vf,
        "-loop", safeLoop.toString(),
        outputFile.absolutePath
      ))
      onProgress(10.0, "Generating high-quality GIF palette...")
      runSession(args.toTypedArray(), (safeDuration * 1000.0).toLong(), onProgress, "Encoding GIF")
      onProgress(100.0, "GIF ready")
    } finally {
      tempCopy?.delete()
    }
  }

  fun convertAudio(
    context: Context,
    inputUri: String,
    outputFile: File,
    targetFormat: String,
    bitrate: String,
    sampleRate: Int,
    channels: Int,
    preset: String,
    onProgress: (Double, String) -> Unit
  ) {
    val (inputPath, tempCopy) = resolveReadablePath(context, inputUri)
    try {
      val fmt = targetFormat.lowercase()
      if (hasAudioStream(inputPath) == false) {
        throw RuntimeException("This file does not contain an audio track to extract.")
      }
      val durationMs = probeDurationMs(inputPath)
      val defaultAb = when (preset) {
        "high_quality" -> "320k"
        "small_size" -> "128k"
        else -> "192k"
      }
      val ab = bitrate.ifBlank { defaultAb }
      val args = mutableListOf("-y", "-i", inputPath, "-map_metadata", "0", "-vn")

      if (sampleRate > 0) {
        args.addAll(listOf("-ar", sampleRate.coerceIn(8000, 96000).toString()))
      }
      if (channels == 1 || channels == 2) {
        args.addAll(listOf("-ac", channels.toString()))
      }

      when (fmt) {
        "mp3" -> args.addAll(listOf("-c:a", "libmp3lame", "-b:a", ab))
        "ogg" -> {
          val q = when (preset) {
            "high_quality" -> "7"
            "small_size" -> "3"
            else -> "5"
          }
          args.addAll(listOf("-c:a", "libvorbis", "-q:a", q))
        }
        "aac" -> args.addAll(listOf("-c:a", "aac", "-b:a", ab, "-f", "adts"))
        "m4a" -> args.addAll(listOf("-c:a", "aac", "-b:a", ab, "-movflags", "+faststart"))
        "wav" -> args.addAll(listOf("-c:a", "pcm_s16le"))
        "flac" -> args.addAll(listOf("-c:a", "flac"))
        else -> throw IllegalArgumentException("Unsupported audio output format: $fmt")
      }

      args.add(outputFile.absolutePath)
      onProgress(5.0, "Starting FFmpeg audio encoder (${fmt.uppercase()})...")
      runSession(args.toTypedArray(), durationMs, onProgress, "Encoding ${fmt.uppercase()}")
      onProgress(100.0, "${fmt.uppercase()} ready")
    } finally {
      tempCopy?.delete()
    }
  }

  fun convertImage(
    context: Context,
    inputUri: String,
    outputFile: File,
    targetFormat: String,
    quality: Int,
    maxWidth: Int,
    maxHeight: Int,
    onProgress: (Double, String) -> Unit
  ) {
    val (inputPath, tempCopy) = resolveReadablePath(context, inputUri)
    try {
      val fmt = targetFormat.lowercase()
      val q = quality.coerceIn(10, 100)
      val args = mutableListOf("-y", "-i", inputPath, "-frames:v", "1")

      val filters = mutableListOf<String>()
      if (maxWidth > 0 || maxHeight > 0) {
        val w = if (maxWidth > 0) maxWidth.coerceAtMost(4096).toString() else "-1"
        val h = if (maxHeight > 0) maxHeight.coerceAtMost(4096).toString() else "-1"
        filters.add("scale=$w:$h:force_original_aspect_ratio=decrease")
      }
      if (fmt == "avif") {
        filters.add("scale=max(2\\,trunc(iw/2)*2):max(2\\,trunc(ih/2)*2)")
      }
      if (filters.isNotEmpty()) {
        args.addAll(listOf("-vf", filters.joinToString(",")))
      }

      when (fmt) {
        "avif" -> {
          // Map quality 10..100 -> AV1 CRF 55..15
          val crf = (60 - (q * 0.45)).toInt().coerceIn(12, 58)
          args.addAll(
            listOf(
              "-c:v", "libaom-av1",
              "-still-picture", "1",
              "-crf", crf.toString(),
              "-cpu-used", "6",
              "-pix_fmt", "yuv420p"
            )
          )
        }
        "tiff", "tif" -> {
          args.addAll(listOf("-c:v", "tiff", "-compression_algo", "lzw"))
        }
        "webp" -> {
          args.addAll(listOf("-c:v", "libwebp", "-quality", q.toString()))
        }
        "png" -> {
          args.addAll(listOf("-c:v", "png"))
        }
        "jpg", "jpeg" -> {
          val qv = (31 - (q * 0.29)).toInt().coerceIn(2, 31)
          args.addAll(listOf("-c:v", "mjpeg", "-q:v", qv.toString()))
        }
        "bmp" -> {
          args.addAll(listOf("-c:v", "bmp"))
        }
        else -> throw IllegalArgumentException("Unsupported FFmpeg image format: $fmt")
      }

      args.add(outputFile.absolutePath)
      onProgress(15.0, "Encoding ${fmt.uppercase()} with FFmpeg...")
      runSession(args.toTypedArray(), 0L, onProgress, "Encoding ${fmt.uppercase()}")
      onProgress(100.0, "${fmt.uppercase()} ready")
    } finally {
      tempCopy?.delete()
    }
  }
}
