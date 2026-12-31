import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/library_provider.dart';
import '../../auth/providers/auth_provider.dart';
import '../../profile/providers/notification_provider.dart';
import '../../wallet/providers/wallet_provider.dart';
import '../../wallet/screens/wallet_screen.dart';
import '../../../core/models/book.dart';
import '../../../core/localization.dart';
import '../../../core/theme.dart';
import '../../../core/widgets/app_drawer.dart';
import '../../../core/widgets/author_profile_sheet.dart';
import '../../../core/widgets/book_cover.dart';
import '../../../core/widgets/responsive.dart';
import 'search_screen.dart';
import 'catalog_screen.dart';
import 'book_details_screen.dart';
import '../../reader/screens/reader_screen.dart';
import '../../reader/screens/downloads_screen.dart';
import '../../reader/screens/translator_screen.dart';
import '../../profile/screens/profile_screen.dart';
import '../../profile/screens/notifications_screen.dart';
import '../../settings/screens/settings_screen.dart';

class LibraryScreen extends StatefulWidget {
  final int initialTabIndex;
  const LibraryScreen({super.key, this.initialTabIndex = 0});

  @override
  State<LibraryScreen> createState() => _LibraryScreenState();
}

class _LibraryScreenState extends State<LibraryScreen> with SingleTickerProviderStateMixin {
  late int _navIndex = widget.initialTabIndex; // 0 = Discover, 1 = Catalog, 2 = My Library, 3 = Profile
  late TabController _libraryTabController;

  // Embedded Catalog Filters
  final TextEditingController _catalogSearchCtrl = TextEditingController();
  String _catalogLang = 'All';
  String _catalogSort = 'featured'; // 'featured' | 'rating' | 'free' | 'price_low'
  final List<String> _languages = ['All', 'Amharic', 'English', 'Oromia', 'Tigrinya'];

