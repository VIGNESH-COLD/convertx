package com.convertx.ai

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import androidx.core.os.bundleOf
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.BufferedInputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.nio.FloatBuffer
import kotlin.math.min

/**
 * Optional on-device AI background removal using ONNX Runtime + downloadable U2-Netp (4.57 MB).
 * Model weights are NEVER bundled in the base APK; users download/delete them on demand.
 */
class ConvertXAiModule : Module() {
  private val modelFilename = "u2netp.onnx"
  private val minValidModelBytes = 4_000_000L
  private val inputSize = 320
  private val modelUrls = listOf(
    "https://huggingface.co/edgetools/u2netp/resolve/main/u2netp.onnx",
    "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx"
  )

  private val context: Context
    get() = appContext.reactContext ?: throw CodedException("ERR_CONTEXT", "React context is unavailable", null)

  private val modelsDir: File
    get() = File(context.filesDir, "convertx_models").apply { mkdirs() }

  private val modelFile: File
    get() = File(modelsDir, modelFilename)

  private var ortEnv: OrtEnvironment? = null
  private var ortSession: OrtSession? = null

  private fun parseUri(raw: String): Uri {
    return if (raw.startsWith("content://") || raw.startsWith("file://")) {
      Uri.parse(raw)
    } else {
      Uri.fromFile(File(raw))
    }
  }

  private fun ensureParent(path: String): File {
    val clean = if (path.startsWith("file://")) Uri.parse(path).path ?: path.removePrefix("file://") else path
    val file = File(clean)
    file.parentFile?.mkdirs()
    if (file.exists()) file.delete()
    return file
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

  private fun getSession(): Pair<OrtEnvironment, OrtSession> {
    if (!modelFile.exists() || modelFile.length() < minValidModelBytes) {
      throw CodedException("ERR_NO_MODEL", "AI model not downloaded yet. Tap Download Model (~4.6 MB) first.", null)
    }
    val env = ortEnv ?: OrtEnvironment.getEnvironment().also { ortEnv = it }
    val session = ortSession ?: run {
      val opts = OrtSession.SessionOptions()
      opts.setIntraOpNumThreads(min(4, Runtime.getRuntime().availableProcessors().coerceAtLeast(1)))
      env.createSession(modelFile.absolutePath, opts).also { ortSession = it }
    }
    return env to session
  }

  private fun downloadFromUrl(rawUrl: String, dest: File) {
    var currentUrl = rawUrl
    var redirects = 0
    while (redirects < 6) {
      val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
        instanceFollowRedirects = true
        connectTimeout = 15_000
        readTimeout = 30_000
        setRequestProperty("User-Agent", "ConvertX-Android/1.0")
      }
      val code = conn.responseCode
      if (code in 301..308) {
        val next = conn.getHeaderField("Location") ?: throw IllegalStateException("Redirect missing Location")
        conn.disconnect()
        currentUrl = next
        redirects++
        continue
      }
      if (code !in 200..299) {
        conn.disconnect()
        throw IllegalStateException("Download returned HTTP $code")
      }
      val total = conn.contentLengthLong.coerceAtLeast(1L)
      var downloaded = 0L
      var lastPct = -1
      val tmp = File(dest.parentFile, "${dest.name}.part")
      try {
        BufferedInputStream(conn.inputStream, 32768).use { input ->
          FileOutputStream(tmp).use { output ->
            val buf = ByteArray(16384)
            while (true) {
              val read = input.read(buf)
              if (read <= 0) break
              output.write(buf, 0, read)
              downloaded += read
              val pct = ((downloaded * 100.0) / total).toInt().coerceIn(0, 99)
              if (pct >= lastPct + 3) {
                lastPct = pct
                sendEvent(
                  "onAiProgress",
                  bundleOf(
                    "progress" to pct.toDouble(),
                    "message" to "Downloading U2-Netp model ($pct%)..."
                  )
                )
              }
            }
          }
        }
        if (tmp.length() < minValidModelBytes) {
          throw IllegalStateException("Downloaded model file is incomplete (${tmp.length()} bytes)")
        }
        if (dest.exists()) dest.delete()
        if (!tmp.renameTo(dest)) {
          tmp.copyTo(dest, overwrite = true)
          tmp.delete()
        }
      } finally {
        conn.disconnect()
        if (tmp.exists() && tmp.absolutePath != dest.absolutePath) tmp.delete()
      }
      return
    }
    throw IllegalStateException("Too many redirects while downloading AI model")
  }

