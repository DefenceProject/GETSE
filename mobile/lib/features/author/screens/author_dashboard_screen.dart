import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../../core/services/api_service.dart';
import '../../../core/services/url_launcher_helper.dart';
import '../../../core/theme.dart';
import '../../../core/widgets/app_drawer.dart';
import '../../../core/widgets/responsive.dart';
import '../../auth/providers/auth_provider.dart';
import '../../auth/screens/login_screen.dart';
import '../../library/screens/library_screen.dart';
import '../../profile/providers/notification_provider.dart';
import '../../profile/screens/notifications_screen.dart';
import '../../settings/screens/settings_screen.dart';
import '../../help/screens/help_screen.dart';
import '../widgets/author_publish_tab.dart';
import '../widgets/author_ai_tab.dart';

class AuthorDashboardScreen extends StatefulWidget {
  const AuthorDashboardScreen({super.key});

  @override
  State<AuthorDashboardScreen> createState() => _AuthorDashboardScreenState();
}

class _AuthorDashboardScreenState extends State<AuthorDashboardScreen> with SingleTickerProviderStateMixin {
  final ApiService _api = ApiService();
  late TabController _tabController;

  bool _loading = true;
  bool _savingPayout = false;
  bool _submittingWithdrawal = false;
  Map<String, dynamic> _summary = {};
  Map<String, dynamic> _withdrawBalance = {'available_balance': 0, 'pending_total': 0, 'paid_total': 0};
  List<dynamic> _withdrawals = [];
  String _withdrawChannel = 'TELEBIRR';
  List<dynamic> _myBooks = [];
  List<dynamic> _transactions = [];
  List<dynamic> _reviewBooks = [];
  int _totalReviews = 0;
  Map<String, dynamic> _marketPolicy = {'max_book_price': 500, 'tax_rate_pct': 15};
  bool _hasPayoutConfigured = false;
  bool _faydaVerified = false;
  String? _faydaVerifiedName;
  String? _faydaFanMasked;
  String _faydaMode = 'TEST';
  bool _startingFayda = false;

