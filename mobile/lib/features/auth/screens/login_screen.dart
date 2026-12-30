import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../../core/widgets/responsive.dart';
import '../../../core/localization.dart';
import '../../../core/services/api_service.dart';
import '../../auth/providers/auth_provider.dart';
import '../../author/screens/author_dashboard_screen.dart';
import '../../library/screens/library_screen.dart';
import 'reset_password_screen.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _emailCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  bool _obscurePassword = true;
  bool _isRegisterMode = false;
  bool _isForgotMode = false;
  bool _otpSent = false;
  String? _otpNotice;
  String? _devOtpHint;
  final _usernameCtrl = TextEditingController();
  final _otpCtrl = TextEditingController();
  String _selectedRole = 'READER';

  @override
  void dispose() {
    _emailCtrl.dispose();
    _passwordCtrl.dispose();
    _usernameCtrl.dispose();
    _otpCtrl.dispose();
    super.dispose();
  }

  String? _validateStrongPassword(String? v) {
    final pwd = v ?? '';
    if (!_isRegisterMode) {
      return pwd.length < 6 ? (AppLocalizations.of(context)?.translate('password_length') ?? 'Min 6 characters') : null;
    }
    if (pwd.length < 8) return 'Min 8 characters required';
    if (!RegExp(r'[A-Z]').hasMatch(pwd) || !RegExp(r'[a-z]').hasMatch(pwd) || !RegExp(r'[0-9]').hasMatch(pwd)) {
      return 'Include uppercase, lowercase, and a number';
    }
    return null;
  }
  Future<void> _showSettingsDialog() async {
    final prefs = await SharedPreferences.getInstance();
    final customUrl = prefs.getString('custom_base_url') ?? '';
    final controller = TextEditingController(text: customUrl);

    if (!mounted) return;
    final loc = AppLocalizations.of(context);

    showDialog(
      context: context,
      builder: (ctx) {
        return AlertDialog(
        title: Row(
          children: [
            const Icon(Icons.dns, color: Colors.blue),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                loc?.translate('api_config') ?? 'API Configuration',
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                loc?.translate('server_url_prompt') ?? 'Enter the backend API server base URL:',
                style: const TextStyle(fontSize: 14),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: controller,
                decoration: InputDecoration(
                  labelText: loc?.translate('base_url') ?? 'Base URL',
                  hintText: 'http://192.168.1.100:5000/api',
                  border: const OutlineInputBorder(),
                  helperText: '${loc?.translate('reset_default') ?? 'Default'}: ${ApiService.defaultBaseUrl}',
                ),
              ),
              const SizedBox(height: 8),
              Text(
                loc?.translate('server_url_note') ?? 'Note: If using a physical Android device, use your host machine\'s IP (e.g. http://192.168.x.x:5000/api).',
                style: const TextStyle(fontSize: 11, color: Colors.grey, fontStyle: FontStyle.italic),
              ),
            ],
          ),
          actions: [
            TextButton(
              child: Text(loc?.translate('reset_default') ?? 'Reset to Default'),
              onPressed: () async {
                await prefs.remove('custom_base_url');
                if (!ctx.mounted) return;
                Navigator.of(ctx).pop();
                if (!mounted) return;
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(content: Text(loc?.translate('server_url_reset') ?? 'Server URL reset to platform default.')),
                );
              },
            ),
            TextButton(
              child: Text(loc?.translate('cancel') ?? 'Cancel'),
              onPressed: () => Navigator.of(ctx).pop(),
            ),
            ElevatedButton(
              child: Text(loc?.translate('save') ?? 'Save'),
              onPressed: () async {
                final url = controller.text.trim();
                if (url.isNotEmpty && !url.startsWith('http')) {
                  if (!ctx.mounted) return;
                  ScaffoldMessenger.of(ctx).showSnackBar(
                    SnackBar(content: Text(loc?.translate('url_start_error') ?? 'URL must start with http:// or https://'), backgroundColor: Colors.red),
                  );
                  return;
                }
                if (url.isEmpty) {
                  await prefs.remove('custom_base_url');
                } else {
                  await prefs.setString('custom_base_url', url);
                }
                if (!ctx.mounted) return;
                Navigator.of(ctx).pop();
                if (!mounted) return;
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(content: Text('${loc?.translate('server_url_updated') ?? 'Server URL updated:'} ${url.isEmpty ? ApiService.defaultBaseUrl : url}')),
                );
              },
            ),
          ],
        );
      },
    );
  }

  Future<void> _sendOtp() async {
    if (!_formKey.currentState!.validate()) return;
    final auth = Provider.of<AuthProvider>(context, listen: false);
    final res = await auth.sendRegistrationOtp(
      _usernameCtrl.text.trim(),
      _emailCtrl.text.trim(),
      _passwordCtrl.text,
      _selectedRole,
    );

    if (!mounted) return;
    if (res != null) {
      setState(() {
        _otpSent = true;
        _otpNotice = (res['message'] ?? 'Verification OTP sent to your email.').toString();
        _devOtpHint = res['dev_otp']?.toString();
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(_otpNotice!), backgroundColor: const Color(0xFF006400)),
      );
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(auth.error ?? 'Failed to send OTP'), backgroundColor: Colors.red),
      );
    }
  }

  Future<void> _sendForgotOtp() async {
    if (!_formKey.currentState!.validate()) return;
    final auth = Provider.of<AuthProvider>(context, listen: false);
    final res = await auth.sendForgotPasswordOtp(_emailCtrl.text.trim());
    if (!mounted) return;
    if (res != null) {
      setState(() {
        _otpSent = true;
        _otpNotice = (res['message'] ?? 'One-time login OTP sent to your email.').toString();
        _devOtpHint = res['dev_otp']?.toString();
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(_otpNotice!), backgroundColor: const Color(0xFF006400)),
      );
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(auth.error ?? 'Failed to send OTP'), backgroundColor: Colors.red),
      );
    }
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    final auth = Provider.of<AuthProvider>(context, listen: false);

    if (_isForgotMode && !_otpSent) {
      await _sendForgotOtp();
      return;
    }

    if (_isRegisterMode && !_otpSent) {
      await _sendOtp();
      return;
    }

    bool success;
    if (_isForgotMode) {
      success = await auth.otpLogin(_emailCtrl.text.trim(), _otpCtrl.text.trim());
    } else if (_isRegisterMode) {
      success = await auth.register(
        _usernameCtrl.text.trim(),
        _emailCtrl.text.trim(),
        _passwordCtrl.text,
        _selectedRole,
        otp: _otpCtrl.text.trim(),
      );
    } else {
      success = await auth.login(_emailCtrl.text.trim(), _passwordCtrl.text);
    }

    if (!mounted) return;
    if (success) {
      Navigator.pushReplacement(
        context,
        MaterialPageRoute(
          builder: (_) => auth.mustResetPassword
              ? const ResetPasswordScreen()
              : (auth.isAuthor ? const AuthorDashboardScreen() : const LibraryScreen()),
        ),
      );
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(auth.error ?? 'An error occurred'), backgroundColor: Colors.red),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = Provider.of<AuthProvider>(context);
    final primaryColor = Theme.of(context).colorScheme.primary;
    final loc = AppLocalizations.of(context);

    return Scaffold(
      body: Stack(
        children: [
          Container(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [primaryColor, primaryColor.withValues(alpha: 0.7), Colors.white],
                stops: const [0.0, 0.3, 0.6],
              ),
            ),
            child: SafeArea(
              child: SingleChildScrollView(
                child: Padding(
                  padding: EdgeInsets.all(Responsive.horizontalPadding(context)),
                  child: ResponsiveContent(
                    maxWidth: 460,
                    child: Column(
                    children: [
                      const SizedBox(height: 40),
                      const Icon(Icons.menu_book, size: 64, color: Colors.white),
                      const SizedBox(height: 8),
                      Text(loc?.translate('title') ?? 'GETSE', style: const TextStyle(fontSize: 32, fontWeight: FontWeight.bold, color: Colors.white, letterSpacing: 2)),
                      Text(loc?.translate('subtitle') ?? 'Ethiopian Digital Library', style: const TextStyle(color: Colors.white70, fontSize: 14)),
                      const SizedBox(height: 40),
                      Card(
                        elevation: 8,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                        child: Padding(
                          padding: const EdgeInsets.all(24.0),
                          child: Form(
                            key: _formKey,
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Text(
                                  _isForgotMode
                                      ? 'One-Time OTP Login'
                                      : _isRegisterMode
                                          ? (loc?.translate('create_account') ?? 'Create Account')
                                          : (loc?.translate('welcome_back') ?? 'Welcome Back'),
                                  textAlign: TextAlign.center,
                                  style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: primaryColor),
                                ),
                                const SizedBox(height: 20),
                                if (_isRegisterMode && !_otpSent) ...[
                                  TextFormField(
                                    controller: _usernameCtrl,
                                    decoration: _inputDecoration(loc?.translate('username') ?? 'Username', Icons.person),
                                    validator: (v) => (v ?? '').trim().length < 2 ? (loc?.translate('username_required') ?? 'Username required') : null,
                                  ),
                                  const SizedBox(height: 16),
                                  DropdownButtonFormField<String>(
                                    initialValue: _selectedRole,
                                    decoration: _inputDecoration(loc?.translate('role_prompt') ?? 'I am a...', Icons.badge),
                                    items: [
                                      DropdownMenuItem(value: 'READER', child: Text(loc?.translate('reader') ?? 'Reader')),
                                      DropdownMenuItem(value: 'AUTHOR', child: Text(loc?.translate('author') ?? 'Author')),
                                    ],
                                    onChanged: (v) => setState(() => _selectedRole = v!),
                                  ),
                                  const SizedBox(height: 16),
                                ],
                                if ((!_isRegisterMode && !_isForgotMode) || !_otpSent) ...[
                                  TextFormField(
                                    controller: _emailCtrl,
                                    decoration: _inputDecoration(loc?.translate('email') ?? 'Email', Icons.email),
                                    keyboardType: TextInputType.emailAddress,
                                    validator: (v) {
                                      final email = (v ?? '').trim();
                                      if (email.isEmpty) return loc?.translate('email_required') ?? 'Email required';
                                      if (!RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(email)) return 'Enter a valid email address';
                                      return null;
                                    },
                                  ),
                                  if (!_isForgotMode) ...[
                                    const SizedBox(height: 16),
                                    TextFormField(
                                      controller: _passwordCtrl,
                                      decoration: _inputDecoration(loc?.translate('password') ?? 'Password', Icons.lock).copyWith(
                                        helperText: _isRegisterMode ? '8+ chars, A-Z, a-z, 0-9' : null,
                                        suffixIcon: IconButton(
                                          icon: Icon(_obscurePassword ? Icons.visibility : Icons.visibility_off),
                                          onPressed: () => setState(() => _obscurePassword = !_obscurePassword),
                                        ),
                                      ),
                                      obscureText: _obscurePassword,
                                      validator: _validateStrongPassword,
                                    ),
                                    if (!_isRegisterMode)
                                      Align(
                                        alignment: Alignment.centerRight,
                                        child: TextButton(
                                          onPressed: () => setState(() {
                                            _isForgotMode = true;
                                            _otpSent = false;
                                            _otpCtrl.clear();
                                            _otpNotice = null;
                                            _devOtpHint = null;
                                          }),
                                          child: Text(
                                            'Forgot Password?',
                                            style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: primaryColor),
                                          ),
                                        ),
                                      ),
                                  ],
                                ],
                                if ((_isRegisterMode || _isForgotMode) && _otpSent) ...[
                                  Container(
                                    padding: const EdgeInsets.all(12),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFFF0FDF4),
                                      borderRadius: BorderRadius.circular(10),
                                      border: Border.all(color: Colors.green.shade300),
                                    ),
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          _isForgotMode ? 'One-Time Login OTP' : 'Verify Email Address',
                                          style: const TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF14532D)),
                                        ),
                                        const SizedBox(height: 4),
                                        Text(
                                          _otpNotice ?? 'Enter the 6-digit verification OTP sent to ${_emailCtrl.text.trim()}',
                                          style: const TextStyle(fontSize: 12, color: Color(0xFF374151)),
                                        ),
                                        if (_devOtpHint != null) ...[
                                          const SizedBox(height: 6),
                                          Text(
                                            'Dev OTP Preview: $_devOtpHint',
                                            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Color(0xFFB45309)),
                                          ),
                                        ],
                                      ],
                                    ),
                                  ),
                                  const SizedBox(height: 14),
                                  TextFormField(
                                    controller: _otpCtrl,
                                    keyboardType: TextInputType.number,
                                    maxLength: 6,
                                    textAlign: TextAlign.center,
                                    style: const TextStyle(fontSize: 22, fontWeight: FontWeight.bold, letterSpacing: 6),
                                    decoration: _inputDecoration('6-Digit Email OTP', Icons.verified_user_outlined).copyWith(
                                      counterText: '',
                                    ),
                                    validator: (v) => !RegExp(r'^\d{6}$').hasMatch((v ?? '').trim())
                                        ? 'Enter the 6-digit OTP code'
                                        : null,
                                  ),
                                  Row(
                                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                    children: [
                                      TextButton(
                                        onPressed: () => setState(() {
                                          _otpSent = false;
                                          _otpCtrl.clear();
                                        }),
                                        child: Text(_isForgotMode ? '← Change Email' : '← Edit Details'),
                                      ),
                                      TextButton(
                                        onPressed: auth.isLoading ? null : (_isForgotMode ? _sendForgotOtp : _sendOtp),
                                        child: const Text('Resend OTP'),
                                      ),
                                    ],
                                  ),
                                ],
                                const SizedBox(height: 20),
                                ElevatedButton(
                                  onPressed: auth.isLoading ? null : _submit,
                                  style: ElevatedButton.styleFrom(
                                    padding: const EdgeInsets.symmetric(vertical: 16),
                                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                                  ),
                                  child: auth.isLoading
                                      ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                                      : Text(
                                          _isForgotMode
                                              ? (_otpSent ? 'VERIFY OTP & ONE-TIME LOGIN' : 'SEND ONE-TIME LOGIN OTP')
                                              : _isRegisterMode
                                                  ? (_otpSent ? 'VERIFY OTP & CREATE ACCOUNT' : 'SEND EMAIL OTP')
                                                  : (loc?.translate('login') ?? 'LOGIN'),
                                          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
                                        ),
                                ),
                                const SizedBox(height: 16),
                                if (_isForgotMode)
                                  TextButton(
                                    onPressed: () => setState(() {
                                      _isForgotMode = false;
                                      _otpSent = false;
                                      _otpCtrl.clear();
                                      _otpNotice = null;
                                      _devOtpHint = null;
                                    }),
                                    child: Text('← Back to Password Login', style: TextStyle(color: primaryColor)),
                                  )
                                else
                                  TextButton(
                                    onPressed: () => setState(() {
                                      _isRegisterMode = !_isRegisterMode;
                                      _otpSent = false;
                                      _otpCtrl.clear();
                                      _devOtpHint = null;
                                    }),
                                    child: Text(
                                      _isRegisterMode
                                          ? (loc?.translate('has_account') ?? 'Already have an account? Login')
                                          : (loc?.translate('no_account') ?? "Don't have an account? Register"),
                                      style: TextStyle(color: primaryColor),
                                    ),
                                  ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                  ),
                ),
              ),
            ),
          ),
          Positioned(
            top: 16,
            right: 16,
            child: SafeArea(
              child: Row(
                children: [
                  IconButton(
                    icon: const Icon(Icons.translate, color: Colors.white, size: 28),
                    tooltip: 'Change Language',
                    onPressed: () => auth.toggleLanguage(),
                  ),
                  const SizedBox(width: 8),
                  IconButton(
                    icon: const Icon(Icons.settings, color: Colors.white, size: 28),
                    tooltip: loc?.translate('server_settings') ?? 'Server Settings',
                    onPressed: _showSettingsDialog,
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  InputDecoration _inputDecoration(String label, IconData icon) {
    return InputDecoration(
      labelText: label,
      prefixIcon: Icon(icon),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
      filled: true,
      fillColor: Colors.grey[50],
    );
  }
}
