import 'dart:io';
import 'package:flutter/foundation.dart' show kIsWeb, debugPrint;
import 'package:flutter/services.dart';
import 'package:path_provider/path_provider.dart';

class DrmCacheService {
  static const MethodChannel _drmChannel = MethodChannel('com.getse/drm');
  static const String _cacheFolderName = 'drm_cache';

  static final DrmCacheService _instance = DrmCacheService._internal();
  factory DrmCacheService() => _instance;
  DrmCacheService._internal();

  bool? _supportedCache;

  Future<bool> isEncryptionSupported() async {
    if (kIsWeb) return false;
    if (_supportedCache != null) return _supportedCache!;
    try {
      final supported = await _drmChannel.invokeMethod<bool>('isEncryptionSupported');
      _supportedCache = supported == true;
    } on MissingPluginException {
      _supportedCache = false;
    } catch (_) {
      _supportedCache = false;
    }
    return _supportedCache!;
  }

  Future<Directory> _getCacheDir() async {
    final supportDir = await getApplicationSupportDirectory();
    final dir = Directory('${supportDir.path}/$_cacheFolderName');
    if (!dir.existsSync()) {
      await dir.create(recursive: true);
    }
    return dir;
  }

  Future<String> getEncryptedCachePath(String bookId) async {
    final dir = await _getCacheDir();
    return '${dir.path}/book_$bookId.gdrm';
  }

  Future<String> getEphemeralOpenPath(String bookId) async {
    final tempDir = await getTemporaryDirectory();
    return '${tempDir.path}/drm_open_$bookId.pdf';
  }

  Future<bool> hasEncryptedCache(String bookId) async {
    if (kIsWeb) return false;
    final path = await getEncryptedCachePath(bookId);
    final file = File(path);
    return file.existsSync() && file.lengthSync() > 5;
  }

  /// Encrypts [plainSourcePath] into app-private `.gdrm` storage using Android Keystore AES-256-GCM.
  /// Returns the encrypted cache path on success, or `null` if encryption isn't available or fails.
  Future<String?> encryptAndCache(String plainSourcePath, String bookId) async {
    if (!await isEncryptionSupported()) return null;
    try {
      final destPath = await getEncryptedCachePath(bookId);
      final ok = await _drmChannel.invokeMethod<bool>('encryptFile', {
        'sourcePath': plainSourcePath,
        'destPath': destPath,
      });
      if (ok == true) {
        final file = File(destPath);
        if (file.existsSync() && file.lengthSync() > 5) {
          return destPath;
        }
      }
      return null;
    } catch (e) {
      debugPrint('DRM encryptAndCache failed for book $bookId: $e');
      return null;
    }
  }

  /// Decrypts [encryptedPath] into an ephemeral temp file for in-app viewing only.
  /// Caller must ensure [ReaderScreen] deletes the returned file on dispose.
  Future<String?> decryptToEphemeral(String encryptedPath, String bookId) async {
    if (!await isEncryptionSupported()) return null;
    final sourceFile = File(encryptedPath);
    if (!sourceFile.existsSync() || sourceFile.lengthSync() <= 5) return null;
    try {
      final tempPath = await getEphemeralOpenPath(bookId);
      final ok = await _drmChannel.invokeMethod<bool>('decryptFile', {
        'sourcePath': encryptedPath,
        'destPath': tempPath,
      });
      if (ok == true) {
        final outFile = File(tempPath);
        if (outFile.existsSync() && outFile.lengthSync() > 32) {
          return tempPath;
        }
      }
      return null;
    } catch (e) {
      debugPrint('DRM decryptToEphemeral failed for book $bookId: $e');
      return null;
    }
  }

  Future<void> deleteFileIfExists(String? path) async {
    if (kIsWeb || path == null || path.isEmpty) return;
    try {
      final file = File(path);
      if (file.existsSync()) {
        await file.delete();
      }
    } catch (_) {}
  }

  /// Removes any leftover decrypted DRM temp PDFs (e.g., if the app was force-closed while reading).
  Future<void> cleanupEphemeralFiles() async {
    if (kIsWeb) return;
    try {
      final tempDir = await getTemporaryDirectory();
      if (!tempDir.existsSync()) return;
      for (final entity in tempDir.listSync()) {
        if (entity is File) {
          final name = entity.uri.pathSegments.last;
          if (name.startsWith('drm_open_') || name.startsWith('drm_temp_')) {
            try {
              await entity.delete();
            } catch (_) {}
          }
        }
      }
    } catch (_) {}
  }

  /// Removes all encrypted DRM cache files (used on logout to protect purchased books across accounts).
  Future<void> clearAllDrmCacheFiles() async {
    if (kIsWeb) return;
    try {
      final supportDir = await getApplicationSupportDirectory();
      final dir = Directory('${supportDir.path}/$_cacheFolderName');
      if (dir.existsSync()) {
        await dir.delete(recursive: true);
      }
    } catch (_) {}
    await cleanupEphemeralFiles();
  }
}
