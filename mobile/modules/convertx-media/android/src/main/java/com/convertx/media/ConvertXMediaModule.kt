package com.convertx.media

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.core.os.bundleOf
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.TransformationRequest
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import com.caverock.androidsvg.SVG
import java.io.BufferedOutputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

private const val CREATE_OUTPUT_DOCUMENT = 5421

@UnstableApi
class ConvertXMediaModule : Module() {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var activeTransformer: Transformer? = null
  private var progressRunnable: Runnable? = null
  private var outputPickerPromise: Promise? = null
  @Volatile private var cancelRequested: Boolean = false

  private val context: Context
    get() = appContext.reactContext ?: throw CodedException("ERR_CONTEXT", "React context is unavailable", null)

  private fun parseUri(raw: String): Uri {
    return if (raw.startsWith("content://") || raw.startsWith("file://")) {
      Uri.parse(raw)
    } else {
      Uri.fromFile(File(raw))
    }
  }

  private fun stripFileScheme(raw: String): String {
    return if (raw.startsWith("file://")) Uri.parse(raw).path ?: raw.removePrefix("file://") else raw
  }

  private fun ensureParent(path: String): File {
    val file = File(stripFileScheme(path))
    file.parentFile?.mkdirs()
    if (file.exists()) file.delete()
    return file
  }

  private fun stopProgressPolling() {
    progressRunnable?.let { mainHandler.removeCallbacks(it) }
    progressRunnable = null
  }

  private fun startProgressPolling(transformer: Transformer, startTimeMs: Long) {
    stopProgressPolling()
    val holder = ProgressHolder()
    val runnable = object : Runnable {
      override fun run() {
        val current = activeTransformer ?: return
        val state = current.getProgress(holder)
        if (state == Transformer.PROGRESS_STATE_AVAILABLE) {
          val pct = holder.progress.coerceIn(0, 99)
          val elapsedSec = ((System.currentTimeMillis() - startTimeMs) / 1000.0).coerceAtLeast(0.1)
          val eta = if (pct > 5) (elapsedSec * (100 - pct) / pct) else null
          sendEvent(
            "onMediaProgress",
            bundleOf(
              "progress" to pct.toDouble(),
              "message" to "Hardware encoding ($pct%)",
              "etaSeconds" to (eta ?: -1.0)
            )
          )
        }
        mainHandler.postDelayed(this, 350L)
      }
    }
    progressRunnable = runnable
    mainHandler.postDelayed(runnable, 250L)
  }

