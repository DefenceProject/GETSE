import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import '../../../core/localization.dart';
import '../../../core/services/url_launcher_helper.dart';
import '../../../core/theme.dart';
import '../providers/library_provider.dart';
import '../../wallet/providers/wallet_provider.dart';
import '../../wallet/screens/wallet_screen.dart';

class PaymentScreen extends StatefulWidget {
  final Map<String, dynamic> book;
  const PaymentScreen({super.key, required this.book});

  @override
  State<PaymentScreen> createState() => _PaymentScreenState();
}

class _PaymentScreenState extends State<PaymentScreen> {
  final TextEditingController _accountController = TextEditingController(text: '0911223344');

  String _selectedProvider = 'Telebirr'; // 'Telebirr' or 'CBE Birr'
  bool _isProcessing = false;
  bool _isSuccess = false;
  String? _errorMessage;
  String? _transactionRef;
  double? _remainingBalance;
  String? _paidMethodLabel;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      Provider.of<WalletProvider>(context, listen: false).fetchWallet();
    });
  }

  @override
  void dispose() {
    _accountController.dispose();
    super.dispose();
  }

  double get _bookPriceTokens {
    final parsed = double.tryParse('${widget.book['price'] ?? 0}') ?? 0.0;
    return parsed < 0 ? 0.0 : parsed;
  }

  void _onProviderChanged(String provider) {
    setState(() {
      _selectedProvider = provider;
      _accountController.text = provider == 'Telebirr' ? '0911223344' : '1000123456789';
    });
  }

  Future<void> _payWithGetseTokens() async {
    setState(() {
      _isProcessing = true;
      _errorMessage = null;
    });

    try {
      final bookId = widget.book['id'] is int
          ? widget.book['id'] as int
          : int.parse(widget.book['id'].toString());

      final wallet = Provider.of<WalletProvider>(context, listen: false);
      final library = Provider.of<LibraryProvider>(context, listen: false);

      final res = await wallet.purchaseBookWithTokens(bookId);
      if (!mounted) return;

      if (res == null) {
        setState(() {
          _errorMessage = wallet.error ?? 'Token purchase failed.';
        });
        return;
      }

      if (res['insufficient'] == true) {
        setState(() {
          _errorMessage = res['message']?.toString() ??
              'Not enough GETSE Tokens. Please deposit via Chapa below.';
        });
        return;
      }

      _transactionRef = res['transaction_ref']?.toString();
      _remainingBalance = double.tryParse('${res['token_balance'] ?? wallet.tokenBalance}');
      _paidMethodLabel = 'GETSE Token Wallet';

      await library.fetchLibrary();
      if (!mounted) return;

      setState(() {
        _isSuccess = true;
      });
    } catch (e) {
      if (mounted) {
        setState(() {
          _errorMessage = e.toString().replaceFirst('Exception: ', '');
        });
      }
    } finally {
      if (mounted) setState(() => _isProcessing = false);
    }
  }

  Future<void> _depositShortfallAndBuy(double shortfall) async {
    final depositAmount = shortfall.ceilToDouble();
    final wallet = Provider.of<WalletProvider>(context, listen: false);

    setState(() {
      _isProcessing = true;
      _errorMessage = null;
    });

    final initRes = await wallet.initiateDeposit(
      amount: depositAmount,
      provider: _selectedProvider.toUpperCase(),
      identifier: _accountController.text.trim(),
    );

    if (!mounted) return;
    setState(() => _isProcessing = false);

    if (initRes == null) {
      setState(() => _errorMessage = wallet.error ?? 'Could not initialize Chapa deposit.');
      return;
    }

    final txRef = (initRes['tx_ref'] ?? '').toString();
    final mode = (initRes['mode'] ?? 'CHAPA_TEST').toString();
    final checkoutUrl = (initRes['checkout_url'] ?? '').toString();
    final chapaNotice = initRes['chapa_notice']?.toString();

    final action = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => Padding(
        padding: EdgeInsets.only(
          left: 20,
          right: 20,
          top: 20,
          bottom: MediaQuery.of(ctx).viewInsets.bottom + 24,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  _selectedProvider == 'Telebirr'
                      ? Icons.phone_android_rounded
                      : Icons.account_balance_rounded,
                  color: AppTheme.primaryColor,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    mode == 'CHAPA_SANDBOX'
                        ? 'Chapa Hosted Checkout (Sandbox)'
                        : 'Chapa Pay Deposit (Test Mode)',
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              'Deposit ${depositAmount.toStringAsFixed(0)} ETB via $_selectedProvider.',
              style: TextStyle(color: Colors.grey.shade700, fontSize: 13),
            ),
            if (chapaNotice != null && chapaNotice.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(
                chapaNotice,
                style: TextStyle(fontSize: 11, color: Colors.orange.shade900),
              ),
            ],
            const SizedBox(height: 12),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: const Color(0xFFF0FDF4),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: Colors.green.shade200),
              ),
              child: Text(
                'Gateway: $mode\nRef: $txRef\nChannel: $_selectedProvider (${_accountController.text.trim()})',
                style: const TextStyle(fontSize: 12, color: Color(0xFF14532D), fontWeight: FontWeight.w600),
              ),
            ),
            if (checkoutUrl.isNotEmpty) ...[
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                decoration: BoxDecoration(
                  color: Colors.grey.shade100,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: Colors.grey.shade300),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.link, size: 16, color: AppTheme.primaryColor),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        checkoutUrl,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 11, color: Colors.grey.shade700),
                      ),
                    ),
                    TextButton(
                      onPressed: () {
                        Clipboard.setData(ClipboardData(text: checkoutUrl));
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(content: Text('Chapa checkout URL copied! Open in browser to pay.')),
                        );
                      },
                      child: const Text('Copy URL', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 16),
            if (mode == 'CHAPA_SANDBOX' && checkoutUrl.isNotEmpty) ...[
              SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.primaryColor,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  icon: const Icon(Icons.open_in_browser_rounded),
                  onPressed: () => openExternalCheckoutUrl(context, checkoutUrl),
                  label: const Text(
                    'Open Chapa Hosted Checkout',
                    style: TextStyle(fontWeight: FontWeight.bold),
                  ),
                ),
              ),
              const SizedBox(height: 8),
            ],
            if (mode != 'CHAPA_SANDBOX')
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.primaryColor,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  onPressed: () => Navigator.pop(ctx, 'test'),
                  child: Text(
                    'Approve Chapa Test Deposit (${depositAmount.toStringAsFixed(0)} ETB) & Buy',
                    style: const TextStyle(fontWeight: FontWeight.bold),
                  ),
                ),
              ),
            if (mode == 'CHAPA_SANDBOX') ...[
              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  icon: const Icon(Icons.verified_outlined),
                  onPressed: () => Navigator.pop(ctx, 'live'),
                  label: const Text('I Paid on Chapa — Verify & Buy'),
                ),
              ),
            ],
          ],
        ),
      ),
    );

    if (action == null || !mounted) return;

    setState(() {
      _isProcessing = true;
      _errorMessage = null;
    });

    final verifyRes = await wallet.verifyDeposit(txRef, testApprove: action != 'live');
    if (!mounted) return;

    if (verifyRes == null) {
      setState(() {
        _isProcessing = false;
        _errorMessage = wallet.error ?? 'Chapa verification failed.';
      });
      return;
    }

    await _payWithGetseTokens();
  }

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context)!;
    final wallet = Provider.of<WalletProvider>(context);
    const primaryGreen = Color(0xFF006400);

    final requiredTokens = _bookPriceTokens;
    final balance = wallet.tokenBalance;
    final hasEnough = balance >= requiredTokens;
    final shortfall = (requiredTokens - balance) > 0 ? (requiredTokens - balance) : 0.0;

    return Scaffold(
      backgroundColor: AppTheme.backgroundColor,
      appBar: AppBar(
        title: Text(loc.translate('checkout')),
        backgroundColor: primaryGreen,
        foregroundColor: Colors.white,
        actions: [
          TextButton.icon(
            onPressed: () {
              Navigator.push(context, MaterialPageRoute(builder: (_) => const WalletScreen()));
            },
            icon: const Icon(Icons.account_balance_wallet_outlined, color: AppTheme.secondaryColor, size: 18),
            label: Text(
              '${balance.toStringAsFixed(0)} Tokens',
              style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
            ),
          ),
        ],
      ),
      body: Padding(
        padding: const EdgeInsets.all(20.0),
        child: _isSuccess
            ? _buildSuccessReceipt(loc)
            : SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Book Summary Card
                    Card(
                      elevation: 0,
                      color: Colors.white,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                        side: BorderSide(color: Colors.grey.shade200),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(16.0),
                        child: Row(
                          children: [
                            Container(
                              width: 55,
                              height: 75,
                              decoration: BoxDecoration(
                                color: primaryGreen.withValues(alpha: 0.1),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: const Icon(Icons.menu_book_rounded, color: primaryGreen, size: 30),
                            ),
                            const SizedBox(width: 14),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    widget.book['title'] ?? '',
                                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    'By ${widget.book['author_name'] ?? 'Author'}${(widget.book['published_at'] ?? '').toString().length >= 10 ? ' · Published ${(widget.book['published_at'] ?? '').toString().substring(0, 10)}' : ''}',
                                    style: TextStyle(color: Colors.grey.shade600, fontSize: 12.5),
                                  ),
                                  const SizedBox(height: 6),
                                  Wrap(
                                    spacing: 8,
                                    runSpacing: 4,
                                    children: [
                                      Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                                        decoration: BoxDecoration(color: const Color(0xFFFEF3C7), borderRadius: BorderRadius.circular(8)),
                                        child: Text(
                                          '⭐ ${(double.tryParse('${widget.book['avg_rating'] ?? 0}') ?? 0).toStringAsFixed(1)} (${widget.book['review_count'] ?? 0})',
                                          style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF92400E)),
                                        ),
                                      ),
                                      Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                                        decoration: BoxDecoration(color: const Color(0xFFECFDF5), borderRadius: BorderRadius.circular(8)),
                                        child: Text(
                                          '${widget.book['total_purchases'] ?? 0} sold',
                                          style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF065F46)),
                                        ),
                                      ),
                                    ],
                                  ),
                                  if ((widget.book['description'] ?? '').toString().trim().isNotEmpty) ...[
                                    const SizedBox(height: 6),
                                    Text(
                                      widget.book['description'].toString().trim(),
                                      maxLines: 3,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(fontSize: 12, color: Colors.grey.shade700, height: 1.35),
                                    ),
                                  ],
                                  const SizedBox(height: 6),
                                  Text(
                                    requiredTokens <= 0
                                        ? 'Free (0 Tokens)'
                                        : '${requiredTokens.toStringAsFixed(0)} GETSE Tokens (${requiredTokens.toStringAsFixed(0)} ETB)',
                                    style: const TextStyle(
                                      fontWeight: FontWeight.bold,
                                      color: primaryGreen,
                                      fontSize: 16,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),

                    const SizedBox(height: 14),

                    // GETSE Token Wallet Balance Banner
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(
                        color: hasEnough ? const Color(0xFFF0FDF4) : const Color(0xFFFFFBEB),
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(
                          color: hasEnough ? Colors.green.shade300 : Colors.amber.shade300,
                        ),
                      ),
                      child: Row(
                        children: [
                          CircleAvatar(
                            backgroundColor: hasEnough ? primaryGreen : Colors.amber.shade700,
                            child: const Icon(Icons.toll_rounded, color: Colors.white),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'Wallet Balance: ${balance.toStringAsFixed(2)} GETSE Tokens',
                                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  hasEnough
                                      ? '1 ETB = 1 Token'
                                      : 'Need ${shortfall.toStringAsFixed(0)} more tokens',
                                  style: TextStyle(fontSize: 12, color: Colors.grey.shade700),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),

                    if (!hasEnough) ...[
                      const SizedBox(height: 20),
                      Text(
                        'Top Up GETSE Tokens via Chapa Pay (${wallet.gatewayMode == 'CHAPA_SANDBOX' ? 'Sandbox' : 'Test Mode'})',
                        style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                      ),
                      const SizedBox(height: 10),
                      _buildProviderCard(
                        title: loc.translate('telebirr'),
                        subtitle: 'Deposit Birr via Telebirr (Chapa Pay)',
                        providerName: 'Telebirr',
                        icon: Icons.phone_android_rounded,
                        brandColor: const Color(0xFF0072CE),
                      ),
                      const SizedBox(height: 10),
                      _buildProviderCard(
                        title: loc.translate('cbe_birr'),
                        subtitle: 'Deposit Birr via CBE Birr (Chapa Pay)',
                        providerName: 'CBE Birr',
                        icon: Icons.account_balance_rounded,
                        brandColor: const Color(0xFF6B2D82),
                      ),
                      const SizedBox(height: 14),
                      Text(
                        _selectedProvider == 'Telebirr'
                            ? loc.translate('phone_number')
                            : loc.translate('cbe_account'),
                        style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                      ),
                      const SizedBox(height: 6),
                      TextField(
                        controller: _accountController,
                        keyboardType: TextInputType.phone,
                        decoration: InputDecoration(
                          prefixIcon: Icon(
                            _selectedProvider == 'Telebirr' ? Icons.phone_rounded : Icons.credit_card_rounded,
                            color: primaryGreen,
                          ),
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                          filled: true,
                          fillColor: Colors.white,
                        ),
                      ),
                    ],

                    if (_errorMessage != null) ...[
                      const SizedBox(height: 16),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: Colors.red.shade50,
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(color: Colors.red.shade200),
                        ),
                        child: Row(
                          children: [
                            const Icon(Icons.error_outline, color: Colors.red, size: 20),
                            const SizedBox(width: 8),
                            Expanded(child: Text(_errorMessage!, style: const TextStyle(color: Colors.red, fontSize: 13))),
                          ],
                        ),
                      ),
                    ],

                    const SizedBox(height: 24),

                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton.icon(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: primaryGreen,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 16),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        onPressed: (_isProcessing || wallet.isProcessing)
                            ? null
                            : () {
                                if (hasEnough) {
                                  _payWithGetseTokens();
                                } else {
                                  _depositShortfallAndBuy(shortfall);
                                }
                              },
                        icon: (_isProcessing || wallet.isProcessing)
                            ? const SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                              )
                            : Icon(hasEnough ? Icons.toll_rounded : Icons.bolt_rounded),
                        label: Text(
                          (_isProcessing || wallet.isProcessing)
                              ? 'Processing...'
                              : hasEnough
                                  ? 'Pay ${requiredTokens.toStringAsFixed(0)} GETSE Tokens'
                                  : 'Deposit ${shortfall.ceil()} ETB via Chapa & Buy',
                          style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                        ),
                      ),
                    ),

                    const SizedBox(height: 12),
                    Center(
                      child: TextButton.icon(
                        onPressed: () {
                          Navigator.push(
                            context,
                            MaterialPageRoute(
                              builder: (_) => WalletScreen(initialDepositAmount: shortfall > 0 ? shortfall : 100),
                            ),
                          );
                        },
                        icon: const Icon(Icons.account_balance_wallet_outlined, size: 18),
                        label: const Text('Open Full GETSE Token Wallet'),
                      ),
                    ),
                  ],
                ),
              ),
      ),
    );
  }

  Widget _buildProviderCard({
    required String title,
    required String subtitle,
    required String providerName,
    required IconData icon,
    required Color brandColor,
  }) {
    final isSelected = _selectedProvider == providerName;

    return GestureDetector(
      onTap: () => _onProviderChanged(providerName),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: isSelected ? brandColor.withValues(alpha: 0.05) : Colors.white,
          border: Border.all(
            color: isSelected ? brandColor : Colors.grey.shade300,
            width: isSelected ? 2 : 1,
          ),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: brandColor.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(icon, color: brandColor, size: 24),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                  const SizedBox(height: 2),
                  Text(subtitle, style: TextStyle(color: Colors.grey.shade600, fontSize: 12)),
                ],
              ),
            ),
            Icon(
              isSelected ? Icons.radio_button_checked : Icons.radio_button_unchecked,
              color: isSelected ? brandColor : Colors.grey.shade400,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSuccessReceipt(AppLocalizations loc) {
    const primaryGreen = Color(0xFF006400);

    return Center(
      child: SingleChildScrollView(
        child: Card(
          color: Colors.white,
          elevation: 2,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
          child: Padding(
            padding: const EdgeInsets.all(24.0),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const CircleAvatar(
                  radius: 36,
                  backgroundColor: Color(0xFFDCFCE7),
                  child: Icon(Icons.check_circle_rounded, size: 50, color: Color(0xFF16A34A)),
                ),
                const SizedBox(height: 16),
                Text(
                  loc.translate('payment_success'),
                  style: const TextStyle(fontSize: 22, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 8),
                Text(
                  loc.translate('payment_successful_msg'),
                  textAlign: TextAlign.center,
                  style: TextStyle(color: Colors.grey.shade700, fontSize: 13),
                ),
                const SizedBox(height: 20),
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: Colors.grey.shade50,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: Colors.grey.shade200),
                  ),
                  child: Column(
                    children: [
                      _receiptRow('Book', widget.book['title'] ?? ''),
                      const Divider(height: 16),
                      _receiptRow('Method', _paidMethodLabel ?? 'GETSE Tokens'),
                      const Divider(height: 16),
                      _receiptRow('Tokens Paid', '${_bookPriceTokens.toStringAsFixed(0)} Tokens', isBold: true),
                      if (_remainingBalance != null) ...[
                        const Divider(height: 16),
                        _receiptRow('Wallet Remaining', '${_remainingBalance!.toStringAsFixed(2)} Tokens'),
                      ],
                      if (_transactionRef != null) ...[
                        const Divider(height: 16),
                        _receiptRow('Txn Ref', _transactionRef!),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 24),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: primaryGreen,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                    ),
                    onPressed: () {
                      Navigator.pop(context);
                    },
                    child: Text(loc.translate('my_books')),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _receiptRow(String label, String value, {bool isBold = false}) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(label, style: TextStyle(color: Colors.grey.shade600, fontSize: 13)),
        Flexible(
          child: Text(
            value,
            textAlign: TextAlign.end,
            style: TextStyle(
              fontWeight: isBold ? FontWeight.bold : FontWeight.w600,
              fontSize: 13,
            ),
          ),
        ),
      ],
    );
  }
}
