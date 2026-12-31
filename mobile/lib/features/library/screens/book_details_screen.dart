import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../../core/localization.dart';
import '../../../core/models/book.dart';
import '../../../core/services/api_service.dart';
import '../../../core/widgets/author_profile_sheet.dart';
import '../../../core/widgets/book_cover.dart';
import '../../../core/widgets/responsive.dart';
import '../providers/library_provider.dart';
import '../../reader/screens/reader_screen.dart';
import 'payment_screen.dart';

class BookDetailsScreen extends StatefulWidget {
  final Book book;

  const BookDetailsScreen({super.key, required this.book});

  @override
  State<BookDetailsScreen> createState() => _BookDetailsScreenState();
}

class _BookDetailsScreenState extends State<BookDetailsScreen> {
  final ApiService _api = ApiService();
  final TextEditingController _commentController = TextEditingController();
  final TextEditingController _reportDetailsController = TextEditingController();

  int _selectedRating = 5;
  bool _isSubmittingReview = false;
  bool _isLoadingReviews = true;
  List<dynamic> _reviews = [];
  double _avgRating = 0.0;
  int _reviewCount = 0;
  String? _selectedReportReason;

  @override
  void initState() {
    super.initState();
    _avgRating = widget.book.avgRating;
    _reviewCount = widget.book.reviewCount;
    _fetchReviews();
  }

  @override
  void dispose() {
    _commentController.dispose();
    _reportDetailsController.dispose();
    super.dispose();
  }

