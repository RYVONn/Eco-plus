import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/strings.dart';
import '../../app/theme.dart';
import '../../core/api.dart';
import '../../core/session.dart';

/// Step 1: the email of the account. Step 2: the code from the email and a new password.
class ForgotPasswordScreen extends ConsumerStatefulWidget {
  const ForgotPasswordScreen({super.key});
  @override
  ConsumerState<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends ConsumerState<ForgotPasswordScreen> {
  final _id = TextEditingController();
  final _code = TextEditingController();
  final _pw = TextEditingController();
  bool _sent = false;
  bool _busy = false;
  bool _hide = true;
  String? _error;

  @override
  void dispose() {
    _id.dispose();
    _code.dispose();
    _pw.dispose();
    super.dispose();
  }

  String get _identifier => _id.text.trim().toLowerCase();

  Future<void> _run(Future<void> Function() job) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await job();
    } catch (e) {
      final s = ref.read(stringsProvider);
      final err = ApiError.from(e);
      if (mounted) setState(() => _error = err.isNetwork ? s.noConnection : err.text(ar: s.ar));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _send() => _run(() async {
        await ref.read(dioProvider).post('/auth/password/forgot', data: {'identifier': _identifier});
        if (mounted) setState(() => _sent = true);
      });

  Future<void> _reset() => _run(() async {
        await ref.read(dioProvider).post('/auth/password/reset', data: {'identifier': _identifier, 'code': _code.text.trim(), 'newPassword': _pw.text});
        if (!mounted) return;
        final s = ref.read(stringsProvider);
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(s.ar ? 'كلمة السر اتغيّرت. سجّل دخول.' : 'Password changed. Sign in.')));
        context.go('/login');
      });

  @override
  Widget build(BuildContext context) {
    final s = ref.watch(stringsProvider);
    final c = context.eco;
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(leading: BackButton(onPressed: () => context.go('/login'))),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: ListView(padding: const EdgeInsets.all(24), children: [
              Text(s.ar ? 'نسيت كلمة السر؟' : 'Forgot your password?', style: t.headlineSmall),
              const SizedBox(height: 6),
              Text(
                _sent
                    ? (s.ar ? 'لو الإيميل ده مسجل عندنا هيوصلك كود من 6 أرقام عليه. شوف الـ Inbox والـ Spam، واكتب الكود هنا مع كلمة سر جديدة.' : 'If this email is registered, a 6-digit code is on its way. Check your inbox and spam, then enter it here with a new password.')
                    : (s.ar ? 'اكتب الإيميل اللي سجلت بيه. لو الحساب موجود هنبعت لك كود عليه، ولو مش موجود مش هيوصل حاجة.' : 'Enter the email you signed up with. If the account exists we will send a code to it, otherwise nothing is sent.'),
                style: t.bodyMedium?.copyWith(color: c.inkSoft),
              ),
              const SizedBox(height: 20),
              TextField(
                controller: _id,
                enabled: !_sent,
                onChanged: (_) => setState(() {}),
                keyboardType: TextInputType.emailAddress,
                autofillHints: const [AutofillHints.username],
                decoration: InputDecoration(labelText: s.email, prefixIcon: const Icon(Icons.alternate_email_rounded)),
              ),
              if (_sent) ...[
                const SizedBox(height: 12),
                TextField(
                  controller: _code,
                  keyboardType: TextInputType.number,
                  maxLength: 6,
                  textAlign: TextAlign.center,
                  style: t.headlineSmall?.copyWith(letterSpacing: 8),
                  autofillHints: const [AutofillHints.oneTimeCode],
                  decoration: InputDecoration(labelText: s.ar ? 'الكود' : 'Code', counterText: ''),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _pw,
                  obscureText: _hide,
                  autofillHints: const [AutofillHints.newPassword],
                  onSubmitted: (_) => _reset(),
                  decoration: InputDecoration(
                    labelText: s.ar ? 'كلمة السر الجديدة' : 'New password',
                    helperText: s.ar ? '8 حروف على الأقل، فيها حرف ورقم.' : 'At least 8 characters with a letter and a number.',
                    prefixIcon: const Icon(Icons.lock_outline_rounded),
                    suffixIcon: IconButton(icon: Icon(_hide ? Icons.visibility_rounded : Icons.visibility_off_rounded), onPressed: () => setState(() => _hide = !_hide)),
                  ),
                ),
              ],
              if (_error != null) ...[
                const SizedBox(height: 12),
                Row(children: [
                  Icon(Icons.error_outline_rounded, size: 18, color: c.danger),
                  const SizedBox(width: 8),
                  Expanded(child: Text(_error!, style: t.bodyMedium?.copyWith(color: c.danger))),
                ]),
              ],
              const SizedBox(height: 20),
              FilledButton(
                onPressed: _busy || (!_sent && _id.text.trim().isEmpty) ? null : (_sent ? _reset : _send),
                child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5)) : Text(_sent ? (s.ar ? 'غيّر كلمة السر' : 'Change password') : (s.ar ? 'ابعت الكود' : 'Send code')),
              ),
              if (_sent) Center(child: TextButton(onPressed: _busy ? null : _send, child: Text(s.ar ? 'ابعت الكود تاني' : 'Send the code again'))),
              if (_sent)
                Center(
                  child: TextButton(
                    onPressed: _busy
                        ? null
                        : () => setState(() {
                              _sent = false;
                              _code.clear();
                              _pw.clear();
                              _error = null;
                            }),
                    child: Text(s.ar ? 'غيّر الإيميل' : 'Change the email'),
                  ),
                ),
            ]),
          ),
        ),
      ),
    );
  }
}
