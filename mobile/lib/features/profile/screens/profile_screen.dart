import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../../core/widgets/app_drawer.dart';
import '../../../core/widgets/responsive.dart';
import '../../auth/providers/auth_provider.dart';
import '../../author/screens/author_dashboard_screen.dart';
import '../../wallet/providers/wallet_provider.dart';
import '../../wallet/screens/wallet_screen.dart';
import 'notifications_screen.dart';
import '../../reader/screens/downloads_screen.dart';
import '../../auth/screens/login_screen.dart';
import '../../help/screens/help_screen.dart';
import '../../settings/screens/settings_screen.dart';

class ProfileScreen extends StatelessWidget {
  final ValueChanged<int>? onSelectTab;
  const ProfileScreen({super.key, this.onSelectTab});

  @override
  Widget build(BuildContext context) {
    const primaryColor = Color(0xFF006400);
    final auth = Provider.of<AuthProvider>(context);
    final wallet = Provider.of<WalletProvider>(context);
    final user = auth.user;

    final username = user?['username'] ?? 'User';
    final email = user?['email'] ?? 'No email';
    final role = user?['role'] ?? 'READER';
    final surfaceCard = Theme.of(context).cardColor;

    return Scaffold(
      drawer: AppDrawer(
        currentTabIndex: 3,
        onSelectTab: onSelectTab,
      ),
      appBar: AppBar(
        title: const Text('My Profile'),
      ),
      body: SingleChildScrollView(
        padding: EdgeInsets.all(Responsive.horizontalPadding(context)),
        child: ResponsiveContent(
          maxWidth: 720,
          child: Column(
          children: [
            // User Header Card
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: surfaceCard,
                borderRadius: BorderRadius.circular(16),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.05),
                    blurRadius: 10,
                    offset: const Offset(0, 4),
                  ),
                ],
              ),
              child: Row(
                children: [
                  CircleAvatar(
                    radius: 32,
                    backgroundColor: primaryColor,
                    child: Text(
                      username.isNotEmpty ? username[0].toUpperCase() : 'U',
                      style: const TextStyle(
                        fontSize: 28,
                        fontWeight: FontWeight.bold,
                        color: Colors.white,
                      ),
                    ),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          username,
                          style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                        ),
                        Text(
                          email,
                          style: TextStyle(color: Colors.grey.shade600, fontSize: 13),
                        ),
                        const SizedBox(height: 6),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 2),
                          decoration: BoxDecoration(
                            color: role == 'ADMIN'
                                ? Colors.red.shade100
                                : role == 'AUTHOR'
                                    ? Colors.amber.shade100
                                    : Colors.green.shade100,
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Text(
                            role,
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.bold,
                              color: role == 'ADMIN'
                                  ? Colors.red.shade900
                                  : role == 'AUTHOR'
                                      ? Colors.amber.shade900
                                      : Colors.green.shade900,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 24),

            // Settings & Actions Group
            Container(
              decoration: BoxDecoration(
                color: surfaceCard,
                borderRadius: BorderRadius.circular(16),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.05),
                    blurRadius: 10,
                    offset: const Offset(0, 4),
                  ),
                ],
              ),
              child: Column(
                children: [
                  if (auth.isAuthor) ...[
                    ListTile(
                      leading: const Icon(Icons.dashboard_customize_outlined, color: primaryColor),
                      title: const Text('Author Dashboard', style: TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: const Text('Sales, reader reviews & payout accounts'),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () {
                        Navigator.pushReplacement(
                          context,
                          MaterialPageRoute(builder: (_) => const AuthorDashboardScreen()),
                        );
                      },
                    ),
                    const Divider(height: 1),
                  ],
                  ListTile(
                    leading: const Icon(Icons.account_balance_wallet_outlined, color: primaryColor),
                    title: const Text('GETSE Token Wallet', style: TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text('${wallet.tokenBalance.toStringAsFixed(2)} Tokens'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(builder: (_) => const WalletScreen()),
                      );
                    },
                  ),
                  const Divider(height: 1),
                  ListTile(
                    leading: const Icon(Icons.notifications_outlined, color: primaryColor),
                    title: const Text('Notifications'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(builder: (_) => const NotificationsScreen()),
                      );
                    },
                  ),
                  const Divider(height: 1),
                  ListTile(
                    leading: const Icon(Icons.download_for_offline_outlined, color: primaryColor),
                    title: const Text('Offline Downloads'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(builder: (_) => const DownloadsScreen()),
                      );
                    },
                  ),
                  const Divider(height: 1),
                  ListTile(
                    leading: const Icon(Icons.language, color: primaryColor),
                    title: const Text('App Language'),
                    subtitle: Text(auth.locale.languageCode == 'am' ? 'አማርኛ (Amharic)' : 'English'),
                    trailing: Switch(
                      value: auth.locale.languageCode == 'am',
                      activeThumbColor: primaryColor,
                      onChanged: (_) => auth.toggleLanguage(),
                    ),
                  ),
                  const Divider(height: 1),
                  ListTile(
                    leading: const Icon(Icons.settings_outlined, color: primaryColor),
                    title: const Text('Settings (Password & Theme)', style: TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text(auth.isDarkMode ? 'Dark Theme • Change Password' : 'White Theme • Change Password'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(builder: (_) => const SettingsScreen()),
                      );
                    },
                  ),
                  const Divider(height: 1),
                  ListTile(
                    leading: const Icon(Icons.help_outline_rounded, color: primaryColor),
                    title: const Text('Help & Reading Guide'),
                    subtitle: const Text('FAQ, Payments & Copyright Verification'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(builder: (_) => const HelpScreen()),
                      );
                    },
                  ),
                ],
              ),
            ),

            const SizedBox(height: 32),

            // Logout Button
            SizedBox(
              width: double.infinity,
              child: ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.red.shade600,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                ),
                icon: const Icon(Icons.logout),
                label: const Text('Logout', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                onPressed: () async {
                  await auth.logout();
                  if (context.mounted) {
                    Navigator.pushAndRemoveUntil(
                      context,
                      MaterialPageRoute(builder: (_) => const LoginScreen()),
                      (route) => false,
                    );
                  }
                },
              ),
            ),
          ],
          ),
        ),
      ),
    );
  }
}
