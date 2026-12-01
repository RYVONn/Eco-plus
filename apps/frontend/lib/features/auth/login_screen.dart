import 'package:flutter/services.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/strings.dart';
import '../../app/theme.dart';
import '../../core/api.dart';
import '../../core/session.dart';
import '../../widgets/brand.dart';
import '../../widgets/motion.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});
  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _id = TextEditingController();
  final _pw = TextEditingController();
  bool _busy = false;
  bool _hide = true;
  String? _error;

  @override
  void dispose() {
    _id.dispose();
    _pw.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final s = ref.read(stringsProvider);
    if (_id.text.trim().isEmpty || _pw.text.isEmpty) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(sessionProvider.notifier).login(_id.text.trim(), _pw.text);
      TextInput.finishAutofillContext();
    } catch (e) {
      final err = ApiError.from(e);
      if (mounted) setState(() => _error = err.isNetwork ? s.noConnection : (err.status == 401 ? s.wrongCredentials : err.text(ar: s.ar)));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = ref.watch(stringsProvider);
    final c = context.eco;
    final t = Theme.of(context).textTheme;
    return Scaffold(
      body: AutofillGroup(child: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(24, 12, 24, 32),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Align(
                  alignment: AlignmentDirectional.centerEnd,
                  child: TextButton(onPressed: ref.read(arabicProvider.notifier).toggle, child: Text(s.language)),
                ),
                const SizedBox(height: 8),
                // Hero: the brand on deep canopy with slow moving light, so the first screen already feels like the product.
                AuroraBackdrop(
                  padding: const EdgeInsets.fromLTRB(28, 28, 28, 32),
                  child: SizedBox(
                    width: double.infinity,
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      const LogoMark(size: 88, animate: true, onDark: true),
                      const SizedBox(height: 34),
                      const Wordmark(size: 40, color: EcoColors.onCanopy).fadeUp(index: 2),
                      const SizedBox(height: 10),
                      Text(s.tagline, style: t.titleMedium?.copyWith(color: EcoColors.onCanopy.withValues(alpha: 0.82), fontWeight: FontWeight.w500)).fadeUp(index: 3),
                    ]),
                  ),
                ),
                const SizedBox(height: 28),
                Text(s.welcomeBack, style: t.headlineSmall).fadeUp(index: 4),
                const SizedBox(height: 4),
                Text(s.loginSub, style: t.bodyMedium?.copyWith(color: c.inkSoft)).fadeUp(index: 5),
                const SizedBox(height: 20),
                TextField(
                  controller: _id,
                  keyboardType: TextInputType.emailAddress,
                  textInputAction: TextInputAction.next,
                  autofillHints: const [AutofillHints.username],
                  decoration: InputDecoration(labelText: s.identifier, prefixIcon: const Icon(Icons.alternate_email_rounded)),
                ).fadeUp(index: 6),
                const SizedBox(height: 12),
                TextField(
                  controller: _pw,
                  obscureText: _hide,
                  onSubmitted: (_) => _submit(),
                  autofillHints: const [AutofillHints.password],
                  decoration: InputDecoration(
                    labelText: s.password,
                    prefixIcon: const Icon(Icons.lock_outline_rounded),
                    suffixIcon: IconButton(icon: Icon(_hide ? Icons.visibility_rounded : Icons.visibility_off_rounded), onPressed: () => setState(() => _hide = !_hide)),
                  ),
                ).fadeUp(index: 7),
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
                  onPressed: _busy ? null : _submit,
                  child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5)) : Text(s.login),
                ).fadeUp(index: 8),
                const SizedBox(height: 4),
                Center(child: TextButton(onPressed: () => context.go('/forgot'), child: Text(s.ar ? 'نسيت كلمة السر؟' : 'Forgot password?'))),
                Center(child: TextButton(onPressed: () => context.go('/phone'), child: Text(s.ar ? 'ادخل برقم الموبايل' : 'Sign in with phone'))),
                Center(child: TextButton(onPressed: () => context.go('/register'), child: Text(s.noAccount))),
              ]),
            ),
          ),
        ),
      )),
    );
  }
}
