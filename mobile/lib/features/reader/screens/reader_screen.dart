import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_pdfview/flutter_pdfview.dart';
import '../../../core/database/local_database.dart';
import '../../../core/localization.dart';
import 'translator_screen.dart';

enum ReadingTheme { light, dark, sepia }

class ReaderScreen extends StatefulWidget {
  final String bookId;
  final String bookTitle;
  final String localPath;
  final bool isProtectedPaidBook;

  const ReaderScreen({
    super.key,
    required this.bookId,
    required this.bookTitle,
    required this.localPath,
    this.isProtectedPaidBook = false,
  });

  @override
  State<ReaderScreen> createState() => _ReaderScreenState();
}

class _ReaderScreenState extends State<ReaderScreen> {
  static const MethodChannel _drmChannel = MethodChannel('com.getse/drm');
  final LocalDatabase _db = LocalDatabase();
  int _currentPage = 0;
  int _totalPages = 0;
  bool _isReady = false;
  bool _showControls = true;
  bool _horizontalSwipe = false;
  PDFViewController? _controller;
  ReadingTheme _theme = ReadingTheme.light;

  @override
  void initState() {
    super.initState();
    if (widget.isProtectedPaidBook) {
      _setSecureScreen(true);
    }
  }

  Future<void> _setSecureScreen(bool secure) async {
    try {
      await _drmChannel.invokeMethod('setSecureScreen', {'secure': secure});
    } catch (_) {
      // Ignore on unsupported platforms
    }
  }

  void _persistProgress() {
    final parsedId = int.tryParse(widget.bookId);
    if (parsedId != null && _totalPages > 0) {
      _db.saveReadingProgress(parsedId, _currentPage, _totalPages);
    }
  }

  @override
  void dispose() {
    _persistProgress();
    if (widget.isProtectedPaidBook) {
      _setSecureScreen(false);
      try {
        final f = File(widget.localPath);
        if (f.existsSync()) f.deleteSync();
      } catch (_) {}
    }
    super.dispose();
  }

