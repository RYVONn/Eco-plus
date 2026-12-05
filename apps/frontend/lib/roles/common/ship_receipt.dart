import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:eco_ui/eco_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/session.dart';
import 'kit.dart';
import 'receipts.dart';

/// The photo that was sent with the pickup. Uploads need the sign-in, so the bytes are fetched with it.
final shipPhotoProvider = FutureProvider.family<Uint8List, String>((ref, url) async {
  final res = await ref.watch(dioProvider).get<List<int>>(url, options: Options(responseType: ResponseType.bytes));
  return Uint8List.fromList(res.data!);
});

/// A private upload shown with the sign-in, since a plain image request would be refused.
class AuthPhoto extends ConsumerWidget {
  const AuthPhoto(this.url, {super.key, this.height = 200, this.width = double.infinity, this.radius = 16});
  final String url;
  final double height, width, radius;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.eco;
    Widget box(Widget? child) => Container(height: height, width: width, decoration: BoxDecoration(color: c.surfaceAlt, borderRadius: BorderRadius.circular(radius)), child: child);
    return ref.watch(shipPhotoProvider(url)).when(
          loading: () => box(const Center(child: CircularProgressIndicator())),
          error: (_, _) => box(Icon(Icons.photo_rounded, color: c.inkSoft)),
          data: (bytes) => ClipRRect(borderRadius: BorderRadius.circular(radius), child: Image.memory(bytes, height: height, width: width, fit: BoxFit.cover)),
        );
  }
}

/// The main photo of a bag and the extra ones, so the person collecting or weighing sees the whole bag.
/// `types` is what each photo shows (same order as `urls`); a photo without one has no label.
class PhotoStrip extends ConsumerWidget {
  const PhotoStrip(this.urls, {super.key, this.height = 180, this.types = const []});
  final List<String> urls;
  final List<String?> types;
  final double height;

  Widget _photo(Tx t, int i, {double? width}) {
    final type = i < types.length ? types[i] : null;
    final photo = width == null ? AuthPhoto(urls[i], height: height) : AuthPhoto(urls[i], height: height, width: width);
    if (type == null) return photo;
    return Stack(children: [
      photo,
      PositionedDirectional(
        start: 8,
        bottom: 8,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
          decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.6), borderRadius: BorderRadius.circular(10)),
          child: Text(contentLabel(t, type), style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w700)),
        ),
      ),
    ]);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(txProvider);
    if (urls.length == 1) return _photo(t, 0);
    return SizedBox(
      height: height,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        itemCount: urls.length,
        separatorBuilder: (_, _) => const SizedBox(width: 8),
        itemBuilder: (_, i) => _photo(t, i, width: height * 1.2),
      ),
    );
  }
}

List<String> photoList(Object? main, Object? extra) => [
      if (main is String) main,
      if (extra is List) ...extra.whereType<String>(),
    ];

/// The material of each photo in the order of [photoList]: the main one, then the extras. An extra photo
/// without a stored material (made before photos had one) takes the main material.
List<String?> photoTypes(Object? mainType, Object? extraTypes, int extraCount) {
  final main = mainType is String ? mainType : null;
  final extras = extraTypes is List ? extraTypes.whereType<String>().toList() : const <String>[];
  return [main, for (var i = 0; i < extraCount; i++) i < extras.length ? extras[i] : main];
}

String dayTime(DateTime? d) {
  if (d == null) return '-';
  final m = d.minute.toString().padLeft(2, '0');
  return '${d.day}/${d.month}/${d.year} · ${d.hour}:$m';
}

String contentLabel(Tx t, String? c) => switch (c) {
      'plastic' => t('بلاستيك', 'Plastic'),
      'paper' => t('ورق', 'Paper'),
      'cardboard' => t('كرتون', 'Cardboard'),
      'glass' => t('زجاج', 'Glass'),
      'metal' => t('معادن', 'Metal'),
      'aluminium' => t('ألومنيوم', 'Aluminium'),
      'mixed' => t('مخلوط', 'Mixed'),
      null => '-',
      _ => c,
    };

/// Everything about a pickup in one place: the photo, what it was, when, the weighed result and the points.
class ShipReceiptCard extends ConsumerWidget {
  const ShipReceiptCard({super.key, required this.createdAt, this.weighedAt, this.photoUrl, this.content, this.material, this.weightKg, this.points, this.qrCode, this.cash, this.rejectReason, this.preview = false});
  final DateTime? createdAt, weighedAt;
  final String? photoUrl, content, material, qrCode, rejectReason;
  final double? weightKg;
  final int? points;

  /// Cash owed to a business that asked for cash, shown instead of points.
  final String? cash;

