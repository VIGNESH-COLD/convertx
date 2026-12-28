package com.convertx.pdf

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Paint
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import com.googlecode.tesseract.android.TessBaseAPI
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.concurrent.atomic.AtomicBoolean

/**
 * 100% offline Tesseract 5 OCR engine powered by tesseract4android.
 * Loads language traineddata exclusively from bundled Android assets (tessdata folder)
 * or local app storage (filesDir/tessdata/). Zero network access.
 */
object OcrEngine {
  private const val EXPECTED_ENG_SHA256 = "7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2"
  private const val MIN_VALID_TRAINEDDATA_BYTES = 100_000L

  private val cancelFlag = AtomicBoolean(false)

  fun cancel() {
    cancelFlag.set(true)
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

  private fun tessRootDir(context: Context): File =
    File(context.filesDir, "convertx_ocr").apply { mkdirs() }

  private fun tessDataDir(context: Context): File =
    File(tessRootDir(context), "tessdata").apply { mkdirs() }

  private fun isTrainedDataValid(file: File, language: String): Boolean {
    if (!file.exists() || file.length() < MIN_VALID_TRAINEDDATA_BYTES) return false
    if (language.equals("eng", ignoreCase = true)) {
      return try {
        sha256Hex(file).equals(EXPECTED_ENG_SHA256, ignoreCase = true)
      } catch (_: Exception) {
        false
      }
    }
    return true
  }

  /**
   * Lists all OCR languages available locally (bundled assets + filesDir/tessdata).
   */
  fun listAvailableLanguages(context: Context): List<String> {
    val langs = linkedSetOf<String>()
    try {
      context.assets.list("tessdata")?.forEach { name ->
        if (name.endsWith(".traineddata")) {
          langs.add(name.removeSuffix(".traineddata"))
        }
      }
    } catch (_: Exception) {
    }
    tessDataDir(context).listFiles()?.forEach { file ->
      if (file.isFile && file.name.endsWith(".traineddata") && file.length() >= MIN_VALID_TRAINEDDATA_BYTES) {
        langs.add(file.name.removeSuffix(".traineddata"))
      }
    }
    return langs.sorted()
  }

  /**
   * Ensures the requested traineddata file is extracted locally and passes integrity checks.
   */
  fun ensureLanguageData(context: Context, language: String): String {
    val safeLang = language.trim().lowercase().ifBlank { "eng" }
      .replace(Regex("[^a-z0-9_+]"), "")
    val targetDir = tessDataDir(context)
    val targetFile = File(targetDir, "$safeLang.traineddata")
    if (isTrainedDataValid(targetFile, safeLang)) {
      return safeLang
    }
    if (targetFile.exists()) targetFile.delete()

    val tmp = File(targetDir, "$safeLang.traineddata.tmp")
    try {
      context.assets.open("tessdata/$safeLang.traineddata").use { input ->
        FileOutputStream(tmp).use { output -> input.copyTo(output) }
      }
      if (!isTrainedDataValid(tmp, safeLang)) {
        tmp.delete()
        throw IllegalStateException("Bundled OCR model ($safeLang.traineddata) failed integrity check.")
      }
      if (!tmp.renameTo(targetFile)) {
        tmp.copyTo(targetFile, overwrite = true)
        tmp.delete()
      }
      return safeLang
    } catch (e: IllegalStateException) {
      tmp.delete()
      throw e
    } catch (_: Exception) {
      tmp.delete()
      throw IllegalStateException(
        "Offline OCR language model '$safeLang.traineddata' is not bundled in this build."
      )
    }
  }

  /**
   * Converts bitmap to high-contrast grayscale suitable for Tesseract OCR.
   */
  fun preprocessForOcr(source: Bitmap): Bitmap {
    val safeSource = if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O &&
      source.config == Bitmap.Config.HARDWARE
    ) {
      source.copy(Bitmap.Config.ARGB_8888, false)
    } else {
      source
    }
    try {
      val w = safeSource.width
      val h = safeSource.height
      val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(out)
      canvas.drawColor(Color.WHITE)

      val cm = ColorMatrix().apply {
        setSaturation(0f)
        // Slight contrast boost to sharpen faded scans while preserving anti-aliasing
        val contrast = 1.25f
        val translate = (-0.5f * contrast + 0.5f) * 255f
        postConcat(
          ColorMatrix(
            floatArrayOf(
              contrast, 0f, 0f, 0f, translate,
              0f, contrast, 0f, 0f, translate,
              0f, 0f, contrast, 0f, translate,
              0f, 0f, 0f, 1f, 0f
            )
          )
        )
      }
      val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
        colorFilter = ColorMatrixColorFilter(cm)
      }
      canvas.drawBitmap(safeSource, 0f, 0f, paint)
      return out
    } finally {
      if (safeSource !== source) safeSource.recycle()
    }
  }

  /**
   * Performs offline OCR on a single Bitmap and returns recognized UTF-8 text.
   */
  fun recognizeBitmap(context: Context, bitmap: Bitmap, language: String = "eng"): String {
    cancelFlag.set(false)
    val lang = ensureLanguageData(context, language)
    val tess = TessBaseAPI()
    var preprocessed: Bitmap? = null
    return try {
      if (!tess.init(tessRootDir(context).absolutePath, lang)) {
        throw IllegalStateException("Failed to initialize Tesseract OCR engine for language '$lang'.")
      }
      tess.pageSegMode = TessBaseAPI.PageSegMode.PSM_AUTO
      preprocessed = preprocessForOcr(bitmap)
      tess.setImage(preprocessed)
      val text = tess.utF8Text ?: ""
      text.trim()
    } finally {
      preprocessed?.recycle()
      try {
        tess.recycle()
      } catch (_: Exception) {
      }
    }
  }

  /**
   * Performs multi-page offline OCR on a scanned PDF using Android PdfRenderer + Tesseract 5.
   * Preserves page order and reports progress per page.
   */
  fun recognizePdf(
    context: Context,
    pfd: ParcelFileDescriptor,
    language: String = "eng",
    dpi: Int = 200,
    onProgress: (Double, String) -> Unit
  ): String {
    cancelFlag.set(false)
    val lang = ensureLanguageData(context, language)
    val tess = TessBaseAPI()
    try {
      if (!tess.init(tessRootDir(context).absolutePath, lang)) {
        throw IllegalStateException("Failed to initialize Tesseract OCR engine for language '$lang'.")
      }
      tess.pageSegMode = TessBaseAPI.PageSegMode.PSM_AUTO

      val pageTexts = mutableListOf<String>()
      PdfRenderer(pfd).use { renderer ->
        val total = renderer.pageCount
        if (total == 0) throw IllegalStateException("PDF has no pages to run OCR on.")
        val scale = dpi.coerceIn(120, 300) / 72f

        for (i in 0 until total) {
          if (cancelFlag.get()) {
            throw InterruptedException("OCR cancelled by user.")
          }
          onProgress(
            ((i.toDouble() / total) * 90.0).coerceIn(5.0, 90.0),
            "Running offline OCR on page ${i + 1}/$total ($lang)..."
          )

          renderer.openPage(i).use { page ->
            val w = (page.width * scale).toInt().coerceIn(200, 3000)
            val h = (page.height * scale).toInt().coerceIn(200, 3600)
            val rendered = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            var preprocessed: Bitmap? = null
            try {
              Canvas(rendered).drawColor(Color.WHITE)
              page.render(rendered, null, null, PdfRenderer.Page.RENDER_MODE_FOR_PRINT)
              preprocessed = preprocessForOcr(rendered)
              tess.setImage(preprocessed)
              val text = (tess.utF8Text ?: "").trim()
              if (text.isNotEmpty()) {
                pageTexts.add(text)
              }
            } finally {
              preprocessed?.recycle()
              rendered.recycle()
              tess.clear()
            }
          }
        }
      }
      onProgress(100.0, "Offline OCR complete.")
      return pageTexts.joinToString("\n\n--- Page Break ---\n\n")
    } finally {
      try {
        tess.recycle()
      } catch (_: Exception) {
      }
    }
  }
}
