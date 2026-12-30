import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import '../../../core/services/url_launcher_helper.dart';
import '../../../core/theme.dart';
import '../providers/wallet_provider.dart';

class WalletScreen extends StatefulWidget {
  final double? initialDepositAmount;

  const WalletScreen({super.key, this.initialDepositAmount});

  @override
  State<WalletScreen> createState() => _WalletScreenState();
}

class _WalletScreenState extends State<WalletScreen> {
  final TextEditingController _amountCtrl = TextEditingController();
  final TextEditingController _identifierCtrl = TextEditingController(text: '0911223344');

  String _provider = 'Telebirr'; // 'Telebirr' or 'CBE Birr'
  final List<int> _presets = [50, 100, 250, 500, 1000];

  @override
  void initState() {
    super.initState();
    _amountCtrl.text = (widget.initialDepositAmount != null && widget.initialDepositAmount! > 0)
        ? widget.initialDepositAmount!.ceil().toString()
        : '100';
    WidgetsBinding.instance.addPostFrameCallback((_) {
      Provider.of<WalletProvider>(context, listen: false).fetchWallet();
    });
  }

  @override
  void dispose() {
    _amountCtrl.dispose();
    _identifierCtrl.dispose();
    super.dispose();
  }

  void _selectProvider(String name) {
    setState(() {
      _provider = name;
      _identifierCtrl.text = name == 'Telebirr' ? '0911223344' : '1000123456789';
    });
  }

