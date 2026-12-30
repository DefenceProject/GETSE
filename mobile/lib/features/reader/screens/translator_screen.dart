import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../../core/services/api_service.dart';
import '../../../core/theme.dart';
import '../../../core/widgets/responsive.dart';

class TranslatorScreen extends StatelessWidget {
  final String? initialText;
  const TranslatorScreen({super.key, this.initialText});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      appBar: AppBar(
        backgroundColor: Theme.of(context).appBarTheme.backgroundColor ?? AppTheme.primaryColor,
        foregroundColor: Colors.white,
        title: const Text('GETSE Reader Translator'),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: EdgeInsets.all(Responsive.horizontalPadding(context)),
          child: ResponsiveContent(
            maxWidth: 720,
            child: Card(
              color: Theme.of(context).cardColor,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: ReaderTranslatorSheet(initialText: initialText),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class ReaderTranslatorSheet extends StatefulWidget {
  final String? initialText;
  const ReaderTranslatorSheet({super.key, this.initialText});

  @override
  State<ReaderTranslatorSheet> createState() => _ReaderTranslatorSheetState();
}

class _ReaderTranslatorSheetState extends State<ReaderTranslatorSheet> {
  final ApiService _api = ApiService();
  final TextEditingController _textCtrl = TextEditingController();

  String _sourceLang = 'Amharic';
  String _targetLang = 'English';
  String _tone = 'Literary';
  bool _loading = false;
  Map<String, dynamic>? _result;

  static const _langs = [
    ['Amharic', 'Amharic (አማርኛ)'],
    ['English', 'English'],
    ['Afaan Oromo', 'Afaan Oromo'],
    ['Tigrinya', 'Tigrinya (ትግርኛ)'],
  ];

  @override
  void initState() {
    super.initState();
    if ((widget.initialText ?? '').trim().isNotEmpty) {
      _textCtrl.text = widget.initialText!.trim();
    }
  }

  @override
  void dispose() {
    _textCtrl.dispose();
    super.dispose();
  }

  void _swapLanguages() {
    setState(() {
      final tmp = _sourceLang;
      _sourceLang = _targetLang;
      _targetLang = tmp;
    });
  }

  Future<void> _translate() async {
    final txt = _textCtrl.text.trim();
    if (txt.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please enter words or sentences to translate.'), backgroundColor: Colors.orange),
      );
      return;
    }

    setState(() {
      _loading = true;
      _result = null;
    });
    try {
      final res = await _api.runAiAssistant(
        text: txt,
        action: 'translate',
        sourceLang: _sourceLang,
        targetLang: _targetLang,
        tone: _tone,
      );
      if (!mounted) return;
      setState(() => _result = res);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Translation failed: $e'), backgroundColor: Colors.red),
      );
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final words = (_result?['words'] as List?) ?? [];
    final phrases = (_result?['phrases'] as List?) ?? [];
    final fullTranslation = (_result?['full_translation'] ?? '').toString();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        const Text(
          '🌐 Translate Every Word & Phrase',
          style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: AppTheme.primaryColor),
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              child: DropdownButtonFormField<String>(
                initialValue: _sourceLang,
                decoration: const InputDecoration(labelText: 'From', border: OutlineInputBorder(), isDense: true),
                items: _langs
                    .map((l) => DropdownMenuItem(value: l[0], child: Text(l[1], overflow: TextOverflow.ellipsis)))
                    .toList(),
                onChanged: (v) => setState(() => _sourceLang = v ?? 'Amharic'),
              ),
            ),
            IconButton(
              icon: const Icon(Icons.swap_horiz_rounded, color: AppTheme.primaryColor),
              tooltip: 'Swap Languages',
              onPressed: _swapLanguages,
            ),
            Expanded(
              child: DropdownButtonFormField<String>(
                initialValue: _targetLang,
                decoration: const InputDecoration(labelText: 'To', border: OutlineInputBorder(), isDense: true),
                items: _langs
                    .map((l) => DropdownMenuItem(value: l[0], child: Text(l[1], overflow: TextOverflow.ellipsis)))
                    .toList(),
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
                setState(() {
                  _sourceLang = 'Amharic';
                  _targetLang = 'English';
                  _textCtrl.text = 'ፀሐይ በደብረ ታቦር ሰንሰለታማ ተራሮች ጀርባ ቀስ እያለች ስትጠልቅ።';
                });
              },
              child: const Text('Load Sample'),
            ),
          ],
        ),
        TextField(
          controller: _textCtrl,
          maxLines: 4,
          decoration: const InputDecoration(
            labelText: 'Word, Sentence, or Passage',
            hintText: 'Type or paste text from your book...',
            border: OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 10),
        SizedBox(
          width: double.infinity,
          child: ElevatedButton.icon(
            onPressed: _loading ? null : _translate,
            icon: const Icon(Icons.translate_rounded),
            label: Text(_loading ? 'Translating...' : 'Translate Every Word & Phrase'),
            style: ElevatedButton.styleFrom(padding: const EdgeInsets.symmetric(vertical: 13)),
          ),
        ),

        if (_result != null) ...[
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
                if (fullTranslation.isNotEmpty) ...[
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text('Full Translation:', style: TextStyle(fontWeight: FontWeight.bold, color: AppTheme.primaryColor)),
                      IconButton(
                        icon: const Icon(Icons.copy, size: 18),
                        tooltip: 'Copy',
                        onPressed: () {
                          Clipboard.setData(ClipboardData(text: fullTranslation));
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('Copied translation!')),
                          );
                        },
                      ),
                    ],
                  ),
                  SelectableText(fullTranslation, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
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
                if (phrases.isNotEmpty) ...[
                  const Divider(),
                  const Text('Phrase-by-Phrase Breakdown:', style: TextStyle(fontWeight: FontWeight.bold)),
                  const SizedBox(height: 6),
                  ...phrases.map((p) => Container(
                        width: double.infinity,
                        margin: const EdgeInsets.only(bottom: 6),
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(8)),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('${p['index']}. ${p['sourcePhrase']}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12)),
                            Text('→ ${p['translatedPhrase']}', style: const TextStyle(color: AppTheme.primaryColor, fontWeight: FontWeight.w700, fontSize: 13)),
                          ],
                        ),
                      )),
                ],
              ],
            ),
          ),
        ],
      ],
    );
  }
}
