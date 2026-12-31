import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:dio/dio.dart';
import '../../../core/database/local_database.dart';
import '../../../core/services/api_service.dart';
import '../../../core/services/drm_cache_service.dart';

class AuthProvider with ChangeNotifier {
  final ApiService _api = ApiService();

  Map<String, dynamic>? _user;
  String? _token;
  bool _isLoading = false;
  String? _error;
  Locale _locale = const Locale('en');
  ThemeMode _themeMode = ThemeMode.light;

  Map<String, dynamic>? get user => _user;
  String? get token => _token;
  bool get isLoading => _isLoading;
  String? get error => _error;
  bool get isLoggedIn => _token != null;
  bool get isAuthor => (_user?['role'] ?? '').toString().toUpperCase() == 'AUTHOR';
  bool get mustResetPassword => _user?['must_reset_password'] == true;
  Locale get locale => _locale;
  ThemeMode get themeMode => _themeMode;
  bool get isDarkMode => _themeMode == ThemeMode.dark;

  // Check if a token exists on startup
  Future<void> tryAutoLogin() async {
    final prefs = await SharedPreferences.getInstance();
    
    // Load persisted locale and theme mode
    final langCode = prefs.getString('language_code') ?? 'en';
    _locale = Locale(langCode);
    final savedDark = prefs.getBool('dark_mode') ?? false;
    _themeMode = savedDark ? ThemeMode.dark : ThemeMode.light;
    
    final savedToken = prefs.getString('token');
    if (savedToken != null) {
      _token = savedToken;
      final cachedUserRaw = prefs.getString('cached_user');
      if (cachedUserRaw != null && cachedUserRaw.isNotEmpty) {
        try {
          _user = Map<String, dynamic>.from(json.decode(cachedUserRaw) as Map);
        } catch (_) {}
      }
      try {
        _user = await _api.getMe();
        await prefs.setString('cached_user', json.encode(_user));
        notifyListeners();
      } on DioException catch (e) {
        final status = e.response?.statusCode;
        if (status == 401 || status == 403) {
          _token = null;
          _user = null;
          await prefs.remove('token');
          await prefs.remove('cached_user');
        }
        // On network/offline errors, keep saved token & cached user so offline reading works.
      } catch (_) {
        // Keep saved session if offline/unexpected non-auth error.
      }
    }
    notifyListeners();
  }

  Future<void> toggleLanguage() async {
    final prefs = await SharedPreferences.getInstance();
    if (_locale.languageCode == 'en') {
      _locale = const Locale('am');
    } else {
      _locale = const Locale('en');
    }
    await prefs.setString('language_code', _locale.languageCode);
    notifyListeners();
  }

  Future<void> setDarkMode(bool dark) async {
    _themeMode = dark ? ThemeMode.dark : ThemeMode.light;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool('dark_mode', dark);
    notifyListeners();
  }

  Future<void> toggleTheme() async {
    await setDarkMode(!isDarkMode);
  }

  String _handleError(dynamic e, String defaultMessage) {
    debugPrint('API Error: $e');
    if (e is DioException) {
      debugPrint('DioException type: ${e.type}');
      debugPrint('DioException error: ${e.error}');
      debugPrint('DioException response: ${e.response?.data}');
      if (e.type == DioExceptionType.connectionTimeout ||
          e.type == DioExceptionType.receiveTimeout ||
          e.type == DioExceptionType.sendTimeout ||
          e.type == DioExceptionType.connectionError) {
        return 'Cannot connect to server. Please check your internet connection or server IP address settings.';
      }
      if (e.response == null && e.type == DioExceptionType.unknown) {
        return 'Network error: could not reach the server. Please check your internet connection.';
      }
      if (e.response != null && e.response?.data != null) {
        final data = e.response?.data;
        if (data is Map) {
          if (data.containsKey('message')) {
            return data['message'].toString();
          }
        } else if (data is String) {
          try {
            final decoded = json.decode(data);
            if (decoded is Map && decoded.containsKey('message')) {
              return decoded['message'].toString();
            }
          } catch (_) {
            return data;
          }
        }
      }
    }
    return defaultMessage;
  }

