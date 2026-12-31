import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import '../../../core/models/book.dart';
import '../../../core/services/api_service.dart';
import '../../../core/services/drm_cache_service.dart';
import '../../../core/database/local_database.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:dio/dio.dart';
import 'dart:convert';
import 'dart:io';

class LibraryProvider with ChangeNotifier {
  final ApiService _api = ApiService();
  final LocalDatabase _localDb = LocalDatabase();
  final DrmCacheService _drmCache = DrmCacheService();

  List<Book> _library = [];
  List<Book> _catalog = [];
  List<Book> _recommendations = [];
  bool _isLoading = false;
  bool _isCatalogLoading = false;
  String? _error;
  String? _offlineNotice;
  final Map<int, double> _downloadProgress = {};
  Map<int, Map<String, dynamic>> _readingProgress = {};

  List<Book> get library => _library;
  List<Book> get catalog => _catalog;
  List<Book> get recommendations => _recommendations;
  bool get isLoading => _isLoading;
  bool get isCatalogLoading => _isCatalogLoading;
  String? get error => _error;
  String? get offlineNotice => _offlineNotice;
  Map<int, double> get downloadProgress => _downloadProgress;
  Map<int, Map<String, dynamic>> get readingProgress => _readingProgress;

  Future<String?> _currentUserId() async {
    final prefs = await SharedPreferences.getInstance();
    final cachedUserRaw = prefs.getString('cached_user');
    if (cachedUserRaw == null || cachedUserRaw.isEmpty) return null;
    try {
      final parsed = jsonDecode(cachedUserRaw);
      if (parsed is Map && parsed['id'] != null) {
        return parsed['id'].toString();
      }
    } catch (_) {}
    return null;
  }

  bool _rowMatchesOwner(Map<String, dynamic> row, String? currentUserId) {
    final isDrm = (row['is_drm_encrypted'] as num?)?.toInt() == 1;
    if (!isDrm) return true;
    final owner = row['owner_user_id']?.toString();
    if (owner == null || owner.isEmpty || currentUserId == null || currentUserId.isEmpty) {
      return owner == null || owner.isEmpty;
    }
    return owner == currentUserId;
  }

  Map<String, dynamic>? readingProgressFor(String bookId) {
    final parsed = int.tryParse(bookId);
    if (parsed == null) return null;
    return _readingProgress[parsed];
  }

  double readingFractionFor(String bookId) {
    final row = readingProgressFor(bookId);
    if (row == null) return 0.0;
    final current = (row['current_page'] as num?)?.toInt() ?? 0;
    final total = (row['total_pages'] as num?)?.toInt() ?? 0;
    if (total <= 0) return 0.0;
    return ((current + 1) / total).clamp(0.0, 1.0);
  }

  bool isBookOwned(String bookId) => _library.any((b) => b.id == bookId);

  Future<void> refreshReadingProgress() async {
    _readingProgress = await _localDb.getAllReadingProgress();
    notifyListeners();
  }

