import 'package:flutter/material.dart';

/// Breakpoints and adaptive layout helpers for phones, foldables, and tablets.
class Responsive {
  const Responsive._();

  static const double smallPhone = 360;
  static const double tablet = 600;
  static const double desktop = 900;
  static const double wideDesktop = 1200;

  static double screenWidth(BuildContext context) =>
      MediaQuery.sizeOf(context).width;

  static bool isSmallPhone(BuildContext context) =>
      screenWidth(context) < smallPhone;

  static bool isTablet(BuildContext context) =>
      screenWidth(context) >= tablet;

  static bool isWide(BuildContext context) =>
      screenWidth(context) >= desktop;

  /// Horizontal page padding adapted to viewport width.
  static double horizontalPadding(BuildContext context) {
    final width = screenWidth(context);
    if (width < smallPhone) return 12;
    if (width < tablet) return 16;
    if (width < desktop) return 24;
    return 32;
  }

  /// Number of columns for book card grids based on available width.
  static int bookGridColumns(double availableWidth) {
    if (availableWidth >= wideDesktop) return 5;
    if (availableWidth >= desktop) return 4;
    if (availableWidth >= tablet) return 3;
    return 2;
  }

  /// Computes a safe aspect ratio for book cards so text never overflows on
  /// narrow phones or with larger accessibility font scales.
  static double bookCardAspectRatio(
    BuildContext context,
    double availableWidth, {
    int? columns,
    double spacing = 14,
    double horizontalPadding = 32,
  }) {
    final cols = columns ?? bookGridColumns(availableWidth);
    final usableWidth =
        (availableWidth - horizontalPadding - (spacing * (cols - 1)))
            .clamp(120.0, double.infinity);
    final cardWidth = usableWidth / cols;
    final textScale =
        MediaQuery.textScalerOf(context).scale(1.0).clamp(1.0, 1.45);
    // Keep image area proportional while guaranteeing room for metadata below.
    final coverHeight = (cardWidth * 1.18).clamp(130.0, 220.0);
    final metadataHeight = 112.0 * textScale;
    final ratio = cardWidth / (coverHeight + metadataHeight);
    return ratio.clamp(0.46, 0.72);
  }

  /// Number of columns for author KPI cards.
  static int kpiGridColumns(double availableWidth) {
    if (availableWidth >= tablet) return 4;
    return 2;
  }

  /// Safe aspect ratio for author KPI cards.
  static double kpiAspectRatio(
    BuildContext context,
    double availableWidth, {
    double spacing = 12,
  }) {
    final cols = kpiGridColumns(availableWidth);
    final cardWidth =
        ((availableWidth - (spacing * (cols - 1))) / cols).clamp(110.0, 400.0);
    final textScale =
        MediaQuery.textScalerOf(context).scale(1.0).clamp(1.0, 1.45);
    final desiredHeight = (72.0 * textScale).clamp(68.0, 114.0);
    return (cardWidth / desiredHeight).clamp(1.4, 2.4);
  }

  /// Width for horizontal book carousel cards.
  static double carouselCardWidth(
    BuildContext context, {
    double fraction = 0.72,
    double minWidth = 220,
    double maxWidth = 310,
  }) {
    final width = screenWidth(context);
    return (width * fraction).clamp(minWidth, maxWidth);
  }

  /// Width for vertical compact recommendation carousel cards.
  static double miniBookCardWidth(BuildContext context) {
    final width = screenWidth(context);
    if (width < smallPhone) return 132;
    if (width >= tablet) return 168;
    return 148;
  }
}

/// Constrains child content to a readable max width and centers it on tablets
/// and landscape screens while allowing full-width rendering on phones.
class ResponsiveContent extends StatelessWidget {
  final Widget child;
  final double maxWidth;
  final EdgeInsetsGeometry? padding;
  final AlignmentGeometry alignment;

  const ResponsiveContent({
    super.key,
    required this.child,
    this.maxWidth = 960,
    this.padding,
    this.alignment = Alignment.topCenter,
  });

  @override
  Widget build(BuildContext context) {
    final content = ConstrainedBox(
      constraints: BoxConstraints(maxWidth: maxWidth),
      child: padding != null ? Padding(padding: padding!, child: child) : child,
    );
    return Align(
      alignment: alignment,
      child: content,
    );
  }
}