  override fun definition() = ModuleDefinition {
    Name("ConvertXAi")

    Events("onAiProgress")

    AsyncFunction("getModelStatus") {
      val downloaded = modelFile.exists() && modelFile.length() >= minValidModelBytes
      return@AsyncFunction bundleOf(
        "downloaded" to downloaded,
        "sizeBytes" to (if (downloaded) modelFile.length().toDouble() else 0.0),
        "modelName" to "U2-Netp (Apache-2.0)",
        "downloadSizeLabel" to "4.6 MB"
      )
    }

    AsyncFunction("downloadModel") {
      var lastError: Exception? = null
      for (url in modelUrls) {
        try {
          sendEvent("onAiProgress", bundleOf("progress" to 2.0, "message" to "Connecting to model mirror..."))
          downloadFromUrl(url, modelFile)
          sendEvent("onAiProgress", bundleOf("progress" to 100.0, "message" to "AI model ready offline!"))
          return@AsyncFunction bundleOf(
            "downloaded" to true,
            "sizeBytes" to modelFile.length().toDouble()
          )
        } catch (e: Exception) {
          lastError = e
        }
      }
      throw CodedException(
        "ERR_DOWNLOAD",
        "Could not download AI model: ${lastError?.message ?: "network error"}",
        lastError
      )
    }

    AsyncFunction("deleteModel") {
      try {
        ortSession?.close()
      } catch (_: Exception) {
      }
      ortSession = null
      if (modelFile.exists()) modelFile.delete()
      return@AsyncFunction true
    }

    AsyncFunction("removeBackground") { inputUri: String, outputPath: String ->
      val outFile = ensureParent(outputPath)
      val (env, session) = getSession()
      sendEvent("onAiProgress", bundleOf("progress" to 10.0, "message" to "Loading image..."))

      val orig = decodeBitmap(parseUri(inputUri))
      val origW = orig.width
      val origH = orig.height

      // Cap working output dimensions to avoid OOM on very large photos
      val maxOutEdge = 2048f
      val outScale = if (maxOf(origW, origH) > maxOutEdge) maxOutEdge / maxOf(origW, origH) else 1f
      val workOrig = if (outScale < 1f) {
        Bitmap.createScaledBitmap(
          orig,
          (origW * outScale).toInt().coerceAtLeast(1),
          (origH * outScale).toInt().coerceAtLeast(1),
          true
        )
      } else {
        orig
      }

      val resized = Bitmap.createScaledBitmap(workOrig, inputSize, inputSize, true)
      val planeSize = inputSize * inputSize
      val pixels = IntArray(planeSize)
      resized.getPixels(pixels, 0, inputSize, 0, 0, inputSize, inputSize)
      resized.recycle()

      // ImageNet normalization (NCHW: [1, 3, 320, 320])
      val mean = floatArrayOf(0.485f, 0.456f, 0.406f)
      val std = floatArrayOf(0.229f, 0.224f, 0.225f)
      val floatBuf = FloatBuffer.allocate(3 * planeSize)
      for (c in 0 until 3) {
        for (i in 0 until planeSize) {
          val p = pixels[i]
          val v = when (c) {
            0 -> Color.red(p)
            1 -> Color.green(p)
            else -> Color.blue(p)
          } / 255f
          floatBuf.put((v - mean[c]) / std[c])
        }
      }
      floatBuf.rewind()

      sendEvent("onAiProgress", bundleOf("progress" to 35.0, "message" to "Running on-device U2-Netp..."))
      val inputName = session.inputNames.first()
      val inputTensor = OnnxTensor.createTensor(env, floatBuf, longArrayOf(1, 3, inputSize.toLong(), inputSize.toLong()))

      val maskSmall = Bitmap.createBitmap(inputSize, inputSize, Bitmap.Config.ARGB_8888)
      try {
        inputTensor.use { tensor ->
          session.run(mapOf(inputName to tensor)).use { results ->
            val outTensor = results[0] as OnnxTensor
            val outBuf = outTensor.floatBuffer
            val maskValues = FloatArray(planeSize)
            outBuf.get(maskValues, 0, min(planeSize, outBuf.remaining()))

            var minV = Float.POSITIVE_INFINITY
            var maxV = Float.NEGATIVE_INFINITY
            for (v in maskValues) {
              if (v < minV) minV = v
              if (v > maxV) maxV = v
            }
            val range = (maxV - minV).takeIf { it > 1e-6f } ?: 1f
            val maskPixels = IntArray(planeSize)
            for (i in 0 until planeSize) {
              val alpha = (((maskValues[i] - minV) / range) * 255f).toInt().coerceIn(0, 255)
              maskPixels[i] = Color.argb(alpha, 255, 255, 255)
            }
            maskSmall.setPixels(maskPixels, 0, inputSize, 0, 0, inputSize, inputSize)
          }
        }

        sendEvent("onAiProgress", bundleOf("progress" to 78.0, "message" to "Applying smooth cutout mask..."))
        val w = workOrig.width
        val h = workOrig.height
        val maskScaled = Bitmap.createScaledBitmap(maskSmall, w, h, true)
        val outBitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)

        val srcRow = IntArray(w)
        val maskRow = IntArray(w)
        val outRow = IntArray(w)
        for (y in 0 until h) {
          workOrig.getPixels(srcRow, 0, w, 0, y, w, 1)
          maskScaled.getPixels(maskRow, 0, w, 0, y, w, 1)
          for (x in 0 until w) {
            val p = srcRow[x]
            val a = Color.alpha(maskRow[x])
            outRow[x] = Color.argb(a, Color.red(p), Color.green(p), Color.blue(p))
          }
          outBitmap.setPixels(outRow, 0, w, 0, y, w, 1)
        }
        maskScaled.recycle()

        FileOutputStream(outFile).use { fos ->
          outBitmap.compress(Bitmap.CompressFormat.PNG, 100, fos)
        }
        outBitmap.recycle()

        sendEvent("onAiProgress", bundleOf("progress" to 100.0, "message" to "Background removed!"))
        return@AsyncFunction bundleOf(
          "uri" to Uri.fromFile(outFile).toString(),
          "sizeBytes" to outFile.length().toDouble()
        )
      } finally {
        maskSmall.recycle()
        if (workOrig !== orig) workOrig.recycle()
        orig.recycle()
      }
    }
  }
}