  void _openTranslatorSheet() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => Padding(
        padding: EdgeInsets.only(
          left: 16,
          right: 16,
          top: 16,
          bottom: MediaQuery.of(ctx).viewInsets.bottom + 20,
        ),
        child: const SingleChildScrollView(
          child: ReaderTranslatorSheet(),
        ),
      ),
    );
  }

  void _showJumpToPageDialog(BuildContext context, AppLocalizations loc) {
    final controller = TextEditingController(text: '${_currentPage + 1}');
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(loc.translate('jump_to_page')),
        content: Row(
          children: [
            Text('${loc.translate('page')}: '),
            const SizedBox(width: 8),
            Expanded(
              child: TextField(
                controller: controller,
                keyboardType: TextInputType.number,
                autofocus: true,
                decoration: InputDecoration(
                  hintText: '1 - $_totalPages',
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
                ),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: Text(loc.translate('cancel')),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF006400),
              foregroundColor: Colors.white,
            ),
            onPressed: () {
              final page = int.tryParse(controller.text.trim());
              if (page != null && page >= 1 && page <= _totalPages) {
                _controller?.setPage(page - 1);
                Navigator.pop(ctx);
              }
            },
            child: Text(loc.translate('go_to_page')),
          ),
        ],
      ),
    );
  }

  Color get _themeBackground {
    switch (_theme) {
      case ReadingTheme.dark:
        return const Color(0xFF18181B);
      case ReadingTheme.sepia:
        return const Color(0xFFFBF0D9);
      case ReadingTheme.light:
        return Colors.white;
    }
  }

  Color get _themeAppBarColor {
    switch (_theme) {
      case ReadingTheme.dark:
        return const Color(0xFF09090B);
      case ReadingTheme.sepia:
        return const Color(0xFF78350F);
      case ReadingTheme.light:
        return const Color(0xFF006400);
    }
  }

  Color get _accentColor =>
      _theme == ReadingTheme.sepia ? const Color(0xFFB45309) : const Color(0xFF006400);

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context)!;
    final progressPct = _totalPages > 0 ? ((_currentPage + 1) / _totalPages * 100).round() : 0;

    return Scaffold(
      backgroundColor: _themeBackground,
      appBar: _showControls
          ? AppBar(
              backgroundColor: _themeAppBarColor,
              foregroundColor: Colors.white,
              title: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    widget.bookTitle,
                    style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  if (_isReady)
                    Text(
                      'Page ${_currentPage + 1} of $_totalPages ($progressPct%)${widget.isProtectedPaidBook ? ' · 🔒 Protected' : ''}',
                      style: const TextStyle(fontSize: 11, color: Colors.white70),
                    ),
                ],
              ),
              actions: [
                IconButton(
                  tooltip: 'Translate Words & Phrases',
                  icon: const Icon(Icons.translate_rounded, color: Colors.white),
                  onPressed: _openTranslatorSheet,
                ),
                if (_isReady)
                  IconButton(
                    tooltip: loc.translate('jump_to_page'),
                    icon: const Icon(Icons.find_in_page_outlined, color: Colors.white),
                    onPressed: () => _showJumpToPageDialog(context, loc),
                  ),
                IconButton(
                  tooltip: _horizontalSwipe ? 'Vertical Scroll' : 'Horizontal Page Flip',
                  icon: Icon(
                    _horizontalSwipe ? Icons.swap_vert : Icons.swap_horiz,
                    color: Colors.white,
                  ),
                  onPressed: () {
                    setState(() => _horizontalSwipe = !_horizontalSwipe);
                  },
                ),
                IconButton(
                  tooltip: 'Focus Mode',
                  icon: const Icon(Icons.fullscreen, color: Colors.white),
                  onPressed: () => setState(() => _showControls = false),
                ),
              ],
            )
          : null,
      body: Stack(
        children: [
          Column(
            children: [
              if (_isReady)
                LinearProgressIndicator(
                  value: _totalPages > 0 ? (_currentPage + 1) / _totalPages : 0,
                  backgroundColor: Colors.grey.shade300,
                  color: _accentColor,
                  minHeight: 3,
                ),
              Expanded(
                child: GestureDetector(
                  onTap: () => setState(() => _showControls = !_showControls),
                  child: Container(
                    color: _themeBackground,
                    child: PDFView(
                      key: ValueKey('pdf_${_theme.name}_$_horizontalSwipe'),
                      filePath: widget.localPath,
                      enableSwipe: true,
                      swipeHorizontal: _horizontalSwipe,
                      autoSpacing: _horizontalSwipe,
                      pageFling: _horizontalSwipe,
                      nightMode: _theme == ReadingTheme.dark,
                      onRender: (pages) {
                        if (!mounted) return;
                        setState(() {
                          _totalPages = pages ?? 0;
                          _isReady = true;
                        });
                      },
                      onPageChanged: (page, total) {
                        if (!mounted) return;
                        setState(() {
                          _currentPage = page ?? 0;
                          if (total != null && total > 0) {
                            _totalPages = total;
                          }
                        });
                        _persistProgress();
                      },
                      onError: (error) {
                        if (!mounted) return;
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(content: Text('Error opening book: $error')),
                        );
                      },
                      onViewCreated: (controller) {
                        _controller = controller;
                        final parsedId = int.tryParse(widget.bookId);
                        if (parsedId != null) {
                          _db.getReadingProgress(parsedId).then((progress) {
                            if (progress != null && (progress['current_page'] as int? ?? 0) > 0) {
                              controller.setPage(progress['current_page']);
                            }
                          });
                        }
                      },
                    ),
                  ),
                ),
              ),
            ],
          ),
          if (widget.isProtectedPaidBook)
            Positioned.fill(
              child: IgnorePointer(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                  children: List.generate(
                    3,
                    (_) => Transform.rotate(
                      angle: -0.38,
                      child: Opacity(
                        opacity: 0.12,
                        child: Text(
                          'GETSE DRM • NO SCREENSHOT / NO RECORDING',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 1.5,
                            color: _theme == ReadingTheme.dark ? Colors.white : Colors.red.shade900,
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          if (!_showControls)
            Positioned(
              top: MediaQuery.of(context).padding.top + 10,
              right: 14,
              child: FloatingActionButton.small(
                backgroundColor: Colors.black.withValues(alpha: 0.65),
                foregroundColor: Colors.white,
                onPressed: () => setState(() => _showControls = true),
                child: const Icon(Icons.fullscreen_exit),
              ),
            ),
        ],
      ),
      bottomNavigationBar: _showControls
          ? SafeArea(
              child: Container(
                padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
                decoration: BoxDecoration(
                  color: _theme == ReadingTheme.dark ? const Color(0xFF111827) : Colors.white,
                  border: Border(top: BorderSide(color: Colors.grey.withValues(alpha: 0.2))),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.06),
                      blurRadius: 8,
                      offset: const Offset(0, -2),
                    ),
                  ],
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (_isReady && _totalPages > 1)
                      Row(
                        children: [
                          IconButton(
                            icon: Icon(
                              Icons.chevron_left,
                              color: _theme == ReadingTheme.dark ? Colors.white : _accentColor,
                            ),
                            onPressed: _currentPage > 0
                                ? () => _controller?.setPage(_currentPage - 1)
                                : null,
                          ),
                          Expanded(
                            child: Slider(
                              value: (_currentPage + 1).toDouble().clamp(1, _totalPages.toDouble()),
                              min: 1,
                              max: _totalPages.toDouble(),
                              activeColor: _accentColor,
                              onChanged: (val) => _controller?.setPage(val.round() - 1),
                            ),
                          ),
                          IconButton(
                            icon: Icon(
                              Icons.chevron_right,
                              color: _theme == ReadingTheme.dark ? Colors.white : _accentColor,
                            ),
                            onPressed: _currentPage < _totalPages - 1
                                ? () => _controller?.setPage(_currentPage + 1)
                                : null,
                          ),
                        ],
                      ),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        _ThemeChip(
                          label: 'Light',
                          icon: Icons.light_mode_outlined,
                          selected: _theme == ReadingTheme.light,
                          bgColor: Colors.white,
                          fgColor: const Color(0xFF006400),
                          onTap: () => setState(() => _theme = ReadingTheme.light),
                        ),
                        const SizedBox(width: 8),
                        _ThemeChip(
                          label: 'Sepia',
                          icon: Icons.menu_book_outlined,
                          selected: _theme == ReadingTheme.sepia,
                          bgColor: const Color(0xFFFBF0D9),
                          fgColor: const Color(0xFF78350F),
                          onTap: () => setState(() => _theme = ReadingTheme.sepia),
                        ),
                        const SizedBox(width: 8),
                        _ThemeChip(
                          label: 'Dark',
                          icon: Icons.dark_mode_outlined,
                          selected: _theme == ReadingTheme.dark,
                          bgColor: const Color(0xFF1F2937),
                          fgColor: Colors.white,
                          onTap: () => setState(() => _theme = ReadingTheme.dark),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            )
          : null,
    );
  }
}

class _ThemeChip extends StatelessWidget {
  final String label;
  final IconData icon;
  final bool selected;
  final Color bgColor;
  final Color fgColor;
  final VoidCallback onTap;

  const _ThemeChip({
    required this.label,
    required this.icon,
    required this.selected,
    required this.bgColor,
    required this.fgColor,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(20),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
        decoration: BoxDecoration(
          color: bgColor,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(
            color: selected ? const Color(0xFF006400) : Colors.grey.shade400,
            width: selected ? 2 : 1,
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 15, color: fgColor),
            const SizedBox(width: 5),
            Text(
              label,
              style: TextStyle(
                color: fgColor,
                fontSize: 12,
                fontWeight: selected ? FontWeight.bold : FontWeight.w500,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