  // Fetch user's purchased library from backend
  Future<void> fetchLibrary() async {
    _isLoading = true;
    notifyListeners();
    try {
      final currentUserId = await _currentUserId();
      final results = await Future.wait([
        _api.getMyLibrary(),
        _localDb.getDownloadedBooks(),
        _localDb.getAllReadingProgress(),
      ]);
      final data = results[0] as List<dynamic>;
      final downloaded = results[1] as List<Map<String, dynamic>>;
      _readingProgress = results[2] as Map<int, Map<String, dynamic>>;

      _library = data.map((b) {
        final parsedPrice = b['price'] != null ? double.tryParse(b['price'].toString()) : null;
        final isFreeBook = b['is_free'] == true || (parsedPrice ?? 0) <= 0;
        final match = downloaded.where((d) {
          return d['id'] == b['id'] && _rowMatchesOwner(d, currentUserId);
        }).toList();
        final rawLocalPath = match.isNotEmpty ? match.first['local_pdf_path']?.toString() : null;
        final rowIsDrm = match.isNotEmpty && ((match.first['is_drm_encrypted'] as num?)?.toInt() == 1);
        final fileExists = rawLocalPath != null && rawLocalPath.isNotEmpty && File(rawLocalPath).existsSync();
        final isCached = fileExists && (isFreeBook ? !rowIsDrm : rowIsDrm);
        return Book(
          id: b['id'].toString(),
          title: b['title'],
          author: b['author_name'] ?? '',
          description: b['description'] ?? '',
          coverImageUrl: b['cover_image_url'] ?? '',
          bookUrl: b['file_url'] ?? '',
          isDownloaded: isCached,
          isDrmEncrypted: isCached && rowIsDrm,
          localPath: isCached ? rawLocalPath : null,
          eipaStatus: b['eipa_status']?.toString(),
          eipaRegNumber: b['eipa_reg_number']?.toString(),
          price: parsedPrice,
          isFree: isFreeBook,
          language: b['language']?.toString(),
          avgRating: b['avg_rating'] != null ? double.tryParse(b['avg_rating'].toString()) ?? 0.0 : 0.0,
          reviewCount: b['review_count'] != null ? int.tryParse(b['review_count'].toString()) ?? 0 : 0,
          totalPurchases: b['total_purchases'] != null ? int.tryParse(b['total_purchases'].toString()) ?? 0 : 0,
          publishedAt: b['published_at']?.toString(),
        );
      }).toList();
      _offlineNotice = null;
      _error = null;
    } catch (e) {
      // Fallback to offline downloaded free books + encrypted DRM-cached paid books
      final currentUserId = await _currentUserId();
      final results = await Future.wait([
        _localDb.getDownloadedBooks(),
        _localDb.getAllReadingProgress(),
      ]);
      final downloaded = results[0] as List<Map<String, dynamic>>;
      _readingProgress = results[1] as Map<int, Map<String, dynamic>>;

      _library = downloaded
          .where((b) {
            if (!_rowMatchesOwner(b, currentUserId)) return false;
            final p = b['local_pdf_path']?.toString() ?? '';
            return p.isNotEmpty && File(p).existsSync();
          })
          .map((b) {
            final isDrm = (b['is_drm_encrypted'] as num?)?.toInt() == 1;
            final isFree = !isDrm && ((b['is_free'] as num?)?.toInt() ?? 1) == 1;
            final parsedPrice = b['price'] != null ? double.tryParse(b['price'].toString()) : (isFree ? 0.0 : null);
            return Book(
              id: b['id'].toString(),
              title: (b['title'] ?? 'Untitled').toString(),
              author: (b['author_name'] ?? '').toString(),
              description: (b['description'] ?? '').toString(),
              coverImageUrl: (b['cover_image_url'] ?? '').toString(),
              bookUrl: '',
              isDownloaded: true,
              isDrmEncrypted: isDrm,
              isFree: isFree,
              price: parsedPrice,
              language: b['language']?.toString(),
              localPath: b['local_pdf_path']?.toString(),
            );
          })
          .toList();
      _offlineNotice = 'Offline mode: Showing books saved on this device.';
    }
    _isLoading = false;
    notifyListeners();
  }

  // Fetch all books from catalog
  Future<void> fetchCatalog({String? search, String? language}) async {
    _isCatalogLoading = true;
    notifyListeners();
    try {
      final data = await _api.getBooks(
        search: (search != null && search.trim().isNotEmpty) ? search.trim() : null,
        language: (language != null && language != 'All') ? language : null,
      );
      _catalog = data.map((b) => Book.fromJson(Map<String, dynamic>.from(b as Map))).toList();
      _error = null;
    } catch (e) {
      _error = 'Failed to load catalog.';
    }
    _isCatalogLoading = false;
    notifyListeners();
  }

  // Fetch AI recommendations
  Future<void> fetchRecommendations() async {
    try {
      final data = await _api.getRecommendations();
      _recommendations = data.map((b) => Book.fromJson(Map<String, dynamic>.from(b as Map))).toList();
      notifyListeners();
    } catch (_) {
      // Fail silently — recommendations are a bonus
    }
  }

  String _extractDioError(Object e, String fallback) {
    if (e is DioException) {
      final data = e.response?.data;
      if (data is Map && data['message'] != null) {
        return data['message'].toString();
      }
      if (data is String && data.trim().isNotEmpty) {
        try {
          final parsed = jsonDecode(data);
          if (parsed is Map && parsed['message'] != null) {
            return parsed['message'].toString();
          }
        } catch (_) {}
      }
      if (e.type == DioExceptionType.connectionError || e.type == DioExceptionType.connectionTimeout) {
        return 'Cannot reach server. Check your internet or server URL in Settings.';
      }
      if (e.response?.statusCode != null) {
        return '$fallback (HTTP ${e.response!.statusCode})';
      }
    }
    return fallback;
  }

