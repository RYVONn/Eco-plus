import 'package:eco_ui/eco_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../core/session.dart';
import 'kit.dart';

String _ymd(DateTime d) => '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

/// The key is "from|to", empty for no date filter, so each range caches on its own.
final _receiptsProvider = FutureProvider.autoDispose.family<List<Map<String, dynamic>>, String>((ref, range) async {
  final p = range.split('|');
  final res = await ref.watch(dioProvider).get('/receipts', queryParameters: {'limit': 50, if (range.isNotEmpty) 'from': p[0], if (range.isNotEmpty) 'to': p[1]});
  return (((res.data as Map<String, dynamic>)['items'] ?? const []) as List).cast<Map<String, dynamic>>();
});

final _statementProvider = FutureProvider.autoDispose.family<Map<String, dynamic>, String>((ref, key) async {
  final p = key.split('|');
  final res = await ref.watch(dioProvider).get('/receipts/statement', queryParameters: {'from': p[0], 'to': p[1], if (p[2].isNotEmpty) 'customerId': p[2]});
  return res.data as Map<String, dynamic>;
});

Future<DateTimeRange?> _pickRange(BuildContext context, DateTimeRange? current) {
  final now = DateTime.now();
  return showDateRangePicker(context: context, firstDate: DateTime(now.year - 3), lastDate: now, initialDateRange: current);
}

String _amount(Tx t, Map<String, dynamic> r) {
  final payout = r['payoutEgp'];
  return payout != null ? '$payout ${t('ج.م', 'EGP')}' : '${r['points']} ${t('نقطة', 'pts')}';
}

String _day(Object? iso) {
  final d = DateTime.tryParse('$iso')?.toLocal();
  return d == null ? '' : '${d.day}/${d.month}/${d.year}';
}

class ReceiptsPage extends ConsumerStatefulWidget {
  const ReceiptsPage({super.key});

  @override
  ConsumerState<ReceiptsPage> createState() => _ReceiptsPageState();
}

class _ReceiptsPageState extends ConsumerState<ReceiptsPage> {
  DateTimeRange? _range;

  String get _key => _range == null ? '' : '${_ymd(_range!.start)}|${_ymd(_range!.end)}';