  Future<void> _fetchReviews() async {
    setState(() => _isLoadingReviews = true);
    try {
      final bookId = int.tryParse(widget.book.id) ?? 1;
      final data = await _api.getBookReviews(bookId);
      if (mounted) {
        setState(() {
          _reviews = data['reviews'] ?? [];
          if (data['summary'] != null) {
            _avgRating = double.tryParse(data['summary']['avg_rating'].toString()) ?? _avgRating;
            _reviewCount = int.tryParse(data['summary']['review_count'].toString()) ?? _reviewCount;
          }
          _isLoadingReviews = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _isLoadingReviews = false);
    }
  }

  Future<void> _submitReview() async {
    final comment = _commentController.text.trim();
    if (comment.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please write a comment before submitting')),
      );
      return;
    }

    setState(() => _isSubmittingReview = true);
    try {
      final bookId = int.tryParse(widget.book.id) ?? 1;
      final res = await _api.submitReview(bookId, _selectedRating, comment);
      _commentController.clear();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(res['message'] ?? 'Review submitted successfully!'),
            backgroundColor: const Color(0xFF006400),
          ),
        );
        _fetchReviews();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to submit review: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _isSubmittingReview = false);
    }
  }

  void _showReportDialog(BuildContext context, AppLocalizations loc) {
    _selectedReportReason = loc.translate('report_reason_plagiarism');
    _reportDetailsController.clear();

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) {
          final reasons = [
            loc.translate('report_reason_plagiarism'),
            loc.translate('report_reason_unauthorized'),
            loc.translate('report_reason_eipa'),
            loc.translate('report_reason_other'),
          ];

          return AlertDialog(
            title: Row(
              children: [
                const Icon(Icons.shield_outlined, color: Colors.red),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    loc.translate('report_title'),
                    style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                  ),
                ),
              ],
            ),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    loc.translate('report_reason'),
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                  ),
                  const SizedBox(height: 6),
                  DropdownButtonFormField<String>(
                    initialValue: _selectedReportReason,
                    isExpanded: true,
                    decoration: InputDecoration(
                      contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
                    ),
                    items: reasons
                        .map((r) => DropdownMenuItem(value: r, child: Text(r, style: const TextStyle(fontSize: 13))))
                        .toList(),
                    onChanged: (val) {
                      setDialogState(() => _selectedReportReason = val);
                    },
                  ),
                  const SizedBox(height: 14),
                  Text(
                    loc.translate('report_details'),
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                  ),
                  const SizedBox(height: 6),
                  TextField(
                    controller: _reportDetailsController,
                    maxLines: 3,
                    decoration: InputDecoration(
                      hintText: 'Describe why this book violates copyright...',
                      hintStyle: const TextStyle(fontSize: 12),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
                    ),
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx),
                child: Text(loc.translate('cancel')),
              ),
              ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.red,
                  foregroundColor: Colors.white,
                ),
                onPressed: () async {
                  final details = _reportDetailsController.text.trim();
                  if (details.isEmpty) return;
                  Navigator.pop(ctx);
                  final messenger = ScaffoldMessenger.of(context);
                  final successMsg = loc.translate('report_success');
                  try {
                    final bookId = int.tryParse(widget.book.id) ?? 1;
                    await _api.reportCopyrightViolation(
                      bookId,
                      _selectedReportReason ?? 'Copyright violation',
                      details,
                    );
                    if (mounted) {
                      messenger.showSnackBar(
                        SnackBar(
                          content: Text(successMsg),
                          backgroundColor: Colors.green,
                        ),
                      );
                    }
                  } catch (e) {
                    if (mounted) {
                      messenger.showSnackBar(
                        SnackBar(content: Text('Failed to submit report: $e'), backgroundColor: Colors.red),
                      );
                    }
                  }
                },
                child: Text(loc.translate('report_submit')),
              ),
            ],
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context)!;
    final libraryProvider = Provider.of<LibraryProvider>(context);
    final isOwned = libraryProvider.isBookOwned(widget.book.id);
    final ownedBook = isOwned
        ? libraryProvider.library.firstWhere(
            (b) => b.id == widget.book.id,
            orElse: () => widget.book,
          )
        : widget.book;
    final bookIdInt = int.tryParse(widget.book.id) ?? -1;
    final downloadProgress = libraryProvider.downloadProgress[bookIdInt];
    final isDownloading = downloadProgress != null;
    final progressRow = libraryProvider.readingProgressFor(widget.book.id);
    final savedTotal = (progressRow?['total_pages'] as num?)?.toInt() ?? 0;
    final savedPage = (progressRow?['current_page'] as num?)?.toInt() ?? 0;
    final readPct = savedTotal > 0 ? (((savedPage + 1) / savedTotal) * 100).round().clamp(1, 100) : 0;
    const primaryGreen = Color(0xFF006400);
    final pubDate = (widget.book.publishedAt ?? '').trim();
    final pubLabel = pubDate.length >= 10 ? pubDate.substring(0, 10) : '';

    return Scaffold(
      appBar: AppBar(
        title: Text(widget.book.title, maxLines: 1, overflow: TextOverflow.ellipsis),
        backgroundColor: primaryGreen,
        foregroundColor: Colors.white,
        actions: [
          if (isOwned)
            IconButton(
              tooltip: loc.translate('report_copyright'),
              icon: const Icon(Icons.flag_outlined, color: Colors.white),
              onPressed: () => _showReportDialog(context, loc),
            ),
        ],
      ),
      body: SingleChildScrollView(
        child: ResponsiveContent(
          maxWidth: 820,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // 1. Hero Header
              Container(
                width: double.infinity,
                padding: EdgeInsets.all(Responsive.horizontalPadding(context)),
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    colors: [
                      primaryGreen.withValues(alpha: 0.08),
                      Colors.white,
                    ],
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                  ),
                ),
                child: LayoutBuilder(
                  builder: (context, constraints) {
                    final coverWidth = constraints.maxWidth < 340 ? 92.0 : 110.0;
                    final coverHeight = coverWidth * 1.4;
                    return Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        // Cover Image
                        Container(
                          width: coverWidth,
                          height: coverHeight,
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(10),
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black.withValues(alpha: 0.15),
                          blurRadius: 10,
                          offset: const Offset(0, 4),
                        ),
                      ],
                    ),
                    child: BookCover(
                      coverUrl: ownedBook.coverImageUrl,
                      title: ownedBook.title,
                      borderRadius: BorderRadius.circular(10),
                      iconSize: 48,
                    ),
                  ),
                  const SizedBox(width: 18),
                  // Title, Author, Rating & EIPA Badge
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          widget.book.title,
                          style: const TextStyle(
                            fontSize: 20,
                            fontWeight: FontWeight.bold,
                            height: 1.2,
                          ),
                        ),
                        const SizedBox(height: 6),
                        InkWell(
                          borderRadius: BorderRadius.circular(6),
                          onTap: () => showAuthorProfileSheet(
                            context,
                            authorId: widget.book.authorId,
                            authorName: widget.book.author,
                            avatarUrl: widget.book.authorAvatarUrl,
                            bio: widget.book.authorBio,
                            faydaVerified: widget.book.authorFaydaVerified,
                          ),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(vertical: 2),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                if (widget.book.authorAvatarUrl.isNotEmpty) ...[
                                  CircleAvatar(
                                    radius: 10,
                                    backgroundImage: NetworkImage(
                                      ApiService.resolveMediaUrl(widget.book.authorAvatarUrl),
                                    ),
                                  ),
                                  const SizedBox(width: 6),
                                ],
                                Flexible(
                                  child: Text(
                                    'By ${widget.book.author}',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      fontSize: 14,
                                      color: primaryGreen,
                                      fontWeight: FontWeight.w700,
                                      decoration: TextDecoration.underline,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        if (widget.book.authorFaydaVerified) ...[
                          const SizedBox(height: 5),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                            decoration: BoxDecoration(
                              color: const Color(0xFFCCFBF1),
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: const Color(0xFF14B8A6), width: 0.8),
                            ),
                            child: const Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(Icons.verified_user_rounded, size: 12, color: Color(0xFF0F766E)),
                                SizedBox(width: 4),
                                Text(
                                  'Fayda Verified Author',
                                  style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Color(0xFF0F766E)),
                                ),
                              ],
                            ),
                          ),
                        ],
                        if (pubLabel.isNotEmpty) ...[
                          const SizedBox(height: 4),
                          Text(
                            '📅 Published $pubLabel',
                            style: TextStyle(fontSize: 12, color: Colors.grey.shade600, fontWeight: FontWeight.w500),
                          ),
                        ],
                        const SizedBox(height: 8),

                        // EIPA Trust Badge
                        if (widget.book.eipaStatus == 'EIPA_VERIFIED')
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                            margin: const EdgeInsets.only(bottom: 8),
                            decoration: BoxDecoration(
                              color: const Color(0xFFE0F2FE),
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: const Color(0xFF38BDF8), width: 0.8),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                const Text('🛡️ ', style: TextStyle(fontSize: 11)),
                                Text(
                                  loc.translate('eipa_certified'),
                                  style: const TextStyle(
                                    color: Color(0xFF0284C7),
                                    fontSize: 11,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                              ],
                            ),
                          ),

                        // Star rating display
                        Row(
                          children: [
                            ...List.generate(5, (index) {
                              return Icon(
                                index < _avgRating.floor()
                                    ? Icons.star
                                    : (index < _avgRating ? Icons.star_half : Icons.star_border),
                                color: Colors.amber.shade700,
                                size: 18,
                              );
                            }),
                            const SizedBox(width: 6),
                            Text(
                              '$_avgRating ($_reviewCount)',
                              style: const TextStyle(
                                fontWeight: FontWeight.bold,
                                fontSize: 13,
                              ),
                            ),
                            const SizedBox(width: 10),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                              decoration: BoxDecoration(
                                color: const Color(0xFFECFDF5),
                                borderRadius: BorderRadius.circular(10),
                              ),
                              child: Text(
                                '${widget.book.totalPurchases} sold',
                                style: const TextStyle(
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w700,
                                  color: Color(0xFF065F46),
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),

                        // Price
                        Row(
                          children: [
                            Text(
                              widget.book.price != null && widget.book.price! > 0
                                  ? '${widget.book.price!.toStringAsFixed(0)} ${loc.translate('price_etb')}'
                                  : 'Free',
                              style: const TextStyle(
                                fontSize: 20,
                                fontWeight: FontWeight.bold,
                                color: primaryGreen,
                              ),
                            ),
                            if (widget.book.language != null && widget.book.language!.isNotEmpty) ...[
                              const SizedBox(width: 8),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                decoration: BoxDecoration(
                                  color: primaryGreen.withValues(alpha: 0.1),
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: Text(
                                  widget.book.language!,
                                  style: const TextStyle(
                                    color: primaryGreen,
                                    fontSize: 11,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ),
                            ],
                          ],
                        ),
                        if (isOwned && readPct > 0) ...[
                          const SizedBox(height: 8),
                          Text(
                            'Reading progress: $readPct% (Page ${savedPage + 1} of $savedTotal)',
                            style: TextStyle(fontSize: 12, color: Colors.green.shade800, fontWeight: FontWeight.w600),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              );
                  },
                ),
            ),

            // 2. Action Bar (Read / Buy / Offline)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
              child: Column(
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: ElevatedButton.icon(
                          style: ElevatedButton.styleFrom(
                            backgroundColor: primaryGreen,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(vertical: 14),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                          ),
                          icon: isDownloading
                              ? const SizedBox(
                                  width: 18,
                                  height: 18,
                                  child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                                )
                              : Icon(isOwned ? Icons.menu_book : Icons.shopping_bag_outlined),
                          label: Text(
                            isDownloading
                                ? 'Preparing book (${(downloadProgress * 100).round()}%)...'
                                : isOwned
                                    ? (readPct > 0 ? 'Continue Reading ($readPct%)' : loc.translate('read_now'))
                                    : (widget.book.price == null || widget.book.price! <= 0)
                                        ? 'Get Free Book'
                                        : '${loc.translate('buy_now')} • ${widget.book.price!.toStringAsFixed(0)} Tokens',
                            style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
                          ),
                          onPressed: isDownloading
                              ? null
                              : () async {
                                  if (isOwned) {
                                    if (ownedBook.canDownload && ownedBook.isDownloaded && ownedBook.localPath != null) {
                                      Navigator.push(
                                        context,
                                        MaterialPageRoute(
                                          builder: (_) => ReaderScreen(
                                            bookId: ownedBook.id,
                                            bookTitle: ownedBook.title,
                                            localPath: ownedBook.localPath!,
                                            isProtectedPaidBook: false,
                                          ),
                                        ),
                                      ).then((_) => libraryProvider.refreshReadingProgress());
                                    } else {
                                      final messenger = ScaffoldMessenger.of(context);
                                      final isPaidBook = !ownedBook.canDownload;
                                      final filePath = isPaidBook
                                          ? await libraryProvider.openProtectedReaderStream(ownedBook)
                                          : await libraryProvider.downloadBook(ownedBook);
                                      if (!context.mounted) return;
                                      if (filePath != null) {
                                        Navigator.push(
                                          context,
                                          MaterialPageRoute(
                                            builder: (_) => ReaderScreen(
                                              bookId: ownedBook.id,
                                              bookTitle: ownedBook.title,
                                              localPath: filePath,
                                              isProtectedPaidBook: isPaidBook,
                                            ),
                                          ),
                                        ).then((_) => libraryProvider.refreshReadingProgress());
                                      } else {
                                        messenger.showSnackBar(
                                          SnackBar(
                                            content: Text(libraryProvider.error ?? 'Could not open this book right now.'),
                                            backgroundColor: Colors.red,
                                          ),
                                        );
                                      }
                                    }
                                  } else {
                                    Navigator.push(
                                      context,
                                      MaterialPageRoute(
                                        builder: (_) => PaymentScreen(
                                          book: {
                                            'id': widget.book.id,
                                            'title': widget.book.title,
                                            'author_name': widget.book.author,
                                            'published_at': widget.book.publishedAt,
                                            'description': widget.book.description,
                                            'avg_rating': _avgRating,
                                            'review_count': _reviewCount,
                                            'total_purchases': widget.book.totalPurchases,
                                            'price': widget.book.price ?? 0.0,
                                          },
                                        ),
                                      ),
                                    ).then((_) {
                                      libraryProvider.fetchLibrary();
                                      libraryProvider.fetchCatalog();
                                    });
                                  }
                                },
                        ),
                      ),
                      if (isOwned && ownedBook.canDownload) ...[
                        const SizedBox(width: 10),
                        IconButton.filled(
                          tooltip: ownedBook.isDownloaded ? 'Saved for offline reading' : 'Save free book offline',
                          style: IconButton.styleFrom(
                            backgroundColor: primaryGreen.withValues(alpha: 0.1),
                            foregroundColor: primaryGreen,
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                            padding: const EdgeInsets.all(14),
                          ),
                          icon: Icon(ownedBook.isDownloaded ? Icons.offline_pin : Icons.download_rounded),
                          onPressed: (ownedBook.isDownloaded || isDownloading)
                              ? null
                              : () async {
                                  final saved = await libraryProvider.downloadBook(ownedBook);
                                  if (context.mounted && saved != null) {
                                    ScaffoldMessenger.of(context).showSnackBar(
                                      const SnackBar(
                                        content: Text('Free book saved for offline reading.'),
                                        backgroundColor: Color(0xFF006400),
                                      ),
                                    );
                                  }
                                },
                        ),
                      ] else if (isOwned && !ownedBook.canDownload) ...[
                        const SizedBox(width: 10),
                        IconButton.filled(
                          tooltip: ownedBook.isDownloaded && ownedBook.isDrmEncrypted
                              ? 'Saved encrypted for offline reading (no PDF export, no capture)'
                              : 'Save encrypted offline copy (no PDF export, no capture)',
                          style: IconButton.styleFrom(
                            backgroundColor: ownedBook.isDownloaded && ownedBook.isDrmEncrypted
                                ? primaryGreen.withValues(alpha: 0.12)
                                : Colors.amber.shade50,
                            foregroundColor: ownedBook.isDownloaded && ownedBook.isDrmEncrypted
                                ? primaryGreen
                                : Colors.amber.shade900,
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(10),
                              side: BorderSide(
                                color: ownedBook.isDownloaded && ownedBook.isDrmEncrypted
                                    ? primaryGreen.withValues(alpha: 0.35)
                                    : Colors.amber.shade300,
                              ),
                            ),
                            padding: const EdgeInsets.all(14),
                          ),
                          icon: Icon(
                            ownedBook.isDownloaded && ownedBook.isDrmEncrypted
                                ? Icons.offline_pin
                                : Icons.lock_outline,
                          ),
                          onPressed: (ownedBook.isDownloaded && ownedBook.isDrmEncrypted) || isDownloading
                              ? null
                              : () async {
                                  final messenger = ScaffoldMessenger.of(context);
                                  final saved = await libraryProvider.cachePaidBookOffline(ownedBook);
                                  if (!context.mounted) return;
                                  if (saved != null) {
                                    messenger.showSnackBar(
                                      const SnackBar(
                                        content: Text('Encrypted offline copy saved (protected from export & screenshots).'),
                                        backgroundColor: Color(0xFF006400),
                                      ),
                                    );
                                  } else {
                                    messenger.showSnackBar(
                                      SnackBar(
                                        content: Text(libraryProvider.error ?? 'Could not save encrypted offline copy.'),
                                        backgroundColor: Colors.red,
                                      ),
                                    );
                                  }
                                },
                        ),
                      ],
                    ],
                  ),
                  if (isDownloading) ...[
                    const SizedBox(height: 10),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(6),
                      child: LinearProgressIndicator(
                        value: downloadProgress,
                        minHeight: 6,
                        color: primaryGreen,
                        backgroundColor: Colors.grey.shade200,
                      ),
                    ),
                  ],
                ],
              ),
            ),

            const Divider(height: 32),

            // 3. Description
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'About this book',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    widget.book.description.isNotEmpty
                        ? widget.book.description
                        : 'No description provided.',
                    style: TextStyle(fontSize: 14, color: Colors.grey.shade800, height: 1.5),
                  ),
                ],
              ),
            ),

            const Divider(height: 36),

            // 4. Interactive Rating & Review Section
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        loc.translate('reviews'),
                        style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color: Colors.amber.shade50,
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(color: Colors.amber.shade300),
                        ),
                        child: Row(
                          children: [
                            Icon(Icons.star, color: Colors.amber.shade700, size: 16),
                            const SizedBox(width: 4),
                            Text(
                              '$_avgRating / 5.0',
                              style: TextStyle(
                                fontWeight: FontWeight.bold,
                                color: Colors.amber.shade900,
                                fontSize: 13,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),

                  // Interactive 5-Star Selector Card (Purchased users only)
                  if (isOwned) ...[
                    Card(
                      elevation: 0,
                      color: Colors.grey.shade50,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12),
                        side: BorderSide(color: Colors.grey.shade200),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(16.0),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              loc.translate('write_review'),
                              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                            ),
                            const SizedBox(height: 8),
                            Row(
                              children: List.generate(5, (index) {
                                final starNum = index + 1;
                                return GestureDetector(
                                  onTap: () => setState(() => _selectedRating = starNum),
                                  child: Padding(
                                    padding: const EdgeInsets.only(right: 6.0),
                                    child: Icon(
                                      starNum <= _selectedRating ? Icons.star : Icons.star_border,
                                      color: Colors.amber.shade700,
                                      size: 30,
                                    ),
                                  ),
                                );
                              }),
                            ),
                            const SizedBox(height: 12),
                            TextField(
                              controller: _commentController,
                              maxLines: 3,
                              decoration: InputDecoration(
                                hintText: loc.translate('share_thought'),
                                hintStyle: TextStyle(fontSize: 13, color: Colors.grey.shade500),
                                fillColor: Colors.white,
                                filled: true,
                                border: OutlineInputBorder(
                                  borderRadius: BorderRadius.circular(8),
                                  borderSide: BorderSide(color: Colors.grey.shade300),
                                ),
                                contentPadding: const EdgeInsets.all(12),
                              ),
                            ),
                            const SizedBox(height: 12),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                TextButton.icon(
                                  onPressed: () => _showReportDialog(context, loc),
                                  icon: const Icon(Icons.flag_outlined, color: Colors.red, size: 18),
                                  label: Text(loc.translate('report_copyright'), style: const TextStyle(color: Colors.red, fontSize: 12)),
                                ),
                                ElevatedButton.icon(
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: primaryGreen,
                                    foregroundColor: Colors.white,
                                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                                  ),
                                  onPressed: _isSubmittingReview ? null : _submitReview,
                                  icon: _isSubmittingReview
                                      ? const SizedBox(
                                          width: 16,
                                          height: 16,
                                          child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                                        )
                                      : const Icon(Icons.send, size: 16),
                                  label: Text(loc.translate('submit_review')),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                  ] else ...[
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: Colors.grey.shade100,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: Colors.grey.shade300),
                      ),
                      child: Row(
                        children: [
                          Icon(Icons.lock_outline, size: 20, color: Colors.grey.shade700),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              'Purchase to rate or review.',
                              style: TextStyle(fontSize: 13, color: Colors.grey.shade800, fontWeight: FontWeight.w500),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],

                  const SizedBox(height: 20),

                  // Comments List
                  if (_isLoadingReviews)
                    const Center(child: Padding(padding: EdgeInsets.all(20), child: CircularProgressIndicator()))
                  else if (_reviews.isEmpty)
                    Center(
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 24),
                        child: Column(
                          children: [
                            Icon(Icons.rate_review_outlined, size: 40, color: Colors.grey.shade400),
                            const SizedBox(height: 8),
                            Text(
                              loc.translate('no_reviews_yet'),
                              style: TextStyle(fontWeight: FontWeight.bold, color: Colors.grey.shade700),
                            ),
                            Text(
                              loc.translate('be_first_to_review'),
                              style: TextStyle(fontSize: 12, color: Colors.grey.shade500),
                            ),
                          ],
                        ),
                      ),
                    )
                  else
                    ListView.separated(
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      itemCount: _reviews.length,
                      separatorBuilder: (_, index) => const Divider(height: 20),
                      itemBuilder: (ctx, i) {
                        final rev = _reviews[i];
                        final rating = rev['rating'] ?? 5;
                        final isVerified = rev['is_verified_reader'] == true;
                        final name = rev['reviewer_name'] ?? 'Reader';

                        return Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                CircleAvatar(
                                  radius: 16,
                                  backgroundColor: primaryGreen.withValues(alpha: 0.15),
                                  child: Text(
                                    name.isNotEmpty ? name[0].toUpperCase() : 'R',
                                    style: const TextStyle(
                                      color: primaryGreen,
                                      fontWeight: FontWeight.bold,
                                      fontSize: 13,
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          Text(
                                            name,
                                            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                                          ),
                                          if (isVerified) ...[
                                            const SizedBox(width: 6),
                                            Container(
                                              padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                                              decoration: BoxDecoration(
                                                color: Colors.green.shade50,
                                                borderRadius: BorderRadius.circular(4),
                                                border: Border.all(color: Colors.green.shade300, width: 0.5),
                                              ),
                                              child: Row(
                                                mainAxisSize: MainAxisSize.min,
                                                children: [
                                                  const Icon(Icons.check_circle, size: 10, color: Colors.green),
                                                  const SizedBox(width: 2),
                                                  Text(
                                                    loc.translate('verified_reader'),
                                                    style: TextStyle(
                                                      fontSize: 9,
                                                      fontWeight: FontWeight.bold,
                                                      color: Colors.green.shade800,
                                                    ),
                                                  ),
                                                ],
                                              ),
                                            ),
                                          ],
                                        ],
                                      ),
                                      const SizedBox(height: 2),
                                      Row(
                                        children: List.generate(5, (sIdx) {
                                          return Icon(
                                            sIdx < rating ? Icons.star : Icons.star_border,
                                            size: 14,
                                            color: Colors.amber.shade700,
                                          );
                                        }),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            Padding(
                              padding: const EdgeInsets.only(left: 42),
                              child: Text(
                                rev['comment'] ?? '',
                                style: TextStyle(fontSize: 13, color: Colors.grey.shade800, height: 1.35),
                              ),
                            ),
                            if (rev['reply'] != null && rev['reply'].toString().trim().isNotEmpty)
                              Container(
                                margin: const EdgeInsets.only(left: 42, top: 8),
                                padding: const EdgeInsets.all(10),
                                decoration: BoxDecoration(
                                  color: Colors.green.shade50,
                                  borderRadius: BorderRadius.circular(8),
                                  border: Border(
                                    left: BorderSide(color: primaryGreen, width: 3),
                                  ),
                                ),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    const Text(
                                      'Author Reply',
                                      style: TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.bold,
                                        color: primaryGreen,
                                      ),
                                    ),
                                    const SizedBox(height: 3),
                                    Text(
                                      rev['reply'].toString(),
                                      style: TextStyle(fontSize: 12, color: Colors.grey.shade900, height: 1.35),
                                    ),
                                  ],
                                ),
                              ),
                          ],
                        );
                      },
                    ),

                  const SizedBox(height: 40),
                ],
              ),
            ),
          ],
          ),
        ),
      ),
    );
  }
}
