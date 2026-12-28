package com.convertx.archive

import android.content.Context
import android.net.Uri
import androidx.core.os.bundleOf
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import com.github.junrar.Archive
import com.github.junrar.exception.RarException
import org.apache.commons.compress.archivers.sevenz.SevenZArchiveEntry
import org.apache.commons.compress.archivers.sevenz.SevenZFile
import org.apache.commons.compress.archivers.sevenz.SevenZOutputFile
import org.apache.commons.compress.archivers.tar.TarArchiveEntry
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream
import org.apache.commons.compress.archivers.tar.TarArchiveOutputStream
import org.apache.commons.compress.compressors.gzip.GzipCompressorInputStream
import org.apache.commons.compress.compressors.gzip.GzipCompressorOutputStream
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.OutputStream
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

class ConvertXArchiveModule : Module() {
  private val maxEntries = 1000
  private val maxTotalUncompressedBytes = 150L * 1024L * 1024L // 150 MB mobile safety cap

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

  private fun copyUriToTemp(rawUri: String, suffix: String): File {
    val tmp = File(context.cacheDir, "cx_arc_${System.nanoTime()}.$suffix")
    val uri = parseUri(rawUri)
    context.contentResolver.openInputStream(uri)?.use { input ->
      FileOutputStream(tmp).use { output -> input.copyTo(output) }
    } ?: throw CodedException("ERR_READ", "Unable to read input file URI", null)
    return tmp
  }

  private fun sanitizeEntryName(name: String): String {
    return name.replace(Regex("[\\x00-\\x1f<>:\"/\\\\|?*]+"), "_").trim().ifBlank { "file" }
  }

  private fun safeTarget(destDir: File, entryName: String): File {
    val normalized = entryName.replace('\\', '/')
    if (normalized.startsWith("/") || Regex("^[A-Za-z]:").containsMatchIn(normalized)) {
      throw CodedException("ERR_SECURITY", "Blocked unsafe absolute path in archive: $entryName", null)
    }
    if (normalized.split('/').any { it == ".." }) {
      throw CodedException("ERR_SECURITY", "Blocked path traversal entry in archive: $entryName", null)
    }
    val target = File(destDir, normalized).canonicalFile
    val root = destDir.canonicalPath
    if (!target.path.startsWith(root + File.separator) && target.path != root) {
      throw CodedException("ERR_SECURITY", "Archive entry escapes extraction directory", null)
    }
    return target
  }

  private fun copyBounded(input: java.io.InputStream, output: java.io.OutputStream, totalSoFar: Long): Long {
    val buf = ByteArray(16384)
    var total = totalSoFar
    while (true) {
      val read = input.read(buf)
      if (read <= 0) break
      total += read
      if (total > maxTotalUncompressedBytes) {
        throw CodedException("ERR_BOMB", "Archive aborted: exceeded 150 MB uncompressed safety limit", null)
      }
      output.write(buf, 0, read)
    }
    return total
  }

