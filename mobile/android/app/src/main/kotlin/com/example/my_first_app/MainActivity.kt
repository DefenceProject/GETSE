package com.example.my_first_app

import android.content.Intent
import android.net.Uri
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.view.WindowManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.EOFException
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class MainActivity : FlutterActivity() {
    private val drmChannel = "com.getse/drm"
    private val launcherChannel = "com.getse/launcher"
    private val keyAlias = "getse_drm_cache_key_v1"
    private val keyStoreProvider = "AndroidKeyStore"
    private val cipherTransform = "AES/GCM/NoPadding"
    private val magic = byteArrayOf('G'.code.toByte(), 'D'.code.toByte(), 'R'.code.toByte(), 'M'.code.toByte())
    private val formatVersion: Byte = 1
    private val chunkSize = 64 * 1024
    private val maxEncryptedChunkSize = chunkSize + 1024
    private val gcmTagBits = 128

    private fun getOrCreateDrmKey(): SecretKey {
        val keyStore = KeyStore.getInstance(keyStoreProvider).apply { load(null) }
        val existing = keyStore.getKey(keyAlias, null)
        if (existing is SecretKey) return existing

        val keyGenerator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, keyStoreProvider)
        val spec = KeyGenParameterSpec.Builder(
            keyAlias,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setRandomizedEncryptionRequired(true)
            .build()
        keyGenerator.init(spec)
        return keyGenerator.generateKey()
    }

    private fun encryptFileWithKeystore(sourcePath: String, destPath: String) {
        val sourceFile = File(sourcePath)
        if (!sourceFile.exists() || sourceFile.length() == 0L) {
            throw IllegalArgumentException("Source file does not exist or is empty.")
        }
        val destFile = File(destPath)
        destFile.parentFile?.mkdirs()
        val tmpFile = File("$destPath.tmp")
        if (tmpFile.exists()) tmpFile.delete()

        val key = getOrCreateDrmKey()
        val buffer = ByteArray(chunkSize)
        var success = false
        try {
            BufferedInputStream(FileInputStream(sourceFile), chunkSize).use { input ->
                DataOutputStream(BufferedOutputStream(FileOutputStream(tmpFile), chunkSize)).use { output ->
                    output.write(magic)
                    output.writeByte(formatVersion.toInt())
                    while (true) {
                        val read = input.read(buffer)
                        if (read <= 0) break
                        val cipher = Cipher.getInstance(cipherTransform)
                        cipher.init(Cipher.ENCRYPT_MODE, key)
                        val iv = cipher.iv
                        val encrypted = cipher.doFinal(buffer, 0, read)
                        output.writeInt(encrypted.size)
                        output.writeByte(iv.size)
                        output.write(iv)
                        output.write(encrypted)
                    }
                    output.flush()
                }
            }
            if (destFile.exists()) destFile.delete()
            if (!tmpFile.renameTo(destFile)) {
                tmpFile.copyTo(destFile, overwrite = true)
                tmpFile.delete()
            }
            success = true
        } finally {
            if (!success && tmpFile.exists()) {
                tmpFile.delete()
            }
        }
    }

    private fun decryptFileWithKeystore(sourcePath: String, destPath: String) {
        val sourceFile = File(sourcePath)
        if (!sourceFile.exists() || sourceFile.length() < (magic.size + 1)) {
            throw IllegalArgumentException("Encrypted cache file is missing or corrupted.")
        }
        val destFile = File(destPath)
        destFile.parentFile?.mkdirs()
        val tmpFile = File("$destPath.tmp")
        if (tmpFile.exists()) tmpFile.delete()

        val key = getOrCreateDrmKey()
        var totalWritten = 0L
        var success = false
        try {
            DataInputStream(BufferedInputStream(FileInputStream(sourceFile), chunkSize)).use { input ->
                val header = ByteArray(magic.size)
                input.readFully(header)
                if (!header.contentEquals(magic)) {
                    throw SecurityException("Invalid DRM cache header.")
                }
                val version = input.readByte()
                if (version != formatVersion) {
                    throw SecurityException("Unsupported DRM cache version: $version")
                }

                BufferedOutputStream(FileOutputStream(tmpFile), chunkSize).use { output ->
                    while (true) {
                        val encryptedLen = try {
                            input.readInt()
                        } catch (_: EOFException) {
                            break
                        }
                        if (encryptedLen < 16 || encryptedLen > maxEncryptedChunkSize) {
                            throw SecurityException("Corrupted DRM frame length.")
                        }
                        val ivLen = input.readUnsignedByte()
                        if (ivLen < 12 || ivLen > 16) {
                            throw SecurityException("Corrupted DRM IV length.")
                        }
                        val iv = ByteArray(ivLen)
                        input.readFully(iv)
                        val encrypted = ByteArray(encryptedLen)
                        input.readFully(encrypted)

                        val cipher = Cipher.getInstance(cipherTransform)
                        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(gcmTagBits, iv))
                        val decrypted = cipher.doFinal(encrypted)
                        output.write(decrypted)
                        totalWritten += decrypted.size
                    }
                    output.flush()
                }
            }
            if (totalWritten <= 0L) {
                throw SecurityException("Decrypted DRM file is empty.")
            }
            if (destFile.exists()) destFile.delete()
            if (!tmpFile.renameTo(destFile)) {
                tmpFile.copyTo(destFile, overwrite = true)
                tmpFile.delete()
            }
            success = true
        } finally {
            if (!success) {
                if (tmpFile.exists()) tmpFile.delete()
                if (destFile.exists()) destFile.delete()
            }
        }
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, drmChannel)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "setSecureScreen" -> {
                        val secure = call.argument<Boolean>("secure") ?: false
                        runOnUiThread {
                            if (secure) {
                                window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
                            } else {
                                window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
                            }
                        }
                        result.success(secure)
                    }

                    "isEncryptionSupported" -> {
                        result.success(true)
                    }

                    "encryptFile" -> {
                        val sourcePath = call.argument<String>("sourcePath")
                        val destPath = call.argument<String>("destPath")
                        if (sourcePath.isNullOrBlank() || destPath.isNullOrBlank()) {
                            result.error("INVALID_ARGS", "sourcePath and destPath are required.", null)
                            return@setMethodCallHandler
                        }
                        Thread {
                            try {
                                encryptFileWithKeystore(sourcePath, destPath)
                                runOnUiThread { result.success(true) }
                            } catch (e: Exception) {
                                runOnUiThread {
                                    result.error("DRM_ENCRYPT_FAILED", e.message ?: "Encryption failed.", null)
                                }
                            }
                        }.start()
                    }

                    "decryptFile" -> {
                        val sourcePath = call.argument<String>("sourcePath")
                        val destPath = call.argument<String>("destPath")
                        if (sourcePath.isNullOrBlank() || destPath.isNullOrBlank()) {
                            result.error("INVALID_ARGS", "sourcePath and destPath are required.", null)
                            return@setMethodCallHandler
                        }
                        Thread {
                            try {
                                decryptFileWithKeystore(sourcePath, destPath)
                                runOnUiThread { result.success(true) }
                            } catch (e: Exception) {
                                runOnUiThread {
                                    result.error("DRM_DECRYPT_FAILED", e.message ?: "Decryption failed.", null)
                                }
                            }
                        }.start()
                    }

                    else -> result.notImplemented()
                }
            }

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, launcherChannel)
            .setMethodCallHandler { call, result ->
                if (call.method == "openUrl") {
                    val url = call.argument<String>("url")
                    if (url.isNullOrBlank()) {
                        result.success(false)
                        return@setMethodCallHandler
                    }
                    try {
                        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
                        startActivity(intent)
                        result.success(true)
                    } catch (e: Exception) {
                        result.success(false)
                    }
                } else {
                    result.notImplemented()
                }
            }
    }
}
