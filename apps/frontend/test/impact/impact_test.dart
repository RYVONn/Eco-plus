import 'package:ecoplus_app/app/theme.dart';
import 'package:ecoplus_app/features/impact/impact_data.dart';
import 'package:ecoplus_app/features/impact/impact_view.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

const _json = {
  'byMaterial': [
    {'material': 'Plastic', 'weightKg': '12.500', 'co2Factor': '1.5', 'co2Source': 'Example source 2024', 'co2Kg': '18.750'},
    {'material': 'Paper', 'weightKg': '5.000', 'co2Factor': null, 'co2Source': null, 'co2Kg': null},
  ],
  'totals': {'weightKg': '17.500', 'co2Kg': '18.750', 'co2Complete': false},
  'disclaimer': 'CO2 figures are estimates.',
};

String en(String ar, String en) => en;

Widget _host(Impact impact, {bool business = false}) => ProviderScope(
      overrides: [impactProvider.overrideWith((ref) async => impact)],
      child: MaterialApp(theme: buildTheme(Brightness.light), home: Scaffold(body: ImpactView(t: en, business: business, onFirstScan: () {}))),
    );

void main() {
  test('parses weights, a missing factor and the partial-CO2 flag', () {
    final i = Impact.fromJson(_json);
    expect(i.totalKg, 17.5);
    expect(i.totalCo2Kg, 18.75);
    expect(i.co2Complete, false);
    expect(i.materials[0].co2Kg, 18.75);
    expect(i.materials[1].co2Kg, isNull);
    expect(i.materials[1].source, isNull);
  });

  test('range query is empty for all time and bounded otherwise', () {
    final now = DateTime(2026, 11, 28);
    expect(ImpactRange.all.query(now), isEmpty);
    expect(ImpactRange.last30.query(now), {'from': '2026-10-29', 'to': '2026-11-28'});
  });

  testWidgets('shows totals, weight-only material and the estimate notice', (tester) async {
    await tester.pumpWidget(_host(Impact.fromJson(_json)));
    await tester.pumpAndSettle();
    expect(find.text('17.5'), findsOneWidget);
    expect(find.textContaining('Weight only'), findsOneWidget);
    expect(find.textContaining('estimate'), findsWidgets);
    expect(find.text('This is an estimate, not a measurement'), findsOneWidget);
    expect(find.textContaining('Example source 2024'), findsOneWidget);
    expect(find.text('Download PDF statement'), findsNothing);
  });

  testWidgets('empty state invites the first scan', (tester) async {
    await tester.pumpWidget(_host(Impact.fromJson({'byMaterial': [], 'totals': {'weightKg': '0.000', 'co2Kg': null, 'co2Complete': true}, 'disclaimer': ''})));
    await tester.pumpAndSettle();
    expect(find.text('Your impact starts with your first bag'), findsOneWidget);
    expect(find.text('Scan your first bag'), findsOneWidget);
  });

  testWidgets('a business sees the PDF button', (tester) async {
    await tester.pumpWidget(_host(Impact.fromJson(_json), business: true));
    await tester.pumpAndSettle();
    expect(find.text('Download PDF statement'), findsOneWidget);
  });
}
