import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../features/auth/providers/auth_provider.dart';
import '../../features/auth/screens/login_screen.dart';
import '../../features/author/screens/author_dashboard_screen.dart';
import '../../features/help/screens/help_screen.dart';
import '../../features/library/screens/library_screen.dart';
import '../../features/library/screens/search_screen.dart';
import '../../features/profile/providers/notification_provider.dart';
import '../../features/profile/screens/notifications_screen.dart';
import '../../features/reader/screens/downloads_screen.dart';
import '../../features/reader/screens/translator_screen.dart';
import '../../features/settings/screens/settings_screen.dart';
import '../../features/wallet/providers/wallet_provider.dart';
import '../../features/wallet/screens/wallet_screen.dart';
import '../localization.dart';
import '../theme.dart';

/// Slide-out navigation sidebar for the GETSE mobile app.
class AppDrawer extends StatelessWidget {
  final int? currentTabIndex;
  final ValueChanged<int>? onSelectTab;
  final bool isAuthorDashboard;

  const AppDrawer({
    super.key,
    this.currentTabIndex,
    this.onSelectTab,
    this.isAuthorDashboard = false,
  });

  void _navigateToTab(BuildContext context, int index) {
    Navigator.pop(context);
    if (onSelectTab != null) {
      onSelectTab!(index);
      return;
    }
    Navigator.pushReplacement(
      context,
      MaterialPageRoute(builder: (_) => LibraryScreen(initialTabIndex: index)),
    );
  }

  void _pushPage(BuildContext context, Widget page) {
    Navigator.pop(context);
    Navigator.push(context, MaterialPageRoute(builder: (_) => page));
  }

