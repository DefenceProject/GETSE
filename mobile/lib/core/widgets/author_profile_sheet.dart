import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../theme.dart';

/// Opens a modal bottom sheet displaying an author's profile picture, bio,
/// verification badge, and published books.
Future<void> showAuthorProfileSheet(
  BuildContext context, {
  String? authorId,
  required String authorName,
  String? avatarUrl,
  String? bio,
  bool faydaVerified = false,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
    ),
    builder: (ctx) => _AuthorProfileSheetBody(
      authorId: authorId,
      authorName: authorName,
      initialAvatarUrl: avatarUrl,
      initialBio: bio,
      initialFaydaVerified: faydaVerified,
    ),
  );
}

class _AuthorProfileSheetBody extends StatefulWidget {
  final String? authorId;
  final String authorName;
  final String? initialAvatarUrl;
  final String? initialBio;
  final bool initialFaydaVerified;

  const _AuthorProfileSheetBody({
    this.authorId,
    required this.authorName,
    this.initialAvatarUrl,
    this.initialBio,
    this.initialFaydaVerified = false,
  });

  @override
  State<_AuthorProfileSheetBody> createState() => _AuthorProfileSheetBodyState();
}

class _AuthorProfileSheetBodyState extends State<_AuthorProfileSheetBody> {
  final ApiService _api = ApiService();
  Map<String, dynamic>? _profile;
  bool _loading = false;

  @override
  void initState() {
    super.initState();
    final id = widget.authorId?.trim() ?? '';
    if (id.isNotEmpty) {
      _loading = true;
      _api.getPublicAuthorProfile(id).then((data) {
        if (mounted) {
          setState(() {
            _profile = data;
            _loading = false;
          });
        }
      }).catchError((_) {
        if (mounted) setState(() => _loading = false);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final displayName = (_profile?['username'] ?? widget.authorName).toString();
    final rawAvatar = (_profile?['avatar_url'] ?? widget.initialAvatarUrl ?? '').toString();
    final resolvedAvatar = ApiService.resolveMediaUrl(rawAvatar);
    final hasImage = resolvedAvatar.startsWith('http://') || resolvedAvatar.startsWith('https://');
    final bio = (_profile?['bio'] ?? widget.initialBio ?? '').toString().trim();
    final verified = _profile?['fayda_verified'] == true || widget.initialFaydaVerified;
    final books = (_profile?['books'] is List) ? List<Map<String, dynamic>>.from(
      (_profile!['books'] as List).map((e) => Map<String, dynamic>.from(e as Map)),
    ) : const <Map<String, dynamic>>[];
    final totalBooks = _profile?['total_books'] ?? books.length;
    final initials = displayName.trim().isNotEmpty ? displayName.trim()[0].toUpperCase() : 'A';
    final primary = Theme.of(context).colorScheme.primary;

    return SafeArea(
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.sizeOf(context).height * 0.82,
        ),
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                children: [
                  CircleAvatar(
                    radius: 36,
                    backgroundColor: primary,
                    backgroundImage: hasImage ? NetworkImage(resolvedAvatar) : null,
                    child: hasImage
                        ? null
                        : Text(
                            initials,
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 28,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          displayName,
                          style: TextStyle(
                            fontSize: 19,
                            fontWeight: FontWeight.w800,
                            color: primary,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                              decoration: BoxDecoration(
                                color: primary.withValues(alpha: 0.12),
                                borderRadius: BorderRadius.circular(999),
                              ),
                              child: Text(
                                'AUTHOR',
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w800,
                                  color: primary,
                                ),
                              ),
                            ),
                            if (verified)
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                decoration: BoxDecoration(
                                  color: const Color(0xFFCCFBF1),
                                  borderRadius: BorderRadius.circular(999),
                                ),
                                child: const Text(
                                  'Fayda Verified',
                                  style: TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w800,
                                    color: Color(0xFF0F766E),
                                  ),
                                ),
                              ),
                            if (_profile != null)
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                decoration: BoxDecoration(
                                  color: Colors.blue.withValues(alpha: 0.12),
                                  borderRadius: BorderRadius.circular(999),
                                ),
                                child: Text(
                                  '$totalBooks ${totalBooks == 1 ? 'Book' : 'Books'}',
                                  style: const TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w800,
                                    color: Color(0xFF1D4ED8),
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              if (_loading && _profile == null)
                const Center(
                  child: Padding(
                    padding: EdgeInsets.symmetric(vertical: 12),
                    child: CircularProgressIndicator(strokeWidth: 2),
                  ),
                ),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: Theme.of(context).colorScheme.surfaceContainerHighest.withValues(alpha: 0.45),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'BIOGRAPHY',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 0.7,
                        color: Colors.grey.shade600,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      bio.isNotEmpty ? bio : 'This author has not added a biography yet.',
                      style: const TextStyle(fontSize: 14, height: 1.5),
                    ),
                  ],
                ),
              ),
              if (books.isNotEmpty) ...[
                const SizedBox(height: 16),
                Text(
                  'Published Books (${books.length})',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w800,
                    color: primary,
                  ),
                ),
                const SizedBox(height: 8),
                ...books.map((bk) {
                  final price = double.tryParse('${bk['price'] ?? 0}') ?? 0;
                  final isFree = bk['is_free'] == true || price <= 0;
                  final rating = double.tryParse('${bk['avg_rating'] ?? 0}') ?? 0;
                  return ListTile(
                    dense: true,
                    contentPadding: const EdgeInsets.symmetric(horizontal: 4),
                    leading: const Icon(Icons.menu_book_rounded, color: AppTheme.primaryColor),
                    title: Text(
                      (bk['title'] ?? '').toString(),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                    subtitle: Text(
                      '${bk['language'] ?? ''} • ★ ${rating.toStringAsFixed(1)}',
                      style: const TextStyle(fontSize: 12),
                    ),
                    trailing: Text(
                      isFree ? 'FREE' : '${price.toStringAsFixed(0)} ETB',
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 12,
                        color: isFree ? const Color(0xFF16A34A) : primary,
                      ),
                    ),
                  );
                }),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
