import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../../core/services/api_service.dart';
import '../../../core/theme.dart';

class AuthorAiTab extends StatefulWidget {
  final ApiService api;
  final void Function(Map<String, String> prefill) onApplyToPublish;

  const AuthorAiTab({
    super.key,
    required this.api,
    required this.onApplyToPublish,
  });

  @override
  State<AuthorAiTab> createState() => _AuthorAiTabState();
}

class _AuthorAiTabState extends State<AuthorAiTab> {
  // Section 1: Book Editor, Phrase Translator, Vocabulary, Full Review
  String _action = 'edit';
  String _sourceLang = 'Amharic';
  String _targetLang = 'English';
  String _tone = 'Literary';
  final _textCtrl = TextEditingController();
  bool _loadingText = false;
  Map<String, dynamic>? _textResult;

  // Section 2: 3 AI Book Covers from Description
  final _coverTitleCtrl = TextEditingController();
  final _coverDescCtrl = TextEditingController();
  String _coverGenre = 'Fiction';
  String _coverStyle = 'auto';
  bool _includeTitleOverlay = false;
  bool _loadingCovers = false;
  int? _regenSlot;
  Map<String, dynamic>? _coverResult;

  @override
  void dispose() {
    _textCtrl.dispose();
    _coverTitleCtrl.dispose();
    _coverDescCtrl.dispose();
    super.dispose();
  }

