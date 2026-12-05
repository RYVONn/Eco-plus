import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/strings.dart';
import '../../app/theme.dart';
import '../../core/api.dart';
import '../../core/session.dart';
import '../../widgets/brand.dart';

const _bizKinds = [
  ('cafe', 'كافيه', 'Café'),
  ('restaurant', 'مطعم', 'Restaurant'),
  ('supermarket', 'سوبر ماركت', 'Supermarket'),
  ('mall_shop', 'محل في مول', 'Shop in a mall'),
  ('factory', 'مصنع', 'Factory'),
  ('other', 'أخرى', 'Other'),
];

class RegisterScreen extends ConsumerStatefulWidget {
  const RegisterScreen({super.key});
  @override
  ConsumerState<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends ConsumerState<RegisterScreen> {
  final _form = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _email = TextEditingController();
  final _pw = TextEditingController();
  final _bizName = TextEditingController();
  final _bizType = TextEditingController();
  final _cr = TextEditingController();
  String _bizKind = 'cafe';
  String _role = 'citizen';
  String _group = 'seller';
  bool _pending = false;
  final _license = TextEditingController();
  final _company = TextEditingController();
  bool _hide = true;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    for (final c in [_name, _phone, _email, _pw, _bizName, _bizType, _cr]) {
      c.dispose();
    }
    super.dispose();
  }

  // Same rules as the API, so the user hears about a mistake before sending.
  String? _vName(String? v, S s) => (v ?? '').trim().length < 2 ? s.errName : null;
  String? _vPhone(String? v, S s) => RegExp(r'^\+?[0-9]{8,15}$').hasMatch((v ?? '').trim()) ? null : s.errPhone;
  String? _vEmail(String? v, S s) => RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch((v ?? '').trim()) ? null : s.errEmail;

  String? _vPassword(String? v, S s) {
    final t = v ?? '';
    return t.length >= 8 && t.length <= 72 && RegExp(r'[A-Za-z]').hasMatch(t) && RegExp(r'[0-9]').hasMatch(t) ? null : s.errPassword;
  }

  String? _vRequired(String? v, S s) => (v ?? '').trim().length < 2 ? s.errRequired : null;

