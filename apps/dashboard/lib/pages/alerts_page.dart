import 'package:eco_core/eco_core.dart';
import 'package:eco_ui/eco_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data.dart';
import '../strings.dart';
import '../widgets/ui.dart';

/// Admin: which alerts are on and at what number they fire. The numbers in the environment are only the defaults.
class AlertsPage extends ConsumerWidget {
  const AlertsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(stringsProvider);
    final tt = Theme.of(context).textTheme;
    final c = context.eco;
    return ListView(children: [
      PageHeader(t.alerts),
      Text(t.alertsNote, style: tt.bodySmall?.copyWith(color: c.inkSoft)),
      const SizedBox(height: 16),
      AsyncBody<List<Json>>(
        value: ref.watch(alertSettingsProvider),
        onRetry: () => ref.invalidate(alertSettingsProvider),
        builder: (rules) => Column(children: [for (final (i, r) in rules.indexed) _RuleRow(rule: r, index: i)]),
      ),
      const SizedBox(height: 32),
    ]);
  }
}

class _RuleRow extends ConsumerWidget {
  const _RuleRow({required this.rule, required this.index});
  final Json rule;
  final int index;

  Future<void> _save(BuildContext context, WidgetRef ref, T t, Map<String, dynamic> body) async {
    try {
      await ref.read(dioProvider).put('/admin/alert-settings/${rule['rule']}', data: body);
      ref.invalidate(alertSettingsProvider);
    } catch (e) {
      final err = ApiError.from(e);
      if (context.mounted) toast(context, err.isNetwork ? t.noConnection : err.message);
    }
  }

  Future<void> _edit(BuildContext context, WidgetRef ref, T t) async {
    final unit = '${rule['unit'] ?? ''}';
    final ctrl = TextEditingController(text: rule['isDefault'] == true ? '' : '${rule['threshold'] ?? ''}');
    String? error;
    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setState) => AlertDialog(
          title: Text(t.alertRuleName('${rule['rule']}', '${rule['label']}')),
          content: SizedBox(
            width: 360,
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              TextField(
                controller: ctrl,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                decoration: InputDecoration(labelText: '${t.alertThreshold} (${t.alertUnit(unit)})', helperText: '${t.alertDefault}: ${n(rule['defaultThreshold'])}'),
              ),
              if (error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(error!, style: TextStyle(color: Colors.red.shade700))),
            ]),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: Text(t.cancel)),
            TextButton(
              onPressed: () async {
                await _save(context, ref, t, {'threshold': null});
                if (ctx.mounted) Navigator.pop(ctx);
              },
              child: Text(t.alertUseDefault),
            ),
            FilledButton(
              onPressed: () async {
                final v = num.tryParse(ctrl.text.trim());
                if (v == null) {
                  setState(() => error = t.nothingYet);
                  return;
                }
                try {
                  await ref.read(dioProvider).put('/admin/alert-settings/${rule['rule']}', data: {'threshold': v});
                  ref.invalidate(alertSettingsProvider);
                  if (ctx.mounted) Navigator.pop(ctx);
                  if (context.mounted) toast(context, t.saved);
                } catch (e) {
                  final err = ApiError.from(e);
                  setState(() => error = err.isNetwork ? t.noConnection : err.message);
                }
              },
              child: Text(t.save),
            ),
          ],
        ),
      ),
    );
    ctrl.dispose();
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(stringsProvider);
    final tt = Theme.of(context).textTheme;
    final c = context.eco;
    final enabled = rule['enabled'] == true;
    final hasNumber = rule['unit'] != null;
    final detail = !enabled
        ? t.alertOff
        : !hasNumber
            ? ''
            : '${n(rule['threshold'])} ${t.alertUnit('${rule['unit']}')}${rule['isDefault'] == true ? ' · ${t.alertDefault}' : ''}';
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: EcoCard(
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
        child: Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(t.alertRuleName('${rule['rule']}', '${rule['label']}'), style: tt.titleMedium),
              if (detail.isNotEmpty) Text(detail, style: TextStyle(color: c.inkSoft)),
            ]),
          ),
          if (hasNumber) IconButton(tooltip: t.alertThreshold, icon: const Icon(Icons.edit_outlined), onPressed: () => _edit(context, ref, t)),
          Switch(value: enabled, onChanged: (v) => _save(context, ref, t, {'enabled': v})),
        ]),
      ).fadeUp(index: index < 8 ? index + 1 : 0),
    );
  }
}
