import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:printing/printing.dart';

import '../../core/api.dart';

typedef Json = Map<String, dynamic>;

double? _num(Object? v) => v == null ? null : double.tryParse('$v');

class MaterialImpact {
  const MaterialImpact({required this.name, required this.weightKg, this.co2Kg, this.factor, this.source});
  final String name;
  final double weightKg;

  /// Null when the material has no documented factor: show weight only.
  final double? co2Kg;
  final String? factor;
  final String? source;
}

class Impact {
  const Impact({required this.materials, required this.totalKg, required this.totalCo2Kg, required this.co2Complete, required this.disclaimer});
  final List<MaterialImpact> materials;
  final double totalKg;
  final double? totalCo2Kg;

  /// False when some weight has no factor, so the CO2 total covers only part of it.
  final bool co2Complete;
  final String disclaimer;

  bool get isEmpty => materials.isEmpty;

  factory Impact.fromJson(Json j) {
    final totals = j['totals'] as Json;
    return Impact(
      materials: [
        for (final m in (j['byMaterial'] as List).cast<Json>())
          MaterialImpact(name: '${m['material']}', weightKg: _num(m['weightKg']) ?? 0, co2Kg: _num(m['co2Kg']), factor: m['co2Factor'] as String?, source: m['co2Source'] as String?),
      ],
      totalKg: _num(totals['weightKg']) ?? 0,
      totalCo2Kg: _num(totals['co2Kg']),
      co2Complete: totals['co2Complete'] == true,
      disclaimer: '${j['disclaimer'] ?? ''}',
    );
  }
}

/// A period the user can pick. [days] null means all time.
class ImpactRange {
  const ImpactRange(this.id, this.days);
  final String id;
  final int? days;

  static const last30 = ImpactRange('30', 30);
  static const last90 = ImpactRange('90', 90);
  static const last365 = ImpactRange('365', 365);
  static const all = ImpactRange('all', null);
  static const options = [last30, last90, last365, all];

  Map<String, String> query(DateTime now) {
    if (days == null) return const {};
    return {'from': isoDay(now.subtract(Duration(days: days!))), 'to': isoDay(now)};
  }
}

String isoDay(DateTime d) => '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

class ImpactRangeNotifier extends Notifier<ImpactRange> {
  @override
  ImpactRange build() => ImpactRange.all;
  void pick(ImpactRange r) => state = r;
}

final impactRangeProvider = NotifierProvider.autoDispose<ImpactRangeNotifier, ImpactRange>(ImpactRangeNotifier.new);

final impactProvider = FutureProvider.autoDispose<Impact>((ref) async {
  final range = ref.watch(impactRangeProvider);
  final res = await ref.watch(dioProvider).get('/me/impact', queryParameters: range.query(DateTime.now()));
  return Impact.fromJson(res.data as Json);
});

/// Downloads the business impact statement and hands it to the system share sheet (save, print or send).
Future<void> shareImpactStatement(WidgetRef ref, ImpactRange range) async {
  final res = await ref.read(dioProvider).get<List<int>>('/me/impact/pdf', queryParameters: range.query(DateTime.now()), options: Options(responseType: ResponseType.bytes));
  await Printing.sharePdf(bytes: Uint8List.fromList(res.data!), filename: 'ecoplus-impact-statement.pdf');
}
