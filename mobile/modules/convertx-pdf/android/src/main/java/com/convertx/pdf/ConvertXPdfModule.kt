package com.convertx.pdf

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.pdf.PdfDocument
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import androidx.core.os.bundleOf
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.io.MemoryUsageSetting
import com.tom_roush.pdfbox.multipdf.PDFMergerUtility
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.encryption.AccessPermission
import com.tom_roush.pdfbox.pdmodel.encryption.StandardProtectionPolicy
import com.tom_roush.pdfbox.text.PDFTextStripper
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

class ConvertXPdfModule : Module() {
  private var pdfBoxInitialized = false

  private val context: Context
    get() = appContext.reactContext ?: throw CodedException("ERR_CONTEXT", "React context is unavailable", null)

  private fun ensurePdfBox() {
    if (!pdfBoxInitialized) {
      PDFBoxResourceLoader.init(context)
      pdfBoxInitialized = true
    }
  }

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

  private fun openReadPfd(rawUri: String): ParcelFileDescriptor {
    val uri = parseUri(rawUri)
    return if (uri.scheme == "content") {
      context.contentResolver.openFileDescriptor(uri, "r")
    } else {
      ParcelFileDescriptor.open(File(stripFileScheme(rawUri)), ParcelFileDescriptor.MODE_READ_ONLY)
    } ?: throw CodedException("ERR_OPEN_PDF", "Unable to open PDF file", null)
  }

  private fun copyUriToTempFile(rawUri: String, namePrefix: String): File {
    val tmp = File(context.cacheDir, "${namePrefix}_${System.nanoTime()}.pdf")
    val uri = parseUri(rawUri)
    context.contentResolver.openInputStream(uri)?.use { input ->
      FileOutputStream(tmp).use { output -> input.copyTo(output) }
    } ?: throw CodedException("ERR_COPY", "Unable to read input PDF URI", null)
    return tmp
  }

  private fun renderPageToBitmap(page: PdfRenderer.Page, dpi: Int): Bitmap {
    val scale = (dpi.coerceIn(72, 300) / 72f)
    val w = (page.width * scale).toInt().coerceIn(100, 3200)
    val h = (page.height * scale).toInt().coerceIn(100, 3200)
    val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.drawColor(Color.WHITE)
    page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
    return bitmap
  }

  private fun parsePageRange(spec: String, pageCount: Int): List<Int> {
    val result = mutableListOf<Int>()
    for (part in spec.split(",")) {
      val trimmed = part.trim()
      if (trimmed.isEmpty()) continue
      if (trimmed.contains("-")) {
        val bounds = trimmed.split("-", limit = 2)
        val start = bounds[0].trim().toIntOrNull()?.coerceAtLeast(1) ?: continue
        val end = bounds[1].trim().toIntOrNull()?.coerceAtMost(pageCount) ?: continue
        if (start <= end) {
          for (i in start..end) result.add(i - 1)
        }
      } else {
        val pageNum = trimmed.toIntOrNull() ?: continue
        if (pageNum in 1..pageCount) result.add(pageNum - 1)
      }
    }
    return result
  }

