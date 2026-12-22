package com.convertx.media

import android.graphics.Bitmap
import android.graphics.Color
import java.io.OutputStream
import kotlin.math.roundToInt

/**
 * Self-contained GIF89a encoder with a 256-color palette (6x7x6 color cube + 4 extra grays)
 * and standard variable-width LZW compression. Optimized for fast, low-RAM mobile encoding.
 */
class AnimatedGifEncoder(
  private val width: Int,
  private val height: Int,
  private val out: OutputStream,
  private val loopCount: Int = 0 // 0 = loop forever
) {
  private val colorDepth = 8
  private val palette = ByteArray(256 * 3)
  private var headerWritten = false

  // Standard 6-7-6 RGB quantization LUT + 4 neutral grays (252 + 4 = 256 colors)
  private val rLevels = intArrayOf(0, 51, 102, 153, 204, 255)
  private val gLevels = intArrayOf(0, 42, 85, 128, 170, 213, 255)
  private val bLevels = intArrayOf(0, 51, 102, 153, 204, 255)

  init {
    var idx = 0
    for (r in rLevels) {
      for (g in gLevels) {
        for (b in bLevels) {
          palette[idx++] = r.toByte()
          palette[idx++] = g.toByte()
          palette[idx++] = b.toByte()
        }
      }
    }
    val extraGrays = intArrayOf(28, 76, 138, 228)
    for (gray in extraGrays) {
      palette[idx++] = gray.toByte()
      palette[idx++] = gray.toByte()
      palette[idx++] = gray.toByte()
    }
  }

  private fun writeShort(v: Int) {
    out.write(v and 0xFF)
    out.write((v ushr 8) and 0xFF)
  }

  private fun writeHeaderIfNeeded() {
    if (headerWritten) return
    headerWritten = true

    // GIF89a header
    out.write("GIF89a".toByteArray(Charsets.US_ASCII))
    // Logical Screen Descriptor
    writeShort(width)
    writeShort(height)
    out.write(0x80 or 0x70 or 0x07) // Global Color Table flag, 8-bit color res, 256 colors
    out.write(0) // Background color index
    out.write(0) // Pixel aspect ratio
    // Global Color Table (256 * 3 bytes)
    out.write(palette)

    // NETSCAPE2.0 looping extension
    out.write(0x21)
    out.write(0xFF)
    out.write(11)
    out.write("NETSCAPE2.0".toByteArray(Charsets.US_ASCII))
    out.write(3)
    out.write(1)
    writeShort(loopCount)
    out.write(0)
  }

  private fun quantizePixels(bitmap: Bitmap): ByteArray {
    val scaled = if (bitmap.width != width || bitmap.height != height) {
      Bitmap.createScaledBitmap(bitmap, width, height, true)
    } else {
      bitmap
    }
    val pixels = IntArray(width * height)
    scaled.getPixels(pixels, 0, width, 0, 0, width, height)
    if (scaled !== bitmap) scaled.recycle()

    val indices = ByteArray(width * height)
    for (i in pixels.indices) {
      val c = pixels[i]
      val r = Color.red(c)
      val g = Color.green(c)
      val b = Color.blue(c)
      val ri = ((r * 5) / 255f).roundToInt().coerceIn(0, 5)
      val gi = ((g * 6) / 255f).roundToInt().coerceIn(0, 6)
      val bi = ((b * 5) / 255f).roundToInt().coerceIn(0, 5)
      indices[i] = (ri * 42 + gi * 6 + bi).toByte()
    }
    return indices
  }

  fun addFrame(bitmap: Bitmap, delayMs: Int) {
    writeHeaderIfNeeded()
    val delayCs = (delayMs / 10).coerceAtLeast(2)

    // Graphic Control Extension
    out.write(0x21)
    out.write(0xF9)
    out.write(4)
    out.write(0x04) // Disposal method: leave in place (no transparency)
    writeShort(delayCs)
    out.write(0) // Transparent color index
    out.write(0)

    // Image Descriptor
    out.write(0x2C)
    writeShort(0) // left
    writeShort(0) // top
    writeShort(width)
    writeShort(height)
    out.write(0) // Use Global Color Table

    // Image Data (LZW)
    val indexed = quantizePixels(bitmap)
    LzwEncoder(indexed, colorDepth, out).encode()
  }

  fun finish() {
    writeHeaderIfNeeded()
    out.write(0x3B) // GIF Trailer
    out.flush()
  }

  /**
   * Standard GIF LZW compressor (derived from classic NeuQuant/GIF LZW algorithm).
   */
  private class LzwEncoder(
    private val pixels: ByteArray,
    private val initCodeSize: Int,
    private val out: OutputStream
  ) {
    private val hSize = 5003
    private val hTab = IntArray(hSize) { -1 }
    private val codeTab = IntArray(hSize)
    private val accum = ByteArray(256)
    private var aCount = 0

    private val clearCode = 1 shl initCodeSize
    private val eofCode = clearCode + 1
    private var freeEnt = eofCode + 1
    private var nBits = initCodeSize + 1
    private var maxCode = (1 shl nBits) - 1
    private var clearFlg = false
    private var curAccum = 0
    private var curBits = 0
    private var remaining = pixels.size
    private var curPixel = 0

    private val masks = intArrayOf(
      0x0000, 0x0001, 0x0003, 0x0007, 0x000F, 0x001F, 0x003F, 0x007F,
      0x00FF, 0x01FF, 0x03FF, 0x07FF, 0x0FFF, 0x1FFF, 0x3FFF, 0x7FFF, 0xFFFF
    )

    private fun nextPixel(): Int {
      if (remaining == 0) return -1
      remaining--
      return pixels[curPixel++].toInt() and 0xFF
    }

    private fun charOut(c: Int) {
      accum[aCount++] = c.toByte()
      if (aCount >= 254) flushChar()
    }

    private fun flushChar() {
      if (aCount > 0) {
        out.write(aCount)
        out.write(accum, 0, aCount)
        aCount = 0
      }
    }

    private fun output(code: Int) {
      curAccum = if (curBits > 0) curAccum or (code shl curBits) else code
      curBits += nBits
      while (curBits >= 8) {
        charOut(curAccum and 0xFF)
        curAccum = curAccum ushr 8
        curBits -= 8
      }
      if (freeEnt > maxCode || clearFlg) {
        if (clearFlg) {
          nBits = initCodeSize + 1
          maxCode = (1 shl nBits) - 1
          clearFlg = false
        } else {
          nBits++
          maxCode = if (nBits == 12) 4096 else (1 shl nBits) - 1
        }
      }
      if (code == eofCode) {
        while (curBits > 0) {
          charOut(curAccum and 0xFF)
          curAccum = curAccum ushr 8
          curBits -= 8
        }
        flushChar()
      }
    }

    private fun clHash() {
      hTab.fill(-1)
    }

    fun encode() {
      out.write(initCodeSize)
      var ent = nextPixel()
      if (ent < 0) {
        output(clearCode)
        output(eofCode)
        out.write(0)
        return
      }
      val hShift = 4
      clHash()
      output(clearCode)

      outer@ while (true) {
        val c = nextPixel()
        if (c == -1) break
        val fCode = (c shl 12) + ent
        var i = (c shl hShift) xor ent

        if (hTab[i] == fCode) {
          ent = codeTab[i]
          continue
        }
        if (hTab[i] >= 0) {
          var disp = hSize - i
          if (i == 0) disp = 1
          do {
            i -= disp
            if (i < 0) i += hSize
            if (hTab[i] == fCode) {
              ent = codeTab[i]
              continue@outer
            }
          } while (hTab[i] > 0)
        }
        output(ent)
        ent = c
        if (freeEnt < 4096) {
          codeTab[i] = freeEnt++
          hTab[i] = fCode
        } else {
          clHash()
          freeEnt = clearCode + 2
          clearFlg = true
          output(clearCode)
        }
      }
      output(ent)
      output(eofCode)
      out.write(0)
    }
  }
}