  private fun extractToDir(inputFile: File, format: String, destDir: File): List<String> {
    destDir.mkdirs()
    val lines = mutableListOf<String>()
    var entryCount = 0
    var totalBytes = 0L

    when (format.lowercase()) {
      "zip" -> {
        ZipInputStream(BufferedInputStream(FileInputStream(inputFile))).use { zis ->
          while (true) {
            val entry = zis.nextEntry ?: break
            entryCount++
            if (entryCount > maxEntries) throw CodedException("ERR_LIMIT", "Archive exceeds $maxEntries entries", null)
            val target = safeTarget(destDir, entry.name)
            if (entry.isDirectory) {
              target.mkdirs()
              lines.add("[DIR]  ${entry.name}")
            } else {
              target.parentFile?.mkdirs()
              val before = totalBytes
              FileOutputStream(target).use { fos -> totalBytes = copyBounded(zis, fos, totalBytes) }
              lines.add("[FILE] ${entry.name} (${totalBytes - before} bytes)")
            }
            zis.closeEntry()
          }
        }
      }
      "tar", "tar.gz", "tgz" -> {
        val baseStream = BufferedInputStream(FileInputStream(inputFile))
        val wrapped = if (format.lowercase() == "tar") baseStream else GzipCompressorInputStream(baseStream)
        TarArchiveInputStream(wrapped).use { tis ->
          while (true) {
            val entry = tis.nextEntry ?: break
            entryCount++
            if (entryCount > maxEntries) throw CodedException("ERR_LIMIT", "Archive exceeds $maxEntries entries", null)
            if (entry.isSymbolicLink || entry.isLink || entry.isBlockDevice || entry.isCharacterDevice) {
              throw CodedException("ERR_SECURITY", "Blocked unsafe symlink/device entry in TAR archive", null)
            }
            val target = safeTarget(destDir, entry.name)
            if (entry.isDirectory) {
              target.mkdirs()
              lines.add("[DIR]  ${entry.name}")
            } else {
              target.parentFile?.mkdirs()
              val before = totalBytes
              FileOutputStream(target).use { fos -> totalBytes = copyBounded(tis, fos, totalBytes) }
              lines.add("[FILE] ${entry.name} (${totalBytes - before} bytes)")
            }
          }
        }
      }
      "7z" -> {
        SevenZFile.builder().setFile(inputFile).get().use { sz ->
          while (true) {
            val entry = sz.nextEntry ?: break
            entryCount++
            if (entryCount > maxEntries) throw CodedException("ERR_LIMIT", "Archive exceeds $maxEntries entries", null)
            val target = safeTarget(destDir, entry.name)
            if (entry.isDirectory) {
              target.mkdirs()
              lines.add("[DIR]  ${entry.name}")
            } else {
              target.parentFile?.mkdirs()
              val before = totalBytes
              val buf = ByteArray(16384)
              FileOutputStream(target).use { fos ->
                while (true) {
                  val read = sz.read(buf)
                  if (read <= 0) break
                  totalBytes += read
                  if (totalBytes > maxTotalUncompressedBytes) {
                    throw CodedException("ERR_BOMB", "Archive aborted: exceeded 150 MB uncompressed safety limit", null)
                  }
                  fos.write(buf, 0, read)
                }
              }
              lines.add("[FILE] ${entry.name} (${totalBytes - before} bytes)")
            }
          }
        }
      }
      "rar" -> {
        val executor = Executors.newSingleThreadExecutor()
        val future = executor.submit<List<String>> {
          val rarLines = mutableListOf<String>()
          var rarEntries = 0
          var rarTotalBytes = 0L
          try {
            Archive(inputFile).use { archive ->
              if (archive.isEncrypted) {
                throw CodedException("ERR_ENCRYPTED", "Password-protected RAR archives are not supported offline.", null)
              }
              while (true) {
                val header = archive.nextFileHeader() ?: break
                rarEntries++
                if (rarEntries > maxEntries) {
                  throw CodedException("ERR_LIMIT", "Archive exceeds $maxEntries entries", null)
                }
                val normalizedName = header.fileName.replace('\\', '/')
                if (header.isEncrypted) {
                  throw CodedException("ERR_ENCRYPTED", "Encrypted RAR entry blocked: $normalizedName", null)
                }
                val target = safeTarget(destDir, normalizedName)
                if (header.isDirectory) {
                  target.mkdirs()
                  rarLines.add("[DIR]  $normalizedName")
                } else {
                  target.parentFile?.mkdirs()
                  val before = rarTotalBytes
                  FileOutputStream(target).use { fos ->
                    val bounded = object : OutputStream() {
                      override fun write(b: Int) {
                        rarTotalBytes++
                        if (rarTotalBytes > maxTotalUncompressedBytes) {
                          throw CodedException("ERR_BOMB", "Archive aborted: exceeded 150 MB uncompressed safety limit", null)
                        }
                        fos.write(b)
                      }

                      override fun write(b: ByteArray, off: Int, len: Int) {
                        rarTotalBytes += len
                        if (rarTotalBytes > maxTotalUncompressedBytes) {
                          throw CodedException("ERR_BOMB", "Archive aborted: exceeded 150 MB uncompressed safety limit", null)
                        }
                        fos.write(b, off, len)
                      }
                    }
                    archive.extractFile(header, bounded)
                  }
                  rarLines.add("[FILE] $normalizedName (${rarTotalBytes - before} bytes)")
                }
              }
            }
          } catch (e: CodedException) {
            throw e
          } catch (e: RarException) {
            throw CodedException(
              "ERR_RAR",
              "Could not unpack RAR offline (only unencrypted RAR4 archives are supported locally). ${e.message ?: ""}".trim(),
              e
            )
          }
          rarLines
        }
        try {
          lines.addAll(future.get(60, TimeUnit.SECONDS))
        } catch (e: TimeoutException) {
          future.cancel(true)
          throw CodedException("ERR_TIMEOUT", "RAR extraction timed out after 60 seconds.", e)
        } catch (e: java.util.concurrent.ExecutionException) {
          val cause = e.cause
          if (cause is CodedException) throw cause
          throw CodedException("ERR_RAR", cause?.message ?: "Failed to extract RAR archive.", cause)
        } finally {
          executor.shutdownNow()
        }
      }
      else -> throw CodedException("ERR_FORMAT", "Unsupported source archive format: $format", null)
    }
    return lines
  }

