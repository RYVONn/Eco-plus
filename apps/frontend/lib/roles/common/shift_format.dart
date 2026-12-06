import 'kit.dart';

String hhmm(Object? iso) {
  final d = DateTime.tryParse('${iso ?? ''}')?.toLocal();
  if (d == null) return '—';
  return '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
}

String dayOf(Object? iso) => '${iso ?? ''}'.split('T').first;

String durationText(Tx t, Object? minutes) {
  final m = minutes is num ? minutes.toInt() : null;
  if (m == null) return '—';
  final h = m ~/ 60;
  return h == 0 ? '$m ${t('دقيقة', 'min')}' : '$h ${t('س', 'h')} ${m % 60} ${t('د', 'm')}';
}

String shiftStatusText(Tx t, Object? status) => switch (status) {
      'done' => t('اتقفلت', 'Closed'),
      'in_progress' => t('شغالة', 'Running'),
      _ => '${status ?? ''}',
    };

String stopStatusText(Tx t, Object? status) => switch (status) {
      'weighed' => t('اتوزنت', 'Weighed'),
      'rejected' => t('اترفضت', 'Rejected'),
      'collected' => t('اتستلمت ومتوزنتش', 'Collected, not weighed'),
      'not_collected' => t('ما اتستلمتش', 'Not collected'),
      _ => '${status ?? ''}',
    };

/// One line per fact about a stop of a shift: when it was collected and what the weighing said.
List<(String, String)> stopLines(Tx t, Map<String, dynamic> stop) {
  final w = stop['weighing'] as Map<String, dynamic>?;
  final customer = stop['customer'] as Map<String, dynamic>? ?? const {};
  return [
    (t('العميل', 'Customer'), '${customer['name'] ?? ''}${customer['phone'] == null ? '' : ' · ${customer['phone']}'}'),
    (t('الحالة', 'Status'), stopStatusText(t, stop['status'])),
    (t('وقت الاستلام', 'Collected at'), hhmm(stop['collectedAt'])),
    if (w != null) ...[
      (t('الوزن', 'Weight'), '${w['weightKg']} ${t('كجم', 'kg')}${w['material'] == null ? '' : ' · ${w['material']}'}${w['grade'] == null ? '' : ' · ${w['grade']}'}'),
      (t('وزنه', 'Weighed by'), '${w['weighedBy'] ?? ''} · ${hhmm(w['weighedAt'])}'),
      if (w['accepted'] != true) (t('سبب الرفض', 'Reject reason'), '${w['rejectReason'] ?? ''}'),
    ],
  ];
}