  Future<void> _runWritingAi() async {
    final txt = _textCtrl.text.trim();
    if (txt.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please enter text to analyze or translate.'), backgroundColor: Colors.orange),
      );
      return;
    }
    setState(() {
      _loadingText = true;
      _textResult = null;
    });
    try {
      final res = await widget.api.runAiAssistant(
        text: txt,
        action: _action,
        sourceLang: _sourceLang,
        targetLang: _targetLang,
        tone: _tone,
      );
      if (!mounted) return;
      setState(() => _textResult = res);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('AI request failed: $e'), backgroundColor: Colors.red),
      );
    } finally {
      if (mounted) setState(() => _loadingText = false);
    }
  }

  Future<void> _generateThreeCovers() async {
    final desc = _coverDescCtrl.text.trim();
    if (desc.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please describe your book cover specifications first.'), backgroundColor: Colors.orange),
      );
      return;
    }
    setState(() {
      _loadingCovers = true;
      _coverResult = null;
    });
    try {
      final res = await widget.api.runAiAssistant(
        text: desc,
        action: 'cover',
        title: _coverTitleCtrl.text.trim(),
        genre: _coverGenre,
        style: _coverStyle,
        includeTitleOverlay: _includeTitleOverlay,
      );
      if (!mounted) return;
      setState(() => _coverResult = res);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Cover generation failed: $e'), backgroundColor: Colors.red),
      );
    } finally {
      if (mounted) setState(() => _loadingCovers = false);
    }
  }

  Future<void> _regenerateSingleCover(int idx) async {
    final desc = _coverDescCtrl.text.trim();
    if (desc.isEmpty) return;
    setState(() => _regenSlot = idx);
    try {
      final res = await widget.api.runAiAssistant(
        text: desc,
        action: 'cover',
        title: _coverTitleCtrl.text.trim(),
        genre: _coverGenre,
        style: _coverStyle,
        includeTitleOverlay: _includeTitleOverlay,
        slotIndex: idx,
      );
      if (!mounted) return;
      final newConcepts = (res['cover_concepts'] as List?) ?? [];
      if (newConcepts.isNotEmpty && _coverResult != null) {
        final updated = Map<String, dynamic>.from(_coverResult!);
        final list = List<dynamic>.from((updated['cover_concepts'] as List?) ?? []);
        if (idx < list.length) {
          list[idx] = newConcepts.first;
          updated['cover_concepts'] = list;
          setState(() => _coverResult = updated);
        }
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Regeneration failed: $e'), backgroundColor: Colors.red),
      );
    } finally {
      if (mounted) setState(() => _regenSlot = null);
    }
  }

  void _showCoverFullscreen(String url, String title) {
    showDialog<void>(
      context: context,
      builder: (ctx) => Dialog(
        backgroundColor: Colors.black87,
        insetPadding: const EdgeInsets.all(16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            AppBar(
              backgroundColor: Colors.transparent,
              foregroundColor: Colors.white,
              elevation: 0,
              title: Text(title, style: const TextStyle(fontSize: 14)),
              automaticallyImplyLeading: false,
              actions: [
                IconButton(icon: const Icon(Icons.close), onPressed: () => Navigator.pop(ctx)),
              ],
            ),
            Flexible(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 0, 12, 16),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(10),
                  child: Image.network(url, fit: BoxFit.contain),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  List<Color> _coverGradientForIndex(int idx) {
    if (idx == 0) return const [Color(0xFF004D00), Color(0xFF006400), Color(0xFF022C22)];
    if (idx == 1) return const [Color(0xFF0F172A), Color(0xFF0E4D64), Color(0xFF065F46)];
    return const [Color(0xFF7F1D1D), Color(0xFF450A0A), Color(0xFF1E1B18)];
  }

  Color _parseHexColor(String? hex, Color fallback) {
    final cleaned = (hex ?? '').trim().replaceFirst('#', '');
    if (cleaned.length != 6) return fallback;
    final val = int.tryParse('FF$cleaned', radix: 16);
    return val != null ? Color(val) : fallback;
  }

  IconData _motifIconForKey(String motifKey) {
    switch (motifKey) {
      case 'cosmos':
        return Icons.nights_stay_rounded;
      case 'water':
        return Icons.water_rounded;
      case 'romance':
        return Icons.favorite_rounded;
      case 'mountain':
        return Icons.landscape_rounded;
      case 'tech':
        return Icons.memory_rounded;
      case 'heritage':
        return Icons.castle_rounded;
      case 'faith':
        return Icons.auto_awesome_rounded;
      case 'city':
        return Icons.location_city_rounded;
      case 'music':
        return Icons.music_note_rounded;
      default:
        return Icons.menu_book_rounded;
    }
  }

  @override
  Widget build(BuildContext context) {
    final covers = (_coverResult?['cover_concepts'] as List?) ?? [];
    final phrases = (_textResult?['phrases'] as List?) ?? [];
    final words = (_textResult?['words'] as List?) ?? [];
    final suggestions = (_textResult?['suggestions'] as List?) ?? [];

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        // ─── SECTION 1: AI BOOK EDITOR & PHRASE TRANSLATOR ───────────────────
        Card(
          color: Colors.white,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('🤖 AI Book Editor & Phrase Translator', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: AppTheme.primaryColor)),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    for (final item in [
                      ['edit', '✏️ Book Editor'],
                      ['translate', '🌐 Phrase Translator'],
                      ['vocabulary', '📖 Vocabulary'],
                      ['general', '🔍 Full Review'],
                    ])
                      ChoiceChip(
                        label: Text(item[1]),
                        selected: _action == item[0],
                        onSelected: (_) => setState(() {
                          _action = item[0];
                          _textResult = null;
                        }),
                      ),
                  ],
                ),
                if (_action == 'translate') ...[
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          initialValue: _sourceLang,
                          decoration: const InputDecoration(labelText: 'From', border: OutlineInputBorder(), isDense: true),
                          items: const [
                            DropdownMenuItem(value: 'Amharic', child: Text('Amharic')),
                            DropdownMenuItem(value: 'English', child: Text('English')),
                            DropdownMenuItem(value: 'Afaan Oromo', child: Text('Oromo')),
                            DropdownMenuItem(value: 'Tigrinya', child: Text('Tigrinya')),
                          ],
                          onChanged: (v) => setState(() => _sourceLang = v ?? 'Amharic'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          initialValue: _targetLang,
                          decoration: const InputDecoration(labelText: 'To', border: OutlineInputBorder(), isDense: true),
                          items: const [
                            DropdownMenuItem(value: 'English', child: Text('English')),
                            DropdownMenuItem(value: 'Amharic', child: Text('Amharic')),
                            DropdownMenuItem(value: 'Afaan Oromo', child: Text('Oromo')),
                            DropdownMenuItem(value: 'Tigrinya', child: Text('Tigrinya')),
                          ],
                          onChanged: (v) => setState(() => _targetLang = v ?? 'English'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      DropdownButton<String>(
                        value: _tone,
                        items: const [
                          DropdownMenuItem(value: 'Literary', child: Text('Literary Tone')),
                          DropdownMenuItem(value: 'Poetic', child: Text('Poetic Tone')),
                          DropdownMenuItem(value: 'Formal', child: Text('Formal Tone')),
                        ],
                        onChanged: (v) => setState(() => _tone = v ?? 'Literary'),
                      ),
                      TextButton(
                        onPressed: () {
                          _sourceLang = 'Amharic';
                          _targetLang = 'English';
                          _textCtrl.text = 'ፀሐይ በደብረ ታቦር ሰንሰለታማ ተራሮች ጀርባ ቀስ እያለች ስትጠልቅ። እውቀት የነፃነት በር ነው፤ ንባብ ደግሞ የብርሃን መንገድ ነው።';
                          setState(() {});
                        },
                        child: const Text('Load Amharic Sample'),
                      ),
                    ],
                  ),
                ],
                const SizedBox(height: 10),
                TextField(
                  controller: _textCtrl,
                  maxLines: 5,
                  decoration: InputDecoration(
                    labelText: _action == 'translate' ? 'Source Paragraph / Phrases' : 'Paste Manuscript Draft / Chapter',
                    border: const OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 12),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton.icon(
                    onPressed: _loadingText ? null : _runWritingAi,
                    icon: const Icon(Icons.auto_awesome),
                    label: Text(_loadingText ? 'Processing...' : _action == 'translate' ? 'Translate Phrase-by-Phrase' : 'Run AI Assistant'),
                    style: ElevatedButton.styleFrom(padding: const EdgeInsets.symmetric(vertical: 14)),
                  ),
                ),

                if (_textResult != null) ...[
                  const SizedBox(height: 14),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF0FDF4),
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: Colors.green.shade300),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('${_textResult!['feedback'] ?? ''}', style: const TextStyle(fontSize: 13)),
                        if ((_textResult!['full_translation'] ?? '').toString().isNotEmpty) ...[
                          const Divider(),
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              const Text('Full Translation:', style: TextStyle(fontWeight: FontWeight.bold, color: AppTheme.primaryColor)),
                              IconButton(
                                icon: const Icon(Icons.copy, size: 18),
                                tooltip: 'Copy',
                                onPressed: () {
                                  Clipboard.setData(ClipboardData(text: '${_textResult!['full_translation']}'));
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    const SnackBar(content: Text('Copied translation!')),
                                  );
                                },
                              ),
                            ],
                          ),
                          SelectableText('${_textResult!['full_translation']}', style: const TextStyle(fontWeight: FontWeight.w600)),
                        ],
                        if (words.isNotEmpty) ...[
                          const Divider(),
                          Text('Word-by-Word Translation (${words.length} words):', style: const TextStyle(fontWeight: FontWeight.bold)),
                          const SizedBox(height: 6),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: words.map((w) {
                              return Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
                                decoration: BoxDecoration(
                                  color: Colors.white,
                                  borderRadius: BorderRadius.circular(8),
                                  border: Border.all(color: Colors.green.shade200),
                                ),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Text('${w['sourceWord'] ?? ''}', style: TextStyle(fontSize: 11, color: Colors.grey.shade700)),
                                    Text('→ ${w['translatedWord'] ?? ''}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: AppTheme.primaryColor)),
                                  ],
                                ),
                              );
                            }).toList(),
                          ),
                        ],
                        if ((_textResult!['edited_text'] ?? '').toString().isNotEmpty) ...[
                          const Divider(),
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              const Text('Polished Manuscript:', style: TextStyle(fontWeight: FontWeight.bold, color: AppTheme.primaryColor)),
                              IconButton(
                                icon: const Icon(Icons.copy, size: 18),
                                tooltip: 'Copy',
                                onPressed: () {
                                  Clipboard.setData(ClipboardData(text: '${_textResult!['edited_text']}'));
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    const SnackBar(content: Text('Copied edited text!')),
                                  );
                                },
                              ),
                            ],
                          ),
                          SelectableText('${_textResult!['edited_text']}'),
                        ],
                        if (phrases.isNotEmpty) ...[
                          const Divider(),
                          const Text('Phrase-by-Phrase Breakdown:', style: TextStyle(fontWeight: FontWeight.bold)),
                          const SizedBox(height: 6),
                          ...phrases.map((p) => Padding(
                                padding: const EdgeInsets.only(bottom: 8),
                                child: Container(
                                  padding: const EdgeInsets.all(8),
                                  decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(8)),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text('${p['index']}. ${p['sourcePhrase']}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12)),
                                      Text('→ ${p['translatedPhrase']}', style: const TextStyle(color: AppTheme.primaryColor, fontWeight: FontWeight.w700, fontSize: 13)),
                                      if ((p['culturalNote'] ?? '').toString().isNotEmpty)
                                        Text('${p['culturalNote']}', style: TextStyle(fontSize: 11, color: Colors.grey.shade600)),
                                    ],
                                  ),
                                ),
                              )),
                        ],
                        if (suggestions.isNotEmpty) ...[
                          const Divider(),
                          ...suggestions.map((s) => Text('• $s', style: const TextStyle(fontSize: 12))),
                        ],
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),

        const SizedBox(height: 16),

        // ─── SECTION 2: AI COVER GENERATOR (3 COVERS FROM DESCRIPTION) ─────
        Card(
          color: Colors.white,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('🎨 AI Cover Studio', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: AppTheme.primaryColor)),
                const SizedBox(height: 12),
                TextField(
                  controller: _coverTitleCtrl,
                  decoration: const InputDecoration(labelText: 'Book Title (Optional)', border: OutlineInputBorder()),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        initialValue: _coverGenre,
                        decoration: const InputDecoration(labelText: 'Genre', border: OutlineInputBorder(), isDense: true),
                        items: const [
                          DropdownMenuItem(value: 'Fiction', child: Text('Fiction')),
                          DropdownMenuItem(value: 'History', child: Text('History')),
                          DropdownMenuItem(value: 'Romance', child: Text('Romance')),
                          DropdownMenuItem(value: 'Philosophy', child: Text('Philosophy')),
                          DropdownMenuItem(value: 'Science', child: Text('Science & Tech')),
                          DropdownMenuItem(value: 'Poetry', child: Text('Poetry')),
                          DropdownMenuItem(value: 'Religious', child: Text('Religious')),
                        ],
                        onChanged: (v) => setState(() => _coverGenre = v ?? 'Fiction'),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        initialValue: _coverStyle,
                        decoration: const InputDecoration(labelText: 'Art Style', border: OutlineInputBorder(), isDense: true),
                        items: const [
                          DropdownMenuItem(value: 'auto', child: Text('Auto (From Desc)')),
                          DropdownMenuItem(value: 'photorealistic', child: Text('Photorealistic')),
                          DropdownMenuItem(value: 'oil_painting', child: Text('Oil Painting')),
                          DropdownMenuItem(value: 'watercolor', child: Text('Watercolor')),
                          DropdownMenuItem(value: 'minimalist', child: Text('Minimalist')),
                          DropdownMenuItem(value: 'digital_fantasy', child: Text('Fantasy Art')),
                          DropdownMenuItem(value: 'vintage', child: Text('Vintage')),
                          DropdownMenuItem(value: 'line_art', child: Text('Ink & Sketch')),
                        ],
                        onChanged: (v) => setState(() => _coverStyle = v ?? 'auto'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _coverDescCtrl,
                  maxLines: 4,
                  decoration: const InputDecoration(
                    labelText: 'Cover Specifications & Description *',
                    hintText: 'Describe scene, colors, mood...',
                    border: OutlineInputBorder(),
                  ),
                ),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  dense: true,
                  title: const Text('Overlay Book Title onto cover image', style: TextStyle(fontSize: 13)),
                  value: _includeTitleOverlay,
                  onChanged: (v) => setState(() => _includeTitleOverlay = v),
                ),
                const SizedBox(height: 6),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton.icon(
                    onPressed: _loadingCovers ? null : _generateThreeCovers,
                    icon: const Icon(Icons.palette),
                    label: Text(_loadingCovers ? 'Generating 3 Covers...' : 'Generate 3 AI Book Covers'),
                    style: ElevatedButton.styleFrom(padding: const EdgeInsets.symmetric(vertical: 14)),
                  ),
                ),

                if (covers.isNotEmpty) ...[
                  const SizedBox(height: 14),
                  if ((_coverResult?['detected_mood'] ?? '').toString().isNotEmpty ||
                      ((_coverResult?['detected_motifs'] as List?) ?? []).isNotEmpty) ...[
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: [
                        if ((_coverResult?['detected_mood'] ?? '').toString().isNotEmpty)
                          Chip(
                            label: Text(
                              'Mood: ${_coverResult!['detected_mood']}',
                              style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700),
                            ),
                            backgroundColor: const Color(0xFFECFDF5),
                            visualDensity: VisualDensity.compact,
                          ),
                        for (final kw in ((_coverResult?['detected_motifs'] as List?) ?? []))
                          Chip(
                            label: Text('#$kw', style: const TextStyle(fontSize: 11)),
                            backgroundColor: const Color(0xFFFEF3C7),
                            visualDensity: VisualDensity.compact,
                          ),
                      ],
                    ),
                    const SizedBox(height: 10),
                  ],
                  ...List.generate(covers.length, (i) {
                    final cov = covers[i] as Map<String, dynamic>;
                    final label = (cov['label'] ?? 'Design ${i + 1}').toString();
                    final palette = (cov['palette'] ?? '').toString();
                    final imageUrl = (cov['imageUrl'] ?? '').toString();
                    final motifKey = (cov['motif_key'] ?? '').toString();
                    final conceptSummary = (cov['concept_summary'] ?? '').toString();
                    final palColors = (cov['palette_colors'] as List?) ?? const [];
                    final fallbackGrad = _coverGradientForIndex(i);
                    final bg1 = palColors.isNotEmpty
                        ? _parseHexColor(palColors[0]?.toString(), fallbackGrad.first)
                        : fallbackGrad.first;
                    final bg2 = palColors.length > 1
                        ? _parseHexColor(palColors[1]?.toString(), fallbackGrad.last)
                        : fallbackGrad.last;
                    final accentColor = palColors.length > 2
                        ? _parseHexColor(palColors[2]?.toString(), const Color(0xFFFFD700))
                        : const Color(0xFFFFD700);
                    final textColor = palColors.length > 3
                        ? _parseHexColor(palColors[3]?.toString(), Colors.white)
                        : Colors.white;
                    final titlePreview = _coverTitleCtrl.text.trim().isNotEmpty
                        ? _coverTitleCtrl.text.trim()
                        : _coverDescCtrl.text.trim().split(RegExp(r'[.\n]')).first;

                    final resolvedImgUrl = ApiService.resolveMediaUrl(imageUrl);
                    final isHttpCover = resolvedImgUrl.startsWith('http://') || resolvedImgUrl.startsWith('https://');
                    final sourceTag = (cov['source'] ?? '').toString();
                    final isFallback = sourceTag == 'spec-raster' || sourceTag == 'vector-fallback';

                    final fallbackPreview = Container(
                      width: 106,
                      height: 150,
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: accentColor.withValues(alpha: 0.7), width: 1.4),
                        gradient: LinearGradient(
                          colors: [bg1, bg2],
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                        ),
                      ),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            _coverGenre.toUpperCase(),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(fontSize: 7, color: accentColor, fontWeight: FontWeight.bold),
                          ),
                          Text(
                            titlePreview,
                            maxLines: 3,
                            overflow: TextOverflow.ellipsis,
                            textAlign: TextAlign.center,
                            style: TextStyle(color: textColor, fontWeight: FontWeight.bold, fontSize: 10),
                          ),
                          Container(
                            padding: const EdgeInsets.all(6),
                            decoration: BoxDecoration(
                              color: accentColor.withValues(alpha: 0.18),
                              shape: BoxShape.circle,
                            ),
                            child: Icon(_motifIconForKey(motifKey), size: 22, color: accentColor),
                          ),
                        ],
                      ),
                    );

                    return Container(
                      margin: const EdgeInsets.only(bottom: 12),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: Colors.grey.shade300),
                        color: const Color(0xFFF8FAFC),
                      ),
                      child: Row(
                        children: [
                          GestureDetector(
                            onTap: isHttpCover ? () => _showCoverFullscreen(resolvedImgUrl, label) : null,
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(8),
                              child: isHttpCover
                                  ? SizedBox(
                                      width: 106,
                                      height: 150,
                                      child: Image.network(
                                        resolvedImgUrl,
                                        fit: BoxFit.cover,
                                        loadingBuilder: (context, child, progress) {
                                          if (progress == null) return child;
                                          return Stack(
                                            fit: StackFit.expand,
                                            children: [
                                              fallbackPreview,
                                              const Center(child: CircularProgressIndicator(strokeWidth: 2)),
                                            ],
                                          );
                                        },
                                        errorBuilder: (_, _, _) => fallbackPreview,
                                      ),
                                    )
                                  : fallbackPreview,
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Expanded(
                                      child: Text(label, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
                                    ),
                                    if (sourceTag.isNotEmpty)
                                      Container(
                                        margin: const EdgeInsets.only(left: 4),
                                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                        decoration: BoxDecoration(
                                          color: isFallback
                                              ? const Color(0xFFFEF3C7)
                                              : const Color(0xFFDCFCE7),
                                          borderRadius: BorderRadius.circular(6),
                                        ),
                                        child: Text(
                                          isFallback ? 'Scene Render' : 'AI Art',
                                          style: TextStyle(
                                            fontSize: 9.5,
                                            fontWeight: FontWeight.bold,
                                            color: isFallback
                                                ? const Color(0xFF92400E)
                                                : const Color(0xFF166534),
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                                if (conceptSummary.isNotEmpty)
                                  Padding(
                                    padding: const EdgeInsets.only(top: 4),
                                    child: Text(conceptSummary, style: const TextStyle(fontSize: 11.5, color: Colors.black87)),
                                  ),
                                if (palette.isNotEmpty)
                                  Padding(
                                    padding: const EdgeInsets.only(top: 4),
                                    child: Text('Palette: $palette', style: TextStyle(fontSize: 11, color: Colors.grey.shade600)),
                                  ),
                                const SizedBox(height: 8),
                                Wrap(
                                  spacing: 6,
                                  runSpacing: 6,
                                  children: [
                                    OutlinedButton.icon(
                                      onPressed: (_regenSlot != null || _loadingCovers) ? null : () => _regenerateSingleCover(i),
                                      icon: _regenSlot == i
                                          ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2))
                                          : const Icon(Icons.refresh, size: 15),
                                      label: const Text('Retry', style: TextStyle(fontSize: 11.5)),
                                      style: OutlinedButton.styleFrom(
                                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                        minimumSize: Size.zero,
                                        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                      ),
                                    ),
                                    ElevatedButton.icon(
                                      onPressed: () {
                                        widget.onApplyToPublish({
                                          'title': _coverTitleCtrl.text.trim(),
                                          'description': _coverDescCtrl.text.trim(),
                                          'genre': _coverGenre,
                                          'cover_image_url': imageUrl,
                                        });
                                        ScaffoldMessenger.of(context).showSnackBar(
                                          const SnackBar(content: Text('Cover applied to Publish tab!'), backgroundColor: AppTheme.primaryColor),
                                        );
                                      },
                                      icon: const Icon(Icons.check, size: 15),
                                      label: const Text('Use Cover', style: TextStyle(fontSize: 11.5)),
                                      style: ElevatedButton.styleFrom(
                                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                        minimumSize: Size.zero,
                                        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    );
                  }),
                ],
              ],
            ),
          ),
        ),
      ],
    );
  }
}