  override fun definition() = ModuleDefinition {
    Name("ConvertXPdf")

    Events("onPdfProgress")

    AsyncFunction("getPageCount") { inputUri: String ->
      openReadPfd(inputUri).use { pfd ->
        PdfRenderer(pfd).use { renderer ->
          return@AsyncFunction renderer.pageCount
        }
      }
    }

    AsyncFunction("pdfToText") { inputUri: String, outputPath: String ->
      ensurePdfBox()
      val outFile = ensureParent(outputPath)
      val tmpIn = copyUriToTempFile(inputUri, "txt_src")
      try {
        var text = ""
        PDDocument.load(tmpIn).use { doc ->
          val stripper = PDFTextStripper()
          text = (stripper.getText(doc) ?: "").trim()
        }
        // Automatically fall back to offline Tesseract 5 OCR for scanned/image-only PDFs
        if (text.replace(Regex("\\s+"), "").length < 8) {
          sendEvent("onPdfProgress", bundleOf("progress" to 15.0, "message" to "No selectable text found — running offline OCR..."))
          ParcelFileDescriptor.open(tmpIn, ParcelFileDescriptor.MODE_READ_ONLY).use { pfd ->
            val ocrText = OcrEngine.recognizePdf(
              context = context,
              pfd = pfd,
              language = "eng",
              dpi = 200,
              onProgress = { pct, msg -> sendEvent("onPdfProgress", bundleOf("progress" to pct, "message" to msg)) }
            )
            if (ocrText.isNotBlank()) {
              text = ocrText
            }
          }
        }
        outFile.writeText(text, Charsets.UTF_8)
        return@AsyncFunction bundleOf(
          "uri" to Uri.fromFile(outFile).toString(),
          "sizeBytes" to outFile.length().toDouble()
        )
      } catch (e: InterruptedException) {
        if (outFile.exists()) outFile.delete()
        throw CodedException("ERR_CANCELLED", "OCR cancelled.", e)
      } finally {
        tmpIn.delete()
      }
    }

    AsyncFunction("ocrPdf") { inputUri: String, outputPath: String, language: String ->
      val outFile = ensureParent(outputPath)
      val tmpIn = copyUriToTempFile(inputUri, "ocr_src")
      try {
        ParcelFileDescriptor.open(tmpIn, ParcelFileDescriptor.MODE_READ_ONLY).use { pfd ->
          val text = OcrEngine.recognizePdf(
            context = context,
            pfd = pfd,
            language = language.ifBlank { "eng" },
            dpi = 200,
            onProgress = { pct, msg -> sendEvent("onPdfProgress", bundleOf("progress" to pct, "message" to msg)) }
          )
          outFile.writeText(text, Charsets.UTF_8)
        }
        return@AsyncFunction bundleOf(
          "uri" to Uri.fromFile(outFile).toString(),
          "sizeBytes" to outFile.length().toDouble()
        )
      } catch (e: InterruptedException) {
        if (outFile.exists()) outFile.delete()
        throw CodedException("ERR_CANCELLED", "OCR cancelled.", e)
      } finally {
        tmpIn.delete()
      }
    }

    AsyncFunction("ocrImage") { inputUri: String, outputPath: String, language: String ->
      val outFile = ensureParent(outputPath)
      val uri = parseUri(inputUri)
      val bmp = if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
        val source = android.graphics.ImageDecoder.createSource(context.contentResolver, uri)
        android.graphics.ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
          decoder.allocator = android.graphics.ImageDecoder.ALLOCATOR_SOFTWARE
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
          android.graphics.BitmapFactory.decodeStream(stream)
        } ?: throw CodedException("ERR_DECODE", "Could not decode image for OCR.", null)
      }
      try {
        sendEvent("onPdfProgress", bundleOf("progress" to 25.0, "message" to "Running offline OCR..."))
        val text = OcrEngine.recognizeBitmap(context, bmp, language.ifBlank { "eng" })
        outFile.writeText(text, Charsets.UTF_8)
        sendEvent("onPdfProgress", bundleOf("progress" to 100.0, "message" to "OCR complete."))
        return@AsyncFunction bundleOf(
          "uri" to Uri.fromFile(outFile).toString(),
          "sizeBytes" to outFile.length().toDouble()
        )
      } catch (e: InterruptedException) {
        if (outFile.exists()) outFile.delete()
        throw CodedException("ERR_CANCELLED", "OCR cancelled.", e)
      } finally {
        bmp.recycle()
      }
    }

    AsyncFunction("getAvailableOcrLanguages") {
      return@AsyncFunction OcrEngine.listAvailableLanguages(context)
    }

    AsyncFunction("cancelOcr") {
      OcrEngine.cancel()
      return@AsyncFunction true
    }

    AsyncFunction("pdfToImage") { inputUri: String, outputPath: String, format: String, pageIndex: Int, dpi: Int ->
      val outFile = ensureParent(outputPath)
      openReadPfd(inputUri).use { pfd ->
        PdfRenderer(pfd).use { renderer ->
          if (renderer.pageCount == 0) throw CodedException("ERR_EMPTY", "PDF has no pages", null)
          val idx = pageIndex.coerceIn(0, renderer.pageCount - 1)
          renderer.openPage(idx).use { page ->
            val bitmap = renderPageToBitmap(page, dpi)
            try {
              FileOutputStream(outFile).use { fos ->
                if (format.lowercase() in listOf("jpg", "jpeg")) {
                  bitmap.compress(Bitmap.CompressFormat.JPEG, 88, fos)
                } else {
                  bitmap.compress(Bitmap.CompressFormat.PNG, 100, fos)
                }
              }
            } finally {
              bitmap.recycle()
            }
          }
        }
      }
      return@AsyncFunction bundleOf(
        "uri" to Uri.fromFile(outFile).toString(),
        "sizeBytes" to outFile.length().toDouble()
      )
    }

    AsyncFunction("pdfToImagesZip") { inputUri: String, outputPath: String, format: String, dpi: Int ->
      val outFile = ensureParent(outputPath)
      val isJpg = format.lowercase() in listOf("jpg", "jpeg")
      val ext = if (isJpg) "jpg" else "png"
      openReadPfd(inputUri).use { pfd ->
        PdfRenderer(pfd).use { renderer ->
          val total = renderer.pageCount
          if (total == 0) throw CodedException("ERR_EMPTY", "PDF has no pages", null)
          ZipOutputStream(FileOutputStream(outFile)).use { zos ->
            for (i in 0 until total) {
              renderer.openPage(i).use { page ->
                val bitmap = renderPageToBitmap(page, dpi)
                val baos = ByteArrayOutputStream()
                try {
                  if (isJpg) {
                    bitmap.compress(Bitmap.CompressFormat.JPEG, 86, baos)
                  } else {
                    bitmap.compress(Bitmap.CompressFormat.PNG, 100, baos)
                  }
                } finally {
                  bitmap.recycle()
                }
                val entry = ZipEntry("page_${i + 1}.$ext")
                zos.putNextEntry(entry)
                zos.write(baos.toByteArray())
                zos.closeEntry()
              }
              val pct = 10 + ((i + 1).toDouble() / total * 85.0)
              sendEvent("onPdfProgress", bundleOf("progress" to pct, "message" to "Rendered page ${i + 1}/$total"))
            }
          }
        }
      }
      return@AsyncFunction bundleOf(
        "uri" to Uri.fromFile(outFile).toString(),
        "sizeBytes" to outFile.length().toDouble()
      )
    }

    AsyncFunction("mergePdfs") { inputUris: List<String>, outputPath: String ->
      if (inputUris.size < 2) throw CodedException("ERR_ARGS", "Select at least 2 PDF files to merge", null)
      ensurePdfBox()
      val outFile = ensureParent(outputPath)
      val temps = mutableListOf<File>()
      try {
        val merger = PDFMergerUtility()
        merger.destinationFileName = outFile.absolutePath
        for ((idx, uri) in inputUris.withIndex()) {
          val tmp = copyUriToTempFile(uri, "merge_$idx")
          temps.add(tmp)
          merger.addSource(tmp)
          val pct = 15 + ((idx + 1).toDouble() / inputUris.size * 70.0)
          sendEvent("onPdfProgress", bundleOf("progress" to pct, "message" to "Loaded PDF ${idx + 1}/${inputUris.size}"))
        }
        merger.mergeDocuments(MemoryUsageSetting.setupTempFileOnly())
        return@AsyncFunction bundleOf(
          "uri" to Uri.fromFile(outFile).toString(),
          "sizeBytes" to outFile.length().toDouble()
        )
      } finally {
        temps.forEach { it.delete() }
      }
    }

    AsyncFunction("splitPdf") { inputUri: String, outputPath: String, pageRange: String ->
      ensurePdfBox()
      val outFile = ensureParent(outputPath)
      val tmpIn = copyUriToTempFile(inputUri, "split_src")
      try {
        PDDocument.load(tmpIn).use { srcDoc ->
          val total = srcDoc.numberOfPages
          if (total == 0) throw CodedException("ERR_EMPTY", "PDF has no pages", null)

          if (pageRange.isNotBlank()) {
            val indices = parsePageRange(pageRange, total)
            if (indices.isEmpty()) {
              throw CodedException("ERR_RANGE", "Page range '$pageRange' matched no pages (total: $total)", null)
            }
            PDDocument().use { outDoc ->
              for (idx in indices) {
                outDoc.addPage(srcDoc.getPage(idx))
              }
              outDoc.save(outFile)
            }
            return@AsyncFunction bundleOf(
              "uri" to Uri.fromFile(outFile).toString(),
              "sizeBytes" to outFile.length().toDouble(),
              "format" to "pdf"
            )
          } else {
            ZipOutputStream(FileOutputStream(outFile)).use { zos ->
              for (i in 0 until total) {
                val baos = ByteArrayOutputStream()
                PDDocument().use { single ->
                  single.addPage(srcDoc.getPage(i))
                  single.save(baos)
                }
                zos.putNextEntry(ZipEntry("page_${i + 1}.pdf"))
                zos.write(baos.toByteArray())
                zos.closeEntry()
                val pct = 15 + ((i + 1).toDouble() / total * 75.0)
                sendEvent("onPdfProgress", bundleOf("progress" to pct, "message" to "Split page ${i + 1}/$total"))
              }
            }
            return@AsyncFunction bundleOf(
              "uri" to Uri.fromFile(outFile).toString(),
              "sizeBytes" to outFile.length().toDouble(),
              "format" to "zip"
            )
          }
        }
      } finally {
        tmpIn.delete()
      }
    }

    AsyncFunction("compressPdf") { inputUri: String, outputPath: String, level: String ->
      val outFile = ensureParent(outputPath)
      val (dpi, jpegQuality) = when (level.lowercase()) {
        "high" -> Pair(96, 52)
        "low" -> Pair(160, 82)
        else -> Pair(125, 68)
      }
      val pdfDoc = PdfDocument()
      try {
        openReadPfd(inputUri).use { pfd ->
          PdfRenderer(pfd).use { renderer ->
            val total = renderer.pageCount
            if (total == 0) throw CodedException("ERR_EMPTY", "PDF has no pages", null)
            for (i in 0 until total) {
              renderer.openPage(i).use { page ->
                val bmp = renderPageToBitmap(page, dpi)
                val baos = ByteArrayOutputStream()
                try {
                  bmp.compress(Bitmap.CompressFormat.JPEG, jpegQuality, baos)
                } finally {
                  bmp.recycle()
                }
                val jpegBytes = baos.toByteArray()
                val compressedBmp = android.graphics.BitmapFactory.decodeByteArray(jpegBytes, 0, jpegBytes.size)
                  ?: throw CodedException("ERR_COMPRESS", "Failed to re-decode compressed page ${i + 1}.", null)
                try {
                  val pageInfo = PdfDocument.PageInfo.Builder(page.width, page.height, i + 1).create()
                  val outPage = pdfDoc.startPage(pageInfo)
                  val dst = android.graphics.Rect(0, 0, page.width, page.height)
                  outPage.canvas.drawBitmap(compressedBmp, null, dst, null)
                  pdfDoc.finishPage(outPage)
                } finally {
                  compressedBmp.recycle()
                }
              }
              val pct = 10 + ((i + 1).toDouble() / total * 85.0)
              sendEvent("onPdfProgress", bundleOf("progress" to pct, "message" to "Compressed page ${i + 1}/$total"))
            }
          }
        }
        FileOutputStream(outFile).use { fos -> pdfDoc.writeTo(fos) }
      } finally {
        pdfDoc.close()
      }
      return@AsyncFunction bundleOf(
        "uri" to Uri.fromFile(outFile).toString(),
        "sizeBytes" to outFile.length().toDouble()
      )
    }

    AsyncFunction("protectPdf") { inputUri: String, outputPath: String, password: String ->
      if (password.isBlank()) throw CodedException("ERR_PASSWORD", "Please enter a password", null)
      ensurePdfBox()
      val outFile = ensureParent(outputPath)
      val tmpIn = copyUriToTempFile(inputUri, "protect_src")
      try {
        PDDocument.load(tmpIn).use { doc ->
          if (doc.isEncrypted) throw CodedException("ERR_ENCRYPTED", "PDF is already password-protected", null)
          val ap = AccessPermission()
          val policy = StandardProtectionPolicy(password, password, ap).apply {
            encryptionKeyLength = 256
            permissions = ap
          }
          doc.protect(policy)
          doc.save(outFile)
        }
        return@AsyncFunction bundleOf(
          "uri" to Uri.fromFile(outFile).toString(),
          "sizeBytes" to outFile.length().toDouble()
        )
      } finally {
        tmpIn.delete()
      }
    }

    AsyncFunction("unlockPdf") { inputUri: String, outputPath: String, password: String ->
      if (password.isBlank()) throw CodedException("ERR_PASSWORD", "Please enter the current PDF password", null)
      ensurePdfBox()
      val outFile = ensureParent(outputPath)
      val tmpIn = copyUriToTempFile(inputUri, "unlock_src")
      try {
        PDDocument.load(tmpIn, password).use { doc ->
          doc.isAllSecurityToBeRemoved = true
          doc.save(outFile)
        }
        return@AsyncFunction bundleOf(
          "uri" to Uri.fromFile(outFile).toString(),
          "sizeBytes" to outFile.length().toDouble()
        )
      } catch (e: Exception) {
        throw CodedException("ERR_DECRYPT", "Incorrect password or unable to decrypt PDF: ${e.message}", e)
      } finally {
        tmpIn.delete()
      }
    }
  }
}