  private fun decodeBitmap(uri: Uri): Bitmap {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      val source = ImageDecoder.createSource(context.contentResolver, uri)
      ImageDecoder.decodeBitmap(source) { decoder, _, _ ->
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        decoder.isMutableRequired = true
      }
    } else {
      context.contentResolver.openInputStream(uri)?.use { stream ->
        BitmapFactory.decodeStream(stream)
      } ?: throw CodedException("ERR_DECODE", "Could not open image URI", null)
    }
  }

  private fun writeBmp(bitmap: Bitmap, outFile: File) {
    val w = bitmap.width
    val h = bitmap.height
    val rowBytes = w * 3
    val rowPadding = (4 - (rowBytes % 4)) % 4
    val imageSize = (rowBytes + rowPadding) * h
    val fileSize = 54 + imageSize

    val buf = ByteBuffer.allocate(54).order(ByteOrder.LITTLE_ENDIAN)
    buf.put('B'.code.toByte())
    buf.put('M'.code.toByte())
    buf.putInt(fileSize)
    buf.putShort(0)
    buf.putShort(0)
    buf.putInt(54)
    buf.putInt(40)
    buf.putInt(w)
    buf.putInt(h)
    buf.putShort(1)
    buf.putShort(24)
    buf.putInt(0)
    buf.putInt(imageSize)
    buf.putInt(2835)
    buf.putInt(2835)
    buf.putInt(0)
    buf.putInt(0)

    val pixels = IntArray(w * h)
    bitmap.getPixels(pixels, 0, w, 0, 0, w, h)
    val rowBuf = ByteArray(rowBytes + rowPadding)

    FileOutputStream(outFile).use { fos ->
      fos.write(buf.array())
      for (y in h - 1 downTo 0) {
        var idx = 0
        val offset = y * w
        for (x in 0 until w) {
          val p = pixels[offset + x]
          rowBuf[idx++] = Color.blue(p).toByte()
          rowBuf[idx++] = Color.green(p).toByte()
          rowBuf[idx++] = Color.red(p).toByte()
        }
        for (pad in 0 until rowPadding) rowBuf[idx++] = 0
        fos.write(rowBuf)
      }
    }
  }

  private fun writeIco(bitmap: Bitmap, outFile: File, size: Int = 256) {
    val targetSize = size.coerceIn(16, 256)
    val ratio = min(targetSize.toFloat() / bitmap.width, targetSize.toFloat() / bitmap.height)
    val w = (bitmap.width * ratio).toInt().coerceIn(16, 256)
    val h = (bitmap.height * ratio).toInt().coerceIn(16, 256)
    val scaled = Bitmap.createScaledBitmap(bitmap, w, h, true)

    val pngStream = ByteArrayOutputStream()
    scaled.compress(Bitmap.CompressFormat.PNG, 100, pngStream)
    val pngBytes = pngStream.toByteArray()

    // ICONDIR (6 bytes) + ICONDIRENTRY (16 bytes) + PNG data
    val header = ByteBuffer.allocate(22).order(ByteOrder.LITTLE_ENDIAN)
    header.putShort(0) // reserved
    header.putShort(1) // type: ICO
    header.putShort(1) // image count
    header.put((if (w >= 256) 0 else w).toByte())
    header.put((if (h >= 256) 0 else h).toByte())
    header.put(0) // palette colors
    header.put(0) // reserved
    header.putShort(1) // color planes
    header.putShort(32) // bpp
    header.putInt(pngBytes.size)
    header.putInt(22) // data offset

    FileOutputStream(outFile).use { fos ->
      fos.write(header.array())
      fos.write(pngBytes)
    }
  }

  private fun createAudioCoverPng(title: String, outFile: File) {
    val width = 1280
    val height = 720
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)

    val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    bgPaint.shader = LinearGradient(
      0f, 0f, width.toFloat(), height.toFloat(),
      intArrayOf(Color.parseColor("#242521"), Color.parseColor("#1D3329"), Color.parseColor("#2D2A23")),
      null,
      Shader.TileMode.CLAMP
    )
    canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), bgPaint)

    val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = 4f
      color = Color.parseColor("#16865B")
    }
    canvas.drawCircle(width / 2f, height / 2f, 220f, ringPaint)

    ringPaint.color = Color.parseColor("#F28C45")
    ringPaint.strokeWidth = 3f
    canvas.drawCircle(width / 2f, height / 2f, 170f, ringPaint)

    val barCount = 46
    val barWidth = 14f
    val gap = 8f
    val startX = (width - (barCount * barWidth + (barCount - 1) * gap)) / 2f
    val centerY = height / 2f
    val barPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    for (i in 0 until barCount) {
      val amp = (28 + 115 * abs(sin(i * 0.42)) * (0.55 + 0.45 * cos(i * 0.17))).toFloat()
      val t = i.toFloat() / (barCount - 1)
      val r = (22 + (242 - 22) * t).toInt()
      val g = (134 + (140 - 134) * t).toInt()
      val b = (91 + (69 - 91) * t).toInt()
      barPaint.color = Color.rgb(r, g, b)
      val x0 = startX + i * (barWidth + gap)
      canvas.drawRoundRect(RectF(x0, centerY - amp, x0 + barWidth, centerY + amp), 7f, 7f, barPaint)
    }

    val safeTitle = if (title.length > 44) title.take(41) + "..." else title
    val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.parseColor("#FAF9F5")
      textSize = 40f
      textAlign = Paint.Align.CENTER
      isFakeBoldText = true
    }
    canvas.drawText(safeTitle, width / 2f, height - 120f, textPaint)

    val subPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.parseColor("#A8D5BA")
      textSize = 24f
      textAlign = Paint.Align.CENTER
    }
    canvas.drawText("Created on device with ConvertX", width / 2f, height - 74f, subPaint)

    FileOutputStream(outFile).use { fos ->
      bitmap.compress(Bitmap.CompressFormat.PNG, 95, fos)
    }
    bitmap.recycle()
  }

  private fun runTransformer(
    outputFile: File,
    promise: Promise,
    transformerFactory: () -> Transformer,
    composeBlock: (Transformer) -> Unit
  ) {
    mainHandler.post {
      try {
        activeTransformer?.cancel()
      } catch (_: Exception) {
      }
      val transformer = try {
        transformerFactory()
      } catch (e: Exception) {
        promise.reject("ERR_START", e.message ?: "Could not initialize media transformer", e)
        return@post
      }
      activeTransformer = transformer
      val startMs = System.currentTimeMillis()
      val listener = object : Transformer.Listener {
        override fun onCompleted(composition: Composition, exportResult: ExportResult) {
          stopProgressPolling()
          activeTransformer = null
          sendEvent("onMediaProgress", bundleOf("progress" to 100.0, "message" to "Complete", "etaSeconds" to 0.0))
          promise.resolve(
            bundleOf(
              "uri" to Uri.fromFile(outputFile).toString(),
              "sizeBytes" to outputFile.length().toDouble(),
              "durationMs" to exportResult.durationMs.toDouble()
            )
          )
        }

        override fun onError(
          composition: Composition,
          exportResult: ExportResult,
          exportException: ExportException
        ) {
          stopProgressPolling()
          activeTransformer = null
          if (outputFile.exists()) outputFile.delete()
          promise.reject(
            "ERR_TRANSFORM",
            exportException.message ?: "Hardware media conversion failed",
            exportException
          )
        }
      }
      transformer.addListener(listener)
      try {
        composeBlock(transformer)
        startProgressPolling(transformer, startMs)
      } catch (e: Exception) {
        stopProgressPolling()
        activeTransformer = null
        promise.reject("ERR_START", e.message ?: "Could not start media transformer", e)
      }
    }
  }

  override fun definition() = ModuleDefinition {
    Name("ConvertXMedia")

    Events("onMediaProgress")

    AsyncFunction("pickOutputDocument") { name: String, mimeType: String, promise: Promise ->
      check(outputPickerPromise == null) { "A save dialog is already open." }
      val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
        addCategory(Intent.CATEGORY_OPENABLE)
        putExtra(Intent.EXTRA_TITLE, name)
        type = mimeType
      }
      val activity = appContext.currentActivity
        ?: throw CodedException("ERR_ACTIVITY", "The save dialog is unavailable.", null)
      outputPickerPromise = promise
      try {
        activity.startActivityForResult(intent, CREATE_OUTPUT_DOCUMENT)
      } catch (error: Exception) {
        outputPickerPromise = null
        throw error
      }
    }.runOnQueue(Queues.MAIN)

    OnActivityResult { _, (requestCode, resultCode, data) ->
      if (requestCode == CREATE_OUTPUT_DOCUMENT) {
        val promise = outputPickerPromise
        outputPickerPromise = null
        promise?.resolve(if (resultCode == Activity.RESULT_OK) data?.data?.toString() else null)
      }
    }

    AsyncFunction("writeOutputDocument") { source: String, destination: String ->
      val file = File(stripFileScheme(source))
      val uri = Uri.parse(destination)
      require(uri.scheme == "content") { "The save destination is not a document." }
      file.inputStream().use { input ->
        val output = context.contentResolver.openOutputStream(uri, "wt")
          ?: throw CodedException("ERR_SAVE_OUTPUT", "Could not open the selected document.", null)
        output.use { input.copyTo(it) }
      }
      Unit
    }

    AsyncFunction("probeMedia") { inputUri: String ->
      val retriever = MediaMetadataRetriever()
      try {
        retriever.setDataSource(context, parseUri(inputUri))
        val durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
        val width = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
        val height = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
        val hasVideo = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_VIDEO) == "yes"
        val hasAudio = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) == "yes"
        val mime = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_MIMETYPE) ?: ""
        return@AsyncFunction bundleOf(
          "durationMs" to durationMs.toDouble(),
          "width" to width,
          "height" to height,
          "hasVideo" to hasVideo,
          "hasAudio" to hasAudio,
          "mimeType" to mime
        )
      } finally {
        try {
          retriever.release()
        } catch (_: Exception) {
        }
      }
    }

    AsyncFunction("convertVideo") { inputUri: String, outputPath: String, options: Map<String, Any?>, promise: Promise ->
      val outFile = ensureParent(outputPath)
      val targetHeight = (options["targetHeight"] as? Number)?.toInt() ?: 0
      val videoBitrate = (options["videoBitrate"] as? Number)?.toInt() ?: 0
      val removeAudio = (options["removeAudio"] as? Boolean) ?: false
      val videoMime = (options["videoMime"] as? String) ?: MimeTypes.VIDEO_H264

      val requestBuilder = TransformationRequest.Builder()
        .setVideoMimeType(videoMime)
        .setAudioMimeType(MimeTypes.AUDIO_AAC)

      val encoderFactoryBuilder = DefaultEncoderFactory.Builder(context)
      if (videoBitrate > 0) {
        encoderFactoryBuilder.setRequestedVideoEncoderSettings(
          VideoEncoderSettings.Builder().setBitrate(videoBitrate).build()
        )
      }

      val videoEffects = if (targetHeight > 0) {
        listOf(Presentation.createForHeight(targetHeight))
      } else {
        emptyList()
      }

      val mediaItem = MediaItem.fromUri(parseUri(inputUri))
      val editedItem = EditedMediaItem.Builder(mediaItem)
        .setEffects(Effects(emptyList(), videoEffects))
        .setRemoveAudio(removeAudio)
        .build()

      runTransformer(outFile, promise, {
        Transformer.Builder(context)
          .setTransformationRequest(requestBuilder.build())
          .setEncoderFactory(encoderFactoryBuilder.build())
          .build()
      }) { transformer ->
        transformer.start(editedItem, outFile.absolutePath)
      }
    }

    AsyncFunction("extractAudio") { inputUri: String, outputPath: String, promise: Promise ->
      val outFile = ensureParent(outputPath)
      val editedItem = EditedMediaItem.Builder(MediaItem.fromUri(parseUri(inputUri)))
        .setRemoveVideo(true)
        .build()

      runTransformer(outFile, promise, {
        Transformer.Builder(context)
          .setTransformationRequest(
            TransformationRequest.Builder()
              .setAudioMimeType(MimeTypes.AUDIO_AAC)
              .build()
          )
          .build()
      }) { transformer ->
        transformer.start(editedItem, outFile.absolutePath)
      }
    }

    AsyncFunction("audioToMp4") { audioUri: String, outputPath: String, title: String, promise: Promise ->
      val outFile = ensureParent(outputPath)
      val retriever = MediaMetadataRetriever()
      val durationMs = try {
        retriever.setDataSource(context, parseUri(audioUri))
        (retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 3000L)
          .coerceAtLeast(1000L)
      } finally {
        try {
          retriever.release()
        } catch (_: Exception) {
        }
      }

      val coverFile = File(context.cacheDir, "cx_cover_${System.currentTimeMillis()}.png")
      createAudioCoverPng(title.ifBlank { "ConvertX Audio" }, coverFile)

      val imageItem = MediaItem.Builder()
        .setUri(Uri.fromFile(coverFile))
        .setImageDurationMs(durationMs)
        .build()
      val audioItem = MediaItem.fromUri(parseUri(audioUri))

      val videoSeq = EditedMediaItemSequence(
        listOf(
          EditedMediaItem.Builder(imageItem)
            .setFrameRate(24)
            .build()
        )
      )
      val audioSeq = EditedMediaItemSequence(
        listOf(
          EditedMediaItem.Builder(audioItem)
            .setRemoveVideo(true)
            .build()
        )
      )
      val composition = Composition.Builder(listOf(videoSeq, audioSeq)).build()

      runTransformer(outFile, promise, {
        Transformer.Builder(context)
          .setTransformationRequest(
            TransformationRequest.Builder()
              .setVideoMimeType(MimeTypes.VIDEO_H264)
              .setAudioMimeType(MimeTypes.AUDIO_AAC)
              .build()
          )
          .build()
      }) { transformer ->
        transformer.start(composition, outFile.absolutePath)
      }
    }

    AsyncFunction("convertImageAdvanced") { inputUri: String, outputPath: String, targetFormat: String, quality: Int, maxWidth: Int, maxHeight: Int ->
      val outFile = ensureParent(outputPath)
      val decoded = decodeBitmap(parseUri(inputUri))
      val working = if (maxWidth > 0 || maxHeight > 0) {
        val tw = if (maxWidth > 0) maxWidth else decoded.width
        val th = if (maxHeight > 0) maxHeight else decoded.height
        val ratio = min(tw.toFloat() / decoded.width, th.toFloat() / decoded.height).coerceAtMost(1f)
        val nw = (decoded.width * ratio).toInt().coerceAtLeast(1)
        val nh = (decoded.height * ratio).toInt().coerceAtLeast(1)
        Bitmap.createScaledBitmap(decoded, nw, nh, true)
      } else {
        decoded
      }

      val q = quality.coerceIn(15, 100)
      when (targetFormat.lowercase()) {
        "bmp" -> writeBmp(working, outFile)
        "ico" -> writeIco(working, outFile, 256)
        "png" -> FileOutputStream(outFile).use { working.compress(Bitmap.CompressFormat.PNG, 100, it) }
        "webp" -> {
          val fmt = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Bitmap.CompressFormat.WEBP_LOSSY
          } else {
            @Suppress("DEPRECATION")
            Bitmap.CompressFormat.WEBP
          }
          FileOutputStream(outFile).use { working.compress(fmt, q, it) }
        }
        else -> {
          val flattened = Bitmap.createBitmap(working.width, working.height, Bitmap.Config.ARGB_8888)
          val c = Canvas(flattened)
          c.drawColor(Color.WHITE)
          c.drawBitmap(working, 0f, 0f, null)
          FileOutputStream(outFile).use { flattened.compress(Bitmap.CompressFormat.JPEG, q, it) }
          flattened.recycle()
        }
      }

      if (working !== decoded) working.recycle()
      decoded.recycle()

      return@AsyncFunction bundleOf(
        "uri" to Uri.fromFile(outFile).toString(),
        "sizeBytes" to outFile.length().toDouble()
      )
    }

    AsyncFunction("renderSvg") { inputUri: String, outputPath: String, targetFormat: String, quality: Int, maxDimension: Int ->
      val outFile = ensureParent(outputPath)
      val svg = context.contentResolver.openInputStream(parseUri(inputUri))?.use { input ->
        SVG.getFromInputStream(input)
      } ?: throw CodedException("ERR_SVG", "Unable to read SVG file", null)

      val docW = svg.documentWidth
      val docH = svg.documentHeight
      val vb = svg.documentViewBox
      val rawW = if (docW > 0f) docW else if (vb != null && vb.width() > 0f) vb.width() else 512f
      val rawH = if (docH > 0f) docH else if (vb != null && vb.height() > 0f) vb.height() else 512f
      val maxDim = maxDimension.coerceIn(64, 4096).toFloat()
      val scale = maxDim / maxOf(rawW, rawH)
      val outW = (rawW * scale).toInt().coerceIn(16, 4096)
      val outH = (rawH * scale).toInt().coerceIn(16, 4096)

      svg.setDocumentWidth(outW.toFloat())
      svg.setDocumentHeight(outH.toFloat())

      val bitmap = Bitmap.createBitmap(outW, outH, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(bitmap)
      val tgt = targetFormat.lowercase()
      if (tgt == "jpg" || tgt == "jpeg" || tgt == "bmp") {
        canvas.drawColor(Color.WHITE)
      }
      svg.renderToCanvas(canvas)

      val q = quality.coerceIn(15, 100)
      try {
        when (tgt) {
          "bmp" -> writeBmp(bitmap, outFile)
          "ico" -> writeIco(bitmap, outFile, 256)
          "png" -> FileOutputStream(outFile).use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
          "webp" -> {
            val fmt = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
              Bitmap.CompressFormat.WEBP_LOSSY
            } else {
              @Suppress("DEPRECATION")
              Bitmap.CompressFormat.WEBP
            }
            FileOutputStream(outFile).use { bitmap.compress(fmt, q, it) }
          }
          else -> FileOutputStream(outFile).use { bitmap.compress(Bitmap.CompressFormat.JPEG, q, it) }
        }
      } finally {
        bitmap.recycle()
      }

      return@AsyncFunction bundleOf(
        "uri" to Uri.fromFile(outFile).toString(),
        "sizeBytes" to outFile.length().toDouble()
      )
    }

    AsyncFunction("videoToGif") { inputUri: String, outputPath: String, options: Map<String, Any?> ->
      cancelRequested = false
      val outFile = ensureParent(outputPath)
      val fps = ((options["fps"] as? Number)?.toInt() ?: 8).coerceIn(2, 15)
      val maxWidth = ((options["maxWidth"] as? Number)?.toInt() ?: 480).coerceIn(120, 720)
      val maxDurationSec = ((options["maxDurationSec"] as? Number)?.toInt() ?: 10).coerceIn(1, 20)

      val retriever = MediaMetadataRetriever()
      try {
        retriever.setDataSource(context, parseUri(inputUri))
        val durationMs = (retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 3000L)
          .coerceAtLeast(250L)
        val srcW = (retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: maxWidth)
          .coerceAtLeast(1)
        val srcH = (retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 270)
          .coerceAtLeast(1)

        val scale = (maxWidth.toFloat() / srcW.toFloat()).coerceAtMost(1f)
        val gifW = ((srcW * scale).toInt() and 0xFFFE).coerceAtLeast(64)
        val gifH = ((srcH * scale).toInt() and 0xFFFE).coerceAtLeast(64)

        val clipMs = min(durationMs, maxDurationSec * 1000L)
        val frameStepMs = (1000.0 / fps).toLong().coerceAtLeast(66L)
        val totalFrames = (clipMs / frameStepMs).toInt().coerceIn(1, 160)

        BufferedOutputStream(FileOutputStream(outFile), 65536).use { bos ->
          val encoder = AnimatedGifEncoder(gifW, gifH, bos, loopCount = 0)
          for (i in 0 until totalFrames) {
            if (cancelRequested) {
              throw CodedException("ERR_CANCELLED", "GIF conversion cancelled.", null)
            }
            val timeUs = i * frameStepMs * 1000L
            val frame = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
              retriever.getScaledFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC, gifW, gifH)
            } else {
              retriever.getFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
            }
            if (frame != null) {
              encoder.addFrame(frame, frameStepMs.toInt())
              frame.recycle()
            }
            val pct = ((i + 1) * 95.0 / totalFrames).coerceIn(1.0, 95.0)
            sendEvent(
              "onMediaProgress",
              bundleOf("progress" to pct, "message" to "Encoding GIF frame ${i + 1}/$totalFrames")
            )
          }
          encoder.finish()
        }
        sendEvent("onMediaProgress", bundleOf("progress" to 100.0, "message" to "GIF ready"))
        return@AsyncFunction bundleOf(
          "uri" to Uri.fromFile(outFile).toString(),
          "sizeBytes" to outFile.length().toDouble(),
          "durationMs" to clipMs.toDouble()
        )
      } catch (e: CodedException) {
        if (outFile.exists()) outFile.delete()
        throw e
      } catch (e: Exception) {
        if (outFile.exists()) outFile.delete()
        throw CodedException("ERR_GIF", e.message ?: "Failed to create animated GIF.", e)
      } finally {
        try {
          retriever.release()
        } catch (_: Exception) {
        }
      }
    }

    AsyncFunction("convertToWav") { inputUri: String, outputPath: String ->
      cancelRequested = false
      val outFile = ensureParent(outputPath)
      val tmpPcm = File(context.cacheDir, "cx_pcm_${System.nanoTime()}.raw")
      try {
        sendEvent("onMediaProgress", bundleOf("progress" to 5.0, "message" to "Decoding audio stream..."))
        val pcm = AudioPcmConverter.decodeToPcmFile(
          context = context,
          inputUri = parseUri(inputUri),
          tempPcmFile = tmpPcm,
          isCancelled = { cancelRequested },
          onProgress = { pct, msg -> sendEvent("onMediaProgress", bundleOf("progress" to pct, "message" to msg)) }
        )
        sendEvent("onMediaProgress", bundleOf("progress" to 85.0, "message" to "Writing RIFF WAVE header..."))
        AudioPcmConverter.pcmToWav(pcm, outFile)
        sendEvent("onMediaProgress", bundleOf("progress" to 100.0, "message" to "WAV ready"))
        return@AsyncFunction bundleOf(
          "uri" to Uri.fromFile(outFile).toString(),
          "sizeBytes" to outFile.length().toDouble()
        )
      } catch (e: InterruptedException) {
        if (outFile.exists()) outFile.delete()
        throw CodedException("ERR_CANCELLED", "WAV conversion cancelled.", e)
      } catch (e: Exception) {
        if (outFile.exists()) outFile.delete()
        throw CodedException("ERR_WAV", e.message ?: "WAV conversion failed.", e)
      } finally {
        tmpPcm.delete()
      }
    }

    AsyncFunction("convertToFlac") { inputUri: String, outputPath: String ->
      cancelRequested = false
      val outFile = ensureParent(outputPath)
      val tmpPcm = File(context.cacheDir, "cx_pcm_${System.nanoTime()}.raw")
      try {
        sendEvent("onMediaProgress", bundleOf("progress" to 5.0, "message" to "Decoding audio stream..."))
        val pcm = AudioPcmConverter.decodeToPcmFile(
          context = context,
          inputUri = parseUri(inputUri),
          tempPcmFile = tmpPcm,
          isCancelled = { cancelRequested },
          onProgress = { pct, msg -> sendEvent("onMediaProgress", bundleOf("progress" to pct, "message" to msg)) }
        )
        sendEvent("onMediaProgress", bundleOf("progress" to 72.0, "message" to "Compressing lossless FLAC..."))
        AudioPcmConverter.pcmToFlac(
          pcm = pcm,
          outputFile = outFile,
          isCancelled = { cancelRequested },
          onProgress = { pct, msg -> sendEvent("onMediaProgress", bundleOf("progress" to pct, "message" to msg)) }
        )
        sendEvent("onMediaProgress", bundleOf("progress" to 100.0, "message" to "FLAC ready"))
        return@AsyncFunction bundleOf(
          "uri" to Uri.fromFile(outFile).toString(),
          "sizeBytes" to outFile.length().toDouble()
        )
      } catch (e: InterruptedException) {
        if (outFile.exists()) outFile.delete()
        throw CodedException("ERR_CANCELLED", "FLAC conversion cancelled.", e)
      } catch (e: Exception) {
        if (outFile.exists()) outFile.delete()
        throw CodedException("ERR_FLAC", e.message ?: "FLAC conversion failed.", e)
      } finally {
        tmpPcm.delete()
      }
    }

    AsyncFunction("ffmpegVideo") { inputUri: String, outputPath: String, options: Map<String, Any?> ->
      cancelRequested = false
      val outFile = ensureParent(outputPath)
      val targetFormat = (options["targetFormat"] as? String) ?: "mp4"
      val preset = (options["preset"] as? String) ?: "balanced"
      val targetHeight = (options["targetHeight"] as? Number)?.toInt() ?: 0
      val aspectRatio = (options["aspectRatio"] as? String) ?: "original"
      val fps = (options["fps"] as? Number)?.toInt() ?: 0
      val videoBitrateKbps = (options["videoBitrateKbps"] as? Number)?.toInt() ?: 0
      val audioBitrate = (options["audioBitrate"] as? String) ?: ""
      try {
        FfmpegEngine.convertVideo(
          context = context,
          inputUri = inputUri,
          outputFile = outFile,
          targetFormat = targetFormat,
          preset = preset,
          targetHeight = targetHeight,
          aspectRatio = aspectRatio,
          fps = fps,
          videoBitrateKbps = videoBitrateKbps,
          audioBitrate = audioBitrate,
          onProgress = { pct, msg -> sendEvent("onMediaProgress", bundleOf("progress" to pct, "message" to msg)) }
        )
        return@AsyncFunction bundleOf(
          "uri" to Uri.fromFile(outFile).toString(),
          "sizeBytes" to outFile.length().toDouble()
        )
      } catch (e: InterruptedException) {
        if (outFile.exists()) outFile.delete()
        throw CodedException("ERR_CANCELLED", "Video conversion cancelled.", e)
      } catch (e: Exception) {
        if (outFile.exists()) outFile.delete()
        throw CodedException("ERR_FFMPEG_VIDEO", e.message ?: "Video conversion failed.", e)
      }
    }

    AsyncFunction("ffmpegGifToMp4") { inputUri: String, outputPath: String, preset: String ->
      cancelRequested = false
      val outFile = ensureParent(outputPath)
      try {
        FfmpegEngine.convertGifToMp4(
          context = context,
          inputUri = inputUri,
          outputFile = outFile,
          preset = preset,
          onProgress = { pct, msg -> sendEvent("onMediaProgress", bundleOf("progress" to pct, "message" to msg)) }
        )
        return@AsyncFunction bundleOf(
          "uri" to Uri.fromFile(outFile).toString(),
          "sizeBytes" to outFile.length().toDouble()
        )
      } catch (e: InterruptedException) {
        if (outFile.exists()) outFile.delete()
        throw CodedException("ERR_CANCELLED", "GIF → MP4 cancelled.", e)
      } catch (e: Exception) {
        if (outFile.exists()) outFile.delete()
        throw CodedException("ERR_GIF_MP4", e.message ?: "GIF → MP4 failed.", e)
      }
    }

    AsyncFunction("ffmpegVideoToGif") { inputUri: String, outputPath: String, options: Map<String, Any?> ->
      cancelRequested = false
      val outFile = ensureParent(outputPath)
      val fps = (options["fps"] as? Number)?.toInt() ?: 10
      val maxWidth = (options["maxWidth"] as? Number)?.toInt() ?: 400
      val maxDurationSec = (options["maxDurationSec"] as? Number)?.toInt() ?: 60
      val trimStartSec = (options["trimStartSec"] as? Number)?.toDouble() ?: 0.0
      val trimEndSec = (options["trimEndSec"] as? Number)?.toDouble() ?: 0.0
      val loopCount = (options["loopCount"] as? Number)?.toInt() ?: 0
      try {
        FfmpegEngine.convertVideoToGif(
          context = context,
          inputUri = inputUri,
          outputFile = outFile,
          fps = fps,
          maxWidth = maxWidth,
          maxDurationSec = maxDurationSec,
          trimStartSec = trimStartSec,
          trimEndSec = trimEndSec,
          loopCount = loopCount,
          onProgress = { pct, msg -> sendEvent("onMediaProgress", bundleOf("progress" to pct, "message" to msg)) }
        )
        return@AsyncFunction bundleOf(
          "uri" to Uri.fromFile(outFile).toString(),
          "sizeBytes" to outFile.length().toDouble()
        )
      } catch (e: InterruptedException) {
        if (outFile.exists()) outFile.delete()
        throw CodedException("ERR_CANCELLED", "GIF conversion cancelled.", e)
      } catch (e: Exception) {
        if (outFile.exists()) outFile.delete()
        throw CodedException("ERR_FFMPEG_GIF", e.message ?: "GIF conversion failed.", e)
      }
    }

    AsyncFunction("ffmpegAudio") { inputUri: String, outputPath: String, options: Map<String, Any?> ->
      cancelRequested = false
      val outFile = ensureParent(outputPath)
      val targetFormat = (options["targetFormat"] as? String) ?: "mp3"
      val bitrate = (options["bitrate"] as? String) ?: ""
      val sampleRate = (options["sampleRate"] as? Number)?.toInt() ?: 0
      val channels = (options["channels"] as? Number)?.toInt() ?: 0
      val preset = (options["preset"] as? String) ?: "balanced"
      try {
        FfmpegEngine.convertAudio(
          context = context,
          inputUri = inputUri,
          outputFile = outFile,
          targetFormat = targetFormat,
          bitrate = bitrate,
          sampleRate = sampleRate,
          channels = channels,
          preset = preset,
          onProgress = { pct, msg -> sendEvent("onMediaProgress", bundleOf("progress" to pct, "message" to msg)) }
        )
        return@AsyncFunction bundleOf(
          "uri" to Uri.fromFile(outFile).toString(),
          "sizeBytes" to outFile.length().toDouble()
        )
      } catch (e: InterruptedException) {
        if (outFile.exists()) outFile.delete()
        throw CodedException("ERR_CANCELLED", "Audio conversion cancelled.", e)
      } catch (e: Exception) {
        if (outFile.exists()) outFile.delete()
        throw CodedException("ERR_FFMPEG_AUDIO", e.message ?: "Audio conversion failed.", e)
      }
    }

    AsyncFunction("ffmpegImage") { inputUri: String, outputPath: String, options: Map<String, Any?> ->
      cancelRequested = false
      val outFile = ensureParent(outputPath)
      val targetFormat = (options["targetFormat"] as? String) ?: "tiff"
      val quality = (options["quality"] as? Number)?.toInt() ?: 82
      val maxWidth = (options["maxWidth"] as? Number)?.toInt() ?: 0
      val maxHeight = (options["maxHeight"] as? Number)?.toInt() ?: 0
      try {
        FfmpegEngine.convertImage(
          context = context,
          inputUri = inputUri,
          outputFile = outFile,
          targetFormat = targetFormat,
          quality = quality,
          maxWidth = maxWidth,
          maxHeight = maxHeight,
          onProgress = { pct, msg -> sendEvent("onMediaProgress", bundleOf("progress" to pct, "message" to msg)) }
        )
        return@AsyncFunction bundleOf(
          "uri" to Uri.fromFile(outFile).toString(),
          "sizeBytes" to outFile.length().toDouble()
        )
      } catch (e: InterruptedException) {
        if (outFile.exists()) outFile.delete()
        throw CodedException("ERR_CANCELLED", "Image conversion cancelled.", e)
      } catch (e: Exception) {
        if (outFile.exists()) outFile.delete()
        throw CodedException("ERR_FFMPEG_IMAGE", e.message ?: "Image conversion failed.", e)
      }
    }

    AsyncFunction("cancelActive") {
      cancelRequested = true
      FfmpegEngine.cancelActive()
      mainHandler.post {
        stopProgressPolling()
        try {
          activeTransformer?.cancel()
        } catch (_: Exception) {
        }
        activeTransformer = null
      }
      return@AsyncFunction true
    }
  }
}
