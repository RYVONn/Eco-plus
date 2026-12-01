import 'package:eco_ui/eco_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../core/session.dart';
import 'kit.dart';

final _receiptsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final res = await ref.watch(dioProvider).get('/receipts', queryParameters: {'limit': 50});
  return (((res.data as Map<String, dynamic>)['items'] ?? const []) as List).cast<Map<String, dynamic>>();
});

String _amount(Tx t, Map<String, dynamic> r) {
  final payout = r['payoutEgp'];
  return payout != null ? '$payout ${t('ج.م', 'EGP')}' : '${r['points']} ${t('نقطة', 'pts')}';
}

String _day(Object? iso) {
  final d = DateTime.tryParse('$iso')?.toLocal();
  return d == null ? '' : '${d.day}/${d.month}/${d.year}';
}

class ReceiptsPage extends ConsumerWidget {
  const ReceiptsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(txProvider);
    final list = ref.watch(_receiptsProvider);
    return Scaffold(
      appBar: RoleBar(title: t('الإيصالات', 'Receipts')),
      body: list.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (_, __) => Center(child: Text(t('مقدرناش نحمّل الإيصالات', 'Could not load receipts'))),
        data: (rows) => RefreshIndicator(
          onRefresh: () async => ref.refresh(_receiptsProvider.future),
          child: ListView(padding: const EdgeInsets.all(16), children: [
            if (rows.isEmpty) EmptyState(icon: Icons.receipt_long_rounded, title: t('لسه مفيش إيصالات. بتظهر بعد الوزن.', 'No receipts yet. They appear after weighing.'), body: ''),
            for (final r in rows)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Row3(
                  leading: Icon(Icons.receipt_long_rounded, color: context.eco.primary),
                  title: '${r['number']}',
                  subtitle: '${r['material'] ?? ''} · ${r['weightKg']} ${t('كجم', 'kg')} · ${_day(r['weighedAt'])}',
                  trailing: Text(r['accepted'] == true ? _amount(t, r) : t('مرفوضة', 'Rejected'), style: Theme.of(context).textTheme.titleSmall),
                  onTap: () => pushPage(context, ReceiptDetailPage(r)),
                ),
              ),
          ]),
        ),
      ),
    );
  }
}

class ReceiptDetailPage extends ConsumerWidget {
  const ReceiptDetailPage(this.r, {super.key});
  final Map<String, dynamic> r;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(txProvider);
    final c = context.eco;
    final accepted = r['accepted'] == true;
    final cash = r['payoutEgp'] != null;
    final customer = r['customer'] as Map<String, dynamic>? ?? const {};
    Widget line(String k, String v) => Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Row(children: [Expanded(child: Text(k, style: TextStyle(color: c.inkSoft))), Text(v)]));
    return Scaffold(
      appBar: RoleBar(title: '${r['number']}'),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        EcoCard(
          child: Column(children: [
            Container(color: Colors.white, padding: const EdgeInsets.all(8), child: QrImageView(data: '${r['qrPayload']}', size: 180)),
            const SizedBox(height: 8),
            SelectableText('${r['number']}', style: Theme.of(context).textTheme.titleLarge?.copyWith(letterSpacing: 2)),
          ]),
        ),
        const SizedBox(height: 12),
        EcoCard(
          child: Column(children: [
            line(t('التاريخ', 'Date'), _day(r['weighedAt'])),
            line(t('العميل', 'Customer'), '${customer['businessName'] ?? customer['name'] ?? ''}'),
            if (customer['commercialRegNo'] != null) line(t('السجل التجاري', 'Commercial register'), '${customer['commercialRegNo']}'),
            line(t('كود الشنطة', 'Bag code'), '${r['shipmentCode']}'),
            line(t('الخامة', 'Material'), '${r['material'] ?? ''}'),
            line(t('الوزن الفعلي', 'Weighed'), '${r['weightKg']} ${t('كجم', 'kg')}'),
            const Divider(height: 20),
            if (!accepted)
              line(t('الحالة', 'Status'), '${t('مرفوضة', 'Rejected')}: ${r['rejectReason'] ?? ''}')
            else ...[
              line(t('النقاط', 'Points'), '${r['points']}'),
              if (cash) line(t('المبلغ المستحق', 'Amount due'), '${r['payoutEgp']} ${t('ج.م', 'EGP')}'),
              if (cash) line(t('الدفع', 'Payment'), r['paidAt'] != null ? '${t('اتدفع', 'Paid')} ${_day(r['paidAt'])}' : t('لسه ما اتدفعش', 'Not paid yet')),
            ],
          ]),
        ),
        const SizedBox(height: 8),
        Text(t('الإيصال ده محسوب على الوزن الفعلي ومش بيتعدل.', 'This receipt is based on the weighed value and cannot be edited.'), style: Theme.of(context).textTheme.bodySmall?.copyWith(color: c.inkSoft)),
      ]),
    );
  }
}
