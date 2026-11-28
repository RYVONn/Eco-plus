import 'package:eco_ui/eco_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data.dart';
import '../strings.dart';
import '../widgets/active_switch.dart';
import '../widgets/form_dialog.dart';
import '../widgets/ui.dart';

/// Admin: the factories that buy and the materials that are collected, with their point factors and prices.
class SetupPage extends ConsumerWidget {
  const SetupPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(stringsProvider);
    final tt = Theme.of(context).textTheme;
    final c = context.eco;

    Widget section(String title, String addLabel, VoidCallback onAdd, Widget body) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text(title, style: tt.titleLarge)),
            FilledButton.icon(style: FilledButton.styleFrom(minimumSize: const Size(0, 44)), onPressed: onAdd, icon: const Icon(Icons.add_rounded), label: Text(addLabel)),
          ]),
          const SizedBox(height: 12),
          body,
        ]);

    Widget row(String title, String detail, int i, [Widget? trailing]) => Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: EcoCard(
            padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
            child: Row(children: [
              Expanded(child: Text(title, style: tt.titleMedium)),
              Flexible(child: Text(detail, style: TextStyle(color: c.inkSoft), overflow: TextOverflow.ellipsis)),
              ?trailing,
            ]),
          ).fadeUp(index: i < 8 ? i + 1 : 0),
        );

    return ListView(children: [
      PageHeader(t.setup),
      section(
        t.factories,
        t.addFactory,
        () => showFormDialog(context, ref, t, t.addFactory, [FormFieldSpec('name', t.fullName), FormFieldSpec('contact', t.contact), FormFieldSpec('address', t.address)], '/factories', factoriesProvider),
        AsyncBody<List<Json>>(
          value: ref.watch(factoriesProvider),
          onRetry: () => ref.invalidate(factoriesProvider),
          builder: (list) => list.isEmpty
              ? EmptyState(icon: Icons.factory_outlined, title: t.nothingYet, body: '')
              : Column(children: [for (final (i, f) in list.indexed) row('${f['name']}', '${f['contact'] ?? ''}', i)]),
        ),
      ),
      const SizedBox(height: 28),
      section(
        t.materials,
        t.addMaterial,
        () => showFormDialog(context, ref, t, t.addMaterial, [FormFieldSpec('name', t.fullName), FormFieldSpec('pointFactor', t.pointFactor, number: true), FormFieldSpec('pricePerKg', t.pricePerKg, number: true), FormFieldSpec('co2KgPerKg', t.co2KgPerKg, number: true)], '/materials', materialsProvider),
        AsyncBody<List<Json>>(
          value: ref.watch(materialsProvider),
          onRetry: () => ref.invalidate(materialsProvider),
          builder: (list) => Column(children: [
            for (final (i, m) in list.indexed)
              row(
                '${m['name']}',
                '${t.pointFactor} ${n(m['pointFactor'])} · ${n(m['pricePerKg'])} ${t.currency}/${t.kg}${m['co2KgPerKg'] == null ? '' : ' · CO2 ${n(m['co2KgPerKg'])}'}',
                i,
                Row(mainAxisSize: MainAxisSize.min, children: [
                  IconButton(
                    tooltip: t.editMaterial,
                    icon: const Icon(Icons.edit_outlined),
                    onPressed: () => showFormDialog(context, ref, t, t.editMaterial, [FormFieldSpec('name', t.fullName), FormFieldSpec('pointFactor', t.pointFactor, number: true), FormFieldSpec('pricePerKg', t.pricePerKg, number: true), FormFieldSpec('co2KgPerKg', t.co2KgPerKg, number: true)], '/materials/${m['id']}', materialsProvider, initial: m, patch: true),
                  ),
                  ActiveSwitch(value: m['isActive'] != false, path: '/materials/${m['id']}', refresh: materialsProvider),
                ]),
              ),
          ]),
        ),
      ),
      const SizedBox(height: 28),
      Text(t.levels, style: tt.titleLarge),
      const SizedBox(height: 4),
      Text(t.levelsNote, style: tt.bodySmall?.copyWith(color: c.inkSoft)),
      const SizedBox(height: 12),
      AsyncBody<List<Json>>(
        value: ref.watch(levelsProvider),
        onRetry: () => ref.invalidate(levelsProvider),
        builder: (list) => Column(children: [
          for (final (i, l) in list.indexed)
            row(
              '${l['name']}',
              '${t.minPoints} ${n(l['minPoints'])} · ${t.multiplier} ${n(l['multiplier'])}',
              i,
              IconButton(
                tooltip: t.editLevel,
                icon: const Icon(Icons.edit_outlined),
                onPressed: () => showFormDialog(context, ref, t, t.editLevel, [FormFieldSpec('name', t.fullName), FormFieldSpec('minPoints', t.minPoints, number: true), FormFieldSpec('multiplier', t.multiplier, number: true)], '/admin/levels/${l['id']}', levelsProvider, initial: l, patch: true),
              ),
            ),
        ]),
      ),
      const SizedBox(height: 32),
    ]);
  }
}
