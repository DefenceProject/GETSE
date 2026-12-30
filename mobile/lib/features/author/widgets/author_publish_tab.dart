import 'package:dio/dio.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import '../../../core/services/api_service.dart';
import '../../../core/theme.dart';

class AuthorPublishTab extends StatefulWidget {
  final ApiService api;
  final bool hasPayoutConfigured;
  final Map<String, dynamic> marketPolicy;
  final ValueNotifier<Map<String, String>?> prefillNotifier;
  final VoidCallback onGoToPayouts;
  final VoidCallback onPublished;

  const AuthorPublishTab({
    super.key,
    required this.api,
    required this.hasPayoutConfigured,
    required this.marketPolicy,
    required this.prefillNotifier,
    required this.onGoToPayouts,
    required this.onPublished,
  });

  @override
  State<AuthorPublishTab> createState() => _AuthorPublishTabState();
}

class _AuthorPublishTabState extends State<AuthorPublishTab> {
  final _formKey = GlobalKey<FormState>();

  final _titleCtrl = TextEditingController();
  final _descCtrl = TextEditingController();
  final _priceCtrl = TextEditingController();
  final _pdfUrlCtrl = TextEditingController();
  final _coverUrlCtrl = TextEditingController();
  final _audioUrlCtrl = TextEditingController();
  final _eipaRegCtrl = TextEditingController();
  final _eipaDocUrlCtrl = TextEditingController();
  final _govInstCtrl = TextEditingController();

  String _genre = '';
  String _language = 'Amharic';
  String _bookType = 'EBOOK';
  bool _isFree = false;
  bool _isGovernmentBook = false;

  bool _uploadingPdf = false;
  double _pdfProgress = 0;
  String? _pdfName;

  bool _uploadingCover = false;
  double _coverProgress = 0;
  String? _coverName;

  bool _uploadingAudio = false;
  double _audioProgress = 0;
  String? _audioName;

  bool _uploadingCopyright = false;
  double _copyrightProgress = 0;
  String? _copyrightName;

  bool _checking = false;
  Map<String, dynamic>? _report;
  bool _publishing = false;

  static const List<Map<String, String>> _genres = [
    {'value': 'Fiction', 'label': 'Fiction (ልብወለድ)'},
    {'value': 'Non-Fiction', 'label': 'Non-Fiction (እውነታዊ ጽሑፍ)'},
    {'value': 'History', 'label': 'History (ታሪክ)'},
    {'value': 'Romance', 'label': 'Romance (የፍቅር)'},
    {'value': 'Biography', 'label': 'Biography & Memoir (የሕይወት ታሪክ)'},
    {'value': 'Poetry', 'label': 'Poetry (ግጥም)'},
    {'value': 'Religious', 'label': 'Religious & Spiritual (መንፈሳዊ)'},
    {'value': 'Children', 'label': 'Children & Youth (የህፃናት)'},
    {'value': 'Education', 'label': 'Education & Academic (ትምህርታዊ)'},
    {'value': 'Business', 'label': 'Self-Help & Business (ቢዝነስ)'},
    {'value': 'Philosophy', 'label': 'Philosophy & Politics (ፍልስፍና)'},
    {'value': 'Science', 'label': 'Science & Technology (ሳይንስ)'},
    {'value': 'Other', 'label': 'Other (ሌላ)'},
  ];

  @override
  void initState() {
    super.initState();
    widget.prefillNotifier.addListener(_applyPrefill);
  }

  void _applyPrefill() {
    final data = widget.prefillNotifier.value;
    if (data == null || !mounted) return;
    setState(() {
      if ((data['title'] ?? '').isNotEmpty) _titleCtrl.text = data['title']!;
      if ((data['description'] ?? '').isNotEmpty) _descCtrl.text = data['description']!;
      if ((data['genre'] ?? '').isNotEmpty && _genres.any((g) => g['value'] == data['genre'])) {
        _genre = data['genre']!;
      }
      if ((data['cover_image_url'] ?? '').isNotEmpty) {
        _coverUrlCtrl.text = data['cover_image_url']!;
        _coverName = 'AI Generated Cover';
      }
    });
  }

