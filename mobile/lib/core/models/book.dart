class Book {
  final String id;
  final String title;
  final String author;
  final String? authorId;
  final String authorAvatarUrl;
  final String authorBio;
  final String description;
  final String coverImageUrl;
  final String bookUrl; // URL to download the PDF
  final bool isDownloaded;
  final bool isDrmEncrypted;
  final String? localPath; // Path where the PDF (or encrypted .gdrm cache) is stored locally
  final String? eipaStatus;
  final String? eipaRegNumber;
  final double? price;
  final bool isFree;
  final String? language;
  final double avgRating;
  final int reviewCount;
  final int totalPurchases;
  final String? publishedAt;
  final bool authorFaydaVerified;
  final String? recommendationReason;

  bool get canDownload => isFree || (price ?? 0) <= 0;
  bool get isAvailableOffline => isDownloaded && localPath != null && localPath!.isNotEmpty;

  Book({
    required this.id,
    required this.title,
    required this.author,
    this.authorId,
    this.authorAvatarUrl = '',
    this.authorBio = '',
    required this.description,
    required this.coverImageUrl,
    required this.bookUrl,
    this.isDownloaded = false,
    this.isDrmEncrypted = false,
    this.localPath,
    this.eipaStatus,
    this.eipaRegNumber,
    this.price,
    this.isFree = false,
    this.language,
    this.avgRating = 0.0,
    this.reviewCount = 0,
    this.totalPurchases = 0,
    this.publishedAt,
    this.authorFaydaVerified = false,
    this.recommendationReason,
  });

  factory Book.fromJson(Map<String, dynamic> b) {
    final parsedPrice = b['price'] != null ? double.tryParse(b['price'].toString()) : null;
    final isFreeBook = b['is_free'] == true || (parsedPrice ?? 0) <= 0;
    return Book(
      id: b['id'].toString(),
      title: (b['title'] ?? '').toString(),
      author: (b['author_name'] ?? 'Author').toString(),
      authorId: b['author_id']?.toString(),
      authorAvatarUrl: (b['author_avatar_url'] ?? '').toString(),
      authorBio: (b['author_bio'] ?? '').toString(),
      description: (b['description'] ?? '').toString(),
      coverImageUrl: (b['cover_image_url'] ?? '').toString(),
      bookUrl: (b['file_url'] ?? '').toString(),
      eipaStatus: b['eipa_status']?.toString(),
      eipaRegNumber: b['eipa_reg_number']?.toString(),
      price: parsedPrice,
      isFree: isFreeBook,
      language: b['language']?.toString(),
      avgRating: b['avg_rating'] != null ? double.tryParse(b['avg_rating'].toString()) ?? 0.0 : 0.0,
      reviewCount: b['review_count'] != null ? int.tryParse(b['review_count'].toString()) ?? 0 : 0,
      totalPurchases: b['total_purchases'] != null ? int.tryParse(b['total_purchases'].toString()) ?? 0 : 0,
      publishedAt: b['published_at']?.toString(),
      authorFaydaVerified: b['author_fayda_verified'] == true,
      recommendationReason: b['recommendation_reason']?.toString(),
    );
  }

  Book copyWith({
    String? id,
    String? title,
    String? author,
    String? authorId,
    String? authorAvatarUrl,
    String? authorBio,
    String? description,
    String? coverImageUrl,
    String? bookUrl,
    bool? isDownloaded,
    bool? isDrmEncrypted,
    String? localPath,
    String? eipaStatus,
    String? eipaRegNumber,
    double? price,
    bool? isFree,
    String? language,
    double? avgRating,
    int? reviewCount,
    int? totalPurchases,
    String? publishedAt,
    bool? authorFaydaVerified,
    String? recommendationReason,
  }) {
    return Book(
      id: id ?? this.id,
      title: title ?? this.title,
      author: author ?? this.author,
      authorId: authorId ?? this.authorId,
      authorAvatarUrl: authorAvatarUrl ?? this.authorAvatarUrl,
      authorBio: authorBio ?? this.authorBio,
      description: description ?? this.description,
      coverImageUrl: coverImageUrl ?? this.coverImageUrl,
      bookUrl: bookUrl ?? this.bookUrl,
      isDownloaded: isDownloaded ?? this.isDownloaded,
      isDrmEncrypted: isDrmEncrypted ?? this.isDrmEncrypted,
      localPath: localPath ?? this.localPath,
      eipaStatus: eipaStatus ?? this.eipaStatus,
      eipaRegNumber: eipaRegNumber ?? this.eipaRegNumber,
      price: price ?? this.price,
      isFree: isFree ?? this.isFree,
      language: language ?? this.language,
      avgRating: avgRating ?? this.avgRating,
      reviewCount: reviewCount ?? this.reviewCount,
      totalPurchases: totalPurchases ?? this.totalPurchases,
      publishedAt: publishedAt ?? this.publishedAt,
      authorFaydaVerified: authorFaydaVerified ?? this.authorFaydaVerified,
      recommendationReason: recommendationReason ?? this.recommendationReason,
    );
  }
}
