import 'package:eco_ui/eco_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data.dart';
import '../strings.dart';
import '../widgets/active_switch.dart';
import '../widgets/ui.dart';

/// Admin: every account, searchable. The switch disables or enables a user (a disabled user is signed out and cannot log in).
class UsersPage extends ConsumerWidget {
  const UsersPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(stringsProvider);
    final tt = Theme.of(context).textTheme;
    final c = context.eco;
    final users = ref.watch(usersProvider);

    return ListView(children: [
      PageHeader(t.users),
      TextField(
        decoration: InputDecoration(prefixIcon: const Icon(Icons.search_rounded), hintText: t.searchUsers),
        onChanged: (v) => ref.read(userSearch.notifier).state = v,
      ),
      const SizedBox(height: 16),
      AsyncBody<List<Json>>(
        value: users,
        onRetry: () => ref.invalidate(usersProvider),
        builder: (list) => list.isEmpty
            ? EmptyState(icon: Icons.group_outlined, title: t.nothingYet, body: '')
            : Column(children: [
                for (final (i, u) in list.indexed)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: EcoCard(
                      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
                      child: Row(children: [
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text('${u['name']}', style: tt.titleMedium),
                            Text('${u['email'] ?? u['phone'] ?? ''}', style: tt.bodySmall?.copyWith(color: c.inkSoft)),
                          ]),
                        ),
                        Text('${u['role']}', style: TextStyle(color: c.inkSoft)),
                        ActiveSwitch(value: u['isActive'] != false, path: '/admin/users/${u['id']}', refresh: usersProvider),
                      ]),
                    ).fadeUp(index: i < 8 ? i + 1 : 0),
                  ),
              ]),
      ),
      const SizedBox(height: 32),
    ]);
  }
}
