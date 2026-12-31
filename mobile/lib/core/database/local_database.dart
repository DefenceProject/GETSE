import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:sqflite/sqflite.dart';
import 'package:path/path.dart';

class LocalDatabase {
  static final LocalDatabase _instance = LocalDatabase._internal();
  factory LocalDatabase() => _instance;
  LocalDatabase._internal();

  static Database? _database;

  Future<Database> get database async {
    if (_database != null) return _database!;
    _database = await _initDatabase();
    return _database!;
  }

  Future<Database> _initDatabase() async {
    final dbPath = await getDatabasesPath();
    final path = join(dbPath, 'getse_offline.db');

    return await openDatabase(
      path,
      version: 2,
      onCreate: (db, version) async {
        await db.execute('''
          CREATE TABLE IF NOT EXISTS downloaded_books (
            id INTEGER PRIMARY KEY,
            title TEXT NOT NULL,
            author_name TEXT NOT NULL,
            description TEXT,
            cover_image_url TEXT,
            local_pdf_path TEXT NOT NULL,
            language TEXT,
            is_drm_encrypted INTEGER DEFAULT 0,
            is_free INTEGER DEFAULT 1,
            price REAL DEFAULT 0,
            owner_user_id TEXT,
            downloaded_at TEXT DEFAULT CURRENT_TIMESTAMP
          )
        ''');
        await db.execute('''
          CREATE TABLE IF NOT EXISTS reading_progress (
            id INTEGER PRIMARY KEY,
            book_id INTEGER NOT NULL,
            current_page INTEGER DEFAULT 0,
            total_pages INTEGER DEFAULT 0,
            last_read_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (book_id) REFERENCES downloaded_books(id)
          )
        ''');
      },
      onUpgrade: (db, oldVersion, newVersion) async {
        if (oldVersion < 2) {
          final columns = await db.rawQuery('PRAGMA table_info(downloaded_books)');
          final existingNames = columns.map((c) => c['name']?.toString()).toSet();
          if (!existingNames.contains('is_drm_encrypted')) {
            await db.execute('ALTER TABLE downloaded_books ADD COLUMN is_drm_encrypted INTEGER DEFAULT 0');
          }
          if (!existingNames.contains('is_free')) {
            await db.execute('ALTER TABLE downloaded_books ADD COLUMN is_free INTEGER DEFAULT 1');
          }
          if (!existingNames.contains('price')) {
            await db.execute('ALTER TABLE downloaded_books ADD COLUMN price REAL DEFAULT 0');
          }
          if (!existingNames.contains('owner_user_id')) {
            await db.execute('ALTER TABLE downloaded_books ADD COLUMN owner_user_id TEXT');
          }
        }
      },
    );
  }

  // Save a book to local storage (after download or encrypted DRM caching)
  Future<void> saveDownloadedBook(
    Map<String, dynamic> book,
    String localPath, {
    bool isDrmEncrypted = false,
    bool isFree = true,
    double price = 0.0,
    String? ownerUserId,
  }) async {
    if (kIsWeb) return;
    final db = await database;
    await db.insert(
      'downloaded_books',
      {
        'id': book['id'],
        'title': book['title'],
        'author_name': book['author_name'],
        'description': book['description'],
        'cover_image_url': book['cover_image_url'],
        'local_pdf_path': localPath,
        'language': book['language'],
        'is_drm_encrypted': isDrmEncrypted ? 1 : 0,
        'is_free': isFree ? 1 : 0,
        'price': price,
        'owner_user_id': ownerUserId,
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  // Delete only DRM-cached paid books (used on logout so another account can't access them)
  Future<void> deleteAllDrmCachedBooks() async {
    if (kIsWeb) return;
    final db = await database;
    await db.delete('downloaded_books', where: 'is_drm_encrypted = 1');
  }

  // Delete a cached/downloaded book entry while keeping reading progress
  Future<void> deleteOfflineEntryOnly(int bookId) async {
    if (kIsWeb) return;
    final db = await database;
    await db.delete('downloaded_books', where: 'id = ?', whereArgs: [bookId]);
  }

  // Get all downloaded books
  Future<List<Map<String, dynamic>>> getDownloadedBooks() async {
    if (kIsWeb) return [];
    final db = await database;
    return await db.query('downloaded_books', orderBy: 'downloaded_at DESC');
  }

  // Check if a book is downloaded
  Future<bool> isBookDownloaded(int bookId) async {
    if (kIsWeb) return false;
    final db = await database;
    final result = await db.query('downloaded_books', where: 'id = ?', whereArgs: [bookId]);
    return result.isNotEmpty;
  }

  // Save reading progress (keeps single up-to-date record per book)
  Future<void> saveReadingProgress(int bookId, int currentPage, int totalPages) async {
    if (kIsWeb) return;
    final db = await database;
    await db.delete('reading_progress', where: 'book_id = ?', whereArgs: [bookId]);
    await db.insert(
      'reading_progress',
      {
        'book_id': bookId,
        'current_page': currentPage,
        'total_pages': totalPages,
        'last_read_at': DateTime.now().toIso8601String(),
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  // Get reading progress
  Future<Map<String, dynamic>?> getReadingProgress(int bookId) async {
    if (kIsWeb) return null;
    final db = await database;
    final result = await db.query(
      'reading_progress',
      where: 'book_id = ?',
      whereArgs: [bookId],
      orderBy: 'id DESC',
    );
    return result.isNotEmpty ? result.first : null;
  }

  // Get all reading progress records indexed by book_id
  Future<Map<int, Map<String, dynamic>>> getAllReadingProgress() async {
    if (kIsWeb) return {};
    final db = await database;
    final rows = await db.query('reading_progress', orderBy: 'id DESC');
    final map = <int, Map<String, dynamic>>{};
    for (final row in rows) {
      final bId = row['book_id'] is int ? row['book_id'] as int : int.tryParse('${row['book_id']}');
      if (bId != null && !map.containsKey(bId)) {
        map[bId] = row;
      }
    }
    return map;
  }

  // Delete downloaded book
  Future<void> deleteDownloadedBook(int bookId) async {
    if (kIsWeb) return;
    final db = await database;
    await db.delete('downloaded_books', where: 'id = ?', whereArgs: [bookId]);
    await db.delete('reading_progress', where: 'book_id = ?', whereArgs: [bookId]);
  }
}
