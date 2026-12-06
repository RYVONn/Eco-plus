import 'package:eco_ui/eco_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/strings.dart';
import '../../core/api.dart';
import '../../roles/common/kit.dart';

typedef Json = Map<String, dynamic>;

final myPayProvider = FutureProvider.autoDispose<Json>((ref) async => (await ref.watch(dioProvider).get('/me/pay')).data as Json);

/// My pay: terms, what I have earned this month, bonuses, deductions and what was paid.
class PayCard extends ConsumerWidget {
  const PayCard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(txProvider);
    final c = context.eco;
    final pay = ref.watch(myPayProvider).value;
    if (pay == null) return const SizedBox.shrink();
    final m = pay['thisMonth'] as Map<String, dynamic>;
    final modes = {'monthly': t('راتب شهري', 'Monthly salary'), 'per_shift': t('بالوردية', 'Per shift'), 'per_kg': t('بالكيلو', 'Per kg')};
    String n(Object? v) => fmt((v as num).toDouble());
    final payments = (pay['payments'] as List).cast<Map<String, dynamic>>();
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: EcoCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(t('مرتبي', 'My pay'), style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 4),
          Text(m['mode'] == null ? t('لسه الأدمن ما حدّدش نظام المرتب.', 'The admin has not set your pay yet.') : '${modes[m['mode']]}', style: TextStyle(color: c.inkSoft)),
          const SizedBox(height: 10),
          Row(children: [
            Kpi(value: n(m['due']), label: t('مستحق الشهر ده', 'due this month')),
            const SizedBox(width: 10),
            Kpi(value: n(m['bonus']), label: t('مكافآت', 'bonuses')),
            const SizedBox(width: 10),
            Kpi(value: n(m['deduction']), label: t('خصومات', 'deductions'), color: c.danger),
          ]),
          if (payments.isNotEmpty) ...[
            const SizedBox(height: 10),
            Text(t('آخر المدفوعات', 'Recent payments'), style: Theme.of(context).textTheme.labelLarge),
            for (final p in payments.take(5)) Text('${'${p['createdAt']}'.substring(0, 10)} · ${n(p['amount'])} ${t('جنيه', 'EGP')}', style: TextStyle(color: c.inkSoft)),
          ],
        ]),
      ),
    );
  }
}
