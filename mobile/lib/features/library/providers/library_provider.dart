import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import '../../../core/models/book.dart';
import '../../../core/services/api_service.dart';
import '../../../core/database/local_database.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:dio/dio.dart';
import 'dart:convert';
import 'dart:io';

class LibraryProvider with ChangeNotifier {
  final ApiService _api = ApiService();
  final LocalDatabase _localDb = LocalDatabase();

  List<Book> _library = [];
  List<Book> _catalog = [];
  List<Book> _recommendations = [];
  bool _isLoading = false;
  bool _isCatalogLoading = false;
  String? _error;
  final Map<int, double> _downloadProgress = {};
  Map<int, Map<String, dynamic>> _readingProgress = {};

  List<Book> get library => _library;
  List<Book> get catalog => _catalog;
  List<Book> get recommendations => _recommendations;
  bool get isLoading => _isLoading;
  bool get isCatalogLoading => _isCatalogLoading;
  String? get error => _error;
  Map<int, double> get downloadProgress => _downloadProgress;
  Map<int, Map<String, dynamic>> get readingProgress => _readingProgress;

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
        final match = downloaded.where((d) => d['id'] == b['id']).toList();
        final rawLocalPath = match.isNotEmpty ? match.first['local_pdf_path']?.toString() : null;
        final fileExists = rawLocalPath != null && rawLocalPath.isNotEmpty && File(rawLocalPath).existsSync();
        final isDownloaded = isFreeBook && fileExists;
        return Book(
          id: b['id'].toString(),
          title: b['title'],
          author: b['author_name'] ?? '',
          description: b['description'] ?? '',
          coverImageUrl: b['cover_image_url'] ?? '',
          bookUrl: b['file_url'] ?? '',
          isDownloaded: isDownloaded,
          localPath: isDownloaded ? rawLocalPath : null,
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
      _error = null;
    } catch (e) {
      // Fallback to offline downloaded books
      final downloaded = await _localDb.getDownloadedBooks();
      _library = downloaded
          .where((b) {
            final p = b['local_pdf_path']?.toString() ?? '';
            return p.isNotEmpty && File(p).existsSync();
          })
          .map((b) => Book(
                id: b['id'].toString(),
                title: b['title'],
                author: b['author_name'],
                description: b['description'] ?? '',
                coverImageUrl: b['cover_image_url'] ?? '',
                bookUrl: '',
                isDownloaded: true,
                isFree: true,
                localPath: b['local_pdf_path'],
              ))
          .toList();
      _error = 'Offline mode: Showing downloaded books only.';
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

      await _localDb.saveDownloadedBook({
        'id': bookIdInt,
        'title': book.title,
        'author_name': book.author,
        'description': book.description,
        'cover_image_url': book.coverImageUrl,
        'language': book.language ?? 'Amharic',
      }, savePath);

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

  // Stream a paid book into an ephemeral temporary cache file for protected viewing (deleted on reader exit)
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
    try {
      final tempDir = await getTemporaryDirectory();
      final tempPath = '${tempDir.path}/drm_temp_${book.id}.pdf';

      final prefs = await SharedPreferences.getInstance();
      final customBase = prefs.getString('custom_base_url');
      final apiBase = (customBase != null && customBase.isNotEmpty) ? customBase : ApiService.activeBaseUrl;
      final token = prefs.getString('token');
      final readUrl = '$apiBase/books/${book.id}/read';

      _downloadProgress[bookIdInt] = 0.05;
      notifyListeners();

      await _downloadToFile(readUrl, tempPath, bookIdInt, token: token);

      _downloadProgress.remove(bookIdInt);
      notifyListeners();
      return tempPath;
    } catch (e) {
      _downloadProgress.remove(bookIdInt);
      _error = _extractDioError(e, 'Could not load protected book stream. Please check your connection.');
      notifyListeners();
      return null;
    }
  }

  void updateBookStatus(String id, bool isDownloaded, String localPath) {
    final index = _library.indexWhere((b) => b.id == id);
    if (index != -1) {
      _library[index] = _library[index].copyWith(isDownloaded: isDownloaded, localPath: localPath);
      notifyListeners();
    }
  }
}