  final TextEditingController _cbeCtrl = TextEditingController();
  final TextEditingController _telebirrCtrl = TextEditingController();
  final TextEditingController _withdrawAmountCtrl = TextEditingController();
  final TextEditingController _bioCtrl = TextEditingController();
  String _avatarUrl = '';
  bool _uploadingAvatar = false;
  bool _savingProfileInfo = false;
  final ValueNotifier<Map<String, String>?> _publishPrefillNotifier = ValueNotifier(null);

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 5, vsync: this);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _loadAuthorData();
    });
  }

  @override
  void dispose() {
    _tabController.dispose();
    _cbeCtrl.dispose();
    _telebirrCtrl.dispose();
    _withdrawAmountCtrl.dispose();
    _bioCtrl.dispose();
    _publishPrefillNotifier.dispose();
    super.dispose();
  }

  Future<void> _loadAuthorData() async {
    setState(() => _loading = true);
    final notif = Provider.of<NotificationProvider>(context, listen: false);
    try {
      final results = await Future.wait([
        _api.getAuthorProfile().catchError((_) => <String, dynamic>{}),
        _api.getAuthorTransactions().catchError((_) => <String, dynamic>{}),
        _api.getAuthorReviews().catchError((_) => <String, dynamic>{}),
        _api.getMarketPolicy().catchError((_) => <String, dynamic>{'max_book_price': 500, 'tax_rate_pct': 15}),
        _api.getAuthorBooks().catchError((_) => <dynamic>[]),
        _api.getAuthorWithdrawals().catchError((_) => <String, dynamic>{}),
        _api.getFaydaStatus().catchError((_) => <String, dynamic>{}),
        notif.fetchNotifications().catchError((_) {}),
      ]);

      final profile = results[0] as Map<String, dynamic>;
      final txns = results[1] as Map<String, dynamic>;
      final revs = results[2] as Map<String, dynamic>;
      final policy = results[3] as Map<String, dynamic>;
      final myBooks = results[4] as List<dynamic>;
      final wData = results[5] as Map<String, dynamic>;
      final fayda = results[6] as Map<String, dynamic>;

      if (!mounted) return;
      setState(() {
        _hasPayoutConfigured = profile['has_payout_configured'] == true;
        _faydaVerified = profile['fayda_verified'] == true || fayda['fayda_verified'] == true;
        _faydaVerifiedName = (fayda['fayda_verified_name'] ?? profile['fayda_verified_name'])?.toString();
        _faydaFanMasked = (fayda['fayda_fan_masked'] ?? profile['fayda_fan_masked'])?.toString();
        _faydaMode = (fayda['mode'] ?? 'TEST').toString();
        _cbeCtrl.text = (profile['cbe_account'] ?? '').toString();
        _telebirrCtrl.text = (profile['telebirr_phone'] ?? '').toString();
        _avatarUrl = (profile['avatar_url'] ?? '').toString();
        _bioCtrl.text = (profile['bio'] ?? '').toString();

        _summary = (txns['summary'] as Map<String, dynamic>?) ?? {};
        _transactions = (txns['transactions'] as List?) ?? [];
        _myBooks = myBooks;

        final bal = wData['balance'] as Map<String, dynamic>?;
        if (bal != null) _withdrawBalance = bal;
        _withdrawals = (wData['withdrawals'] as List?) ?? [];

        _reviewBooks = (revs['books'] as List?) ?? [];
        _totalReviews = (revs['total'] as int?) ?? 0;

        if (policy.isNotEmpty) _marketPolicy = policy;
      });
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _savePayoutSettings() async {
    final cbe = _cbeCtrl.text.trim();
    final phone = _telebirrCtrl.text.trim().replaceAll(RegExp(r'\s+'), '');

    if (!RegExp(r'^\d{10,20}$').hasMatch(cbe)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please enter a valid CBE Bank Account number (10-20 digits).'), backgroundColor: Colors.red),
      );
      return;
    }
    if (!RegExp(r'^(09|07|\+?251[79])\d{8}$').hasMatch(phone)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please enter a valid Ethiopian phone number (09XXXXXXXX or 07XXXXXXXX).'), backgroundColor: Colors.red),
      );
      return;
    }

    setState(() => _savingPayout = true);
    try {
      await _api.saveAuthorPaymentSettings(cbe, phone);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Phone number & CBE account saved! You can now publish books.'),
          backgroundColor: AppTheme.primaryColor,
        ),
      );
      await _loadAuthorData();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to save settings: $e'), backgroundColor: Colors.red),
      );
    } finally {
      if (mounted) setState(() => _savingPayout = false);
    }
  }

  Future<void> _openReplyDialog(int reviewId, String readerName, String bookTitle) async {
    final ctrl = TextEditingController();
    final submitted = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Reply to $readerName'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Book: $bookTitle', style: TextStyle(fontSize: 12, color: Colors.grey.shade600)),
            const SizedBox(height: 10),
            TextField(
              controller: ctrl,
              maxLines: 3,
              decoration: const InputDecoration(
                hintText: 'Write your author response...',
                border: OutlineInputBorder(),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, ctrl.text.trim()),
            child: const Text('Send Reply'),
          ),
        ],
      ),
    );
    ctrl.dispose();

    if (submitted == null || submitted.isEmpty) return;
    try {
      await _api.replyToReview(reviewId, submitted);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Reply sent to reader!'), backgroundColor: AppTheme.primaryColor),
      );
      _loadAuthorData();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Reply failed: $e'), backgroundColor: Colors.red),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = Provider.of<AuthProvider>(context);
    final notif = Provider.of<NotificationProvider>(context);
    final username = (auth.user?['username'] ?? 'Author').toString();

    return Scaffold(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      drawer: const AppDrawer(isAuthorDashboard: true),
      appBar: AppBar(
        backgroundColor: Theme.of(context).appBarTheme.backgroundColor ?? AppTheme.primaryColor,
        foregroundColor: Colors.white,
        centerTitle: false,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Author Dashboard', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 18)),
            Text(username, style: const TextStyle(fontSize: 12, color: Color(0xFFD8F3DC))),
          ],
        ),
        actions: [
          TextButton.icon(
            onPressed: () {
              Navigator.pushReplacement(
                context,
                MaterialPageRoute(builder: (_) => const LibraryScreen()),
              );
            },
            icon: const Icon(Icons.menu_book_outlined, color: AppTheme.secondaryColor, size: 18),
            label: const Text('Reader', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 12)),
          ),
          Stack(
            alignment: Alignment.center,
            children: [
              IconButton(
                icon: const Icon(Icons.notifications_none_rounded, color: Colors.white),
                onPressed: () {
                  Navigator.push(context, MaterialPageRoute(builder: (_) => const NotificationsScreen()));
                },
              ),
              if (notif.unreadCount > 0)
                Positioned(
                  right: 8,
                  top: 8,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                    decoration: BoxDecoration(color: AppTheme.accentColor, borderRadius: BorderRadius.circular(10)),
                    child: Text(
                      '${notif.unreadCount}',
                      style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.bold),
                    ),
                  ),
                ),
            ],
          ),
          IconButton(
            icon: const Icon(Icons.help_outline_rounded, color: Colors.white),
            tooltip: 'Help & Support',
            onPressed: () {
              Navigator.push(context, MaterialPageRoute(builder: (_) => const HelpScreen()));
            },
          ),
          IconButton(
            icon: const Icon(Icons.settings_outlined, color: Colors.white),
            tooltip: 'Settings (Password & Theme)',
            onPressed: () {
              Navigator.push(context, MaterialPageRoute(builder: (_) => const SettingsScreen()));
            },
          ),
          IconButton(
            icon: const Icon(Icons.logout, color: Colors.white),
            tooltip: 'Logout',
            onPressed: () async {
              await auth.logout();
              if (!context.mounted) return;
              Navigator.pushAndRemoveUntil(
                context,
                MaterialPageRoute(builder: (_) => const LoginScreen()),
                (_) => false,
              );
            },
          ),
        ],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(50),
          child: TabBar(
            controller: _tabController,
            isScrollable: true,
            tabAlignment: TabAlignment.start,
            labelColor: Colors.white,
            unselectedLabelColor: const Color(0xFFD8F3DC),
            indicatorColor: AppTheme.secondaryColor,
            indicatorWeight: 3.5,
            labelStyle: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
            tabs: [
              const Tab(text: 'Sales & Earnings'),
              const Tab(text: 'Publish Book'),
              const Tab(text: 'AI Tools'),
              Tab(text: 'Reviews ($_totalReviews)'),
              const Tab(text: 'Withdraw & Payouts'),
            ],
          ),
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : TabBarView(
              controller: _tabController,
              children: [
                _buildOverviewTab(),
                AuthorPublishTab(
                  api: _api,
                  hasPayoutConfigured: _hasPayoutConfigured,
                  marketPolicy: _marketPolicy,
                  prefillNotifier: _publishPrefillNotifier,
                  onGoToPayouts: () => _tabController.animateTo(4),
                  onPublished: () {
                    _loadAuthorData();
                    _tabController.animateTo(0);
                  },
                ),
                AuthorAiTab(
                  api: _api,
                  onApplyToPublish: (prefill) {
                    _publishPrefillNotifier.value = prefill;
                    _tabController.animateTo(1);
                  },
                ),
                _buildReviewsTab(),
                _buildPayoutsTab(),
              ],
            ),
    );
  }

  Widget _buildOverviewTab() {
    final maxCap = double.tryParse('${_marketPolicy['max_book_price'] ?? 500}')?.toStringAsFixed(0) ?? '500';
    final taxPct = double.tryParse('${_marketPolicy['tax_rate_pct'] ?? 15}')?.toStringAsFixed(0) ?? '15';

    return RefreshIndicator(
      color: AppTheme.primaryColor,
      onRefresh: _loadAuthorData,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (!_hasPayoutConfigured)
            Card(
              color: const Color(0xFFFEF3C7),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              margin: const EdgeInsets.only(bottom: 14),
              child: ListTile(
                leading: const Icon(Icons.warning_amber_rounded, color: Color(0xFFB45309)),
                title: const Text('Payout Setup Incomplete', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14)),
                subtitle: const Text('Add CBE & Telebirr in Payouts.'),
                trailing: TextButton(
                  onPressed: () => _tabController.animateTo(4),
                  child: const Text('Set Up →'),
                ),
              ),
            ),

          // Mobile Studio Quick Actions Banner
          Container(
            padding: const EdgeInsets.all(14),
            margin: const EdgeInsets.only(bottom: 16),
            decoration: BoxDecoration(
              color: const Color(0xFFF0FDF4),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: Colors.green.shade200),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Max $maxCap ETB (+$taxPct% tax)',
                  style: const TextStyle(fontSize: 12, color: Color(0xFF14532D), fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: ElevatedButton.icon(
                        onPressed: () => _tabController.animateTo(1),
                        icon: const Icon(Icons.publish, size: 16),
                        label: const Text('Publish Book', style: TextStyle(fontSize: 12)),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () => _tabController.animateTo(2),
                        icon: const Icon(Icons.auto_awesome, size: 16),
                        label: const Text('AI Studio', style: TextStyle(fontSize: 12)),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () => _tabController.animateTo(4),
                        icon: const Icon(Icons.payments_outlined, size: 16),
                        label: const Text('Withdraw', style: TextStyle(fontSize: 12)),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),

          // KPI Grid
          LayoutBuilder(
            builder: (context, constraints) {
              final cols = Responsive.kpiGridColumns(constraints.maxWidth);
              final ratio = Responsive.kpiAspectRatio(context, constraints.maxWidth);
              return GridView.count(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                crossAxisCount: cols,
                childAspectRatio: ratio,
                crossAxisSpacing: 10,
                mainAxisSpacing: 10,
                children: [
                  _kpiCard('Author Earnings (93%)', '${_summary['author_earnings'] ?? '0.00'} ETB', const Color(0xFF16A34A)),
                  _kpiCard('Gross Sales', '${_summary['total_revenue'] ?? '0.00'} ETB', AppTheme.primaryColor),
                  _kpiCard('Copies Sold', '${_summary['total_sales'] ?? 0}', const Color(0xFF0284C7)),
                  _kpiCard('Platform Fee (7%)', '${_summary['admin_commission'] ?? '0.00'} ETB', const Color(0xFFE11D48)),
                ],
              );
            },
          ),

          const SizedBox(height: 20),
          Text(
            'My Submitted Books (${_myBooks.length})',
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: Color(0xFF14532D)),
          ),
          const SizedBox(height: 8),
          if (_myBooks.isEmpty)
            Card(
              color: Colors.white,
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Text('No books submitted yet.', style: TextStyle(color: Colors.grey.shade600)),
              ),
            )
          else
            ..._myBooks.map((b) {
              final st = (b['copyright_status'] ?? 'APPROVED').toString();
              final isApproved = st == 'APPROVED';
              final isFlagged = st == 'FLAGGED';
              final isPending = st == 'PENDING';
              final badgeColor = isApproved
                  ? const Color(0xFF166534)
                  : isFlagged
                      ? const Color(0xFF854D0E)
                      : isPending
                          ? const Color(0xFF1E40AF)
                          : const Color(0xFF991B1B);
              final badgeBg = isApproved
                  ? const Color(0xFFDCFCE7)
                  : isFlagged
                      ? const Color(0xFFFEF9C3)
                      : isPending
                          ? const Color(0xFFDBEAFE)
                          : const Color(0xFFFEE2E2);
              final label = isApproved
                  ? 'LIVE'
                  : isFlagged
                      ? 'FLAGGED'
                      : isPending
                          ? 'PENDING'
                          : 'BLOCKED';
              final note = (b['admin_review_notes'] ?? '').toString();
              return Card(
                color: Colors.white,
                margin: const EdgeInsets.only(bottom: 8),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                child: ListTile(
                  title: Text('${b['title'] ?? 'Book'}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14)),
                  subtitle: Text(
                    note.isNotEmpty
                        ? 'Admin: $note'
                        : isPending
                            ? 'Checks passed — awaiting Admin approval'
                            : isFlagged
                                ? 'Flagged for Admin review (Risk ${b['copyright_score'] ?? 0}%)'
                                : '${b['language'] ?? ''} • ${b['is_free'] == true ? 'Free' : '${b['price']} ETB'}',
                    style: const TextStyle(fontSize: 12),
                  ),
                  trailing: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                    decoration: BoxDecoration(color: badgeBg, borderRadius: BorderRadius.circular(8)),
                    child: Text(label, style: TextStyle(color: badgeColor, fontWeight: FontWeight.w800, fontSize: 10.5)),
                  ),
                ),
              );
            }),

          const SizedBox(height: 20),
          Text(
            'Recent Book Sales (${_transactions.length})',
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: Color(0xFF14532D)),
          ),
          const SizedBox(height: 8),

          if (_transactions.isEmpty)
            Card(
              color: Colors.white,
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Text(
                  'No sales recorded yet.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: Colors.grey.shade600),
                ),
              ),
            )
          else
            ..._transactions.map((t) {
              final amt = double.tryParse('${t['price'] ?? 0}') ?? 0;
              final earn = double.tryParse('${t['author_amount'] ?? amt * 0.93}') ?? 0;
              return Card(
                color: Colors.white,
                margin: const EdgeInsets.only(bottom: 8),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                child: ListTile(
                  leading: const CircleAvatar(
                    backgroundColor: Color(0xFFE8F5E9),
                    child: Icon(Icons.menu_book_rounded, color: AppTheme.primaryColor),
                  ),
                  title: Text('${t['book_title'] ?? 'Book'}', style: const TextStyle(fontWeight: FontWeight.bold)),
                  subtitle: Text('Buyer: ${t['buyer_name'] ?? 'Reader'} • ${t['provider'] ?? 'GETSE_TOKEN'}'),
                  trailing: Text(
                    '+${earn.toStringAsFixed(2)} ETB',
                    style: const TextStyle(fontWeight: FontWeight.w800, color: Color(0xFF16A34A)),
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }

  Widget _kpiCard(String label, String value, Color accent) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: Theme.of(context).cardColor,
        borderRadius: BorderRadius.circular(10),
        border: Border(left: BorderSide(color: accent, width: 3.5)),
        boxShadow: [
          BoxShadow(color: Colors.black.withValues(alpha: 0.04), blurRadius: 4, offset: const Offset(0, 1)),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(value, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: accent), maxLines: 1, overflow: TextOverflow.ellipsis),
          const SizedBox(height: 2),
          Text(label, style: TextStyle(fontSize: 10.5, color: Colors.grey.shade600, fontWeight: FontWeight.w600), maxLines: 1, overflow: TextOverflow.ellipsis),
        ],
      ),
    );
  }

  Widget _buildReviewsTab() {
    if (_reviewBooks.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text('No reader reviews yet.', style: TextStyle(color: Colors.grey.shade600, fontSize: 15)),
        ),
      );
    }

    return RefreshIndicator(
      color: AppTheme.primaryColor,
      onRefresh: _loadAuthorData,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _reviewBooks.length,
        itemBuilder: (ctx, i) {
          final b = _reviewBooks[i] as Map<String, dynamic>;
          final reviews = (b['reviews'] as List?) ?? [];
          final bookTitle = (b['book_title'] ?? 'Book').toString();

          return Card(
            color: Colors.white,
            margin: const EdgeInsets.only(bottom: 14),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(bookTitle, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16, color: AppTheme.primaryColor)),
                  const Divider(),
                  ...reviews.map((r) {
                    final rating = int.tryParse('${r['rating'] ?? 5}') ?? 5;
                    final revId = int.tryParse('${r['id'] ?? 0}') ?? 0;
                    final readerName = (r['reader_name'] ?? 'Reader').toString();
                    final reply = r['reply']?.toString();

                    return Container(
                      margin: const EdgeInsets.only(bottom: 10),
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: const Color(0xFFF9FAFB),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text(readerName, style: const TextStyle(fontWeight: FontWeight.bold)),
                              Row(
                                children: List.generate(
                                  5,
                                  (idx) => Icon(idx < rating ? Icons.star : Icons.star_border, size: 14, color: Colors.amber.shade700),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Text('${r['comment'] ?? ''}', style: const TextStyle(fontSize: 13)),
                          if (reply != null && reply.isNotEmpty)
                            Container(
                              margin: const EdgeInsets.only(top: 6),
                              padding: const EdgeInsets.all(8),
                              decoration: BoxDecoration(
                                color: const Color(0xFFF0FDF4),
                                borderRadius: BorderRadius.circular(8),
                                border: const Border(left: BorderSide(color: AppTheme.primaryColor, width: 3)),
                              ),
                              child: Text('Your Reply: $reply', style: const TextStyle(fontSize: 12, color: Color(0xFF14532D))),
                            )
                          else if (revId > 0)
                            Align(
                              alignment: Alignment.centerRight,
                              child: TextButton(
                                onPressed: () => _openReplyDialog(revId, readerName, bookTitle),
                                child: const Text('Reply'),
                              ),
                            ),
                        ],
                      ),
                    );
                  }),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Future<void> _submitWithdrawal() async {
    final amt = double.tryParse(_withdrawAmountCtrl.text.trim()) ?? 0;
    if (amt < 1) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Minimum withdrawal is 1.00 ETB.'), backgroundColor: Colors.red),
      );
      return;
    }

    setState(() => _submittingWithdrawal = true);
    try {
      final res = await _api.requestAuthorWithdrawal(amt, _withdrawChannel);
      if (!mounted) return;
      _withdrawAmountCtrl.clear();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text((res['message'] ?? 'Withdrawal request submitted!').toString()),
          backgroundColor: AppTheme.primaryColor,
        ),
      );
      await _loadAuthorData();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Withdrawal failed: $e'), backgroundColor: Colors.red),
      );
    } finally {
      if (mounted) setState(() => _submittingWithdrawal = false);
    }
  }

  Future<void> _startFaydaVerification() async {
    setState(() => _startingFayda = true);
    try {
      final res = await _api.initiateFaydaVerification();
      final url = (res['authorize_url'] ?? '').toString();
      if (!mounted) return;
      if (url.isNotEmpty) {
        await openExternalCheckoutUrl(context, url);
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Complete Fayda verification in the browser, then tap Refresh Status.')),
        );
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not start Fayda verification: $e'), backgroundColor: Colors.red),
      );
    } finally {
      if (mounted) setState(() => _startingFayda = false);
    }
  }

  Future<void> _pickAndUploadAvatar() async {
    try {
      final result = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: const ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'heic', 'heif', 'avif'],
      );
      if (result == null || result.files.isEmpty) return;
      final path = result.files.single.path;
      if (path == null || path.isEmpty) return;

      setState(() => _uploadingAvatar = true);
      final uploaded = await _api.uploadFile('/upload/image', path);
      final url = (uploaded['url'] ?? '').toString();
      if (url.isNotEmpty) {
        if (!mounted) return;
        setState(() => _avatarUrl = url);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Profile picture uploaded! Tap Save Profile to publish.'),
            backgroundColor: AppTheme.primaryColor,
          ),
        );
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Upload failed: $e'), backgroundColor: Colors.red),
      );
    } finally {
      if (mounted) setState(() => _uploadingAvatar = false);
    }
  }

  Future<void> _savePublicProfileInfo() async {
    setState(() => _savingProfileInfo = true);
    try {
      await _api.updateAuthorProfileInfo(
        avatarUrl: _avatarUrl.trim(),
        bio: _bioCtrl.text.trim(),
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Author profile photo & bio saved!'),
          backgroundColor: AppTheme.primaryColor,
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not save profile: $e'), backgroundColor: Colors.red),
      );
    } finally {
      if (mounted) setState(() => _savingProfileInfo = false);
    }
  }

  Widget _buildPublicProfileCard() {
    final resolved = ApiService.resolveMediaUrl(_avatarUrl);
    final hasImage = resolved.startsWith('http://') || resolved.startsWith('https://');
    final auth = Provider.of<AuthProvider>(context, listen: false);
    final username = (auth.user?['username'] ?? 'A').toString();
    final initials = username.isNotEmpty ? username[0].toUpperCase() : 'A';

    return Card(
      color: Theme.of(context).cardColor,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      margin: const EdgeInsets.only(bottom: 16),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Author Profile & Bio', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
            const SizedBox(height: 4),
            Text(
              'Shown when readers tap your name on any of your books.',
              style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                CircleAvatar(
                  radius: 32,
                  backgroundColor: AppTheme.primaryColor,
                  backgroundImage: hasImage ? NetworkImage(resolved) : null,
                  child: hasImage
                      ? null
                      : Text(
                          initials,
                          style: const TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.w800),
                        ),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      OutlinedButton.icon(
                        onPressed: _uploadingAvatar ? null : _pickAndUploadAvatar,
                        icon: _uploadingAvatar
                            ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2))
                            : const Icon(Icons.photo_camera_outlined, size: 18),
                        label: Text(_uploadingAvatar ? 'Uploading...' : 'Upload Photo'),
                      ),
                      if (_avatarUrl.isNotEmpty)
                        TextButton(
                          onPressed: () => setState(() => _avatarUrl = ''),
                          child: const Text('Remove', style: TextStyle(color: Colors.red)),
                        ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              'Supports PNG, JPEG, WEBP, GIF, BMP, HEIC & AVIF (max 10 MB)',
              style: TextStyle(fontSize: 11, color: Colors.grey.shade600),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _bioCtrl,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'Author Biography',
                hintText: 'Write a short bio about yourself and your books...',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton.icon(
                onPressed: _savingProfileInfo ? null : _savePublicProfileInfo,
                icon: const Icon(Icons.save_outlined, size: 18),
                label: Text(_savingProfileInfo ? 'Saving...' : 'Save Profile & Bio'),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildPayoutsTab() {
    final available = double.tryParse('${_withdrawBalance['available_balance'] ?? 0}') ?? 0.0;
    final pending = double.tryParse('${_withdrawBalance['pending_total'] ?? 0}') ?? 0.0;
    final paid = double.tryParse('${_withdrawBalance['paid_total'] ?? 0}') ?? 0.0;

    return RefreshIndicator(
      color: AppTheme.primaryColor,
      onRefresh: _loadAuthorData,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _buildPublicProfileCard(),
          Card(
            color: Colors.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
            margin: const EdgeInsets.only(bottom: 16),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Withdraw Royalties', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(child: _kpiCard('Available', '${available.toStringAsFixed(2)} ETB', const Color(0xFF16A34A))),
                      const SizedBox(width: 8),
                      Expanded(child: _kpiCard('Pending', '${pending.toStringAsFixed(2)} ETB', const Color(0xFFD97706))),
                      const SizedBox(width: 8),
                      Expanded(child: _kpiCard('Paid', '${paid.toStringAsFixed(2)} ETB', AppTheme.primaryColor)),
                    ],
                  ),
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      Expanded(
                        child: ChoiceChip(
                          label: const Text('Telebirr'),
                          selected: _withdrawChannel == 'TELEBIRR',
                          onSelected: (_) => setState(() => _withdrawChannel = 'TELEBIRR'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: ChoiceChip(
                          label: const Text('CBE Bank'),
                          selected: _withdrawChannel == 'CBE',
                          onSelected: (_) => setState(() => _withdrawChannel = 'CBE'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _withdrawAmountCtrl,
                          keyboardType: const TextInputType.numberWithOptions(decimal: true),
                          decoration: InputDecoration(
                            labelText: 'Amount (ETB)',
                            hintText: 'Max ${available.toStringAsFixed(2)}',
                            border: const OutlineInputBorder(),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      TextButton(
                        onPressed: available >= 1
                            ? () => setState(() => _withdrawAmountCtrl.text = available.toStringAsFixed(2))
                            : null,
                        child: const Text('Max'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton.icon(
                      onPressed: (_submittingWithdrawal || available < 1) ? null : _submitWithdrawal,
                      icon: const Icon(Icons.payments_outlined),
                      style: ElevatedButton.styleFrom(padding: const EdgeInsets.symmetric(vertical: 14)),
                      label: Text(_submittingWithdrawal ? 'Submitting...' : 'Request Withdrawal'),
                    ),
                  ),
                ],
              ),
            ),
          ),

          if (_withdrawals.isNotEmpty) ...[
            const Text('Withdrawal History', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
            const SizedBox(height: 8),
            ..._withdrawals.map((w) {
              final st = (w['status'] ?? 'PENDING').toString();
              final color = st == 'PAID'
                  ? const Color(0xFF16A34A)
                  : st == 'REJECTED'
                      ? Colors.red
                      : const Color(0xFFD97706);
              return Card(
                color: Colors.white,
                margin: const EdgeInsets.only(bottom: 8),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                child: ListTile(
                  title: Text('${w['amount']} ETB via ${w['channel']}', style: const TextStyle(fontWeight: FontWeight.bold)),
                  subtitle: Text('${w['account_number'] ?? ''} • ${w['payout_ref'] ?? w['admin_note'] ?? st}'),
                  trailing: Text(st, style: TextStyle(fontWeight: FontWeight.w800, color: color)),
                ),
              );
            }),
            const SizedBox(height: 12),
          ],

          Card(
            color: _faydaVerified ? const Color(0xFFF0FDFA) : Colors.white,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
              side: BorderSide(color: _faydaVerified ? const Color(0xFF14B8A6) : Colors.grey.shade300),
            ),
            margin: const EdgeInsets.only(bottom: 16),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(
                        _faydaVerified ? Icons.verified_user_rounded : Icons.badge_outlined,
                        color: const Color(0xFF0F766E),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Fayda National ID ($_faydaMode)',
                          style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w800, color: Color(0xFF0F766E)),
                        ),
                      ),
                      if (_faydaVerified)
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(color: const Color(0xFFCCFBF1), borderRadius: BorderRadius.circular(999)),
                          child: const Text('VERIFIED', style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: Color(0xFF0F766E))),
                        ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    _faydaVerified
                        ? 'Legal Name: ${_faydaVerifiedName ?? 'Verified'}\nFayda FAN: ${_faydaFanMasked ?? '****'}'
                        : 'Verify your identity via Fayda eSignet.',
                    style: TextStyle(fontSize: 12.5, color: Colors.grey.shade700),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: ElevatedButton.icon(
                          onPressed: _startingFayda ? null : _startFaydaVerification,
                          icon: const Icon(Icons.fingerprint),
                          label: Text(_startingFayda ? 'Opening...' : (_faydaVerified ? 'Re-Verify Fayda' : 'Verify with Fayda')),
                        ),
                      ),
                      const SizedBox(width: 8),
                      OutlinedButton.icon(
                        onPressed: _loadAuthorData,
                        icon: const Icon(Icons.refresh, size: 18),
                        label: const Text('Refresh'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),

          Card(
            color: Colors.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Ethiopian Payout Accounts', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 4),
                  Text(
                    '93% author share per sale.',
                    style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                  ),
                  const SizedBox(height: 16),
                  TextField(
                    controller: _cbeCtrl,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(
                      labelText: 'CBE Bank Account Number',
                      prefixIcon: Icon(Icons.account_balance_rounded, color: AppTheme.primaryColor),
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 14),
                  TextField(
                    controller: _telebirrCtrl,
                    keyboardType: TextInputType.phone,
                    decoration: const InputDecoration(
                      labelText: 'Telebirr Phone Number',
                      prefixIcon: Icon(Icons.phone_android_rounded, color: AppTheme.primaryColor),
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 18),
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton(
                      onPressed: _savingPayout ? null : _savePayoutSettings,
                      style: ElevatedButton.styleFrom(padding: const EdgeInsets.symmetric(vertical: 14)),
                      child: Text(_savingPayout ? 'Saving...' : 'Save Payment Accounts'),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
