package com.convertx.media

import android.content.Context
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import net.sourceforge.javaflacencoder.FLACEncoder
import net.sourceforge.javaflacencoder.FLACFileOutputStream
import net.sourceforge.javaflacencoder.StreamConfiguration

/**
 * Decodes any Android MediaCodec-supported audio or video audio track (MP3, AAC, M4A,
 * WAV, FLAC, OGG, MP4, MOV, MKV, WebM) to 16-bit PCM little-endian, then writes
 * standard RIFF WAVE (.wav) or lossless FLAC (.flac) without requiring javax.sound.
 */
object AudioPcmConverter {
  data class DecodedPcm(
    val pcmFile: File,
    val sampleRate: Int,
    val channels: Int,
    val totalBytes: Long
  )

  fun decodeToPcmFile(
    context: Context,
    inputUri: Uri,
    tempPcmFile: File,
    isCancelled: () -> Boolean,
    onProgress: (pct: Double, msg: String) -> Unit
  ): DecodedPcm {
    val extractor = MediaExtractor()
    var codec: MediaCodec? = null
    try {
      extractor.setDataSource(context, inputUri, null)
      var trackIndex = -1
      var trackFormat: MediaFormat? = null
      for (i in 0 until extractor.trackCount) {
        val fmt = extractor.getTrackFormat(i)
        val mime = fmt.getString(MediaFormat.KEY_MIME) ?: ""
        if (mime.startsWith("audio/")) {
          trackIndex = i
          trackFormat = fmt
          break
        }
      }
      if (trackIndex < 0 || trackFormat == null) {
        throw IllegalStateException("No supported audio track found in file.")
      }

      extractor.selectTrack(trackIndex)
      val mime = trackFormat.getString(MediaFormat.KEY_MIME)!!
      val durationUs = if (trackFormat.containsKey(MediaFormat.KEY_DURATION)) {
        trackFormat.getLong(MediaFormat.KEY_DURATION).coerceAtLeast(1L)
      } else {
        1L
      }
      var sampleRate = if (trackFormat.containsKey(MediaFormat.KEY_SAMPLE_RATE)) {
        trackFormat.getInteger(MediaFormat.KEY_SAMPLE_RATE)
      } else {
        44100
      }
      var channels = if (trackFormat.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) {
        trackFormat.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
      } else {
        2
      }

      var pcmEncoding = AudioFormat.ENCODING_PCM_16BIT
      if (trackFormat.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
        pcmEncoding = trackFormat.getInteger(MediaFormat.KEY_PCM_ENCODING)
      }

      codec = MediaCodec.createDecoderByType(mime)
      codec.configure(trackFormat, null, null, 0)
      codec.start()

      val bufferInfo = MediaCodec.BufferInfo()
      var sawInputEos = false
      var sawOutputEos = false
      var totalBytes = 0L
      var lastEmitPct = -1

      BufferedOutputStream(FileOutputStream(tempPcmFile), 65536).use { out ->
        while (!sawOutputEos) {
          if (isCancelled()) throw InterruptedException("Conversion cancelled.")

          if (!sawInputEos) {
            val inIdx = codec.dequeueInputBuffer(10_000L)
            if (inIdx >= 0) {
              val inBuf = codec.getInputBuffer(inIdx)!!
              val sampleSize = extractor.readSampleData(inBuf, 0)
              if (sampleSize < 0) {
                codec.queueInputBuffer(inIdx, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                sawInputEos = true
              } else {
                codec.queueInputBuffer(inIdx, 0, sampleSize, extractor.sampleTime, 0)
                extractor.advance()
              }
            }
          }

          val outIdx = codec.dequeueOutputBuffer(bufferInfo, 10_000L)
          when {
            outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
              val outFmt = codec.outputFormat
              if (outFmt.containsKey(MediaFormat.KEY_SAMPLE_RATE)) {
                sampleRate = outFmt.getInteger(MediaFormat.KEY_SAMPLE_RATE)
              }
              if (outFmt.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) {
                channels = outFmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
              }
              if (outFmt.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
                pcmEncoding = outFmt.getInteger(MediaFormat.KEY_PCM_ENCODING)
              }
            }
            outIdx >= 0 -> {
              val outBuf = codec.getOutputBuffer(outIdx)
              if (outBuf != null && bufferInfo.size > 0) {
                outBuf.position(bufferInfo.offset)
                outBuf.limit(bufferInfo.offset + bufferInfo.size)
                val chunk = ByteArray(bufferInfo.size)
                outBuf.get(chunk)
                if (pcmEncoding == AudioFormat.ENCODING_PCM_FLOAT) {
                  val floatCount = chunk.size / 4
                  val fb = ByteBuffer.wrap(chunk, 0, floatCount * 4).order(ByteOrder.LITTLE_ENDIAN)
                  val pcm16 = ByteArray(floatCount * 2)
                  val sb = ByteBuffer.wrap(pcm16).order(ByteOrder.LITTLE_ENDIAN)
                  for (i in 0 until floatCount) {
                    val sample = (fb.float.coerceIn(-1f, 1f) * 32767f).toInt().toShort()
                    sb.putShort(sample)
                  }
                  out.write(pcm16)
                  totalBytes += pcm16.size
                } else {
                  out.write(chunk)
                  totalBytes += chunk.size
                }
              }
              codec.releaseOutputBuffer(outIdx, false)
              if ((bufferInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                sawOutputEos = true
              }
              val pct = ((bufferInfo.presentationTimeUs.toDouble() / durationUs.toDouble()) * 70.0)
                .coerceIn(0.0, 70.0)
              if (pct.toInt() >= lastEmitPct + 5) {
                lastEmitPct = pct.toInt()
                onProgress(pct, "Decoding audio (${pct.toInt()}%)...")
              }
            }
          }
        }
        out.flush()
      }

      if (totalBytes <= 0L) {
        throw IllegalStateException("Decoded audio stream was empty.")
      }
      return DecodedPcm(tempPcmFile, sampleRate, channels.coerceIn(1, 2), totalBytes)
    } finally {
      try {
        codec?.stop()
      } catch (_: Exception) {
      }
      try {
        codec?.release()
      } catch (_: Exception) {
      }
      try {
        extractor.release()
      } catch (_: Exception) {
      }
    }
  }

  private fun writeWavHeader(out: BufferedOutputStream, dataSize: Long, sampleRate: Int, channels: Int) {
    val bitsPerSample = 16
    val byteRate = sampleRate.toLong() * channels * (bitsPerSample / 8)
    val blockAlign = channels * (bitsPerSample / 8)
    val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
    header.put("RIFF".toByteArray(Charsets.US_ASCII))
    header.putInt((36L + dataSize).coerceAtMost(Int.MAX_VALUE.toLong()).toInt())
    header.put("WAVE".toByteArray(Charsets.US_ASCII))
    header.put("fmt ".toByteArray(Charsets.US_ASCII))
    header.putInt(16) // PCM chunk size
    header.putShort(1) // AudioFormat = PCM
    header.putShort(channels.toShort())
    header.putInt(sampleRate)
    header.putInt(byteRate.toInt())
    header.putShort(blockAlign.toShort())
    header.putShort(bitsPerSample.toShort())
    header.put("data".toByteArray(Charsets.US_ASCII))
    header.putInt(dataSize.coerceAtMost(Int.MAX_VALUE.toLong()).toInt())
    out.write(header.array())
  }

  fun pcmToWav(pcm: DecodedPcm, outputFile: File) {
    BufferedOutputStream(FileOutputStream(outputFile), 65536).use { out ->
      writeWavHeader(out, pcm.totalBytes, pcm.sampleRate, pcm.channels)
      FileInputStream(pcm.pcmFile).use { input ->
        val buf = ByteArray(32768)
        while (true) {
          val read = input.read(buf)
          if (read <= 0) break
          out.write(buf, 0, read)
        }
      }
      out.flush()
    }
  }

  fun pcmToFlac(
    pcm: DecodedPcm,
    outputFile: File,
    isCancelled: () -> Boolean,
    onProgress: (pct: Double, msg: String) -> Unit
  ) {
    val channels = pcm.channels.coerceIn(1, 2)
    val streamConfig = StreamConfiguration()
    streamConfig.channelCount = channels
    streamConfig.sampleRate = pcm.sampleRate
    streamConfig.bitsPerSample = 16

    val flacOut = FLACFileOutputStream(outputFile)
    val encoder = FLACEncoder()
    encoder.setStreamConfiguration(streamConfig)
    encoder.setOutputStream(flacOut)
    encoder.openFLACStream()

    val frameBytes = 2 * channels
    val maxFramesPerChunk = 4096
    val byteBuf = ByteArray(maxFramesPerChunk * frameBytes)
    var processedBytes = 0L
    var lastEmitPct = 70

    try {
      FileInputStream(pcm.pcmFile).use { input ->
        while (true) {
          if (isCancelled()) throw InterruptedException("Conversion cancelled.")
          val read = input.read(byteBuf)
          if (read <= 0) break
          val usableFrames = read / frameBytes
          if (usableFrames <= 0) continue

          val samples = IntArray(usableFrames * channels)
          val bb = ByteBuffer.wrap(byteBuf, 0, usableFrames * frameBytes).order(ByteOrder.LITTLE_ENDIAN)
          for (i in samples.indices) {
            samples[i] = bb.short.toInt()
          }
          encoder.addSamples(samples, usableFrames)
          encoder.encodeSamples(usableFrames, false)

          processedBytes += read
          val pct = 70.0 + (processedBytes.toDouble() / pcm.totalBytes.coerceAtLeast(1L)) * 28.0
          if (pct.toInt() >= lastEmitPct + 5) {
            lastEmitPct = pct.toInt()
            onProgress(pct.coerceAtMost(98.0), "Encoding FLAC (${pct.toInt()}%)...")
          }
        }
      }
      val remaining = try {
        encoder.samplesAvailableToEncode()
      } catch (_: Exception) {
        0
      }
      encoder.encodeSamples(remaining.coerceAtLeast(0), true)
    } finally {
      try {
        flacOut.close()
      } catch (_: Exception) {
      }
    }
  }
}
