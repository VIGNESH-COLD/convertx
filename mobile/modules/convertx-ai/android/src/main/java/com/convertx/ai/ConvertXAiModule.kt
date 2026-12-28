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
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.nio.FloatBuffer
import java.security.MessageDigest
import kotlin.math.min

/**
 * 100% offline on-device AI background removal using ONNX Runtime + bundled U2-Netp (u2netp.onnx).
 * ZERO network calls: verifies SHA-256 checksum and loads from Android assets (models/u2netp.onnx).
 */
class ConvertXAiModule : Module() {
  private val modelFilename = "u2netp.onnx"
  private val expectedModelSha256 = "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8"
  private val minValidModelBytes = 4_000_000L
  private val inputSize = 320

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

  private fun sha256Hex(file: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    FileInputStream(file).use { fis ->
      val buf = ByteArray(16384)
      while (true) {
        val read = fis.read(buf)
        if (read <= 0) break
        digest.update(buf, 0, read)
      }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
  }

  private fun decodeBitmap(uri: Uri): Bitmap {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      val source = ImageDecoder.createSource(context.contentResolver, uri)
      ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        decoder.isMutableRequired = true
        val maxSide = maxOf(info.size.width, info.size.height)
        if (maxSide > 4096) {
          val scale = 4096f / maxSide.toFloat()
          decoder.setTargetSize(
            (info.size.width * scale).toInt().coerceAtLeast(1),
            (info.size.height * scale).toInt().coerceAtLeast(1)
          )
        }
      }
    } else {
      context.contentResolver.openInputStream(uri)?.use { stream ->
        BitmapFactory.decodeStream(stream)
      } ?: throw CodedException("ERR_DECODE", "Could not open image URI", null)
    }
  }

  private fun isModelValid(file: File): Boolean {
    if (!file.exists() || file.length() < minValidModelBytes) return false
    return try {
      sha256Hex(file).equals(expectedModelSha256, ignoreCase = true)
    } catch (_: Exception) {
      false
    }
  }

  private fun ensureBundledModel(): Boolean {
    if (isModelValid(modelFile)) return true
    if (modelFile.exists()) modelFile.delete()
    val tmp = File(modelsDir, "$modelFilename.tmp")
    return try {
      context.assets.open("models/$modelFilename").use { input ->
        FileOutputStream(tmp).use { output -> input.copyTo(output) }
      }
      if (!isModelValid(tmp)) {
        tmp.delete()
        throw CodedException(
          "ERR_MODEL_CHECKSUM",
          "Bundled AI model (u2netp.onnx) failed SHA-256 integrity verification.",
          null
        )
      }
      if (!tmp.renameTo(modelFile)) {
        tmp.copyTo(modelFile, overwrite = true)
        tmp.delete()
      }
      true
    } catch (e: CodedException) {
      tmp.delete()
      throw e
    } catch (_: Exception) {
      tmp.delete()
      false
    }
  }

  private fun getSession(): Pair<OrtEnvironment, OrtSession> {
    if (!ensureBundledModel()) {
      throw CodedException(
        "ERR_NO_MODEL",
        "Offline AI model (u2netp.onnx) is missing or corrupted in this build.",
        null
      )
    }
    val env = ortEnv ?: OrtEnvironment.getEnvironment().also { ortEnv = it }
    val session = ortSession ?: run {
      val opts = OrtSession.SessionOptions()
      opts.setIntraOpNumThreads(min(4, Runtime.getRuntime().availableProcessors().coerceAtLeast(1)))
      env.createSession(modelFile.absolutePath, opts).also { ortSession = it }
    }
    return env to session
  }

  override fun definition() = ModuleDefinition {
    Name("ConvertXAi")

    Events("onAiProgress")

    AsyncFunction("getModelStatus") {
      val available = ensureBundledModel()
      return@AsyncFunction bundleOf(
        "downloaded" to available,
        "sizeBytes" to (if (available) modelFile.length().toDouble() else 0.0),
        "modelName" to "U2-Netp (Apache-2.0, Offline)",
        "downloadSizeLabel" to "Bundled / Local"
      )
    }

    AsyncFunction("downloadModel") {
      val available = ensureBundledModel()
      if (!available) {
        throw CodedException(
          "ERR_OFFLINE_ONLY",
          "ConvertX runs 100% offline with zero network access. Bundle models/u2netp.onnx in Android assets to enable AI background removal.",
          null
        )
      }
      sendEvent("onAiProgress", bundleOf("progress" to 100.0, "message" to "Local AI model ready offline!"))
      return@AsyncFunction bundleOf(
        "downloaded" to true,
        "sizeBytes" to modelFile.length().toDouble()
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
      var workOrig: Bitmap = orig
      var resized: Bitmap? = null
      var maskSmall: Bitmap? = null
      var maskScaled: Bitmap? = null
      var outBitmap: Bitmap? = null
      try {
        val origW = orig.width
        val origH = orig.height

        // Cap working output dimensions to avoid OOM on very large photos
        val maxOutEdge = 2048f
        val outScale = if (maxOf(origW, origH) > maxOutEdge) maxOutEdge / maxOf(origW, origH) else 1f
        workOrig = if (outScale < 1f) {
          Bitmap.createScaledBitmap(
            orig,
            (origW * outScale).toInt().coerceAtLeast(1),
            (origH * outScale).toInt().coerceAtLeast(1),
            true
          )
        } else {
          orig
        }

        resized = Bitmap.createScaledBitmap(workOrig, inputSize, inputSize, true)
        val planeSize = inputSize * inputSize
        val pixels = IntArray(planeSize)
        resized.getPixels(pixels, 0, inputSize, 0, 0, inputSize, inputSize)
        resized.recycle()
        resized = null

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

        maskSmall = Bitmap.createBitmap(inputSize, inputSize, Bitmap.Config.ARGB_8888)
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
        maskScaled = Bitmap.createScaledBitmap(maskSmall, w, h, true)
        val output = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        outBitmap = output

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
          output.setPixels(outRow, 0, w, 0, y, w, 1)
        }
        maskScaled.recycle()
        maskScaled = null

        FileOutputStream(outFile).use { fos ->
          output.compress(Bitmap.CompressFormat.PNG, 100, fos)
        }
        output.recycle()
        outBitmap = null

        sendEvent("onAiProgress", bundleOf("progress" to 100.0, "message" to "Background removed!"))
        return@AsyncFunction bundleOf(
          "uri" to Uri.fromFile(outFile).toString(),
          "sizeBytes" to outFile.length().toDouble()
        )
      } finally {
        resized?.recycle()
        maskScaled?.recycle()
        outBitmap?.recycle()
        maskSmall?.recycle()
        if (workOrig !== orig) workOrig.recycle()
        orig.recycle()
      }
    }
  }
}