  /// Preview accounts have no photo or receipt on the server.
  final bool preview;

  Future<void> _openReceipt(BuildContext context, WidgetRef ref) async {
    final t = ref.read(txProvider);
    try {
      final res = await ref.read(dioProvider).get('/receipts', queryParameters: {'limit': 50});
      final rows = (((res.data as Map<String, dynamic>)['items'] ?? const []) as List).cast<Map<String, dynamic>>();
      final hit = rows.where((r) => r['shipmentCode'] == qrCode);
      if (!context.mounted) return;
      if (hit.isEmpty) return toast(context, t('الإيصال لسه مش جاهز', 'The receipt is not ready yet'));
      pushPage(context, ReceiptDetailPage(hit.first));
    } catch (_) {
      if (context.mounted) toast(context, t('مقدرناش نفتح الإيصال', 'Could not open the receipt'));
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(txProvider);
    final c = context.eco;
    Widget line(String k, String v, {bool bold = false}) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Row(children: [Expanded(child: Text(k, style: TextStyle(color: c.inkSoft))), Text(v, style: bold ? Theme.of(context).textTheme.titleMedium : null)]),
        );
    Widget photo() {
      final box = Container(height: 190, width: double.infinity, decoration: BoxDecoration(color: c.surfaceAlt, borderRadius: BorderRadius.circular(16)), child: Icon(Icons.photo_rounded, size: 44, color: c.inkSoft));
      if (photoUrl == null) return box;
      return ref.watch(shipPhotoProvider(photoUrl!)).when(
            loading: () => Container(height: 190, width: double.infinity, decoration: BoxDecoration(color: c.surfaceAlt, borderRadius: BorderRadius.circular(16)), child: const Center(child: CircularProgressIndicator())),
            error: (_, _) => box,
            data: (bytes) => ClipRRect(borderRadius: BorderRadius.circular(16), child: Image.memory(bytes, height: 190, width: double.infinity, fit: BoxFit.cover)),
          );
    }

    return EcoCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        photo(),
        const SizedBox(height: 12),
        line(t('اتطلب', 'Requested'), dayTime(createdAt)),
        line(t('اتوزن', 'Weighed'), dayTime(weighedAt)),
        const Divider(height: 20),
        line(t('النوع', 'Type'), contentLabel(t, content)),
        if (material != null) line(t('الخامة', 'Material'), material!),
        if (weightKg != null) line(t('الوزن الفعلي', 'Weighed'), '${fmt(weightKg!)} ${t('كجم', 'kg')}'),
        if (rejectReason != null) line(t('الحالة', 'Status'), '${t('اترفضت', 'Rejected')}: $rejectReason', bold: true)
        else if (cash != null) line(t('المبلغ المستحق', 'Amount due'), '$cash ${t('ج.م', 'EGP')}', bold: true)
        else if (points != null) line(t('النقاط', 'Points'), '+$points', bold: true),
        if (!preview && qrCode != null && weighedAt != null) ...[
          const SizedBox(height: 8),
          BigButton(t('الإيصال الكامل', 'Full receipt'), outlined: true, onTap: () => _openReceipt(context, ref)),
        ],
      ]),
    );
  }
}

/// A day or a range of days to look at, with a button to clear it.
class DayFilter extends ConsumerWidget {
  const DayFilter({super.key, required this.range, required this.onChanged});
  final DateTimeRange? range;
  final ValueChanged<DateTimeRange?> onChanged;

  String _d(DateTime d) => '${d.day}/${d.month}';

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(txProvider);
    final r = range;
    final label = r == null ? t('كل الأيام', 'All days') : (r.start == r.end ? _d(r.start) : '${_d(r.start)} – ${_d(r.end)}');
    return Row(children: [
      ActionChip(
        avatar: const Icon(Icons.event_rounded, size: 18),
        label: Text(label),
        onPressed: () async {
          final now = DateTime.now();
          final picked = await showDateRangePicker(context: context, firstDate: DateTime(now.year - 2), lastDate: now, initialDateRange: r, helpText: t('اختار يوم أو فترة', 'Pick a day or a range'));
          if (picked != null) onChanged(picked);
        },
      ),
      if (r != null) IconButton(icon: const Icon(Icons.close_rounded), tooltip: t('امسح', 'Clear'), onPressed: () => onChanged(null)),
    ]);
  }
}

bool inRange(DateTime? d, DateTimeRange? r) {
  if (r == null) return true;
  if (d == null) return false;
  final day = DateTime(d.year, d.month, d.day);
  return !day.isBefore(DateTime(r.start.year, r.start.month, r.start.day)) && !day.isAfter(DateTime(r.end.year, r.end.month, r.end.day));
}
