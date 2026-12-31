import 'package:dio/dio.dart';
import 'package:shared_preferences/shared_preferences.dart';

class ApiService {
  static const String _envApiUrl = String.fromEnvironment('API_URL');

  static String get defaultBaseUrl {
    if (_envApiUrl.isNotEmpty) {
      return _envApiUrl.replaceFirst(RegExp(r'/+$'), '');
    }
    return 'https://getse-production.up.railway.app/api';
  }

  static String? _cachedCustomBaseUrl;

  static String get activeBaseUrl {
    final base = (_cachedCustomBaseUrl != null && _cachedCustomBaseUrl!.isNotEmpty)
        ? _cachedCustomBaseUrl!
        : defaultBaseUrl;
    return base;
  }

  static String get activeOrigin {
    final base = activeBaseUrl;
    if (base.endsWith('/api')) {
      return base.substring(0, base.length - 4);
    }
    return base.replaceFirst(RegExp(r'/api/?$'), '');
  }

  static String resolveMediaUrl(String? rawUrl) {
    if (rawUrl == null) return '';
    final trimmed = rawUrl.trim();
    if (trimmed.isEmpty) return '';
    if (trimmed.startsWith('data:')) return trimmed;
    final origin = activeOrigin;
    if (trimmed.startsWith('/')) {
      return '$origin$trimmed';
    }
    if (trimmed.startsWith('http://localhost:5000') || trimmed.startsWith('http://127.0.0.1:5000')) {
      return trimmed
          .replaceFirst('http://localhost:5000', origin)
          .replaceFirst('http://127.0.0.1:5000', origin);
    }
    return trimmed;
  }

  static Future<String> resolveMediaUrlAsync(String? rawUrl) async {
    final prefs = await SharedPreferences.getInstance();
    _cachedCustomBaseUrl = prefs.getString('custom_base_url');
    return resolveMediaUrl(rawUrl);
  }

  final Dio _dio;

