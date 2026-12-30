import 'dart:convert';
import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../theme.dart';

class BookCover extends StatelessWidget {
  final String coverUrl;
  final String title;
  final BorderRadius borderRadius;
  final double iconSize;

  const BookCover({
    super.key,
    required this.coverUrl,
    required this.title,
    this.borderRadius = BorderRadius.zero,
    this.iconSize = 44,
  });

  @override
  Widget build(BuildContext context) {
    final resolved = ApiService.resolveMediaUrl(coverUrl);
    final isNetworkImage = resolved.startsWith('http://') || resolved.startsWith('https://');

    return ClipRRect(
      borderRadius: borderRadius,
      child: isNetworkImage
          ? Image.network(
              resolved,
              fit: BoxFit.cover,
              width: double.infinity,
              height: double.infinity,
              errorBuilder: (_, e, s) => _stylizedFallback(),
              loadingBuilder: (context, child, loadingProgress) {
                if (loadingProgress == null) return child;
                return Container(
                  color: AppTheme.primaryColor.withValues(alpha: 0.08),
                  child: const Center(
                    child: SizedBox(
                      width: 22,
                      height: 22,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    ),
                  ),
                );
              },
            )
          : _stylizedFallback(),
    );
  }

  Color _parseHex(String? hex, Color fallback) {
    final cleaned = (hex ?? '').trim().replaceFirst('#', '');
    if (cleaned.length != 6) return fallback;
    final val = int.tryParse('FF$cleaned', radix: 16);
    return val != null ? Color(val) : fallback;
  }

  IconData _iconForMotif(String motif) {
    switch (motif) {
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

  Widget _stylizedFallback() {
    Color c1 = const Color(0xFF004D00);
    Color c2 = const Color(0xFF006400);
    Color accent = const Color(0xFFFFD700);
    IconData icon = Icons.menu_book_rounded;

    if (coverUrl.startsWith('data:image/svg+xml;base64,')) {
      try {
        final b64 = coverUrl.substring('data:image/svg+xml;base64,'.length);
        final svg = utf8.decode(base64Decode(b64));
        final stops = RegExp(r'stop-color="(#[0-9A-Fa-f]{6})"').allMatches(svg).toList();
        if (stops.isNotEmpty) c1 = _parseHex(stops[0].group(1), c1);
        if (stops.length > 1) c2 = _parseHex(stops[1].group(1), c2);
        final motifMatch = RegExp(r'data-motif="([^"]+)"').firstMatch(svg);
        if (motifMatch != null) icon = _iconForMotif(motifMatch.group(1) ?? '');
        final accMatch = RegExp(r'letter-spacing="3"\s+fill="(#[0-9A-Fa-f]{6})"').firstMatch(svg);
        if (accMatch != null) accent = _parseHex(accMatch.group(1), accent);
      } catch (_) {}
    }

    final cleanTitle = title.trim();
    return Container(
      width: double.infinity,
      height: double.infinity,
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [c1, c2],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
      ),
      padding: const EdgeInsets.all(10),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.14),
              shape: BoxShape.circle,
            ),
            child: Icon(
              icon,
              size: iconSize * 0.65,
              color: accent,
            ),
          ),
          if (cleanTitle.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(
              cleanTitle,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 11,
                fontWeight: FontWeight.w700,
                height: 1.2,
              ),
            ),
          ],
        ],
      ),
    );
  }
}