  @override
  Widget build(BuildContext context) {
    final t = ref.watch(txProvider);
    final list = ref.watch(_receiptsProvider(_key));
    final rows = list.value ?? const <Map<String, dynamic>>[];
    final staff = const {'admin', 'employee'}.contains(ref.watch(sessionProvider).value?.role);
    final customerIds = <Object>{
      for (final r in rows)
        if ((r['customer'] as Map<String, dynamic>?)?['id'] != null) (r['customer'] as Map<String, dynamic>)['id'] as Object,
    };
    return Scaffold(
      appBar: RoleBar(title: t('الإيصالات', 'Receipts')),
      body: list.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (_, _) => Center(child: Text(t('مقدرناش نحمّل الإيصالات', 'Could not load receipts'))),
        data: (rows) => RefreshIndicator(
          onRefresh: () async => ref.refresh(_receiptsProvider(_key).future),
          child: ListView(padding: const EdgeInsets.all(16), children: [
            Wrap(spacing: 8, runSpacing: 8, children: [
              ActionChip(
                avatar: const Icon(Icons.date_range_rounded, size: 18),
                label: Text(_range == null ? t('كل الأيام', 'All days') : _key.replaceAll('|', ' → ')),
                onPressed: () async {
                  final picked = await _pickRange(context, _range);
                  if (picked != null) setState(() => _range = picked);
                },
              ),
              if (_range != null) ActionChip(label: Text(t('مسح التاريخ', 'Clear dates')), onPressed: () => setState(() => _range = null)),
              if (rows.isNotEmpty && (!staff || customerIds.length == 1))
                ActionChip(
                  avatar: const Icon(Icons.summarize_outlined, size: 18),
                  label: Text(t('كشف حساب للفترة', 'Statement for the period')),
                  onPressed: () => pushPage(context, StatementPage(range: _range ?? DateTimeRange(start: DateTime.now(), end: DateTime.now()), customerId: staff ? '${customerIds.first}' : '')),
                ),
            ]),
            const SizedBox(height: 12),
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

/// One statement with a QR over a range of days: all the receipts, the payments made against them and what is still owed.
class StatementPage extends ConsumerWidget {
  const StatementPage({super.key, required this.range, this.customerId = ''});
  final DateTimeRange range;
  final String customerId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(txProvider);
    final c = context.eco;
    final st = ref.watch(_statementProvider('${_ymd(range.start)}|${_ymd(range.end)}|$customerId'));
    Widget line(String k, String v, {bool bold = false}) => Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Row(children: [Expanded(child: Text(k, style: TextStyle(color: c.inkSoft))), Text(v, style: bold ? const TextStyle(fontWeight: FontWeight.w700) : null)]));
    return Scaffold(
      appBar: RoleBar(title: t('كشف الحساب', 'Statement')),
      body: st.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (_, _) => Center(child: Text(t('مقدرناش نحمّل الكشف', 'Could not load the statement'))),
        data: (d) {
          final totals = d['totals'] as Map<String, dynamic>;
          final customer = d['customer'] as Map<String, dynamic>? ?? const {};
          final payments = (d['payments'] as List).cast<Map<String, dynamic>>();
          final egp = t('ج.م', 'EGP');
          return ListView(padding: const EdgeInsets.all(16), children: [
            EcoCard(
              child: Column(children: [
                Container(color: Colors.white, padding: const EdgeInsets.all(8), child: QrImageView(data: '${d['qrPayload']}', size: 180)),
                const SizedBox(height: 8),
                SelectableText('${d['number']}', style: Theme.of(context).textTheme.titleMedium?.copyWith(letterSpacing: 1)),
              ]),
            ),
            const SizedBox(height: 12),
            EcoCard(
              child: Column(children: [
                line(t('العميل', 'Customer'), '${customer['businessName'] ?? customer['name'] ?? ''}'),
                line(t('الفترة', 'Period'), '${d['from']} → ${d['to']}'),
                line(t('عدد الإيصالات', 'Receipts'), '${d['receipts']}'),
                line(t('إجمالي الوزن', 'Total weight'), '${totals['weightKg']} ${t('كجم', 'kg')}'),
                line(t('النقاط', 'Points'), '${totals['points']}'),
                const Divider(height: 20),
                line(t('إجمالي المستحق', 'Total due'), '${totals['payoutEgp']} $egp'),
                line(t('اتدفع', 'Paid'), '${totals['paidEgp']} $egp'),
                line(t('المتبقي', 'Still owed'), '${totals['owedEgp']} $egp', bold: true),
              ]),
            ),
            const SizedBox(height: 12),
            SectionLabel(t('الدفعات', 'Payments')),
            if (payments.isEmpty) Padding(padding: const EdgeInsets.all(8), child: Text(t('مفيش دفعات في الفترة دي.', 'No payments in this period.'))),
            for (final p in payments)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Row3(leading: Icon(Icons.payments_outlined, color: c.primary), title: '${p['receipt']}', subtitle: _day(p['paidAt']), trailing: Text('${p['amountEgp']} $egp', style: Theme.of(context).textTheme.titleSmall)),
              ),
          ]);
        },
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
        OutlinedButton.icon(
          icon: const Icon(Icons.summarize_outlined),
          label: Text(t('كشف حساب العميل لنفس اليوم', 'Customer statement for this day')),
          onPressed: () {
            final d = DateTime.tryParse('${r['weighedAt']}')?.toLocal() ?? DateTime.now();
            pushPage(context, StatementPage(range: DateTimeRange(start: d, end: d), customerId: '${customer['id'] ?? ''}'));
          },
        ),
        const SizedBox(height: 8),
        Text(t('الإيصال ده محسوب على الوزن الفعلي ومش بيتعدل.', 'This receipt is based on the weighed value and cannot be edited.'), style: Theme.of(context).textTheme.bodySmall?.copyWith(color: c.inkSoft)),
      ]),
    );
  }
}
