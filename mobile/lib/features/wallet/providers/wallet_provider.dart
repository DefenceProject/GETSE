import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import '../../../core/services/api_service.dart';

class WalletProvider with ChangeNotifier {
  final ApiService _api = ApiService();

  double _tokenBalance = 0.0;
  String _gatewayMode = 'CHAPA_TEST_MODE';
  List<dynamic> _transactions = [];
  bool _isLoading = false;
  bool _isProcessing = false;
  String? _error;

  double get tokenBalance => _tokenBalance;
  String get gatewayMode => _gatewayMode;
  List<dynamic> get transactions => _transactions;
  bool get isLoading => _isLoading;
  bool get isProcessing => _isProcessing;
  String? get error => _error;

  String _extractError(dynamic e, String fallback) {
    if (e is DioException && e.response?.data is Map) {
      final msg = (e.response!.data as Map)['message'];
      if (msg != null && msg.toString().isNotEmpty) {
        return msg.toString();
      }
    }
    return fallback;
  }

  Future<void> fetchWallet() async {
    _isLoading = true;
    notifyListeners();
    try {
      final data = await _api.getWallet();
      _tokenBalance = double.tryParse('${data['token_balance'] ?? 0}') ?? 0.0;
      _gatewayMode = (data['gateway_mode'] ?? 'CHAPA_TEST_MODE').toString();
      _transactions = (data['transactions'] as List?) ?? [];
      _error = null;
    } catch (e) {
      _error = _extractError(e, 'Unable to load wallet balance.');
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  Future<Map<String, dynamic>?> initiateDeposit({
    required double amount,
    required String provider,
    String? identifier,
  }) async {
    _isProcessing = true;
    _error = null;
    notifyListeners();
    try {
      final res = await _api.initiateTokenDeposit(amount, provider, identifier: identifier);
      return res;
    } catch (e) {
      _error = _extractError(e, 'Could not start Chapa deposit.');
      return null;
    } finally {
      _isProcessing = false;
      notifyListeners();
    }
  }

  Future<Map<String, dynamic>?> verifyDeposit(String txRef, {bool testApprove = true}) async {
    _isProcessing = true;
    _error = null;
    notifyListeners();
    try {
      final res = await _api.verifyTokenDeposit(txRef, testApprove: testApprove);
      _tokenBalance = double.tryParse('${res['token_balance'] ?? _tokenBalance}') ?? _tokenBalance;
      await fetchWallet();
      return res;
    } catch (e) {
      _error = _extractError(e, 'Could not verify Chapa deposit.');
      return null;
    } finally {
      _isProcessing = false;
      notifyListeners();
    }
  }

  Future<Map<String, dynamic>?> purchaseBookWithTokens(int bookId) async {
    _isProcessing = true;
    _error = null;
    notifyListeners();
    try {
      final res = await _api.purchaseWithTokens(bookId);
      _tokenBalance = double.tryParse('${res['token_balance'] ?? _tokenBalance}') ?? _tokenBalance;
      await fetchWallet();
      return res;
    } catch (e) {
      if (e is DioException && e.response?.statusCode == 402 && e.response?.data is Map) {
        final data = Map<String, dynamic>.from(e.response!.data as Map);
        _tokenBalance = double.tryParse('${data['token_balance'] ?? _tokenBalance}') ?? _tokenBalance;
        _error = data['message']?.toString() ?? 'Insufficient GETSE Tokens.';
        return {'insufficient': true, ...data};
      }
      _error = _extractError(e, 'Token purchase failed.');
      return null;
    } finally {
      _isProcessing = false;
      notifyListeners();
    }
  }
}