  Future<void> _startChapaDeposit() async {
    final amount = double.tryParse(_amountCtrl.text.trim()) ?? 0;
    if (amount < 1) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please enter at least 1 ETB to deposit.'), backgroundColor: Colors.red),
      );
      return;
    }

    final wallet = Provider.of<WalletProvider>(context, listen: false);
    final initData = await wallet.initiateDeposit(
      amount: amount,
      provider: _provider.toUpperCase(),
      identifier: _identifierCtrl.text.trim(),
    );

    if (!mounted) return;
    if (initData == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(wallet.error ?? 'Failed to initialize deposit.'), backgroundColor: Colors.red),
      );
      return;
    }

    final txRef = (initData['tx_ref'] ?? '').toString();
    final mode = (initData['mode'] ?? 'CHAPA_TEST').toString();
    final checkoutUrl = (initData['checkout_url'] ?? '').toString();
    final chapaNotice = initData['chapa_notice']?.toString();

    await showModalBottomSheet(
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
                Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: const Color(0xFFE8F5E9),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: const Icon(Icons.verified_user, color: AppTheme.primaryColor),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        mode == 'CHAPA_SANDBOX'
                            ? 'Chapa Hosted Checkout (Sandbox)'
                            : 'Chapa Pay Checkout (Test Mode)',
                        style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                      ),
                      Text(
                        'Mode: $mode • Ref: $txRef',
                        style: TextStyle(fontSize: 11, color: Colors.grey.shade600),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: const Color(0xFFF0FDF4),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: Colors.green.shade200),
              ),
              child: Column(
                children: [
                  _summaryRow('Channel', _provider),
                  const SizedBox(height: 6),
                  _summaryRow('Account / Phone', _identifierCtrl.text.trim()),
                  const SizedBox(height: 6),
                  _summaryRow('Birr Amount', '${amount.toStringAsFixed(2)} ETB'),
                  const Divider(height: 16),
                  _summaryRow('GETSE Tokens Credited', '+${amount.toStringAsFixed(0)} Tokens', bold: true),
                ],
              ),
            ),
            if (chapaNotice != null && chapaNotice.isNotEmpty) ...[
              const SizedBox(height: 10),
              Text(
                chapaNotice,
                style: TextStyle(fontSize: 11, color: Colors.orange.shade900),
              ),
            ],
            if (checkoutUrl.isNotEmpty) ...[
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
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
                          const SnackBar(content: Text('Chapa checkout URL copied! Open in browser to test.')),
                        );
                      },
                      child: const Text('Copy URL', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 12),
            if (mode == 'CHAPA_SANDBOX' && checkoutUrl.isNotEmpty) ...[
              SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.primaryColor,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  icon: const Icon(Icons.open_in_browser_rounded),
                  label: const Text(
                    'Open Chapa Hosted Checkout',
                    style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                  ),
                  onPressed: () => openExternalCheckoutUrl(context, checkoutUrl),
                ),
              ),
              const SizedBox(height: 8),
            ],
            if (mode != 'CHAPA_SANDBOX')
              SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.primaryColor,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  icon: const Icon(Icons.check_circle_outline),
                  label: Text(
                    'Confirm Chapa Test Payment (${amount.toStringAsFixed(0)} ETB)',
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                  ),
                  onPressed: () async {
                    Navigator.pop(ctx);
                    final res = await wallet.verifyDeposit(txRef, testApprove: true);
                    if (!mounted) return;
                    if (res != null) {
                      ScaffoldMessenger.of(context).showSnackBar(
                        SnackBar(
                          content: Text(
                            'Deposited ${amount.toStringAsFixed(0)} GETSE Tokens! Balance: ${wallet.tokenBalance.toStringAsFixed(0)} Tokens',
                          ),
                          backgroundColor: AppTheme.primaryColor,
                        ),
                      );
                    } else {
                      ScaffoldMessenger.of(context).showSnackBar(
                        SnackBar(
                          content: Text(wallet.error ?? 'Verification failed'),
                          backgroundColor: Colors.red,
                        ),
                      );
                    }
                  },
                ),
              ),
            if (mode == 'CHAPA_SANDBOX') ...[
              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  icon: const Icon(Icons.verified_outlined),
                  onPressed: () async {
                    Navigator.pop(ctx);
                    final res = await wallet.verifyDeposit(txRef, testApprove: false);
                    if (!mounted) return;
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(
                        content: Text(
                          res != null
                              ? 'Verified with Chapa Sandbox! Balance: ${wallet.tokenBalance.toStringAsFixed(0)} Tokens'
                              : (wallet.error ?? 'Not yet paid on Chapa'),
                        ),
                        backgroundColor: res != null ? AppTheme.primaryColor : Colors.orange.shade800,
                      ),
                    );
                  },
                  label: const Text('I Paid on Chapa — Verify Deposit'),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _summaryRow(String label, String val, {bool bold = false}) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(label, style: TextStyle(fontSize: 12, color: Colors.grey.shade700)),
        Text(
          val,
          style: TextStyle(
            fontSize: bold ? 15 : 13,
            fontWeight: bold ? FontWeight.w800 : FontWeight.w600,
            color: bold ? AppTheme.primaryColor : Colors.black87,
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final wallet = Provider.of<WalletProvider>(context);

    return Scaffold(
      backgroundColor: AppTheme.backgroundColor,
      appBar: AppBar(
        backgroundColor: AppTheme.primaryColor,
        foregroundColor: Colors.white,
        title: const Text('GETSE Token Wallet', style: TextStyle(fontWeight: FontWeight.w800)),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh, color: Colors.white),
            onPressed: () => wallet.fetchWallet(),
          ),
        ],
      ),
      body: RefreshIndicator(
        color: AppTheme.primaryColor,
        onRefresh: () => wallet.fetchWallet(),
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            // Balance Hero Card
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [Color(0xFF004D00), Color(0xFF006400), Color(0xFF1A8A1A)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.circular(18),
                boxShadow: [
                  BoxShadow(
                    color: AppTheme.primaryColor.withValues(alpha: 0.25),
                    blurRadius: 12,
                    offset: const Offset(0, 6),
                  ),
                ],
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text(
                        'AVAILABLE BALANCE',
                        style: TextStyle(
                          color: Color(0xFFD8F3DC),
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          letterSpacing: 1,
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.16),
                          borderRadius: BorderRadius.circular(20),
                        ),
                        child: const Text(
                          '1 ETB = 1 Token',
                          style: TextStyle(color: AppTheme.secondaryColor, fontSize: 11, fontWeight: FontWeight.w800),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(
                        wallet.tokenBalance.toStringAsFixed(2),
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 34,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                      const SizedBox(width: 8),
                      const Padding(
                        padding: EdgeInsets.only(bottom: 5),
                        child: Text(
                          'GETSE Tokens',
                          style: TextStyle(color: AppTheme.secondaryColor, fontSize: 15, fontWeight: FontWeight.w700),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'Chapa (${wallet.gatewayMode}) • 1 ETB = 1 Token',
                    style: const TextStyle(color: Colors.white70, fontSize: 11),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 20),

            // Deposit Card
            Card(
              color: Colors.white,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
              elevation: 2,
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Row(
                      children: [
                        Icon(Icons.add_card_rounded, color: AppTheme.primaryColor),
                        SizedBox(width: 8),
                        Text(
                          'Deposit Birr as GETSE Tokens',
                          style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: _presets.map((amt) {
                        final selected = _amountCtrl.text.trim() == '$amt';
                        return ChoiceChip(
                          label: Text('$amt ETB'),
                          selected: selected,
                          selectedColor: AppTheme.primaryColor,
                          labelStyle: TextStyle(
                            color: selected ? Colors.white : Colors.black87,
                            fontWeight: FontWeight.bold,
                            fontSize: 12,
                          ),
                          onSelected: (_) => setState(() => _amountCtrl.text = '$amt'),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _amountCtrl,
                      keyboardType: TextInputType.number,
                      onChanged: (_) => setState(() {}),
                      decoration: InputDecoration(
                        labelText: 'Deposit Amount (ETB)',
                        suffixText: '= ${_amountCtrl.text.isEmpty ? '0' : _amountCtrl.text} Tokens',
                        suffixStyle: const TextStyle(color: AppTheme.primaryColor, fontWeight: FontWeight.bold),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                      ),
                    ),
                    const SizedBox(height: 14),
                    const Text('Choose Ethiopian Payment Method', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Expanded(
                          child: _MethodButton(
                            label: 'Telebirr',
                            icon: Icons.phone_android_rounded,
                            color: const Color(0xFF0072CE),
                            selected: _provider == 'Telebirr',
                            onTap: () => _selectProvider('Telebirr'),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: _MethodButton(
                            label: 'CBE Birr',
                            icon: Icons.account_balance_rounded,
                            color: const Color(0xFF6B2D82),
                            selected: _provider == 'CBE Birr',
                            onTap: () => _selectProvider('CBE Birr'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _identifierCtrl,
                      keyboardType: TextInputType.phone,
                      decoration: InputDecoration(
                        labelText: _provider == 'Telebirr' ? 'Telebirr Phone Number' : 'CBE Birr Account / Phone',
                        prefixIcon: Icon(
                          _provider == 'Telebirr' ? Icons.phone : Icons.account_balance,
                          color: AppTheme.primaryColor,
                        ),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                      ),
                    ),
                    const SizedBox(height: 16),
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton.icon(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppTheme.primaryColor,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        onPressed: wallet.isProcessing ? null : _startChapaDeposit,
                        icon: wallet.isProcessing
                            ? const SizedBox(
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                              )
                            : const Icon(Icons.bolt_rounded),
                        label: Text(
                          wallet.isProcessing
                              ? 'Processing...'
                              : 'Deposit via Chapa Pay (${wallet.gatewayMode == 'CHAPA_SANDBOX' ? 'Sandbox' : 'Test Mode'})',
                          style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),

            const SizedBox(height: 22),
            const Text(
              'Token Activity',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: Color(0xFF14532D)),
            ),
            const SizedBox(height: 8),

            if (wallet.isLoading && wallet.transactions.isEmpty)
              const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()))
            else if (wallet.transactions.isEmpty)
              Card(
                color: Colors.white,
                child: Padding(
                  padding: const EdgeInsets.all(20),
                  child: Text(
                    'No transactions yet.',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: Colors.grey.shade600, fontSize: 13),
                  ),
                ),
              )
            else
              ...wallet.transactions.map((tx) {
                final isDeposit = tx['tx_type'] == 'DEPOSIT';
                final tokens = double.tryParse('${tx['tokens'] ?? tx['amount'] ?? 0}') ?? 0;
                final status = (tx['status'] ?? 'PENDING').toString();
                final title = isDeposit
                    ? 'Deposit via ${tx['provider'] ?? 'Chapa'}'
                    : (tx['book_title'] ?? tx['meta_note'] ?? 'Book Purchase').toString();

                return Card(
                  color: Colors.white,
                  margin: const EdgeInsets.only(bottom: 8),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  child: ListTile(
                    leading: CircleAvatar(
                      backgroundColor: isDeposit ? Colors.green.shade50 : Colors.amber.shade50,
                      child: Icon(
                        isDeposit ? Icons.south_west_rounded : Icons.menu_book_rounded,
                        color: isDeposit ? AppTheme.primaryColor : const Color(0xFFB45309),
                        size: 20,
                      ),
                    ),
                    title: Text(title, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14)),
                    subtitle: Text(
                      '${tx['tx_ref'] ?? ''} • $status',
                      style: TextStyle(fontSize: 11, color: Colors.grey.shade600),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    trailing: Text(
                      '${isDeposit ? '+' : '-'}${tokens.toStringAsFixed(0)} Tokens',
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 14,
                        color: isDeposit ? const Color(0xFF15803D) : const Color(0xFFB91C1C),
                      ),
                    ),
                  ),
                );
              }),
          ],
        ),
      ),
    );
  }
}

class _MethodButton extends StatelessWidget {
  final String label;
  final IconData icon;
  final Color color;
  final bool selected;
  final VoidCallback onTap;

  const _MethodButton({
    required this.label,
    required this.icon,
    required this.color,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(10),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 10),
        decoration: BoxDecoration(
          color: selected ? color.withValues(alpha: 0.08) : Colors.grey.shade50,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: selected ? color : Colors.grey.shade300, width: selected ? 2 : 1),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, color: color, size: 18),
            const SizedBox(width: 6),
            Text(
              label,
              style: TextStyle(
                fontWeight: FontWeight.bold,
                fontSize: 13,
                color: selected ? color : Colors.black87,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
