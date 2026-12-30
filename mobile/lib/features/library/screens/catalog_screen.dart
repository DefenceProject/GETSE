import 'package:flutter/material.dart';
import '../../../core/services/api_service.dart';
import '../../../core/models/book.dart';
import '../../../core/widgets/author_profile_sheet.dart';
import '../../../core/widgets/book_cover.dart';
import '../../../core/widgets/responsive.dart';
import 'book_details_screen.dart';

class CatalogScreen extends StatefulWidget {
  const CatalogScreen({super.key});

  @override
  State<CatalogScreen> createState() => _CatalogScreenState();
}

class _CatalogScreenState extends State<CatalogScreen> {
  final ApiService _api = ApiService();
  List<dynamic> _books = [];
  bool _isLoading = true;
  String _selectedLang = 'All';
  final List<String> _languages = ['All', 'Amharic', 'English', 'Oromia', 'Tigrinya'];

  @override
  void initState() {
    super.initState();
    _fetchCatalog();
  }

  Future<void> _fetchCatalog() async {
    setState(() => _isLoading = true);
    try {
      final data = await _api.getCatalog(language: _selectedLang);
      setState(() {
        _books = data;
      });
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to fetch catalog: ${e.toString()}')),
        );
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  void _showBookDetails(Map<String, dynamic> bookMap) {
    final book = Book.fromJson(bookMap);

    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => BookDetailsScreen(book: book),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    const primaryColor = Color(0xFF006400);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Book Catalog'),
        backgroundColor: primaryColor,
        foregroundColor: Colors.white,
      ),
      body: Column(
        children: [
          // Language selector chips
          SizedBox(
            height: 50,
            child: ListView.builder(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              itemCount: _languages.length,
              itemBuilder: (ctx, i) {
                final lang = _languages[i];
                final isSelected = _selectedLang == lang;
                return Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: FilterChip(
                    label: Text(lang),
                    selected: isSelected,
                    selectedColor: primaryColor.withValues(alpha: 0.2),
                    checkmarkColor: primaryColor,
                    labelStyle: TextStyle(
                      color: isSelected ? primaryColor : Colors.black87,
                      fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
                    ),
                    onSelected: (selected) {
                      setState(() {
                        _selectedLang = lang;
                      });
                      _fetchCatalog();
                    },
                  ),
                );
              },
            ),
          ),

          // Books Grid
          Expanded(
            child: _isLoading
                ? const Center(child: CircularProgressIndicator())
                : _books.isEmpty
                    ? const Center(
                        child: Text(
                          'No books found in this category.',
                          style: TextStyle(color: Colors.grey),
                        ),
                      )
                    : LayoutBuilder(
                        builder: (context, constraints) {
                          final pad = Responsive.horizontalPadding(context);
                          final cols = Responsive.bookGridColumns(constraints.maxWidth);
                          final ratio = Responsive.bookCardAspectRatio(
                            context,
                            constraints.maxWidth,
                            columns: cols,
                            spacing: 14,
                            horizontalPadding: pad * 2,
                          );
                          return GridView.builder(
                            padding: EdgeInsets.all(pad),
                            gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                              crossAxisCount: cols,
                              childAspectRatio: ratio,
                              crossAxisSpacing: 14,
                              mainAxisSpacing: 14,
                            ),
                            itemCount: _books.length,
                            itemBuilder: (ctx, i) {
                          final book = _books[i];
                          final rating = double.tryParse('${book['avg_rating'] ?? 0}') ?? 0.0;
                          final reviewsCount = int.tryParse('${book['review_count'] ?? 0}') ?? 0;
                          final soldCount = int.tryParse('${book['total_purchases'] ?? 0}') ?? 0;
                          final pubDate = (book['published_at'] ?? '').toString();
                          final pubLabel = pubDate.length >= 10 ? pubDate.substring(0, 10) : '';
                          return GestureDetector(
                            onTap: () => _showBookDetails(book),
                            child: Container(
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.circular(12),
                                boxShadow: [
                                  BoxShadow(
                                    color: Colors.black.withValues(alpha: 0.05),
                                    blurRadius: 6,
                                    offset: const Offset(0, 3),
                                  ),
                                ],
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Expanded(
                                    child: BookCover(
                                      coverUrl: (book['cover_image_url'] ?? '').toString(),
                                      title: (book['title'] ?? '').toString(),
                                      borderRadius: const BorderRadius.vertical(top: Radius.circular(12)),
                                    ),
                                  ),
                                  Padding(
                                    padding: const EdgeInsets.all(10),
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          book['title'] ?? '',
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13.5),
                                        ),
                                        if (book['eipa_status'] == 'EIPA_VERIFIED')
                                          const Text(
                                            '🛡️ EIPA Certified',
                                            style: TextStyle(
                                              color: Color(0xFF0284C7),
                                              fontWeight: FontWeight.bold,
                                              fontSize: 10,
                                            ),
                                          ),
                                        const SizedBox(height: 2),
                                        InkWell(
                                          onTap: () => showAuthorProfileSheet(
                                            context,
                                            authorId: book['author_id']?.toString(),
                                            authorName: (book['author_name'] ?? 'Author').toString(),
                                            avatarUrl: book['author_avatar_url']?.toString(),
                                            bio: book['author_bio']?.toString(),
                                            faydaVerified: book['author_fayda_verified'] == true,
                                          ),
                                          child: Row(
                                            children: [
                                              if ((book['author_avatar_url'] ?? '').toString().isNotEmpty) ...[
                                                CircleAvatar(
                                                  radius: 8,
                                                  backgroundImage: NetworkImage(
                                                    ApiService.resolveMediaUrl(book['author_avatar_url'].toString()),
                                                  ),
                                                ),
                                                const SizedBox(width: 4),
                                              ],
                                              Expanded(
                                                child: Text(
                                                  book['author_name'] ?? 'Author',
                                                  maxLines: 1,
                                                  overflow: TextOverflow.ellipsis,
                                                  style: TextStyle(
                                                    color: primaryColor,
                                                    fontSize: 11.5,
                                                    fontWeight: FontWeight.w700,
                                                    decoration: TextDecoration.underline,
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                        if (pubLabel.isNotEmpty)
                                          Text(
                                            'Published $pubLabel',
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: TextStyle(color: Colors.grey.shade500, fontSize: 10),
                                          ),
                                        if ((book['description'] ?? '').toString().trim().isNotEmpty) ...[
                                          const SizedBox(height: 2),
                                          Text(
                                            (book['description'] ?? '').toString().trim(),
                                            maxLines: 2,
                                            overflow: TextOverflow.ellipsis,
                                            style: TextStyle(color: Colors.grey.shade600, fontSize: 10.5),
                                          ),
                                        ],
                                        const SizedBox(height: 4),
                                        Row(
                                          children: [
                                            Icon(Icons.star, size: 12, color: Colors.amber.shade700),
                                            const SizedBox(width: 2),
                                            Text('${rating.toStringAsFixed(1)} ($reviewsCount)', style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700)),
                                            const Spacer(),
                                            Text('$soldCount sold', style: TextStyle(fontSize: 10.5, color: Colors.teal.shade800, fontWeight: FontWeight.w700)),
                                          ],
                                        ),
                                        const SizedBox(height: 4),
                                        Row(
                                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                          children: [
                                            Text(
                                              (double.tryParse('${book['price'] ?? 0}') ?? 0) <= 0 ? 'Free' : '${book['price']} ETB',
                                              style: const TextStyle(
                                                fontWeight: FontWeight.bold,
                                                color: primaryColor,
                                                fontSize: 13,
                                              ),
                                            ),
                                            Container(
                                              padding: const EdgeInsets.all(4),
                                              decoration: BoxDecoration(
                                                color: primaryColor.withValues(alpha: 0.1),
                                                shape: BoxShape.circle,
                                              ),
                                              child: const Icon(Icons.add_shopping_cart, size: 14, color: primaryColor),
                                            ),
                                          ],
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          );
                        },
                      );
                        },
                      ),
          ),
        ],
      ),
    );
  }
}