  private fun packDir(sourceDir: File, outputFile: File, targetFormat: String) {
    val files = sourceDir.walkTopDown().filter { it.isFile }.toList()
    if (files.isEmpty()) throw CodedException("ERR_EMPTY", "Archive contains no files to pack", null)

    val rootLen = sourceDir.canonicalPath.length + 1
    when (targetFormat.lowercase()) {
      "zip" -> {
        ZipOutputStream(BufferedOutputStream(FileOutputStream(outputFile))).use { zos ->
          for ((i, file) in files.withIndex()) {
            val rel = file.canonicalPath.substring(rootLen).replace('\\', '/')
            zos.putNextEntry(ZipEntry(rel))
            FileInputStream(file).use { it.copyTo(zos) }
            zos.closeEntry()
            sendEvent("onArchiveProgress", bundleOf("progress" to (55 + (i + 1) * 40.0 / files.size), "message" to "Packing $rel"))
          }
        }
      }
      "tar" -> {
        TarArchiveOutputStream(BufferedOutputStream(FileOutputStream(outputFile))).use { tos ->
          tos.setLongFileMode(TarArchiveOutputStream.LONGFILE_POSIX)
          for ((i, file) in files.withIndex()) {
            val rel = file.canonicalPath.substring(rootLen).replace('\\', '/')
            val entry = TarArchiveEntry(file, rel)
            tos.putArchiveEntry(entry)
            FileInputStream(file).use { it.copyTo(tos) }
            tos.closeArchiveEntry()
            sendEvent("onArchiveProgress", bundleOf("progress" to (55 + (i + 1) * 40.0 / files.size), "message" to "Packing $rel"))
          }
          tos.finish()
        }
      }
      "tar.gz", "tgz" -> {
        GzipCompressorOutputStream(BufferedOutputStream(FileOutputStream(outputFile))).use { gzos ->
          TarArchiveOutputStream(gzos).use { tos ->
            tos.setLongFileMode(TarArchiveOutputStream.LONGFILE_POSIX)
            for ((i, file) in files.withIndex()) {
              val rel = file.canonicalPath.substring(rootLen).replace('\\', '/')
              val entry = TarArchiveEntry(file, rel)
              tos.putArchiveEntry(entry)
              FileInputStream(file).use { it.copyTo(tos) }
              tos.closeArchiveEntry()
              sendEvent("onArchiveProgress", bundleOf("progress" to (55 + (i + 1) * 40.0 / files.size), "message" to "Compressing $rel"))
            }
            tos.finish()
          }
        }
      }
      "7z" -> {
        SevenZOutputFile(outputFile).use { szOut ->
          val buf = ByteArray(16384)
          for ((i, file) in files.withIndex()) {
            val rel = file.canonicalPath.substring(rootLen).replace('\\', '/')
            val entry: SevenZArchiveEntry = szOut.createArchiveEntry(file, rel)
            szOut.putArchiveEntry(entry)
            FileInputStream(file).use { fis ->
              while (true) {
                val read = fis.read(buf)
                if (read <= 0) break
                szOut.write(buf, 0, read)
              }
            }
            szOut.closeArchiveEntry()
            sendEvent("onArchiveProgress", bundleOf("progress" to (55 + (i + 1) * 40.0 / files.size), "message" to "Compressing $rel"))
          }
          szOut.finish()
        }
      }
      else -> throw CodedException("ERR_FORMAT", "Unsupported target archive format: $targetFormat", null)
    }
  }

