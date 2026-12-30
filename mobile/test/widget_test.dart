import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:getse_mobile/main.dart';
import 'package:getse_mobile/features/auth/providers/auth_provider.dart';
import 'package:getse_mobile/features/library/providers/library_provider.dart';
import 'package:getse_mobile/features/profile/providers/notification_provider.dart';
import 'package:getse_mobile/features/wallet/providers/wallet_provider.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('App launches successfully to Splash Screen', (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues({});

    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider(create: (_) => AuthProvider()),
          ChangeNotifierProvider(create: (_) => LibraryProvider()),
          ChangeNotifierProvider(create: (_) => NotificationProvider()),
          ChangeNotifierProvider(create: (_) => WalletProvider()),
        ],
        child: const GetseMobileApp(),
      ),
    );

    await tester.pump();

    // Verify that the splash screen shows 'GETSE'.
    expect(find.text('GETSE'), findsOneWidget);

    // Let the splash navigation timer complete
    await tester.pump(const Duration(seconds: 2));
    await tester.pumpAndSettle();
  });
}
