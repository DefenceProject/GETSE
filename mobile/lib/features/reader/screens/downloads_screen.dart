import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../../core/database/local_database.dart';
import '../../../core/services/drm_cache_service.dart';
import '../../library/providers/library_provider.dart';
import 'reader_screen.dart';

class DownloadsScreen extends StatefulWidget {
  const DownloadsScreen({super.key});

  @override
  State<DownloadsScreen> createState() => _DownloadsScreenState();
}

class _DownloadsScreenState extends State<DownloadsScreen> {
  List<Map<String, dynamic>> _downloads = [];
  bool _isLoading = true;
  int? _openingBookId;

  final LocalDatabase _localDb = LocalDatabase();
  final DrmCacheService _drmCache = DrmCacheService();

  @override
  void initState() {
    super.initState();
    _loadDownloads();
  }

  Future<String?> _currentUserId() async {
    final prefs = await SharedPreferences.getInstance();
    final cachedUserRaw = prefs.getString('cached_user');
    if (cachedUserRaw == null || cachedUserRaw.isEmpty) return null;
    try {
      final parsed = jsonDecode(cachedUserRaw);
      if (parsed is Map && parsed['id'] != null) {
        return parsed['id'].toString();
      }
    } catch (_) {}
    return null;
  }

  Future<void> _loadDownloads() async {
    setState(() => _isLoading = true);
    final currentUserId = await _currentUserId();
    final data = await _localDb.getDownloadedBooks();
    final visible = data.where((b) {
      final path = b['local_pdf_path']?.toString() ?? '';
      if (path.isEmpty || !File(path).existsSync()) return false;
      final isDrm = (b['is_drm_encrypted'] as num?)?.toInt() == 1;
      if (!isDrm) return true;
      final owner = b['owner_user_id']?.toString();
      if (owner == null || owner.isEmpty) return true;
      return currentUserId != null && owner == currentUserId;
    }).toList();
    if (!mounted) return;
    setState(() {
      _downloads = visible;
      _isLoading = false;
    });
  }

  Future<void> _deleteDownload(int bookId, String title, String path, bool isDrm) async {
    final library = Provider.of<LibraryProvider>(context, listen: false);
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(isDrm ? 'Remove Offline Copy' : 'Delete Download'),
        content: Text(
          isDrm
              ? 'Remove the encrypted offline copy of "$title"? You can re-cache it anytime while online.'
              : 'Delete offline copy of "$title"?',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete', style: TextStyle(color: Colors.red)),
          ),
        ],
      ),
    );

    if (confirm == true) {
      await library.deleteOfflineBook(bookId, localPath: path, keepReadingProgress: isDrm);
      _loadDownloads();
    }
  }

  Future<void> _openOfflineBook(int bookId, String title, String path, bool isDrm) async {
    if (path.isEmpty) return;
    final library = Provider.of<LibraryProvider>(context, listen: false);
    final messenger = ScaffoldMessenger.of(context);

    String openPath = path;
    if (isDrm) {
      setState(() => _openingBookId = bookId);
      final decrypted = await _drmCache.decryptToEphemeral(path, bookId.toString());
      if (!mounted) return;
      setState(() => _openingBookId = null);
      if (decrypted == null) {
        messenger.showSnackBar(
          const SnackBar(
            content: Text('Could not unlock encrypted offline copy. Connect online to re-sync this book.'),
            backgroundColor: Colors.red,
          ),
        );
        return;
      }
      openPath = decrypted;
    }

    await Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => ReaderScreen(
          bookId: bookId.toString(),
          bookTitle: title,
          localPath: openPath,
          isProtectedPaidBook: isDrm,
        ),
      ),
    );
    if (mounted) library.refreshReadingProgress();
  }

  @override
  Widget build(BuildContext context) {
    const primaryColor = Color(0xFF006400);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Offline Library'),
        backgroundColor: primaryColor,
        foregroundColor: Colors.white,
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: primaryColor))
          : _downloads.isEmpty
              ? Center(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(Icons.download_for_offline_outlined, size: 64, color: Colors.grey.shade400),
                      const SizedBox(height: 12),
                      Text(
                        'No offline books saved yet',
                        style: TextStyle(color: Colors.grey.shade600, fontSize: 16),
                      ),
                    ],
                  ),
                )
              : ListView.builder(
                  padding: const EdgeInsets.all(12),
                  itemCount: _downloads.length,
                  itemBuilder: (context, index) {
                    final book = _downloads[index];
                    final title = (book['title'] ?? 'Untitled').toString();
                    final author = (book['author_name'] ?? 'Unknown Author').toString();
                    final path = (book['local_pdf_path'] ?? '').toString();
                    final bookId = book['id'] is int ? book['id'] as int : int.parse(book['id'].toString());
                    final isDrm = (book['is_drm_encrypted'] as num?)?.toInt() == 1;
                    final isOpening = _openingBookId == bookId;

                    return Card(
                      margin: const EdgeInsets.only(bottom: 12),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      child: ListTile(
                        leading: Container(
                          width: 44,
                          height: 56,
                          decoration: BoxDecoration(
                            color: (isDrm ? Colors.amber.shade700 : primaryColor).withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(6),
                          ),
                          child: Icon(
                            isDrm ? Icons.verified_user_outlined : Icons.picture_as_pdf,
                            color: isDrm ? Colors.amber.shade800 : primaryColor,
                          ),
                        ),
                        title: Text(title, style: const TextStyle(fontWeight: FontWeight.bold)),
                        subtitle: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(author),
                            if (isDrm)
                              Padding(
                                padding: const EdgeInsets.only(top: 2),
                                child: Text(
                                  'Protected • Encrypted offline copy',
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w600,
                                    color: Colors.amber.shade900,
                                  ),
                                ),
                              ),
                          ],
                        ),
                        trailing: isOpening
                            ? const SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(strokeWidth: 2, color: primaryColor),
                              )
                            : Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  IconButton(
                                    icon: const Icon(Icons.delete_outline, color: Colors.red),
                                    onPressed: () => _deleteDownload(bookId, title, path, isDrm),
                                  ),
                                  const Icon(Icons.arrow_forward_ios, size: 16, color: Colors.grey),
                                ],
                              ),
                        onTap: isOpening ? null : () => _openOfflineBook(bookId, title, path, isDrm),
                      ),
                    );
                  },
                ),
    );
  }
}
