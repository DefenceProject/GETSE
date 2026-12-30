import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

const MethodChannel _launcherChannel = MethodChannel('com.getse/launcher');

/// Opens an external HTTP/HTTPS checkout URL in the device browser via native platform channel,
/// falling back to copying the URL to the clipboard if launching fails.
Future<void> openExternalCheckoutUrl(BuildContext context, String url) async {
  final uri = Uri.tryParse(url);
  bool launched = false;
  if (uri != null && (uri.scheme == 'https' || uri.scheme == 'http')) {
    try {
      final result = await _launcherChannel.invokeMethod<bool>('openUrl', {'url': url});
      launched = result == true;
    } catch (_) {
      launched = false;
    }
  }

  if (!launched && context.mounted) {
    await Clipboard.setData(ClipboardData(text: url));
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Checkout URL copied to clipboard! Open in your browser to pay.')),
    );
  }
}
