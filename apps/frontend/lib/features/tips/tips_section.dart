import 'package:eco_ui/eco_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api.dart';
import '../../roles/common/kit.dart';

typedef Json = Map<String, dynamic>;

/// Tips the admin published for this account's role. Empty when the call fails, so the home screen never breaks on it.
final tipsProvider = FutureProvider.autoDispose<List<Json>>((ref) async {
  try {
    final res = await ref.watch(dioProvider).get('/tips');
    return (res.data as List).cast<Json>();
  } catch (_) {
    return const [];
  }
});

class TipsSection extends ConsumerWidget {
  const TipsSection({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(txProvider);
    final c = context.eco;
    final tips = ref.watch(tipsProvider).value ?? const <Json>[];
    if (tips.isEmpty) return const SizedBox.shrink();
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      SectionLabel(t('نصايح من إيكو بلس', 'Tips from EcoPlus')),
      for (final tip in tips)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Row3(leading: Icon(Icons.tips_and_updates_rounded, color: c.primary), title: '${tip['title']}', subtitle: '${tip['body']}'),
        ),
    ]);
  }
}