  @override
  void initState() {
    super.initState();
    _libraryTabController = TabController(length: 2, vsync: this);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _refreshAll();
    });
  }

  Future<void> _refreshAll() async {
    final library = Provider.of<LibraryProvider>(context, listen: false);
    final notif = Provider.of<NotificationProvider>(context, listen: false);
    final wallet = Provider.of<WalletProvider>(context, listen: false);
    await Future.wait([
      library.fetchLibrary(),
      library.fetchRecommendations(),
      library.fetchCatalog(language: _catalogLang, search: _catalogSearchCtrl.text),
      notif.fetchNotifications(),
      wallet.fetchWallet(),
    ]);
  }

  @override
  void dispose() {
    _libraryTabController.dispose();
    _catalogSearchCtrl.dispose();
    super.dispose();
  }

  void _openCatalogWithLanguage(String lang) {
    setState(() {
      _catalogLang = lang == 'Free' ? 'All' : lang;
      if (lang == 'Free') {
        _catalogSort = 'free';
      }
      _navIndex = 1;
    });
    Provider.of<LibraryProvider>(context, listen: false).fetchCatalog(
      language: _catalogLang,
      search: _catalogSearchCtrl.text,
    );
  }

  void _openMyLibraryTab(int subTab) {
    setState(() => _navIndex = 2);
    _libraryTabController.animateTo(subTab);
  }

  Future<void> _openOrDownloadBook(BuildContext context, Book book) async {
    final library = Provider.of<LibraryProvider>(context, listen: false);
    if (book.canDownload && book.isDownloaded && book.localPath != null) {
      await Navigator.push(
        context,
        MaterialPageRoute(
          builder: (_) => ReaderScreen(
            bookId: book.id,
            bookTitle: book.title,
            localPath: book.localPath!,
            isProtectedPaidBook: false,
          ),
        ),
      );
      if (mounted) library.refreshReadingProgress();
      return;
    }

    final isPaidBook = !book.canDownload;
    final messenger = ScaffoldMessenger.of(context);
    final loadingMsg = isPaidBook
        ? (book.isDownloaded && book.isDrmEncrypted
            ? 'Opening protected offline copy...'
            : 'Opening protected stream & caching encrypted offline copy...')
        : 'Preparing free book for offline reading...';
    messenger.showSnackBar(
      SnackBar(
        content: Text(loadingMsg),
        backgroundColor: AppTheme.primaryColor,
        duration: const Duration(seconds: 2),
      ),
    );
    final filePath = isPaidBook
        ? await library.openProtectedReaderStream(book)
        : await library.downloadBook(book);
    if (!context.mounted) return;
    if (filePath != null) {
      await Navigator.push(
        context,
        MaterialPageRoute(
          builder: (_) => ReaderScreen(
            bookId: book.id,
            bookTitle: book.title,
            localPath: filePath,
            isProtectedPaidBook: isPaidBook,
          ),
        ),
      );
      if (mounted) library.refreshReadingProgress();
    } else {
      messenger.showSnackBar(
        SnackBar(
          content: Text(library.error ?? 'Could not open this book right now.'),
          backgroundColor: Colors.red,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final isWide = Responsive.isTablet(context);

    final bodyStack = IndexedStack(
      index: _navIndex,
      children: [
        _buildDiscoverTab(context, loc),
        _buildCatalogTab(context, loc),
        _buildMyLibraryTab(context, loc),
        ProfileScreen(onSelectTab: (idx) => setState(() => _navIndex = idx)),
      ],
    );

    if (isWide) {
      return Scaffold(
        backgroundColor: Theme.of(context).scaffoldBackgroundColor,
        body: Row(
          children: [
            NavigationRail(
              selectedIndex: _navIndex,
              backgroundColor: Theme.of(context).cardColor,
              indicatorColor: Theme.of(context).colorScheme.primary.withValues(alpha: 0.16),
              labelType: NavigationRailLabelType.all,
              onDestinationSelected: (idx) => setState(() => _navIndex = idx),
              leading: const Padding(
                padding: EdgeInsets.symmetric(vertical: 16),
                child: Icon(Icons.menu_book_rounded, color: AppTheme.primaryColor, size: 28),
              ),
              destinations: [
                const NavigationRailDestination(
                  icon: Icon(Icons.explore_outlined),
                  selectedIcon: Icon(Icons.explore, color: AppTheme.primaryColor),
                  label: Text('Discover'),
                ),
                const NavigationRailDestination(
                  icon: Icon(Icons.storefront_outlined),
                  selectedIcon: Icon(Icons.storefront, color: AppTheme.primaryColor),
                  label: Text('Catalog'),
                ),
                NavigationRailDestination(
                  icon: const Icon(Icons.library_books_outlined),
                  selectedIcon: const Icon(Icons.library_books, color: AppTheme.primaryColor),
                  label: Text(loc?.translate('my_library') ?? 'Library'),
                ),
                const NavigationRailDestination(
                  icon: Icon(Icons.person_outline),
                  selectedIcon: Icon(Icons.person, color: AppTheme.primaryColor),
                  label: Text('Profile'),
                ),
              ],
            ),
            const VerticalDivider(width: 1),
            Expanded(child: bodyStack),
          ],
        ),
      );
    }

    return Scaffold(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      body: bodyStack,
      bottomNavigationBar: NavigationBar(
        selectedIndex: _navIndex,
        backgroundColor: Theme.of(context).cardColor,
        indicatorColor: Theme.of(context).colorScheme.primary.withValues(alpha: 0.16),
        elevation: 8,
        onDestinationSelected: (idx) {
          setState(() => _navIndex = idx);
        },
        destinations: [
          const NavigationDestination(
            icon: Icon(Icons.explore_outlined),
            selectedIcon: Icon(Icons.explore, color: AppTheme.primaryColor),
            label: 'Discover',
          ),
          const NavigationDestination(
            icon: Icon(Icons.storefront_outlined),
            selectedIcon: Icon(Icons.storefront, color: AppTheme.primaryColor),
            label: 'Catalog',
          ),
          NavigationDestination(
            icon: const Icon(Icons.library_books_outlined),
            selectedIcon: const Icon(Icons.library_books, color: AppTheme.primaryColor),
            label: loc?.translate('my_library') ?? 'Library',
          ),
          const NavigationDestination(
            icon: Icon(Icons.person_outline),
            selectedIcon: Icon(Icons.person, color: AppTheme.primaryColor),
            label: 'Profile',
          ),
        ],
      ),
    );
  }

  Widget _notificationButton(BuildContext context, NotificationProvider notif) {
    return Stack(
      alignment: Alignment.center,
      children: [
        IconButton(
          icon: const Icon(Icons.notifications_none_rounded, color: Colors.white),
          tooltip: 'Notifications',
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
              decoration: BoxDecoration(
                color: AppTheme.accentColor,
                borderRadius: BorderRadius.circular(10),
              ),
              constraints: const BoxConstraints(minWidth: 16, minHeight: 16),
              child: Text(
                notif.unreadCount > 9 ? '9+' : '${notif.unreadCount}',
                textAlign: TextAlign.center,
                style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.bold),
              ),
            ),
          ),
      ],
    );
  }

  // ─── 1. DISCOVER HOME DASHBOARD ────────────────────────────────────────────
  Widget _buildDiscoverTab(BuildContext context, AppLocalizations? loc) {
    final library = Provider.of<LibraryProvider>(context);
    final auth = Provider.of<AuthProvider>(context);
    final notif = Provider.of<NotificationProvider>(context);
    final wallet = Provider.of<WalletProvider>(context);

    final username = (auth.user?['username'] ?? '').toString().trim();
    final offlineCount = library.library.where((b) => b.isDownloaded).length;

    // Books the user started reading OR downloaded
    final continueBooks = library.library.where((b) {
      return b.isDownloaded || library.readingProgressFor(b.id) != null;
    }).toList();

    final featuredCatalog = List<Book>.from(library.catalog)
      ..sort((a, b) => b.avgRating.compareTo(a.avgRating));

    return Scaffold(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      drawer: AppDrawer(
        currentTabIndex: _navIndex,
        onSelectTab: (idx) => setState(() => _navIndex = idx),
      ),
      appBar: AppBar(
        backgroundColor: Theme.of(context).appBarTheme.backgroundColor ?? AppTheme.primaryColor,
        foregroundColor: Colors.white,
        centerTitle: false,
        title: Row(
          children: [
            const Icon(Icons.menu_book_rounded, color: AppTheme.secondaryColor, size: 22),
            const SizedBox(width: 8),
            Text(
              loc?.translate('title') ?? 'GETSE',
              style: const TextStyle(fontWeight: FontWeight.w900, letterSpacing: 1.5, fontSize: 20),
            ),
          ],
        ),
        actions: [
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: InkWell(
              onTap: () {
                Navigator.push(context, MaterialPageRoute(builder: (_) => const WalletScreen()));
              },
              borderRadius: BorderRadius.circular(20),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.16),
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: AppTheme.secondaryColor.withValues(alpha: 0.65)),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.toll_rounded, color: AppTheme.secondaryColor, size: 15),
                    const SizedBox(width: 4),
                    Text(
                      '${wallet.tokenBalance.toStringAsFixed(0)} Tokens',
                      style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 12),
                    ),
                  ],
                ),
              ),
            ),
          ),
          IconButton(
            icon: const Icon(Icons.translate_rounded, color: Colors.white),
            tooltip: 'Reader Translator',
            onPressed: () {
              Navigator.push(context, MaterialPageRoute(builder: (_) => const TranslatorScreen()));
            },
          ),
          IconButton(
            icon: const Icon(Icons.search, color: Colors.white),
            tooltip: 'Search Books',
            onPressed: () {
              Navigator.push(context, MaterialPageRoute(builder: (_) => const SearchScreen()));
            },
          ),
          IconButton(
            icon: const Icon(Icons.settings_outlined, color: Colors.white),
            tooltip: 'Settings & Theme',
            onPressed: () {
              Navigator.push(context, MaterialPageRoute(builder: (_) => const SettingsScreen()));
            },
          ),
          _notificationButton(context, notif),
        ],
      ),
      body: RefreshIndicator(
        color: AppTheme.primaryColor,
        onRefresh: _refreshAll,
        child: ListView(
          padding: const EdgeInsets.only(bottom: 24),
          children: [
            // Hero Green & White Header Card
            Container(
              decoration: const BoxDecoration(
                color: AppTheme.primaryColor,
                borderRadius: BorderRadius.vertical(bottom: Radius.circular(24)),
              ),
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    username.isNotEmpty ? 'Welcome back, $username' : 'Welcome to GETSE',
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 21,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 14),
                  // Tap-to-search field
                  InkWell(
                    onTap: () {
                      Navigator.push(context, MaterialPageRoute(builder: (_) => const SearchScreen()));
                    },
                    borderRadius: BorderRadius.circular(12),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.search, color: AppTheme.primaryColor, size: 20),
                          const SizedBox(width: 10),
                          Text(
                            'Search titles, authors, or topics...',
                            style: TextStyle(color: Colors.grey.shade600, fontSize: 14),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),
                  // Reader Stats Strip
                  Row(
                    children: [
                      _HeroStatChip(
                        icon: Icons.menu_book_rounded,
                        label: loc?.translate('my_books') ?? 'My Books',
                        value: '${library.library.length}',
                        onTap: () => _openMyLibraryTab(0),
                      ),
                      const SizedBox(width: 8),
                      _HeroStatChip(
                        icon: Icons.toll_rounded,
                        label: 'Tokens',
                        value: wallet.tokenBalance.toStringAsFixed(0),
                        onTap: () {
                          Navigator.push(context, MaterialPageRoute(builder: (_) => const WalletScreen()));
                        },
                      ),
                      const SizedBox(width: 8),
                      _HeroStatChip(
                        icon: Icons.offline_pin_rounded,
                        label: 'Offline',
                        value: '$offlineCount',
                        onTap: () {
                          Navigator.push(context, MaterialPageRoute(builder: (_) => const DownloadsScreen()));
                        },
                      ),
                      const SizedBox(width: 8),
                      _HeroStatChip(
                        icon: Icons.auto_awesome,
                        label: 'For You',
                        value: '${library.recommendations.length}',
                        onTap: () => _openMyLibraryTab(1),
                      ),
                    ],
                  ),
                ],
              ),
            ),

            // Quick Categories
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 18, 16, 6),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    'Browse Categories',
                    style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: Color(0xFF14532D)),
                  ),
                  TextButton(
                    onPressed: () => setState(() => _navIndex = 1),
                    child: const Text('All Books →', style: TextStyle(fontWeight: FontWeight.bold)),
                  ),
                ],
              ),
            ),
            SizedBox(
              height: 40,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 16),
                children: ['All', 'Amharic', 'English', 'Oromia', 'Tigrinya', 'Free']
                    .map((cat) => Padding(
                          padding: const EdgeInsets.only(right: 8),
                          child: ActionChip(
                            backgroundColor: Colors.white,
                            side: BorderSide(color: AppTheme.primaryColor.withValues(alpha: 0.25)),
                            avatar: Icon(
                              cat == 'Free' ? Icons.card_giftcard : Icons.translate,
                              size: 16,
                              color: AppTheme.primaryColor,
                            ),
                            label: Text(
                              cat == 'Free' ? 'Free Books' : cat,
                              style: const TextStyle(fontWeight: FontWeight.w600, color: Color(0xFF14532D)),
                            ),
                            onPressed: () => _openCatalogWithLanguage(cat),
                          ),
                        ))
                    .toList(),
              ),
            ),

            // Reader Translator Quick Banner
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 0),
              child: InkWell(
                borderRadius: BorderRadius.circular(14),
                onTap: () {
                  Navigator.push(context, MaterialPageRoute(builder: (_) => const TranslatorScreen()));
                },
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(
                      colors: [Color(0xFFECFDF5), Color(0xFFD1FAE5)],
                      begin: Alignment.centerLeft,
                      end: Alignment.centerRight,
                    ),
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: const Color(0xFF6EE7B7)),
                  ),
                  child: const Row(
                    children: [
                      CircleAvatar(
                        radius: 18,
                        backgroundColor: AppTheme.primaryColor,
                        child: Icon(Icons.translate_rounded, color: Colors.white, size: 19),
                      ),
                      SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          'Reader Translator',
                          style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14, color: Color(0xFF14532D)),
                        ),
                      ),
                      Icon(Icons.arrow_forward_ios_rounded, size: 16, color: Color(0xFF166534)),
                    ],
                  ),
                ),
              ),
            ),

            // Continue Reading Carousel
            if (continueBooks.isNotEmpty) ...[
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 20, 16, 10),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text(
                      'Continue Reading',
                      style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: Color(0xFF14532D)),
                    ),
                    TextButton(
                      onPressed: () => _openMyLibraryTab(0),
                      child: const Text('My Books →', style: TextStyle(fontWeight: FontWeight.bold)),
                    ),
                  ],
                ),
              ),
              SizedBox(
                height: 150,
                child: ListView.builder(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  itemCount: continueBooks.length,
                  itemBuilder: (ctx, i) {
                    final book = continueBooks[i];
                    final frac = library.readingFractionFor(book.id);
                    final pct = (frac * 100).round();
                    return Container(
                      width: Responsive.carouselCardWidth(context),
                      margin: const EdgeInsets.only(right: 12),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(14),
                        boxShadow: [
                          BoxShadow(
                            color: Colors.black.withValues(alpha: 0.05),
                            blurRadius: 8,
                            offset: const Offset(0, 3),
                          ),
                        ],
                      ),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(14),
                        onTap: () => _openOrDownloadBook(context, book),
                        child: Padding(
                          padding: const EdgeInsets.all(10),
                          child: Row(
                            children: [
                              SizedBox(
                                width: 82,
                                height: double.infinity,
                                child: BookCover(
                                  coverUrl: book.coverImageUrl,
                                  title: book.title,
                                  borderRadius: BorderRadius.circular(10),
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      book.title,
                                      maxLines: 2,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      book.author,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                                    ),
                                    const Spacer(),
                                    ClipRRect(
                                      borderRadius: BorderRadius.circular(4),
                                      child: LinearProgressIndicator(
                                        value: frac,
                                        minHeight: 5,
                                        color: AppTheme.primaryColor,
                                        backgroundColor: Colors.grey.shade200,
                                      ),
                                    ),
                                    const SizedBox(height: 5),
                                    Row(
                                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                      children: [
                                        Text(
                                          pct > 0 ? '$pct% read' : 'Ready to read',
                                          style: TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w700,
                                            color: AppTheme.primaryColor,
                                          ),
                                        ),
                                        const Icon(Icons.play_circle_fill, color: AppTheme.primaryColor, size: 22),
                                      ],
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ),
            ],

            // Recommended For You Shelf
            if (library.recommendations.isNotEmpty) ...[
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 22, 16, 10),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Row(
                      children: [
                        const Icon(Icons.auto_awesome, color: Color(0xFFB45309), size: 20),
                        const SizedBox(width: 6),
                        Text(
                          loc?.translate('recommended') ?? 'Recommendations',
                          style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: Color(0xFF14532D)),
                        ),
                      ],
                    ),
                    TextButton(
                      onPressed: () => _openMyLibraryTab(1),
                      child: const Text('See All →', style: TextStyle(fontWeight: FontWeight.bold)),
                    ),
                  ],
                ),
              ),
              SizedBox(
                height: 235,
                child: ListView.builder(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  itemCount: library.recommendations.length,
                  itemBuilder: (ctx, i) {
                    final book = library.recommendations[i];
                    return Container(
                      width: Responsive.miniBookCardWidth(context),
                      margin: const EdgeInsets.only(right: 12),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(14),
                        boxShadow: [
                          BoxShadow(
                            color: Colors.black.withValues(alpha: 0.05),
                            blurRadius: 6,
                            offset: const Offset(0, 3),
                          ),
                        ],
                      ),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(14),
                        onTap: () {
                          Navigator.push(context, MaterialPageRoute(builder: (_) => BookDetailsScreen(book: book)));
                        },
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              flex: 3,
                              child: BookCover(
                                coverUrl: book.coverImageUrl,
                                title: book.title,
                                borderRadius: const BorderRadius.vertical(top: Radius.circular(14)),
                              ),
                            ),
                            Expanded(
                              flex: 2,
                              child: Padding(
                                padding: const EdgeInsets.all(8),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      book.title,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                                    ),
                                    Text(
                                      book.author,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(fontSize: 11, color: Colors.grey.shade600),
                                    ),
                                    const Spacer(),
                                    Row(
                                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                      children: [
                                        Row(
                                          children: [
                                            Icon(Icons.star, size: 13, color: Colors.amber.shade700),
                                            const SizedBox(width: 2),
                                            Text(
                                              book.avgRating > 0 ? book.avgRating.toStringAsFixed(1) : 'New',
                                              style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold),
                                            ),
                                          ],
                                        ),
                                        Text(
                                          book.price != null && book.price! > 0
                                              ? '${book.price!.toStringAsFixed(0)} ETB'
                                              : 'Free',
                                          style: const TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w800,
                                            color: AppTheme.primaryColor,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              ),
            ],

            // Featured Catalog Books Section
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 22, 16, 10),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    'Featured & Top Rated',
                    style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: Color(0xFF14532D)),
                  ),
                  TextButton(
                    onPressed: () => setState(() => _navIndex = 1),
                    child: const Text('Browse Store →', style: TextStyle(fontWeight: FontWeight.bold)),
                  ),
                ],
              ),
            ),
            if (library.isCatalogLoading && featuredCatalog.isEmpty)
              const Padding(
                padding: EdgeInsets.all(24),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (featuredCatalog.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Card(
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      children: [
                        const Icon(Icons.storefront_outlined, size: 42, color: AppTheme.primaryColor),
                        const SizedBox(height: 8),
                        const Text('Explore books in the Store Catalog'),
                        const SizedBox(height: 10),
                        ElevatedButton(
                          onPressed: () {
                            Navigator.push(context, MaterialPageRoute(builder: (_) => const CatalogScreen()));
                          },
                          child: const Text('Open Catalog'),
                        ),
                      ],
                    ),
                  ),
                ),
              )
            else
              LayoutBuilder(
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
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    padding: EdgeInsets.symmetric(horizontal: pad),
                    gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                      crossAxisCount: cols,
                      childAspectRatio: ratio,
                      crossAxisSpacing: 14,
                      mainAxisSpacing: 14,
                    ),
                    itemCount: featuredCatalog.length > 6 ? 6 : featuredCatalog.length,
                    itemBuilder: (ctx, i) => _StoreBookCard(
                      book: featuredCatalog[i],
                      isOwned: library.isBookOwned(featuredCatalog[i].id),
                    ),
                  );
                },
              ),
          ],
        ),
      ),
    );
  }

  // ─── 2. EMBEDDED CATALOG & SEARCH TAB ─────────────────────────────────────
  Widget _buildCatalogTab(BuildContext context, AppLocalizations? loc) {
    final library = Provider.of<LibraryProvider>(context);
    var books = List<Book>.from(library.catalog);

    if (_catalogSort == 'free') {
      books = books.where((b) => (b.price ?? 0) <= 0).toList();
    } else if (_catalogSort == 'rating') {
      books.sort((a, b) => b.avgRating.compareTo(a.avgRating));
    } else if (_catalogSort == 'price_low') {
      books.sort((a, b) => (a.price ?? 0).compareTo(b.price ?? 0));
    }

    return Scaffold(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      drawer: AppDrawer(
        currentTabIndex: _navIndex,
        onSelectTab: (idx) => setState(() => _navIndex = idx),
      ),
      appBar: AppBar(
        backgroundColor: Theme.of(context).appBarTheme.backgroundColor ?? AppTheme.primaryColor,
        foregroundColor: Colors.white,
        title: const Text('Book Catalog', style: TextStyle(fontWeight: FontWeight.w800)),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh, color: Colors.white),
            onPressed: () => library.fetchCatalog(
              language: _catalogLang,
              search: _catalogSearchCtrl.text,
            ),
          ),
        ],
      ),
      body: Column(
        children: [
          Container(
            color: Colors.white,
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 10),
            child: Column(
              children: [
                TextField(
                  controller: _catalogSearchCtrl,
                  decoration: InputDecoration(
                    hintText: 'Search books or authors...',
                    prefixIcon: const Icon(Icons.search, color: AppTheme.primaryColor),
                    suffixIcon: _catalogSearchCtrl.text.isNotEmpty
                        ? IconButton(
                            icon: const Icon(Icons.clear),
                            onPressed: () {
                              _catalogSearchCtrl.clear();
                              library.fetchCatalog(language: _catalogLang);
                              setState(() {});
                            },
                          )
                        : null,
                    filled: true,
                    fillColor: const Color(0xFFF3F4F6),
                    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 0),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                      borderSide: BorderSide.none,
                    ),
                  ),
                  onChanged: (_) => setState(() {}),
                  onSubmitted: (val) => library.fetchCatalog(language: _catalogLang, search: val),
                ),
                const SizedBox(height: 10),
                SizedBox(
                  height: 36,
                  child: ListView(
                    scrollDirection: Axis.horizontal,
                    children: _languages.map((lang) {
                      final selected = _catalogLang == lang;
                      return Padding(
                        padding: const EdgeInsets.only(right: 8),
                        child: ChoiceChip(
                          label: Text(lang),
                          selected: selected,
                          selectedColor: AppTheme.primaryColor,
                          labelStyle: TextStyle(
                            color: selected ? Colors.white : Colors.black87,
                            fontWeight: FontWeight.w600,
                            fontSize: 12,
                          ),
                          onSelected: (_) {
                            setState(() => _catalogLang = lang);
                            library.fetchCatalog(language: lang, search: _catalogSearchCtrl.text);
                          },
                        ),
                      );
                    }).toList(),
                  ),
                ),
                const SizedBox(height: 8),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      _SortChip(
                        label: 'Featured',
                        selected: _catalogSort == 'featured',
                        onTap: () => setState(() => _catalogSort = 'featured'),
                      ),
                      const SizedBox(width: 6),
                      _SortChip(
                        label: 'Top Rated',
                        selected: _catalogSort == 'rating',
                        onTap: () => setState(() => _catalogSort = 'rating'),
                      ),
                      const SizedBox(width: 6),
                      _SortChip(
                        label: 'Free Books',
                        selected: _catalogSort == 'free',
                        onTap: () => setState(() => _catalogSort = 'free'),
                      ),
                      const SizedBox(width: 6),
                      _SortChip(
                        label: 'Price: Low → High',
                        selected: _catalogSort == 'price_low',
                        onTap: () => setState(() => _catalogSort = 'price_low'),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          Expanded(
            child: library.isCatalogLoading
                ? const Center(child: CircularProgressIndicator())
                : RefreshIndicator(
                    color: AppTheme.primaryColor,
                    onRefresh: () => library.fetchCatalog(
                      language: _catalogLang,
                      search: _catalogSearchCtrl.text,
                    ),
                    child: books.isEmpty
                        ? ListView(
                            padding: const EdgeInsets.all(32),
                            children: const [
                              SizedBox(height: 40),
                              Icon(Icons.menu_book_outlined, size: 64, color: Colors.grey),
                              SizedBox(height: 12),
                              Text(
                                'No books match your filters.',
                                textAlign: TextAlign.center,
                                style: TextStyle(fontSize: 15, color: Colors.grey),
                              ),
                            ],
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
                                physics: const AlwaysScrollableScrollPhysics(),
                                padding: EdgeInsets.all(pad),
                                gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                                  crossAxisCount: cols,
                                  childAspectRatio: ratio,
                                  crossAxisSpacing: 14,
                                  mainAxisSpacing: 14,
                                ),
                                itemCount: books.length,
                                itemBuilder: (ctx, i) => _StoreBookCard(
                                  book: books[i],
                                  isOwned: library.isBookOwned(books[i].id),
                                ),
                              );
                            },
                          ),
                  ),
          ),
        ],
      ),
    );
  }

  // ─── 3. MY LIBRARY TAB (High-Contrast My Books & Recommendations) ──────────
  Widget _buildMyLibraryTab(BuildContext context, AppLocalizations? loc) {
    final library = Provider.of<LibraryProvider>(context);
    final notif = Provider.of<NotificationProvider>(context);

    return Scaffold(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      drawer: AppDrawer(
        currentTabIndex: _navIndex,
        onSelectTab: (idx) => setState(() => _navIndex = idx),
      ),
      appBar: AppBar(
        backgroundColor: Theme.of(context).appBarTheme.backgroundColor ?? AppTheme.primaryColor,
        foregroundColor: Colors.white,
        centerTitle: false,
        title: Text(
          loc?.translate('my_library') ?? 'My Library',
          style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 20),
        ),
        actions: [
          TextButton.icon(
            onPressed: () {
              Navigator.push(context, MaterialPageRoute(builder: (_) => const DownloadsScreen()));
            },
            icon: const Icon(Icons.offline_pin_outlined, color: Colors.white, size: 18),
            label: const Text('Offline', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
          ),
          _notificationButton(context, notif),
        ],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(54),
          child: Container(
            color: AppTheme.primaryColor,
            child: TabBar(
              controller: _libraryTabController,
              labelColor: Colors.white,
              unselectedLabelColor: const Color(0xFFD8F3DC),
              labelStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800, letterSpacing: 0.2),
              unselectedLabelStyle: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
              indicatorColor: AppTheme.secondaryColor,
              indicatorWeight: 4,
              dividerColor: Colors.transparent,
              tabs: [
                Tab(
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const Icon(Icons.library_books_rounded, size: 18),
                      const SizedBox(width: 6),
                      Flexible(
                        child: Text(
                          '${loc?.translate('my_books') ?? 'My Books'} (${library.library.length})',
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ],
                  ),
                ),
                Tab(
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const Icon(Icons.auto_awesome, size: 18),
                      const SizedBox(width: 6),
                      Flexible(
                        child: Text(
                          '${loc?.translate('recommended') ?? 'Recommendations'} (${library.recommendations.length})',
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
      body: TabBarView(
        controller: _libraryTabController,
        children: [
          _MyBooksTab(
            onBrowseCatalog: () => setState(() => _navIndex = 1),
            onOpenBook: (book) => _openOrDownloadBook(context, book),
          ),
          _RecommendationsTab(
            onBrowseCatalog: () => setState(() => _navIndex = 1),
          ),
        ],
      ),
    );
  }
}

class _HeroStatChip extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;
  final VoidCallback onTap;

  const _HeroStatChip({
    required this.icon,
    required this.label,
    required this.value,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
          decoration: BoxDecoration(
            color: Colors.white.withValues(alpha: 0.14),
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: Colors.white.withValues(alpha: 0.2)),
          ),
          child: Row(
            children: [
              Icon(icon, size: 16, color: AppTheme.secondaryColor),
              const SizedBox(width: 6),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(value, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 14)),
                    Text(
                      label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: Color(0xFFD8F3DC), fontSize: 10, fontWeight: FontWeight.w600),
                    ),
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

class _SortChip extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _SortChip({required this.label, required this.selected, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        decoration: BoxDecoration(
          color: selected ? const Color(0xFFE8F5E9) : Colors.grey.shade100,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(
            color: selected ? AppTheme.primaryColor : Colors.grey.shade300,
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12,
            fontWeight: selected ? FontWeight.bold : FontWeight.w500,
            color: selected ? AppTheme.primaryColor : Colors.grey.shade700,
          ),
        ),
      ),
    );
  }
}

class _StoreBookCard extends StatelessWidget {
  final Book book;
  final bool isOwned;

  const _StoreBookCard({required this.book, required this.isOwned});

  @override
  Widget build(BuildContext context) {
    final isFree = book.price == null || book.price! <= 0;
    final pubDate = (book.publishedAt ?? '').trim();
    final pubLabel = pubDate.length >= 10 ? pubDate.substring(0, 10) : '';
    return GestureDetector(
      onTap: () {
        Navigator.push(context, MaterialPageRoute(builder: (_) => BookDetailsScreen(book: book)));
      },
      child: Card(
        elevation: 2,
        color: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(
              flex: 5,
              child: Stack(
                children: [
                  BookCover(
                    coverUrl: book.coverImageUrl,
                    title: book.title,
                    borderRadius: const BorderRadius.vertical(top: Radius.circular(14)),
                  ),
                  if (isOwned)
                    Positioned(
                      top: 8,
                      right: 8,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                        decoration: BoxDecoration(
                          color: AppTheme.primaryColor,
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: const Text(
                          'OWNED',
                          style: TextStyle(color: Colors.white, fontSize: 9, fontWeight: FontWeight.w800),
                        ),
                      ),
                    )
                  else if (isFree)
                    Positioned(
                      top: 8,
                      right: 8,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                        decoration: BoxDecoration(
                          color: const Color(0xFF15803D),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: const Text(
                          'FREE',
                          style: TextStyle(color: Colors.white, fontSize: 9, fontWeight: FontWeight.w800),
                        ),
                      ),
                    ),
                ],
              ),
            ),
            Expanded(
              flex: 5,
              child: Padding(
                padding: const EdgeInsets.all(9),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      book.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Color(0xFF111827)),
                    ),
                    const SizedBox(height: 1),
                    Text(
                      book.author,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 11, color: Colors.grey.shade700, fontWeight: FontWeight.w600),
                    ),
                    if (pubLabel.isNotEmpty)
                      Text(
                        'Pub: $pubLabel',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 9.5, color: Colors.grey.shade500),
                      ),
                    if (book.description.trim().isNotEmpty) ...[
                      const SizedBox(height: 2),
                      Text(
                        book.description.trim(),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 10, color: Colors.grey.shade600, height: 1.25),
                      ),
                    ],
                    const Spacer(),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Row(
                          children: [
                            Icon(Icons.star, size: 12, color: Colors.amber.shade700),
                            const SizedBox(width: 2),
                            Text(
                              '${book.avgRating.toStringAsFixed(1)} (${book.reviewCount})',
                              style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700),
                            ),
                          ],
                        ),
                        Text(
                          '${book.totalPurchases} sold',
                          style: TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: Colors.teal.shade800),
                        ),
                      ],
                    ),
                    const SizedBox(height: 2),
                    Text(
                      isFree ? 'Free' : '${book.price!.toStringAsFixed(0)} ETB',
                      style: const TextStyle(
                        fontWeight: FontWeight.w800,
                        color: AppTheme.primaryColor,
                        fontSize: 12,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _MyBooksTab extends StatelessWidget {
  final VoidCallback onBrowseCatalog;
  final Future<void> Function(Book) onOpenBook;

  const _MyBooksTab({required this.onBrowseCatalog, required this.onOpenBook});

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    return Consumer<LibraryProvider>(
      builder: (context, library, child) {
        if (library.isLoading) {
          return const Center(child: CircularProgressIndicator());
        }
        return RefreshIndicator(
          color: AppTheme.primaryColor,
          onRefresh: () => library.fetchLibrary(),
          child: library.library.isEmpty
              ? ListView(
                  padding: const EdgeInsets.all(24),
                  children: [
                    const SizedBox(height: 40),
                    const Icon(Icons.library_books_outlined, size: 80, color: AppTheme.primaryColor),
                    const SizedBox(height: 16),
                    Text(
                      loc?.translate('library_empty') ?? 'Your library is empty.',
                      textAlign: TextAlign.center,
                      style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Color(0xFF1F2937)),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      loc?.translate('library_empty_desc') ?? 'Purchase books to add them here.',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: Colors.grey.shade600, fontSize: 13),
                    ),
                    const SizedBox(height: 20),
                    Center(
                      child: ElevatedButton.icon(
                        onPressed: onBrowseCatalog,
                        icon: const Icon(Icons.storefront),
                        label: const Text('Browse Book Catalog'),
                      ),
                    ),
                  ],
                )
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (library.offlineNotice != null)
                      Container(
                        color: Colors.amber[100],
                        padding: const EdgeInsets.all(8),
                        child: Row(children: [
                          const Icon(Icons.wifi_off, size: 16),
                          const SizedBox(width: 8),
                          Expanded(child: Text(library.offlineNotice!, style: const TextStyle(fontSize: 12))),
                        ]),
                      ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                      child: Text(
                        '${loc?.translate('my_books') ?? 'My Books'} (${library.library.length})',
                        style: const TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w800,
                          color: Color(0xFF14532D),
                        ),
                      ),
                    ),
                    Expanded(
                      child: LayoutBuilder(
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
                            physics: const AlwaysScrollableScrollPhysics(),
                            padding: EdgeInsets.fromLTRB(pad, 8, pad, 16),
                            gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                              crossAxisCount: cols,
                              childAspectRatio: ratio,
                              crossAxisSpacing: 14,
                              mainAxisSpacing: 14,
                            ),
                            itemCount: library.library.length,
                            itemBuilder: (ctx, i) => _BookCard(
                              book: library.library[i],
                              onOpenBook: onOpenBook,
                            ),
                          );
                        },
                      ),
                    ),
                  ],
                ),
        );
      },
    );
  }
}