  @override
  void dispose() {
    widget.prefillNotifier.removeListener(_applyPrefill);
    _titleCtrl.dispose();
    _descCtrl.dispose();
    _priceCtrl.dispose();
    _pdfUrlCtrl.dispose();
    _coverUrlCtrl.dispose();
    _audioUrlCtrl.dispose();
    _eipaRegCtrl.dispose();
    _eipaDocUrlCtrl.dispose();
    _govInstCtrl.dispose();
    super.dispose();
  }

  String _extractError(Object e, String fallback) {
    if (e is DioException) {
      final data = e.response?.data;
      if (data is Map) {
        final reasons = (data['audit'] is Map) ? data['audit']['flag_reasons'] : null;
        if (reasons is List && reasons.isNotEmpty) return reasons.first.toString();
        if (data['message'] != null) return data['message'].toString();
      }
    }
    return fallback;
  }

  Future<void> _pickAndUpload({
    required FileType fileType,
    List<String>? allowedExtensions,
    required String endpoint,
    required void Function(bool uploading, double progress) onState,
    required void Function(String url, String name) onDone,
  }) async {
    try {
      final picked = await FilePicker.platform.pickFiles(
        type: fileType,
        allowedExtensions: allowedExtensions,
      );
      if (picked == null || picked.files.isEmpty) return;
      final file = picked.files.single;
      if (file.path == null) return;

      onState(true, 0.1);
      final res = await widget.api.uploadFile(
        endpoint,
        file.path!,
        onProgress: (sent, total) {
          if (total > 0 && mounted) {
            onState(true, (sent / total).clamp(0.1, 1.0));
          }
        },
      );
      if (!mounted) return;
      onState(false, 1.0);
      onDone((res['url'] ?? '').toString(), file.name);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Uploaded ${file.name}'), backgroundColor: AppTheme.primaryColor),
      );
    } catch (e) {
      if (!mounted) return;
      onState(false, 0);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(_extractError(e, 'Upload failed: $e')), backgroundColor: Colors.red),
      );
    }
  }

  Future<void> _runPreflightCheck() async {
    if (_titleCtrl.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Enter a book title first.'), backgroundColor: Colors.orange),
      );
      return;
    }
    setState(() {
      _checking = true;
      _report = null;
    });
    try {
      final report = await widget.api.checkCopyright({
        'title': _titleCtrl.text.trim(),
        'description': _descCtrl.text.trim(),
        'file_url': _pdfUrlCtrl.text.trim(),
        'eipa_reg_number': _eipaRegCtrl.text.trim(),
        'eipa_doc_url': _eipaDocUrlCtrl.text.trim(),
        'is_government_book': _isGovernmentBook,
        'gov_institution': _govInstCtrl.text.trim(),
        'is_free': _isFree,
      });
      if (!mounted) return;
      setState(() => _report = report);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(_extractError(e, 'Verification check failed.')), backgroundColor: Colors.red),
      );
    } finally {
      if (mounted) setState(() => _checking = false);
    }
  }

  Future<void> _submit() async {
    if (!widget.hasPayoutConfigured) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Set up your CBE Account & Telebirr phone in the Payouts tab first.'),
          backgroundColor: Colors.red,
        ),
      );
      widget.onGoToPayouts();
      return;
    }
    if (!_formKey.currentState!.validate()) return;
    if (_genre.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please select a genre.'), backgroundColor: Colors.red),
      );
      return;
    }
    if (!_isGovernmentBook && _eipaDocUrlCtrl.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Copyright / EIPA document is required (or enable Governmental Book if prepared by government).'),
          backgroundColor: Colors.red,
        ),
      );
      return;
    }

    final maxCap = double.tryParse('${widget.marketPolicy['max_book_price'] ?? 500}') ?? 500;
    final parsedPrice = _isFree ? 0.0 : (double.tryParse(_priceCtrl.text.trim()) ?? 0.0);
    if (!_isFree && parsedPrice > maxCap) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Price exceeds Admin limit of ${maxCap.toStringAsFixed(0)} ETB.'), backgroundColor: Colors.red),
      );
      return;
    }

    setState(() => _publishing = true);
    try {
      final result = await widget.api.publishBook({
        'title': _titleCtrl.text.trim(),
        'description': _descCtrl.text.trim(),
        'genre': _genre,
        'language': _language,
        'book_type': _bookType,
        'is_free': _isFree || parsedPrice <= 0,
        'price': _isFree ? 0 : parsedPrice,
        'file_url': _pdfUrlCtrl.text.trim(),
        'cover_image_url': _coverUrlCtrl.text.trim(),
        'audio_url': _audioUrlCtrl.text.trim(),
        'eipa_reg_number': _isGovernmentBook ? '' : _eipaRegCtrl.text.trim(),
        'eipa_doc_url': _isGovernmentBook ? '' : _eipaDocUrlCtrl.text.trim(),
        'patent_url': _isGovernmentBook ? '' : _eipaDocUrlCtrl.text.trim(),
        'is_government_book': _isGovernmentBook,
        'gov_institution': _isGovernmentBook ? _govInstCtrl.text.trim() : '',
      });

      if (!mounted) return;
      final title = (result['title'] ?? _titleCtrl.text.trim()).toString();
      final auditStatus = (result['audit']?['copyright_status'] ?? result['copyright_status'] ?? 'PENDING').toString();
      final isFlagged = auditStatus == 'FLAGGED';
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(isFlagged
              ? '🚩 "$title" was flagged by automated content check and queued in Admin Pending Books for review.'
              : '⏳ "$title" passed automated content checking and is now Pending Admin Approval before going live.'),
          backgroundColor: isFlagged ? Colors.orange.shade800 : AppTheme.primaryColor,
        ),
      );

      _titleCtrl.clear();
      _descCtrl.clear();
      _priceCtrl.clear();
      _pdfUrlCtrl.clear();
      _coverUrlCtrl.clear();
      _audioUrlCtrl.clear();
      _eipaRegCtrl.clear();
      _eipaDocUrlCtrl.clear();
      _govInstCtrl.clear();
      setState(() {
        _genre = '';
        _isFree = false;
        _isGovernmentBook = false;
        _bookType = 'EBOOK';
        _pdfName = null;
        _coverName = null;
        _audioName = null;
        _copyrightName = null;
        _report = null;
      });
      widget.onPublished();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(_extractError(e, 'Failed to publish book.')), backgroundColor: Colors.red),
      );
    } finally {
      if (mounted) setState(() => _publishing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final maxCap = double.tryParse('${widget.marketPolicy['max_book_price'] ?? 500}') ?? 500;
    final taxPct = double.tryParse('${widget.marketPolicy['tax_rate_pct'] ?? 15}') ?? 15;
    final basePrice = _isFree ? 0.0 : (double.tryParse(_priceCtrl.text.trim()) ?? 0.0);
    final taxAmt = _isFree ? 0.0 : (basePrice * (taxPct / 100));
    final finalPrice = _isFree ? 0.0 : (basePrice + taxAmt);

    return Form(
      key: _formKey,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (!widget.hasPayoutConfigured)
            Card(
              color: const Color(0xFFFEE2E2),
              margin: const EdgeInsets.only(bottom: 14),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              child: ListTile(
                leading: const Icon(Icons.block, color: Color(0xFF991B1B)),
                title: const Text('Payment Setup Required', style: TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF991B1B))),
                subtitle: const Text('Add CBE & Telebirr first.'),
                trailing: TextButton(onPressed: widget.onGoToPayouts, child: const Text('Set Up →')),
              ),
            ),

          Card(
            color: Colors.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Publish a Book', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: AppTheme.primaryColor)),
                  const SizedBox(height: 14),
                  TextFormField(
                    controller: _titleCtrl,
                    decoration: const InputDecoration(labelText: 'Book Title *', border: OutlineInputBorder()),
                    validator: (v) => (v ?? '').trim().isEmpty ? 'Title is required' : null,
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _descCtrl,
                    maxLines: 3,
                    decoration: const InputDecoration(labelText: 'Description *', border: OutlineInputBorder()),
                    validator: (v) => (v ?? '').trim().isEmpty ? 'Description is required' : null,
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: _genre.isEmpty ? null : _genre,
                    decoration: const InputDecoration(labelText: 'Genre *', border: OutlineInputBorder()),
                    items: _genres.map((g) => DropdownMenuItem(value: g['value'], child: Text(g['label']!))).toList(),
                    onChanged: (v) => setState(() => _genre = v ?? ''),
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: _language,
                    decoration: const InputDecoration(labelText: 'Language', border: OutlineInputBorder()),
                    items: const [
                      DropdownMenuItem(value: 'Amharic', child: Text('Amharic')),
                      DropdownMenuItem(value: 'English', child: Text('English')),
                      DropdownMenuItem(value: 'Oromia', child: Text('Oromia')),
                      DropdownMenuItem(value: 'Tigrinya', child: Text('Tigrinya')),
                    ],
                    onChanged: (v) => setState(() => _language = v ?? 'Amharic'),
                  ),
                  const SizedBox(height: 14),

                  // Book Type & Free Toggle
                  const Text('Book Format', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 8,
                    children: [
                      for (final t in ['EBOOK', 'AUDIOBOOK', 'BOTH'])
                        ChoiceChip(
                          label: Text(t == 'EBOOK' ? '📖 eBook' : t == 'AUDIOBOOK' ? '🎧 Audio' : '📖🎧 Both'),
                          selected: _bookType == t,
                          onSelected: (_) => setState(() => _bookType = t),
                        ),
                    ],
                  ),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('🎁 Free Book (0 ETB)', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14)),
                    value: _isFree,
                    onChanged: (v) => setState(() => _isFree = v),
                  ),
                  if (!_isFree) ...[
                    TextFormField(
                      controller: _priceCtrl,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      onChanged: (_) => setState(() {}),
                      decoration: InputDecoration(
                        labelText: 'Base Price (ETB, Max ${maxCap.toStringAsFixed(0)} ETB) *',
                        border: const OutlineInputBorder(),
                      ),
                      validator: (v) {
                        if (_isFree) return null;
                        final p = double.tryParse((v ?? '').trim());
                        if (p == null || p <= 0) return 'Enter a valid price';
                        if (p > maxCap) return 'Max allowed is ${maxCap.toStringAsFixed(0)} ETB';
                        return null;
                      },
                    ),
                    if (basePrice > 0)
                      Container(
                        margin: const EdgeInsets.only(top: 8),
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: const Color(0xFFF0FDF4),
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(color: Colors.green.shade200),
                        ),
                        child: Text(
                          'Base: ${basePrice.toStringAsFixed(2)} ETB  +  ${taxPct.toStringAsFixed(0)}% Tax (${taxAmt.toStringAsFixed(2)} ETB)  =  Final: ${finalPrice.toStringAsFixed(2)} ETB',
                          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF14532D)),
                        ),
                      ),
                  ],

                  const Divider(height: 24),

                  // Governmental (National) Book Switch
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: _isGovernmentBook ? const Color(0xFFEFF6FF) : const Color(0xFFF8FAFC),
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: _isGovernmentBook ? Colors.blue.shade600 : Colors.grey.shade300, width: 1.5),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        SwitchListTile(
                          contentPadding: EdgeInsets.zero,
                          title: const Text('🏛️ Governmental Book', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14)),
                          value: _isGovernmentBook,
                          onChanged: (v) => setState(() {
                            _isGovernmentBook = v;
                            _report = null;
                          }),
                        ),
                        if (_isGovernmentBook) ...[
                          const SizedBox(height: 8),
                          TextFormField(
                            controller: _govInstCtrl,
                            decoration: const InputDecoration(
                              labelText: 'Government Institution / Ministry',
                              hintText: 'e.g. Ministry of Education (FDRE)',
                              border: OutlineInputBorder(),
                              filled: true,
                              fillColor: Colors.white,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),

                  const SizedBox(height: 14),

                  // PDF Upload
                  if (_bookType != 'AUDIOBOOK') ...[
                    _uploadBox(
                      title: '📄 Book PDF File *',
                      fileName: _pdfName,
                      uploading: _uploadingPdf,
                      progress: _pdfProgress,
                      urlCtrl: _pdfUrlCtrl,
                      hint: 'https://... or tap Choose PDF',
                      buttonLabel: 'Choose PDF',
                      onPick: () => _pickAndUpload(
                        fileType: FileType.custom,
                        allowedExtensions: ['pdf'],
                        endpoint: '/upload/pdf',
                        onState: (u, p) => setState(() {
                          _uploadingPdf = u;
                          _pdfProgress = p;
                        }),
                        onDone: (url, name) => setState(() {
                          _pdfUrlCtrl.text = url;
                          _pdfName = name;
                        }),
                      ),
                    ),
                    const SizedBox(height: 12),
                  ],

                  // Audio Upload
                  if (_bookType == 'AUDIOBOOK' || _bookType == 'BOTH') ...[
                    _uploadBox(
                      title: '🎧 Audiobook File ${_bookType == 'AUDIOBOOK' ? '*' : '(Optional)'}',
                      fileName: _audioName,
                      uploading: _uploadingAudio,
                      progress: _audioProgress,
                      urlCtrl: _audioUrlCtrl,
                      hint: 'https://... or tap Choose Audio',
                      buttonLabel: 'Choose Audio',
                      onPick: () => _pickAndUpload(
                        fileType: FileType.audio,
                        endpoint: '/upload/audio',
                        onState: (u, p) => setState(() {
                          _uploadingAudio = u;
                          _audioProgress = p;
                        }),
                        onDone: (url, name) => setState(() {
                          _audioUrlCtrl.text = url;
                          _audioName = name;
                        }),
                      ),
                    ),
                    const SizedBox(height: 12),
                  ],

                  // Cover Image Upload
                  _uploadBox(
                    title: '🖼️ Book Cover Image',
                    fileName: _coverName,
                    uploading: _uploadingCover,
                    progress: _coverProgress,
                    urlCtrl: _coverUrlCtrl,
                    hint: 'https://... or use AI Cover Studio',
                    buttonLabel: 'Choose Cover',
                    onPick: () => _pickAndUpload(
                      fileType: FileType.image,
                      endpoint: '/upload/image',
                      onState: (u, p) => setState(() {
                        _uploadingCover = u;
                        _coverProgress = p;
                      }),
                      onDone: (url, name) => setState(() {
                        _coverUrlCtrl.text = url;
                        _coverName = name;
                      }),
                    ),
                  ),
                  const SizedBox(height: 12),

                  // Copyright / EIPA Section (skipped for Government books)
                  if (!_isGovernmentBook) ...[
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: const Color(0xFFF0F9FF),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: Colors.lightBlue.shade400),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('🛡️ Copyright / EIPA Document (Required *)', style: TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF0369A1))),
                          const SizedBox(height: 8),
                          TextFormField(
                            controller: _eipaRegCtrl,
                            decoration: const InputDecoration(
                              labelText: 'EIPA Registration Number (Optional)',
                              hintText: 'e.g. EIPA/CR/2026/04812',
                              border: OutlineInputBorder(),
                              filled: true,
                              fillColor: Colors.white,
                            ),
                          ),
                          const SizedBox(height: 8),
                          _uploadBox(
                            title: '📜 Copyright Certificate Document *',
                            fileName: _copyrightName,
                            uploading: _uploadingCopyright,
                            progress: _copyrightProgress,
                            urlCtrl: _eipaDocUrlCtrl,
                            hint: 'Upload or paste certificate URL',
                            buttonLabel: 'Upload Cert',
                            onPick: () => _pickAndUpload(
                              fileType: FileType.custom,
                              allowedExtensions: ['pdf', 'png', 'jpg', 'jpeg', 'doc', 'docx'],
                              endpoint: '/upload/copyright',
                              onState: (u, p) => setState(() {
                                _uploadingCopyright = u;
                                _copyrightProgress = p;
                              }),
                              onDone: (url, name) => setState(() {
                                _eipaDocUrlCtrl.text = url;
                                _copyrightName = name;
                              }),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),
                  ],

                  // Pre-flight verification button
                  OutlinedButton.icon(
                    onPressed: _checking ? null : _runPreflightCheck,
                    icon: Icon(_isGovernmentBook ? Icons.account_balance : Icons.verified_user_outlined),
                    label: Text(
                      _checking
                          ? 'Checking...'
                          : _isGovernmentBook
                              ? '🏛️ Verify Government Book Origin'
                              : '🛡️ Check Copyright & EIPA',
                    ),
                    style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(46)),
                  ),

                  if (_report != null) ...[
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: (_report!['copyright_status'] == 'FLAGGED')
                            ? const Color(0xFFFEFCE8)
                            : const Color(0xFFF0FDF4),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(
                          color: (_report!['copyright_status'] == 'FLAGGED') ? Colors.orange : Colors.green,
                        ),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            _report!['copyright_status'] == 'FLAGGED'
                                ? '🚩 FLAGGED for Admin Review (Risk: ${_report!['copyright_score']}%)'
                                : '⏳ Clean — Ready for Admin Pending Queue (Risk: ${_report!['copyright_score']}%)',
                            style: const TextStyle(fontWeight: FontWeight.bold),
                          ),
                          if (_report!['title_content_match_pct'] != null || _report!['description_content_match_pct'] != null) ...[
                            const SizedBox(height: 6),
                            Text(
                              'Title-Content Match: ${_report!['title_content_match_pct'] ?? 0}%  •  Desc-Content Match: ${_report!['description_content_match_pct'] ?? 0}%',
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w700,
                                color: ((_report!['title_content_match_pct'] ?? 100) < 34 || (_report!['description_content_match_pct'] ?? 100) < 25)
                                    ? Colors.red.shade800
                                    : Colors.green.shade800,
                              ),
                            ),
                          ],
                          if (_report!['checks'] is Map) ...[
                            const SizedBox(height: 8),
                            ...(_report!['checks'] as Map).values.map((chk) {
                              final c = chk as Map;
                              final flagged = c['status'] == 'FLAGGED';
                              return Padding(
                                padding: const EdgeInsets.only(bottom: 4),
                                child: Text(
                                  '${flagged ? '🚩' : '✅'} ${c['label']}: ${c['status']}',
                                  style: TextStyle(
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w600,
                                    color: flagged ? Colors.red.shade800 : Colors.green.shade800,
                                  ),
                                ),
                              );
                            }),
                          ],
                          if (_report!['flag_reasons'] is List)
                            ...(_report!['flag_reasons'] as List).map(
                              (r) => Padding(
                                padding: const EdgeInsets.only(top: 4),
                                child: Text('• $r', style: const TextStyle(fontSize: 12)),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],

                  const SizedBox(height: 14),
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton.icon(
                      onPressed: _publishing ? null : _submit,
                      icon: const Icon(Icons.rocket_launch),
                      label: Text(_publishing ? 'Submitting...' : 'Submit for Content Check & Approval'),
                      style: ElevatedButton.styleFrom(padding: const EdgeInsets.symmetric(vertical: 15)),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _uploadBox({
    required String title,
    required String? fileName,
    required bool uploading,
    required double progress,
    required TextEditingController urlCtrl,
    required String hint,
    required String buttonLabel,
    required VoidCallback onPick,
  }) {
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: const Color(0xFFF8FAFC),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: Colors.grey.shade300),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(child: Text(title, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13))),
              OutlinedButton.icon(
                onPressed: uploading ? null : onPick,
                icon: const Icon(Icons.upload_file, size: 16),
                label: Text(uploading ? '${(progress * 100).round()}%' : buttonLabel, style: const TextStyle(fontSize: 12)),
              ),
            ],
          ),
          if (fileName != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Text('Selected: $fileName', style: const TextStyle(fontSize: 11, color: AppTheme.primaryColor, fontWeight: FontWeight.w600)),
            ),
          if (uploading)
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: LinearProgressIndicator(value: progress),
            ),
          TextFormField(
            controller: urlCtrl,
            decoration: InputDecoration(
              hintText: hint,
              isDense: true,
              border: const OutlineInputBorder(),
              filled: true,
              fillColor: Colors.white,
            ),
            style: const TextStyle(fontSize: 12),
          ),
        ],
      ),
    );
  }
}
