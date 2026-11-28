import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'impact_data.dart';

typedef Tr = String Function(String ar, String en);

/// Recycled kg per material and the estimated CO2 saving, with the estimate stated plainly.
/// Used by citizens (all periods) and businesses (the same plus a PDF statement).
class ImpactView extends ConsumerWidget {
  const ImpactView({super.key, required this.t, this.business = false, this.onFirstScan});
  final Tr t;
  final bool business;

  /// Shown on the empty state when set.
  final VoidCallback? onFirstScan;

  String _label(ImpactRange r) => switch (r.id) {
        '30' => t('٣٠ يوم', '30 days'),
        '90' => t('٩٠ يوم', '90 days'),
        '365' => t('سنة', '1 year'),
        _ => t('الكل', 'All time'),
      };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final range = ref.watch(impactRangeProvider);
    final impact = ref.watch(impactProvider);
    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(impactProvider);
        await ref.read(impactProvider.future);
      },
      child: ListView(padding: const EdgeInsets.all(16), children: [
        Wrap(spacing: 8, children: [
          for (final r in ImpactRange.options)
            ChoiceChip(label: Text(_label(r)), selected: r.id == range.id, onSelected: (_) => ref.read(impactRangeProvider.notifier).pick(r)),
        ]),
        const SizedBox(height: 16),
        impact.when(
          loading: () => const Padding(padding: EdgeInsets.symmetric(vertical: 48), child: Center(child: CircularProgressIndicator())),
          error: (e, _) => _Failure(t: t, onRetry: () => ref.invalidate(impactProvider)),
          data: (d) => d.isEmpty ? _Empty(t: t, onFirstScan: onFirstScan) : _Body(t: t, impact: d),
        ),
        if (business) ...[
          const SizedBox(height: 16),
          _PdfButton(t: t, range: range),
        ],
      ]),
    );
  }
}

class _Body extends StatelessWidget {
  const _Body({required this.t, required this.impact});
  final Tr t;
  final Impact impact;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final text = Theme.of(context).textTheme;
    final heaviest = impact.materials.map((m) => m.weightKg).reduce((a, b) => a > b ? a : b);
    final sources = {for (final m in impact.materials) if (m.source != null) m.source!};
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [
        Expanded(child: _Kpi(value: _kg(impact.totalKg), label: t('كجم اتدوّر', 'kg recycled'))),
        const SizedBox(width: 10),
        Expanded(
          child: _Kpi(
            value: impact.totalCo2Kg == null ? '—' : _kg(impact.totalCo2Kg!),
            label: t('تقدير CO₂ متوفّر (kg)', 'Estimated CO₂ avoided (kg)'),
            note: impact.totalCo2Kg != null && !impact.co2Complete ? t('يشمل الخامات اللي ليها معامل موثّق بس', 'Covers only materials with a documented factor') : null,
          ),
        ),
      ]),
      const SizedBox(height: 16),
      Card(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(children: [
            for (final m in impact.materials)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Expanded(child: Text(m.name, style: text.titleSmall)),
                    Text('${_kg(m.weightKg)} kg'),
                  ]),
                  const SizedBox(height: 4),
                  ClipRRect(borderRadius: BorderRadius.circular(8), child: LinearProgressIndicator(value: heaviest == 0 ? 0 : m.weightKg / heaviest, minHeight: 8)),
                  const SizedBox(height: 2),
                  Text(
                    m.co2Kg == null ? t('الوزن بس: مفيش معامل موثّق', 'Weight only: no documented factor') : t('≈ ${_kg(m.co2Kg!)} كجم CO₂ (تقدير)', '≈ ${_kg(m.co2Kg!)} kg CO₂ (estimate)'),
                    style: text.bodySmall?.copyWith(color: scheme.onSurfaceVariant),
                  ),
                ]),
              ),
          ]),
        ),
      ),
      const SizedBox(height: 12),
      Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: scheme.secondaryContainer, borderRadius: BorderRadius.circular(12)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(t('ده تقدير مش قياس', 'This is an estimate, not a measurement'), style: text.titleSmall),
          const SizedBox(height: 4),
          Text(t('بنحسبه بالوزن اللي اتوزن في المخزن × معامل منشور لكل خامة. الخامة من غير معامل موثّق بتظهر بالوزن بس.', 'We calculate it as the weight measured at the warehouse × a published factor for each material. A material without a documented factor shows weight only.')),
          if (sources.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text('${t('المصادر', 'Sources')}: ${sources.join(' · ')}', style: text.bodySmall),
          ],
        ]),
      ),
    ]);
  }
}

String _kg(double v) => v.toStringAsFixed(v >= 100 ? 0 : 1);

class _Kpi extends StatelessWidget {
  const _Kpi({required this.value, required this.label, this.note});
  final String value, label;
  final String? note;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(value, style: text.headlineMedium?.copyWith(fontWeight: FontWeight.w700)),
          const SizedBox(height: 2),
          Text(label, style: text.bodySmall),
          if (note != null) ...[const SizedBox(height: 4), Text(note!, style: text.labelSmall)],
        ]),
      ),
    );
  }
}

class _Empty extends StatelessWidget {
  const _Empty({required this.t, this.onFirstScan});
  final Tr t;
  final VoidCallback? onFirstScan;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 40),
      child: Column(children: [
        Icon(Icons.eco_outlined, size: 56, color: Theme.of(context).colorScheme.primary),
        const SizedBox(height: 12),
        Text(t('أثرك بيبدأ بأول شنطة', 'Your impact starts with your first bag'), style: text.titleMedium, textAlign: TextAlign.center),
        const SizedBox(height: 6),
        Text(t('أول ما نوزن شنطتك هنعرض هنا كام كيلو اتدوّر.', 'Once we weigh your first bag you will see how many kilos you recycled here.'), textAlign: TextAlign.center),
        if (onFirstScan != null) ...[const SizedBox(height: 16), FilledButton(onPressed: onFirstScan, child: Text(t('صوّر أول شنطة', 'Scan your first bag')))],
      ]),
    );
  }
}

class _Failure extends StatelessWidget {
  const _Failure({required this.t, required this.onRetry});
  final Tr t;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 40),
        child: Column(children: [
          Text(t('مقدرناش نحمّل الأرقام', 'Could not load the numbers'), textAlign: TextAlign.center),
          const SizedBox(height: 12),
          OutlinedButton(onPressed: onRetry, child: Text(t('حاول تاني', 'Try again'))),
        ]),
      );
}

class _PdfButton extends ConsumerStatefulWidget {
  const _PdfButton({required this.t, required this.range});
  final Tr t;
  final ImpactRange range;

  @override
  ConsumerState<_PdfButton> createState() => _PdfButtonState();
}

class _PdfButtonState extends ConsumerState<_PdfButton> {
  bool _busy = false;

  Future<void> _download() async {
    setState(() => _busy = true);
    final messenger = ScaffoldMessenger.of(context);
    try {
      await shareImpactStatement(ref, widget.range);
    } catch (_) {
      messenger.showSnackBar(SnackBar(content: Text(widget.t('مقدرناش ننزّل التقرير', 'Could not download the statement'))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => OutlinedButton.icon(
        onPressed: _busy ? null : _download,
        icon: _busy ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.picture_as_pdf_outlined),
        label: Text(widget.t('نزّل التقرير PDF', 'Download PDF statement')),
      );
}