  Future<void> _downloadToFile(String url, String savePath, int bookIdInt, {String? token}) async {
    final dio = Dio(BaseOptions(
      connectTimeout: const Duration(seconds: 15),
      receiveTimeout: const Duration(seconds: 60),
      followRedirects: true,
      maxRedirects: 5,
    ));
    await dio.download(
      url,
      savePath,
      options: Options(headers: token != null ? {'Authorization': 'Bearer $token'} : null),
      onReceiveProgress: (received, total) {
        if (total > 0) {
          _downloadProgress[bookIdInt] = (received / total).clamp(0.02, 1.0);
          notifyListeners();
        }
      },
    );
    final file = File(savePath);
    if (!file.existsSync() || file.lengthSync() < 32) {
      if (file.existsSync()) file.deleteSync();
      throw Exception('Downloaded book file is empty or invalid.');
    }
  }

  // Download book for offline reading (FREE books only — paid books cannot be downloaded)
  Future<String?> downloadBook(Book book) async {
    if (kIsWeb) {
      _error = 'Offline saving is supported on Android/iOS mobile devices.';
      notifyListeners();
      return null;
    }
    if (!book.canDownload) {
      _error = 'Downloading is available for free books only. Paid books cannot be downloaded.';
      notifyListeners();
      return null;
    }
    final bookIdInt = int.tryParse(book.id);
    if (bookIdInt == null) {
      _error = 'Invalid book ID.';
      notifyListeners();
      return null;
    }
    try {
      final dir = await getApplicationDocumentsDirectory();
      final savePath = '${dir.path}/books/book_${book.id}.pdf';
      await Directory('${dir.path}/books').create(recursive: true);

      final prefs = await SharedPreferences.getInstance();
      final customBase = prefs.getString('custom_base_url');
      final apiBase = (customBase != null && customBase.isNotEmpty) ? customBase : ApiService.activeBaseUrl;
      final token = prefs.getString('token');
      final downloadEndpoint = '$apiBase/books/${book.id}/download';

      _downloadProgress[bookIdInt] = 0.02;
      notifyListeners();

      try {
        await _downloadToFile(downloadEndpoint, savePath, bookIdInt, token: token);
      } catch (primaryErr) {
        // Fallback: if bookUrl is a direct external/resolved URL and /download failed, try resolved URL
        final resolvedUrl = await ApiService.resolveMediaUrlAsync(book.bookUrl);
        if (resolvedUrl.isNotEmpty && resolvedUrl != downloadEndpoint) {
          await _downloadToFile(resolvedUrl, savePath, bookIdInt, token: token);
        } else {
          rethrow;
        }
      }

      await _localDb.saveDownloadedBook(
        {
          'id': bookIdInt,
          'title': book.title,
          'author_name': book.author,
          'description': book.description,
          'cover_image_url': book.coverImageUrl,
          'language': book.language ?? 'Amharic',
        },
        savePath,
        isDrmEncrypted: false,
        isFree: true,
        price: 0.0,
      );

      _downloadProgress.remove(bookIdInt);
      await fetchLibrary(); // Refresh library
      return savePath;
    } catch (e) {
      _downloadProgress.remove(bookIdInt);
      _error = _extractDioError(e, 'Could not download this free book for offline reading.');
      notifyListeners();
      return null;
    }
  }