class _BookCard extends StatelessWidget {
  final Book book;
  final Future<void> Function(Book) onOpenBook;
  const _BookCard({required this.book, required this.onOpenBook});

  @override
  Widget build(BuildContext context) {
    final library = Provider.of<LibraryProvider>(context);
    final progress = library.downloadProgress[int.tryParse(book.id) ?? -1];
    final readFraction = library.readingFractionFor(book.id);
    final readPct = (readFraction * 100).round();
    final loc = AppLocalizations.of(context);

    return GestureDetector(
      onTap: () {
        Navigator.push(
          context,
          MaterialPageRoute(builder: (_) => BookDetailsScreen(book: book)),
        );
      },
      child: Card(
        elevation: 2,
        color: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(
              flex: 3,
              child: Stack(
                children: [
                  BookCover(
                    coverUrl: book.coverImageUrl,
                    title: book.title,
                    borderRadius: const BorderRadius.vertical(top: Radius.circular(14)),
                  ),
                  if (book.isDownloaded)
                    Positioned(
                      top: 8,
                      right: 8,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
                        decoration: BoxDecoration(
                          color: Colors.black.withValues(alpha: 0.65),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              book.isDrmEncrypted ? Icons.verified_user_outlined : Icons.offline_pin,
                              size: 11,
                              color: AppTheme.secondaryColor,
                            ),
                            const SizedBox(width: 3),
                            Text(
                              book.isDrmEncrypted ? 'Offline • DRM' : 'Offline',
                              style: const TextStyle(color: Colors.white, fontSize: 9, fontWeight: FontWeight.bold),
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
            Expanded(
              flex: 2,
              child: Padding(
                padding: const EdgeInsets.all(8.0),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      book.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Color(0xFF111827)),
                    ),
                    Text(
                      book.author,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 11, color: Colors.grey[600]),
                    ),
                    const Spacer(),
                    if (readPct > 0) ...[
                      ClipRRect(
                        borderRadius: BorderRadius.circular(3),
                        child: LinearProgressIndicator(
                          value: readFraction,
                          minHeight: 4,
                          color: AppTheme.primaryColor,
                          backgroundColor: Colors.grey.shade200,
                        ),
                      ),
                      const SizedBox(height: 4),
                    ],
                    if (progress != null)
                      LinearProgressIndicator(value: progress, color: AppTheme.primaryColor)
                    else
                      SizedBox(
                        width: double.infinity,
                        child: ElevatedButton.icon(
                          style: ElevatedButton.styleFrom(
                            backgroundColor: AppTheme.primaryColor,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 8),
                            minimumSize: Size.zero,
                            tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                          ),
                          icon: Icon(
                            !book.canDownload
                                ? Icons.lock_outline
                                : (book.isDownloaded ? Icons.menu_book : Icons.download_rounded),
                            size: 14,
                          ),
                          label: Text(
                            readPct > 0
                                ? 'Resume ($readPct%)'
                                : (loc?.translate('read_now') ?? 'Read Now'),
                            style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold),
                          ),
                          onPressed: () => onOpenBook(book),
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _RecommendationsTab extends StatelessWidget {
  final VoidCallback onBrowseCatalog;

  const _RecommendationsTab({required this.onBrowseCatalog});

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final primaryColor = Theme.of(context).colorScheme.primary;

    return Consumer<LibraryProvider>(
      builder: (context, library, child) {
        return RefreshIndicator(
          color: primaryColor,
          onRefresh: () => library.fetchRecommendations(),
          child: library.recommendations.isEmpty
              ? ListView(
                  padding: const EdgeInsets.all(24),
                  children: [
                    const SizedBox(height: 40),
                    const Icon(Icons.auto_awesome, size: 80, color: AppTheme.primaryColor),
                    const SizedBox(height: 16),
                    Text(
                      loc?.translate('no_recommendations') ?? 'No recommendations yet.',
                      textAlign: TextAlign.center,
                      style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Color(0xFF1F2937)),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      loc?.translate('no_recommendations_desc') ?? 'Purchase more books to get personalized suggestions!',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: Colors.grey.shade600, fontSize: 13),
                    ),
                    const SizedBox(height: 20),
                    Center(
                      child: ElevatedButton.icon(
                        onPressed: onBrowseCatalog,
                        icon: const Icon(Icons.explore_outlined),
                        label: const Text('Explore Catalog'),
                      ),
                    ),
                  ],
                )
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                      child: Text(
                        loc?.translate('recommended') ?? 'Recommendations',
                        style: const TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w800,
                          color: Color(0xFF14532D),
                        ),
                      ),
                    ),
                    Expanded(
                      child: ListView.builder(
                        physics: const AlwaysScrollableScrollPhysics(),
                        padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                        itemCount: library.recommendations.length,
                        itemBuilder: (ctx, i) {
                          final book = library.recommendations[i];
                          final reason = book.recommendationReason;

                          return Card(
                            elevation: 2,
                            color: Colors.white,
                            margin: const EdgeInsets.only(bottom: 12),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                            child: InkWell(
                              borderRadius: BorderRadius.circular(12),
                              onTap: () {
                                Navigator.push(
                                  context,
                                  MaterialPageRoute(builder: (_) => BookDetailsScreen(book: book)),
                                );
                              },
                              child: Padding(
                                padding: const EdgeInsets.all(12.0),
                                child: Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    SizedBox(
                                      width: 62,
                                      height: 84,
                                      child: BookCover(
                                        coverUrl: book.coverImageUrl,
                                        title: book.title,
                                        borderRadius: BorderRadius.circular(8),
                                      ),
                                    ),
                                    const SizedBox(width: 14),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          if (reason != null && reason.isNotEmpty)
                                            Container(
                                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                              margin: const EdgeInsets.only(bottom: 5),
                                              decoration: BoxDecoration(
                                                color: Colors.green.shade50,
                                                borderRadius: BorderRadius.circular(6),
                                                border: Border.all(color: Colors.green.shade200, width: 0.8),
                                              ),
                                              child: Text(
                                                '✨ $reason',
                                                style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Colors.green.shade800),
                                              ),
                                            ),
                                          Text(
                                            book.title,
                                            maxLines: 2,
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15, color: Color(0xFF111827)),
                                          ),
                                          const SizedBox(height: 2),
                                          InkWell(
                                            onTap: () => showAuthorProfileSheet(
                                              context,
                                              authorId: book.authorId,
                                              authorName: book.author,
                                              avatarUrl: book.authorAvatarUrl,
                                              bio: book.authorBio,
                                              faydaVerified: book.authorFaydaVerified,
                                            ),
                                            child: Text(
                                              'By ${book.author}',
                                              style: const TextStyle(
                                                color: AppTheme.primaryColor,
                                                fontSize: 12,
                                                fontWeight: FontWeight.w700,
                                                decoration: TextDecoration.underline,
                                              ),
                                            ),
                                          ),
                                          const SizedBox(height: 6),
                                          Row(
                                            children: [
                                              Icon(Icons.star, size: 15, color: Colors.amber.shade700),
                                              const SizedBox(width: 4),
                                              Text(
                                                '${book.avgRating} (${book.reviewCount})',
                                                style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
                                              ),
                                              const Spacer(),
                                              Text(
                                                book.price != null && book.price! > 0
                                                    ? '${book.price!.toStringAsFixed(0)} ETB'
                                                    : 'Free',
                                                style: TextStyle(
                                                  fontWeight: FontWeight.bold,
                                                  color: primaryColor,
                                                  fontSize: 13,
                                                ),
                                              ),
                                            ],
                                          ),
                                        ],
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    const Icon(Icons.chevron_right, color: Colors.grey),
                                  ],
                                ),
                              ),
                            ),
                          );
                        },
                      ),
                    ),
                  ],
                ),
        );
      },
    );
  }
}
