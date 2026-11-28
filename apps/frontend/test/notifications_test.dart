import 'package:ecoplus_app/app/theme.dart';
import 'package:ecoplus_app/features/notifications/notifications_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

Future<void> _show(WidgetTester tester, List<Json> items) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = const Size(800, 900);
  await tester.pumpWidget(ProviderScope(
    overrides: [notificationsProvider.overrideWith((ref) async => items)],
    child: MaterialApp(theme: buildTheme(Brightness.light), home: const NotificationsScreen()),
  ));
  await tester.pump(const Duration(seconds: 5));
}

void main() {
  testWidgets('notifications screen lists items', (tester) async {
    await _show(tester, [
      {'id': 1, 'title': 'Pickup scheduled', 'body': 'A driver will collect', 'isRead': false},
    ]);
    expect(find.text('Pickup scheduled'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('notifications screen shows the empty state', (tester) async {
    await _show(tester, []);
    expect(find.byIcon(Icons.notifications_none_rounded), findsOneWidget);
  });

  testWidgets('tapping a notification that has a shipment opens that shipment', (tester) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(800, 900);
    final router = GoRouter(routes: [
      GoRoute(path: '/', builder: (_, _) => const NotificationsScreen()),
      GoRoute(path: '/shipments/:id', builder: (_, st) => Text('shipment ${st.pathParameters['id']}')),
    ]);
    await tester.pumpWidget(ProviderScope(
      overrides: [
        notificationsProvider.overrideWith((ref) async => [
              {'id': 1, 'title': 'Bag collected', 'body': 'Your bag was collected', 'isRead': true, 'shipmentId': 7},
            ]),
      ],
      child: MaterialApp.router(theme: buildTheme(Brightness.light), routerConfig: router),
    ));
    await tester.pump(const Duration(seconds: 5));
    await tester.tap(find.text('Bag collected'));
    await tester.pump(const Duration(seconds: 1));
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('shipment 7'), findsOneWidget);
  });
}
