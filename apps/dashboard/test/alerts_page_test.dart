import 'package:eco_ui/eco_ui.dart';
import 'package:ecoplus_dashboard/data.dart';
import 'package:ecoplus_dashboard/pages/alerts_page.dart';
import 'package:ecoplus_dashboard/strings.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('lists every rule with its number, marks defaults and a switched-off rule', (tester) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(1200, 1600);
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ProviderScope(
      overrides: [
        stringsProvider.overrideWithValue(const T(false)),
        alertSettingsProvider.overrideWith((ref) async => [
              {'rule': 'warehouse_capacity', 'label': 'Warehouse above this share of its capacity', 'unit': '%', 'enabled': true, 'threshold': 90, 'defaultThreshold': 90, 'isDefault': true},
              {'rule': 'low_stock', 'label': 'Free stock', 'unit': 'kg', 'enabled': true, 'threshold': 250, 'defaultThreshold': 100, 'isDefault': false},
              {'rule': 'invoice_overdue', 'label': 'Invoice unpaid', 'unit': null, 'enabled': false, 'threshold': null, 'defaultThreshold': null, 'isDefault': false},
            ]),
      ],
      child: MaterialApp(theme: buildTheme(Brightness.light), home: const Scaffold(body: AlertsPage())),
    ));
    await tester.pump(const Duration(seconds: 5));

    expect(find.text('Alerts'), findsOneWidget);
    expect(find.text('90 % · default'), findsOneWidget);
    expect(find.text('250 kg'), findsOneWidget);
    expect(find.text('Off'), findsOneWidget);
    expect(find.byType(Switch), findsNWidgets(3));
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 5));
  });
}