  Future<bool> login(String email, String password) async {
    _isLoading = true;
    _error = null;
    notifyListeners();
    try {
      final data = await _api.login(email, password);
      _token = data['token'];
      _user = {
        'id': data['id'],
        'username': data['username'],
        'email': data['email'],
        'role': data['role'],
        'must_reset_password': data['must_reset_password'] ?? false,
      };
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('token', _token!);
      await prefs.setString('cached_user', json.encode(_user));
      _isLoading = false;
      notifyListeners();
      return true;
    } catch (e) {
      _error = _handleError(e, 'Invalid email or password. Please try again.');
      _isLoading = false;
      notifyListeners();
      return false;
    }
  }

  Future<Map<String, dynamic>?> sendRegistrationOtp(String username, String email, String password, String role) async {
    _isLoading = true;
    _error = null;
    notifyListeners();
    try {
      final data = await _api.sendRegistrationOtp(username, email, password, role);
      _isLoading = false;
      notifyListeners();
      return data;
    } catch (e) {
      _error = _handleError(e, 'Could not send verification OTP. Please check your details.');
      _isLoading = false;
      notifyListeners();
      return null;
    }
  }

  Future<bool> register(String username, String email, String password, String role, {required String otp}) async {
    _isLoading = true;
    _error = null;
    notifyListeners();
    try {
      final data = await _api.register(username, email, password, role, otp: otp);
      _token = data['token'];
      _user = {
        'id': data['id'],
        'username': data['username'],
        'email': data['email'],
        'role': data['role'],
        'is_profile_completed': data['is_profile_completed'] ?? false,
      };
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('token', _token!);
      await prefs.setString('cached_user', json.encode(_user));
      _isLoading = false;
      notifyListeners();
      return true;
    } catch (e) {
      _error = _handleError(e, 'Verification or registration failed. Please try again.');
      _isLoading = false;
      notifyListeners();
      return false;
    }
  }

  Future<Map<String, dynamic>?> sendForgotPasswordOtp(String email) async {
    _isLoading = true;
    _error = null;
    notifyListeners();
    try {
      final data = await _api.sendForgotPasswordOtp(email);
      _isLoading = false;
      notifyListeners();
      return data;
    } catch (e) {
      _error = _handleError(e, 'Could not send one-time login OTP.');
      _isLoading = false;
      notifyListeners();
      return null;
    }
  }

  Future<bool> otpLogin(String email, String otp) async {
    _isLoading = true;
    _error = null;
    notifyListeners();
    try {
      final data = await _api.otpLogin(email, otp);
      _token = data['token'];
      _user = {
        'id': data['id'],
        'username': data['username'],
        'email': data['email'],
        'role': data['role'],
        'is_profile_completed': data['is_profile_completed'] ?? false,
        'must_reset_password': data['must_reset_password'] ?? true,
      };
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('token', _token!);
      await prefs.setString('cached_user', json.encode(_user));
      _isLoading = false;
      notifyListeners();
      return true;
    } catch (e) {
      _error = _handleError(e, 'One-time OTP login failed. Check your code and try again.');
      _isLoading = false;
      notifyListeners();
      return false;
    }
  }

  Future<bool> resetPassword(String newPassword) async {
    _isLoading = true;
    _error = null;
    notifyListeners();
    try {
      await _api.resetPassword(newPassword);
      if (_user != null) {
        _user = Map<String, dynamic>.from(_user!)..['must_reset_password'] = false;
      }
      _isLoading = false;
      notifyListeners();
      return true;
    } catch (e) {
      _error = _handleError(e, 'Could not update your password.');
      _isLoading = false;
      notifyListeners();
      return false;
    }
  }

  Future<bool> changePassword(String currentPassword, String newPassword) async {
    _isLoading = true;
    _error = null;
    notifyListeners();
    try {
      await _api.changePassword(currentPassword, newPassword);
      if (_user != null) {
        _user = Map<String, dynamic>.from(_user!)..['must_reset_password'] = false;
      }
      _isLoading = false;
      notifyListeners();
      return true;
    } catch (e) {
      _error = _handleError(e, 'Could not change password.');
      _isLoading = false;
      notifyListeners();
      return false;
    }
  }

  Future<void> logout() async {
    _token = null;
    _user = null;
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove('token');
    await prefs.remove('cached_user');
    await LocalDatabase().deleteAllDrmCachedBooks();
    await DrmCacheService().clearAllDrmCacheFiles();
    notifyListeners();
  }
}