  Future<void> _submit() async {
    final s = ref.read(stringsProvider);
    if (!_form.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final pending = await ref.read(sessionProvider.notifier).register({
        'name': _name.text.trim(),
        'phone': _phone.text.trim(),
        'email': _email.text.trim().toLowerCase(),
        'password': _pw.text,
        'role': _role,
        if (_role == 'business') 'businessName': _bizName.text.trim(),
        if (_role == 'business') 'businessType': _bizKind == 'other' ? _bizType.text.trim() : _bizKind,
        if (_role == 'business' || _role == 'factory') 'commercialRegNo': _cr.text.trim(),
        if (_role == 'driver') 'licenseNo': _license.text.trim(),
        if (_role == 'factory') 'companyName': _company.text.trim(),
      });
      if (pending && mounted) setState(() => _pending = true);
    } catch (e) {
      final err = ApiError.from(e);
      if (mounted) setState(() => _error = err.isNetwork ? s.noConnection : (err.status == 409 ? s.errConflict : err.text(ar: s.ar)));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = ref.watch(stringsProvider);
    final c = context.eco;
    final t = Theme.of(context).textTheme;
    if (_pending) {
      return Scaffold(
        body: SafeArea(
          child: Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Icon(Icons.hourglass_top_rounded, size: 56, color: c.primary),
                const SizedBox(height: 16),
                Text(s.ar ? 'طلبك وصل' : 'Request received', style: t.headlineSmall),
                const SizedBox(height: 8),
                Text(s.ar ? 'الأدمن هيراجع الحساب ويفعّله، وبعدها تقدر تسجّل دخول.' : 'An admin will review and activate the account. Then you can sign in.', textAlign: TextAlign.center, style: t.bodyMedium?.copyWith(color: c.inkSoft)),
                const SizedBox(height: 24),
                FilledButton(onPressed: () => context.go('/login'), child: Text(s.ar ? 'تسجيل الدخول' : 'Sign in')),
              ]),
            ),
          ),
        ),
      );
    }
    return Scaffold(
      appBar: AppBar(actions: [TextButton(onPressed: ref.read(arabicProvider.notifier).toggle, child: Text(s.language))]),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(24, 0, 24, 32),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Form(
                key: _form,
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const LogoMark(size: 72),
                  const SizedBox(height: 16),
                  Text(s.createAccount, style: t.headlineMedium?.copyWith(fontWeight: FontWeight.w800)),
                  const SizedBox(height: 4),
                  Text(s.registerSub, style: t.bodyMedium?.copyWith(color: c.inkSoft)),
                  const SizedBox(height: 20),
                  Text(s.accountType, style: t.labelLarge?.copyWith(color: c.inkSoft)),
                  const SizedBox(height: 8),
                  SegmentedButton<String>(
                    showSelectedIcon: false,
                    segments: [
                      ButtonSegment(value: 'seller', label: Text(s.ar ? 'بائع' : 'Seller'), icon: const Icon(Icons.recycling_rounded)),
                      ButtonSegment(value: 'buyer', label: Text(s.ar ? 'مشتري' : 'Buyer'), icon: const Icon(Icons.factory_outlined)),
                      ButtonSegment(value: 'staff', label: Text(s.ar ? 'فريق' : 'Staff'), icon: const Icon(Icons.badge_outlined)),
                    ],
                    selected: {_group},
                    onSelectionChanged: (v) => setState(() {
                      _group = v.first;
                      _role = _group == 'buyer' ? 'factory' : (_group == 'seller' ? 'citizen' : 'driver');
                    }),
                  ),
                  if (_group != 'buyer') ...[
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      key: ValueKey(_group),
                      isExpanded: true,
                      initialValue: _role,
                      items: _group == 'seller'
                          ? [
                              DropdownMenuItem(value: 'citizen', child: Text(s.ar ? 'فرد' : 'Individual')),
                              DropdownMenuItem(value: 'business', child: Text(s.ar ? 'نشاط تجاري' : 'Business')),
                            ]
                          : [
                              DropdownMenuItem(value: 'driver', child: Text(s.ar ? 'سواق' : 'Driver')),
                              DropdownMenuItem(value: 'employee', child: Text(s.ar ? 'موظف مخزن' : 'Warehouse employee')),
                              DropdownMenuItem(value: 'admin', child: Text(s.ar ? 'أدمن' : 'Admin')),
                            ],
                      onChanged: (v) => setState(() => _role = v ?? _role),
                    ),
                  ],
                  const SizedBox(height: 16),
                  TextFormField(controller: _name, autofillHints: const [AutofillHints.name], textInputAction: TextInputAction.next, validator: (v) => _vName(v, s), decoration: InputDecoration(labelText: s.fullName, prefixIcon: const Icon(Icons.badge_outlined))),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _phone,
                    autofillHints: const [AutofillHints.telephoneNumber],
                    keyboardType: TextInputType.phone,
                    textInputAction: TextInputAction.next,
                    textDirection: TextDirection.ltr,
                    validator: (v) => _vPhone(v, s),
                    decoration: InputDecoration(labelText: s.phone, prefixIcon: const Icon(Icons.phone_outlined)),
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _email,
                    autofillHints: const [AutofillHints.email],
                    keyboardType: TextInputType.emailAddress,
                    textInputAction: TextInputAction.next,
                    textDirection: TextDirection.ltr,
                    validator: (v) => _vEmail(v, s),
                    decoration: InputDecoration(
                      labelText: s.email,
                      helperText: s.ar ? 'لازم إيميل شغال: هنبعت عليه رسالة تأكيد، وبيه بتدخل وتسترجع كلمة السر.' : 'Use a working email: we send a confirmation to it, and you sign in and reset your password with it.',
                      helperMaxLines: 2,
                      prefixIcon: const Icon(Icons.alternate_email_rounded),
                    ),
                  ),
                  if (_role == 'business') ...[
                    const SizedBox(height: 12),
                    TextFormField(controller: _bizName, textInputAction: TextInputAction.next, validator: (v) => _vRequired(v, s), decoration: InputDecoration(labelText: s.businessName, prefixIcon: const Icon(Icons.store_outlined))),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      initialValue: _bizKind,
                      decoration: InputDecoration(labelText: s.ar ? 'نوع النشاط' : 'Business type', prefixIcon: const Icon(Icons.storefront_outlined)),
                      items: [for (final k in _bizKinds) DropdownMenuItem(value: k.$1, child: Text(s.ar ? k.$2 : k.$3))],
                      onChanged: (v) => setState(() => _bizKind = v ?? _bizKind),
                    ),
                    if (_bizKind == 'other') ...[
                      const SizedBox(height: 12),
                      TextFormField(controller: _bizType, textInputAction: TextInputAction.next, validator: (v) => _vRequired(v, s), decoration: InputDecoration(labelText: s.ar ? 'اكتب نوع النشاط' : 'Describe the business', prefixIcon: const Icon(Icons.edit_outlined))),
                    ],
                    const SizedBox(height: 12),
                    TextFormField(controller: _cr, textInputAction: TextInputAction.next, textDirection: TextDirection.ltr, validator: (v) => (v ?? '').trim().length < 5 ? (s.ar ? 'اكتب رقم السجل التجاري' : 'Enter the commercial register number') : null, decoration: InputDecoration(labelText: s.ar ? 'رقم السجل التجاري' : 'Commercial register number', prefixIcon: const Icon(Icons.assignment_outlined))),
                  ],
                  if (_role == 'driver') ...[
                    const SizedBox(height: 12),
                    TextFormField(controller: _license, textInputAction: TextInputAction.next, validator: (v) => _vRequired(v, s), decoration: InputDecoration(labelText: s.ar ? 'رقم الرخصة' : 'Licence number', prefixIcon: const Icon(Icons.badge_outlined))),
                  ],
                  if (_role == 'factory') ...[
                    const SizedBox(height: 12),
                    TextFormField(controller: _company, textInputAction: TextInputAction.next, validator: (v) => _vRequired(v, s), decoration: InputDecoration(labelText: s.ar ? 'اسم المصنع' : 'Factory name', prefixIcon: const Icon(Icons.factory_outlined))),
                    const SizedBox(height: 12),
                    TextFormField(controller: _cr, textInputAction: TextInputAction.next, textDirection: TextDirection.ltr, validator: (v) => (v ?? '').trim().length < 5 ? (s.ar ? 'اكتب رقم السجل التجاري' : 'Enter the commercial register number') : null, decoration: InputDecoration(labelText: s.ar ? 'رقم السجل التجاري' : 'Commercial register number', prefixIcon: const Icon(Icons.assignment_outlined))),
                  ],
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _pw,
                    autofillHints: const [AutofillHints.newPassword],
                    obscureText: _hide,
                    validator: (v) => _vPassword(v, s),
                    onFieldSubmitted: (_) => _submit(),
                    decoration: InputDecoration(
                      labelText: s.password,
                      prefixIcon: const Icon(Icons.lock_outline_rounded),
                      suffixIcon: IconButton(icon: Icon(_hide ? Icons.visibility_rounded : Icons.visibility_off_rounded), onPressed: () => setState(() => _hide = !_hide)),
                    ),
                  ),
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
                    child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5)) : Text(s.createAccount),
                  ),
                  const SizedBox(height: 8),
                  Center(child: TextButton(onPressed: () => context.go('/login'), child: Text(s.haveAccount))),
                ]),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
