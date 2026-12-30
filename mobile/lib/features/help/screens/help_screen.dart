import 'package:flutter/material.dart';
import '../../../core/localization.dart';

class HelpScreen extends StatelessWidget {
  const HelpScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context)!;
    const primaryGreen = Color(0xFF006400);

    final helpItems = [
      {
        'icon': Icons.menu_book_rounded,
        'title': loc.translate('faq_reading_title'),
        'desc': loc.translate('faq_reading_desc'),
        'color': primaryGreen,
      },
      {
        'icon': Icons.payment_rounded,
        'title': loc.translate('faq_payment_title'),
        'desc': loc.translate('faq_payment_desc'),
        'color': Colors.blue.shade700,
      },
      {
        'icon': Icons.account_balance_wallet_rounded,
        'title': loc.translate('faq_withdraw_title'),
        'desc': loc.translate('faq_withdraw_desc'),
        'color': const Color(0xFF15803D),
      },
      {
        'icon': Icons.verified_user_rounded,
        'title': loc.translate('faq_copyright_title'),
        'desc': loc.translate('faq_copyright_desc'),
        'color': const Color(0xFF0284C7),
      },
      {
        'icon': Icons.report_problem_rounded,
        'title': loc.translate('faq_reporting_title'),
        'desc': loc.translate('faq_reporting_desc'),
        'color': Colors.amber.shade800,
      },
    ];

    return Scaffold(
      appBar: AppBar(
        title: Text(loc.translate('help_center')),
        backgroundColor: primaryGreen,
        foregroundColor: Colors.white,
      ),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          // Banner
          Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                colors: [
                  primaryGreen,
                  primaryGreen.withValues(alpha: 0.8),
                ],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Icon(Icons.support_agent_rounded, size: 40, color: Colors.white),
                const SizedBox(height: 12),
                Text(
                  loc.translate('help_guide_title'),
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 24),

          // Help Topics
          ...helpItems.map((item) {
            return Card(
              margin: const EdgeInsets.only(bottom: 14),
              elevation: 0,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
                side: BorderSide(color: Colors.grey.shade200),
              ),
              child: Padding(
                padding: const EdgeInsets.all(16.0),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: (item['color'] as Color).withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Icon(item['icon'] as IconData, color: item['color'] as Color, size: 24),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            item['title'] as String,
                            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            item['desc'] as String,
                            style: TextStyle(fontSize: 13, color: Colors.grey.shade700, height: 1.4),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            );
          }),
        ],
      ),
    );
  }
}