  @override
  Widget build(BuildContext context) {
    final auth = Provider.of<AuthProvider>(context);
    final wallet = Provider.of<WalletProvider>(context);
    final notif = Provider.of<NotificationProvider>(context);
    final loc = AppLocalizations.of(context);

    final user = auth.user;
    final username = (user?['username'] ?? 'Reader').toString();
    final email = (user?['email'] ?? '').toString();
    final role = (user?['role'] ?? 'READER').toString().toUpperCase();
    final initials = username.isNotEmpty ? username[0].toUpperCase() : 'G';
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Drawer(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      child: Column(
        children: [
          Container(
            width: double.infinity,
            padding: EdgeInsets.fromLTRB(
              20,
              MediaQuery.paddingOf(context).top + 20,
              20,
              18,
            ),
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                colors: [Color(0xFF004D00), AppTheme.primaryColor],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    CircleAvatar(
                      radius: 24,
                      backgroundColor: AppTheme.secondaryColor,
                      child: Text(
                        initials,
                        style: const TextStyle(
                          color: Color(0xFF004D00),
                          fontWeight: FontWeight.w900,
                          fontSize: 20,
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            username,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 16,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          if (email.isNotEmpty)
                            Text(
                              email,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                color: Colors.white70,
                                fontSize: 12,
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.16),
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        role,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 10,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 0.8,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    InkWell(
                      onTap: () => _pushPage(context, const WalletScreen()),
                      borderRadius: BorderRadius.circular(999),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                        decoration: BoxDecoration(
                          color: AppTheme.secondaryColor.withValues(alpha: 0.2),
                          borderRadius: BorderRadius.circular(999),
                          border: Border.all(
                            color: AppTheme.secondaryColor.withValues(alpha: 0.65),
                          ),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(Icons.toll_rounded, color: AppTheme.secondaryColor, size: 13),
                            const SizedBox(width: 4),
                            Text(
                              '${wallet.tokenBalance.toStringAsFixed(0)} Tokens',
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 11,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),

          Expanded(
            child: ListView(
              padding: const EdgeInsets.symmetric(vertical: 8),
              children: [
                _SectionLabel('DISCOVER & LIBRARY'),
                _DrawerTile(
                  icon: Icons.explore_outlined,
                  label: 'Discover',
                  selected: !isAuthorDashboard && currentTabIndex == 0,
                  onTap: () => _navigateToTab(context, 0),
                ),
                _DrawerTile(
                  icon: Icons.storefront_outlined,
                  label: 'Book Catalog',
                  selected: !isAuthorDashboard && currentTabIndex == 1,
                  onTap: () => _navigateToTab(context, 1),
                ),
                _DrawerTile(
                  icon: Icons.library_books_outlined,
                  label: loc?.translate('my_library') ?? 'My Library',
                  selected: !isAuthorDashboard && currentTabIndex == 2,
                  onTap: () => _navigateToTab(context, 2),
                ),
                _DrawerTile(
                  icon: Icons.search_rounded,
                  label: 'Search Books',
                  onTap: () => _pushPage(context, const SearchScreen()),
                ),
                _DrawerTile(
                  icon: Icons.offline_pin_outlined,
                  label: 'Offline Downloads',
                  onTap: () => _pushPage(context, const DownloadsScreen()),
                ),
                _DrawerTile(
                  icon: Icons.translate_rounded,
                  label: 'Reader Translator',
                  onTap: () => _pushPage(context, const TranslatorScreen()),
                ),
                _DrawerTile(
                  icon: Icons.account_balance_wallet_outlined,
                  label: 'Token Wallet',
                  onTap: () => _pushPage(context, const WalletScreen()),
                ),

                if (role == 'AUTHOR') ...[
                  const Divider(height: 20),
                  _SectionLabel('AUTHOR STUDIO'),
                  _DrawerTile(
                    icon: Icons.edit_note_rounded,
                    label: 'Author Dashboard',
                    selected: isAuthorDashboard,
                    onTap: () {
                      Navigator.pop(context);
                      if (!isAuthorDashboard) {
                        Navigator.pushReplacement(
                          context,
                          MaterialPageRoute(builder: (_) => const AuthorDashboardScreen()),
                        );
                      }
                    },
                  ),
                ],

                const Divider(height: 20),
                _SectionLabel('ACCOUNT & PREFERENCES'),
                _DrawerTile(
                  icon: Icons.notifications_none_rounded,
                  label: 'Notifications',
                  trailing: notif.unreadCount > 0
                      ? Container(
                          padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                          decoration: BoxDecoration(
                            color: AppTheme.accentColor,
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(
                            '${notif.unreadCount}',
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        )
                      : null,
                  onTap: () => _pushPage(context, const NotificationsScreen()),
                ),
                _DrawerTile(
                  icon: isDark ? Icons.light_mode_outlined : Icons.dark_mode_outlined,
                  label: isDark ? 'Switch to Light Theme' : 'Switch to Dark Theme',
                  onTap: () => auth.toggleTheme(),
                ),
                _DrawerTile(
                  icon: Icons.language_rounded,
                  label: auth.locale.languageCode == 'en'
                      ? 'Language: English (Switch to አማርኛ)'
                      : 'ቋንቋ: አማርኛ (Switch to EN)',
                  onTap: () => auth.toggleLanguage(),
                ),
                _DrawerTile(
                  icon: Icons.settings_outlined,
                  label: 'Settings',
                  onTap: () => _pushPage(context, const SettingsScreen()),
                ),
                _DrawerTile(
                  icon: Icons.help_outline_rounded,
                  label: loc?.translate('help_center') ?? 'Help & FAQ',
                  onTap: () => _pushPage(context, const HelpScreen()),
                ),
              ],
            ),
          ),

          const Divider(height: 1),
          Padding(
            padding: EdgeInsets.fromLTRB(
              12,
              8,
              12,
              MediaQuery.paddingOf(context).bottom + 12,
            ),
            child: ListTile(
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              leading: const Icon(Icons.logout_rounded, color: Colors.red),
              title: Text(
                loc?.translate('logout') ?? 'Logout',
                style: const TextStyle(color: Colors.red, fontWeight: FontWeight.w700),
              ),
              onTap: () async {
                await auth.logout();
                if (!context.mounted) return;
                Navigator.pushAndRemoveUntil(
                  context,
                  MaterialPageRoute(builder: (_) => const LoginScreen()),
                  (_) => false,
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class _SectionLabel extends StatelessWidget {
  final String text;
  const _SectionLabel(this.text);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 6, 16, 4),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w800,
          letterSpacing: 0.8,
          color: Theme.of(context).colorScheme.primary.withValues(alpha: 0.75),
        ),
      ),
    );
  }
}

class _DrawerTile extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool selected;
  final Widget? trailing;
  final VoidCallback onTap;

  const _DrawerTile({
    required this.icon,
    required this.label,
    this.selected = false,
    this.trailing,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final primary = Theme.of(context).colorScheme.primary;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 1),
      child: ListTile(
        dense: true,
        selected: selected,
        selectedTileColor: primary.withValues(alpha: 0.12),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        leading: Icon(icon, color: selected ? primary : null, size: 22),
        title: Text(
          label,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
            color: selected ? primary : null,
          ),
        ),
        trailing: trailing,
        onTap: onTap,
      ),
    );
  }
}