  /// Opens a purchased paid book for protected viewing.
  /// If an encrypted `.gdrm` cache exists in app-private storage, decrypts it to an ephemeral temp file
  /// so reading works offline. Otherwise streams from `/api/books/:id/read`, encrypts & caches it for
  /// future offline reading, and returns the ephemeral temp path (deleted by ReaderScreen on dispose).
  Future<String?> openProtectedReaderStream(Book book) async {
    if (kIsWeb) {
      _error = 'Use the GETSE Web Portal to read on browser.';
      notifyListeners();
      return null;
    }
    final bookIdInt = int.tryParse(book.id);
    if (bookIdInt == null) {
      _error = 'Invalid book ID.';
      notifyListeners();
      return null;
    }

    // 1. Try opening existing encrypted DRM cache offline first
    try {
      final candidateEncryptedPath = (book.isDrmEncrypted && book.localPath != null && book.localPath!.isNotEmpty)
          ? book.localPath!
          : await _drmCache.getEncryptedCachePath(book.id);
      if (File(candidateEncryptedPath).existsSync()) {
        final decryptedPath = await _drmCache.decryptToEphemeral(candidateEncryptedPath, book.id);
        if (decryptedPath != null) {
          _error = null;
          notifyListeners();
          return decryptedPath;
        }
        // Cache unreadable/corrupted — remove stale entry and re-fetch online
        await _drmCache.deleteFileIfExists(candidateEncryptedPath);
        await _localDb.deleteOfflineEntryOnly(bookIdInt);
      }
    } catch (_) {
      // Fall through to online fetch
    }

    // 2. Fetch protected stream from backend into ephemeral temp file
    final tempPath = await _drmCache.getEphemeralOpenPath(book.id);
    try {
      final prefs = await SharedPreferences.getInstance();
      final customBase = prefs.getString('custom_base_url');
      final apiBase = (customBase != null && customBase.isNotEmpty) ? customBase : ApiService.activeBaseUrl;
      final token = prefs.getString('token');
      final readUrl = '$apiBase/books/${book.id}/read';

      _downloadProgress[bookIdInt] = 0.05;
      notifyListeners();

      await _downloadToFile(readUrl, tempPath, bookIdInt, token: token);

      // 3. Encrypt into app-private DRM cache so the user can resume offline later
      final encryptedPath = await _drmCache.encryptAndCache(tempPath, book.id);
      if (encryptedPath != null) {
        final currentUserId = await _currentUserId();
        await _localDb.saveDownloadedBook(
          {
            'id': bookIdInt,
            'title': book.title,
            'author_name': book.author,
            'description': book.description,
            'cover_image_url': book.coverImageUrl,
            'language': book.language ?? 'Amharic',
          },
          encryptedPath,
          isDrmEncrypted: true,
          isFree: false,
          price: book.price ?? 0.0,
          ownerUserId: currentUserId,
        );
        final idx = _library.indexWhere((b) => b.id == book.id);
        if (idx != -1) {
          _library[idx] = _library[idx].copyWith(
            isDownloaded: true,
            isDrmEncrypted: true,
            localPath: encryptedPath,
          );
        }
      }

      _error = null;
      _downloadProgress.remove(bookIdInt);
      notifyListeners();
      return tempPath;
    } catch (e) {
      await _drmCache.deleteFileIfExists(tempPath);
      _downloadProgress.remove(bookIdInt);
      if (e is DioException &&
          (e.type == DioExceptionType.connectionError || e.type == DioExceptionType.connectionTimeout)) {
        _error = 'This purchased book is not cached for offline reading yet. Connect to the internet once to save an encrypted offline copy.';
      } else {
        _error = _extractDioError(e, 'Could not load protected book stream. Please check your connection.');
      }
      notifyListeners();
      return null;
    }
  }

  /// Explicitly fetches and encrypts a purchased paid book into app-private DRM storage without opening the reader.
  Future<String?> cachePaidBookOffline(Book book) async {
    if (kIsWeb) {
      _error = 'Offline saving is supported on Android/iOS mobile devices.';
      notifyListeners();
      return null;
    }
    final supported = await _drmCache.isEncryptionSupported();
    if (!supported) {
      _error = 'Encrypted offline caching is currently supported on Android devices.';
      notifyListeners();
      return null;
    }
    final tempPath = await openProtectedReaderStream(book);
    if (tempPath != null) {
      await _drmCache.deleteFileIfExists(tempPath);
      final encryptedPath = await _drmCache.getEncryptedCachePath(book.id);
      if (File(encryptedPath).existsSync()) {
        return encryptedPath;
      }
    }
    return null;
  }

  /// Deletes an offline free PDF or encrypted DRM cache entry and its underlying file.
  Future<void> deleteOfflineBook(int bookId, {String? localPath, bool keepReadingProgress = false}) async {
    if (localPath != null && localPath.isNotEmpty) {
      await _drmCache.deleteFileIfExists(localPath);
    }
    final encryptedPath = await _drmCache.getEncryptedCachePath(bookId.toString());
    await _drmCache.deleteFileIfExists(encryptedPath);
    if (keepReadingProgress) {
      await _localDb.deleteOfflineEntryOnly(bookId);
    } else {
      await _localDb.deleteDownloadedBook(bookId);
    }
    final idx = _library.indexWhere((b) => b.id == bookId.toString());
    if (idx != -1) {
      _library[idx] = _library[idx].copyWith(
        isDownloaded: false,
        isDrmEncrypted: false,
        localPath: null,
      );
    }
    notifyListeners();
  }

  void updateBookStatus(String id, bool isDownloaded, String localPath, {bool isDrmEncrypted = false}) {
    final index = _library.indexWhere((b) => b.id == id);
    if (index != -1) {
      _library[index] = _library[index].copyWith(
        isDownloaded: isDownloaded,
        isDrmEncrypted: isDrmEncrypted,
        localPath: localPath,
      );
      notifyListeners();
    }
  }
}