  override fun definition() = ModuleDefinition {
    Name("ConvertXArchive")

    Events("onArchiveProgress")

    AsyncFunction("convertArchive") { inputUri: String, outputPath: String, sourceFormat: String, targetFormat: String ->
      val outFile = ensureParent(outputPath)
      val tmpIn = copyUriToTemp(inputUri, sourceFormat.replace(".", "_"))
      val stageDir = File(context.cacheDir, "cx_arc_stage_${System.nanoTime()}")
      try {
        sendEvent("onArchiveProgress", bundleOf("progress" to 15.0, "message" to "Extracting ${sourceFormat.uppercase()}..."))
        extractToDir(tmpIn, sourceFormat, stageDir)
        sendEvent("onArchiveProgress", bundleOf("progress" to 50.0, "message" to "Creating ${targetFormat.uppercase()}..."))
        packDir(stageDir, outFile, targetFormat)
        sendEvent("onArchiveProgress", bundleOf("progress" to 100.0, "message" to "Archive ready"))
        return@AsyncFunction bundleOf(
          "uri" to Uri.fromFile(outFile).toString(),
          "sizeBytes" to outFile.length().toDouble()
        )
      } finally {
        tmpIn.delete()
        stageDir.deleteRecursively()
      }
    }

    AsyncFunction("createArchive") { inputUris: List<String>, inputNames: List<String>, outputPath: String, targetFormat: String ->
      if (inputUris.isEmpty()) throw CodedException("ERR_ARGS", "Select at least one file", null)
      val outFile = ensureParent(outputPath)
      val stageDir = File(context.cacheDir, "cx_arc_pack_${System.nanoTime()}")
      stageDir.mkdirs()
      val used = mutableSetOf<String>()
      try {
        for (i in inputUris.indices) {
          val rawName = inputNames.getOrNull(i) ?: "file_$i"
          var safe = sanitizeEntryName(rawName)
          var idx = 1
          while (used.contains(safe)) {
            val dot = safe.lastIndexOf('.')
            safe = if (dot > 0) "${safe.substring(0, dot)}_$idx${safe.substring(dot)}" else "${safe}_$idx"
            idx++
          }
          used.add(safe)
          val dest = File(stageDir, safe)
          context.contentResolver.openInputStream(parseUri(inputUris[i]))?.use { input ->
            FileOutputStream(dest).use { output -> input.copyTo(output) }
          } ?: throw CodedException("ERR_READ", "Could not read $rawName", null)
        }
        packDir(stageDir, outFile, targetFormat)
        return@AsyncFunction bundleOf(
          "uri" to Uri.fromFile(outFile).toString(),
          "sizeBytes" to outFile.length().toDouble()
        )
      } finally {
        stageDir.deleteRecursively()
      }
    }

    AsyncFunction("extractArchive") { inputUri: String, reportPath: String, sourceFormat: String, displayName: String ->
      val reportFile = ensureParent(reportPath)
      val tmpIn = copyUriToTemp(inputUri, sourceFormat.replace(".", "_"))
      val extractDir = File(context.filesDir, "convertx_extracted_${System.currentTimeMillis()}")
      var succeeded = false
      try {
        sendEvent("onArchiveProgress", bundleOf("progress" to 20.0, "message" to "Safely unpacking ${sourceFormat.uppercase()}..."))
        val lines = extractToDir(tmpIn, sourceFormat, extractDir)
        val report = buildString {
          appendLine("Archive: $displayName")
          appendLine("Format: ${sourceFormat.uppercase()}")
          appendLine("Entries: ${lines.size}")
          appendLine("Extracted to: ${extractDir.absolutePath}")
          appendLine("----------------------------------------")
          lines.forEach { appendLine(it) }
        }
        reportFile.writeText(report, Charsets.UTF_8)
        succeeded = true
        sendEvent("onArchiveProgress", bundleOf("progress" to 100.0, "message" to "Extracted ${lines.size} items"))
        return@AsyncFunction bundleOf(
          "uri" to Uri.fromFile(reportFile).toString(),
          "sizeBytes" to reportFile.length().toDouble(),
          "extractedDir" to extractDir.absolutePath,
          "entryCount" to lines.size
        )
      } finally {
        tmpIn.delete()
        if (!succeeded && extractDir.exists()) {
          extractDir.deleteRecursively()
        }
      }
    }
  }
}