  ApiService()
      : _dio = Dio(
          BaseOptions(
            baseUrl: defaultBaseUrl,
            connectTimeout: const Duration(seconds: 20),
            receiveTimeout: const Duration(seconds: 30),
            sendTimeout: const Duration(seconds: 20),
          ),
        ) {
    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final prefs = await SharedPreferences.getInstance();
          final token = prefs.getString('token');
          if (token != null) {
            options.headers['Authorization'] = 'Bearer $token';
          }
          
          final customUrl = prefs.getString('custom_base_url')?.trim();
          _cachedCustomBaseUrl = customUrl;
          if (customUrl != null && customUrl.isNotEmpty) {
            options.baseUrl = customUrl.replaceFirst(RegExp(r'/+$'), '');
          } else {
            options.baseUrl = defaultBaseUrl;
          }
          
          return handler.next(options);
        },
        onError: (DioException error, handler) {
          return handler.next(error);
        },
      ),
    );
  }

  // --- Auth ---
  Future<Map<String, dynamic>> login(String email, String password) async {
    final response = await _dio.post('/auth/login', data: {
      'email': email,
      'password': password,
    });
    return response.data;
  }

  Future<Map<String, dynamic>> sendRegistrationOtp(String username, String email, String password, String role) async {
    final response = await _dio.post('/auth/send-otp', data: {
      'username': username,
      'email': email,
      'password': password,
      'role': role,
    });
    return response.data;
  }

  Future<Map<String, dynamic>> register(String username, String email, String password, String role, {required String otp}) async {
    final response = await _dio.post('/auth/register', data: {
      'username': username,
      'email': email,
      'password': password,
      'role': role,
      'otp': otp,
    });
    return response.data;
  }

  Future<Map<String, dynamic>> sendForgotPasswordOtp(String email) async {
    final response = await _dio.post('/auth/forgot-password', data: {
      'email': email,
    });
    return Map<String, dynamic>.from(response.data);
  }

  Future<Map<String, dynamic>> otpLogin(String email, String otp) async {
    final response = await _dio.post('/auth/otp-login', data: {
      'email': email,
      'otp': otp,
    });
    return Map<String, dynamic>.from(response.data);
  }

  Future<Map<String, dynamic>> resetPassword(String newPassword) async {
    final response = await _dio.post('/auth/reset-password', data: {
      'newPassword': newPassword,
    });
    return Map<String, dynamic>.from(response.data);
  }

  Future<Map<String, dynamic>> changePassword(String currentPassword, String newPassword) async {
    final response = await _dio.post('/auth/change-password', data: {
      'currentPassword': currentPassword,
      'newPassword': newPassword,
    });
    return Map<String, dynamic>.from(response.data);
  }

  Future<Map<String, dynamic>> getMe() async {
    final response = await _dio.get('/auth/me');
    return response.data;
  }

  // --- Books ---
  Future<List<dynamic>> getBooks({String? search, String? language}) async {
    final response = await _dio.get('/books', queryParameters: {
      'search': search,
      'language': language,
    }..removeWhere((_, v) => v == null));
    return response.data;
  }

  Future<Map<String, dynamic>> getBookById(int id) async {
    final response = await _dio.get('/books/$id');
    return response.data;
  }

  // --- Library (Purchased Books) ---
  Future<List<dynamic>> getMyLibrary() async {
    final response = await _dio.get('/purchases/library');
    return response.data;
  }

  Future<Map<String, dynamic>> purchaseBook(int bookId) async {
    final response = await _dio.post('/purchases', data: {'book_id': bookId});
    return response.data;
  }

  // --- AI Recommendations ---
  Future<List<dynamic>> getRecommendations() async {
    final response = await _dio.get('/recommendations');
    return response.data;
  }

  // --- Search ---
  Future<List<dynamic>> searchBooks({required String query, String? language}) async {
    final response = await _dio.get('/books', queryParameters: {
      'search': query,
      if (language != null && language != 'All') 'language': language,
    });
    return response.data;
  }

  // --- Notifications ---
  Future<List<dynamic>> getNotifications() async {
    final response = await _dio.get('/notifications');
    return response.data;
  }

  Future<void> markNotificationRead(int id) async {
    await _dio.put('/notifications/$id/read');
  }

  Future<void> markAllNotificationsRead() async {
    await _dio.put('/notifications/read-all');
  }

  // --- Download ---
  Future<String> downloadBook(int bookId, String saveDir) async {
    final savePath = '$saveDir/book_$bookId.pdf';
    await _dio.download('/books/$bookId/download', savePath);
    return savePath;
  }

  // --- GETSE Token Wallet & Chapa Deposits (1 ETB = 1 GETSE Token) ---
  Future<Map<String, dynamic>> getWallet() async {
    final response = await _dio.get('/payments/wallet');
    return response.data;
  }

  Future<Map<String, dynamic>> initiateTokenDeposit(
    double amount,
    String provider, {
    String? identifier,
  }) async {
    final response = await _dio.post('/payments/deposit/initiate', data: {
      'amount': amount,
      'provider': provider,
      if (identifier != null && identifier.isNotEmpty) 'identifier': identifier,
    });
    return response.data;
  }

  Future<Map<String, dynamic>> verifyTokenDeposit(String txRef, {bool testApprove = true}) async {
    final response = await _dio.post('/payments/deposit/verify', data: {
      'tx_ref': txRef,
      'test_approve': testApprove,
    });
    return response.data;
  }

  Future<Map<String, dynamic>> purchaseWithTokens(int bookId) async {
    final response = await _dio.post('/payments/purchase-with-tokens', data: {
      'book_id': bookId,
    });
    return response.data;
  }

  // --- Legacy Payments ---
  Future<Map<String, dynamic>> initiatePayment(int bookId, String provider, {String? identifier}) async {
    final response = await _dio.post('/payments/initiate', data: {
      'book_id': bookId,
      'provider': provider,
      if (identifier != null && identifier.isNotEmpty) 'identifier': identifier,
    });
    return response.data;
  }

  Future<Map<String, dynamic>> confirmPayment(String transactionRef) async {
    final response = await _dio.post('/payments/confirm', data: {
      'transaction_ref': transactionRef,
    });
    return response.data;
  }

  // --- Reviews & Ratings ---
  Future<Map<String, dynamic>> getBookReviews(int bookId) async {
    final response = await _dio.get('/books/$bookId/reviews');
    return response.data;
  }

  Future<Map<String, dynamic>> submitReview(int bookId, int rating, String comment) async {
    final response = await _dio.post('/books/$bookId/reviews', data: {
      'rating': rating,
      'comment': comment,
    });
    return response.data;
  }

  Future<void> deleteReview(int bookId, int reviewId) async {
    await _dio.delete('/books/$bookId/reviews/$reviewId');
  }

  // --- Copyright Violation Report ---
  Future<Map<String, dynamic>> reportCopyrightViolation(int bookId, String reason, String details) async {
    final response = await _dio.post('/books/$bookId/report-copyright', data: {
      'reason': reason,
      'details': details,
    });
    return response.data;
  }

  // --- Catalog ---
  Future<List<dynamic>> getCatalog({int page = 1, int limit = 20, String? language}) async {
    final response = await _dio.get('/books', queryParameters: {
      'page': page,
      'limit': limit,
      if (language != null && language != 'All') 'language': language,
    });
    return response.data;
  }

  // --- Author Dashboard Endpoints ---
  Future<Map<String, dynamic>> getMarketPolicy() async {
    final response = await _dio.get('/books/market-policy');
    return response.data;
  }

  Future<Map<String, dynamic>> getAuthorProfile() async {
    final response = await _dio.get('/author/profile');
    return response.data;
  }

  Future<Map<String, dynamic>> getFaydaStatus() async {
    final response = await _dio.get('/fayda/status');
    return Map<String, dynamic>.from(response.data);
  }

  Future<Map<String, dynamic>> initiateFaydaVerification({String? returnTo}) async {
    final response = await _dio.post('/fayda/initiate', data: {
      if (returnTo != null && returnTo.isNotEmpty) 'return_to': returnTo,
    });
    return Map<String, dynamic>.from(response.data);
  }

  Future<Map<String, dynamic>> getPublicAuthorProfile(String authorId) async {
    final response = await _dio.get('/author/public/$authorId');
    return Map<String, dynamic>.from(response.data);
  }

  Future<Map<String, dynamic>> updateAuthorProfileInfo({String? avatarUrl, String? bio}) async {
    final response = await _dio.put('/author/profile-info', data: {
      'avatar_url': ?avatarUrl,
      'bio': ?bio,
    });
    return Map<String, dynamic>.from(response.data);
  }

  Future<List<dynamic>> getAuthorBooks() async {
    final response = await _dio.get('/author/books');
    return List<dynamic>.from(response.data ?? const []);
  }

  Future<Map<String, dynamic>> saveAuthorPaymentSettings(String cbeAccount, String telebirrPhone) async {
    final response = await _dio.put('/author/payment-settings', data: {
      'cbe_account': cbeAccount,
      'telebirr_phone': telebirrPhone,
    });
    return response.data;
  }

  Future<Map<String, dynamic>> getAuthorTransactions() async {
    final response = await _dio.get('/author/transactions');
    return response.data;
  }

  Future<Map<String, dynamic>> getAuthorWithdrawals() async {
    final response = await _dio.get('/author/withdrawals');
    return response.data;
  }

  Future<Map<String, dynamic>> requestAuthorWithdrawal(double amount, String channel) async {
    final response = await _dio.post('/author/withdrawals', data: {
      'amount': amount,
      'channel': channel,
    });
    return response.data;
  }

  Future<Map<String, dynamic>> getAuthorReviews() async {
    final response = await _dio.get('/author/reviews');
    return response.data;
  }

  Future<Map<String, dynamic>> replyToReview(int reviewId, String reply) async {
    final response = await _dio.post('/author/reviews/$reviewId/reply', data: {'reply': reply});
    return response.data;
  }

  // --- Author Publishing, Uploads & AI Tools ---
  Future<Map<String, dynamic>> uploadFile(
    String uploadPath,
    String filePath, {
    void Function(int sent, int total)? onProgress,
  }) async {
    final formData = FormData.fromMap({
      'file': await MultipartFile.fromFile(filePath),
    });
    final response = await _dio.post(
      uploadPath,
      data: formData,
      onSendProgress: onProgress,
    );
    return Map<String, dynamic>.from(response.data);
  }

  Future<Map<String, dynamic>> checkCopyright(Map<String, dynamic> payload) async {
    final response = await _dio.post('/books/check-copyright', data: payload);
    return Map<String, dynamic>.from(response.data);
  }

  Future<Map<String, dynamic>> publishBook(Map<String, dynamic> payload) async {
    final response = await _dio.post('/books', data: payload);
    return Map<String, dynamic>.from(response.data);
  }

  Future<Map<String, dynamic>> runAiAssistant({
    required String text,
    required String action,
    String? sourceLang,
    String? targetLang,
    String? tone,
    String? title,
    String? genre,
    String? style,
    bool? includeTitleOverlay,
    int? slotIndex,
  }) async {
    final response = await _dio.post(
      '/ai/writing-assistant',
      data: {
        'text': text,
        'action': action,
        'sourceLang': ?sourceLang,
        'targetLang': ?targetLang,
        'tone': ?tone,
        if (title != null && title.isNotEmpty) 'title': title,
        if (genre != null && genre.isNotEmpty) 'genre': genre,
        'style': ?style,
        'includeTitleOverlay': ?includeTitleOverlay,
        'slotIndex': ?slotIndex,
      },
      options: Options(
        receiveTimeout: action == 'cover' ? const Duration(seconds: 75) : const Duration(seconds: 40),
      ),
    );
    return Map<String, dynamic>.from(response.data);
  }
}

