import 'package:eco_ui/eco_ui.dart';
import 'package:ecoplus_dashboard/data.dart';
import 'package:ecoplus_dashboard/pages/setup_page.dart';
import 'package:ecoplus_dashboard/pages/users_page.dart';
import 'package:ecoplus_dashboard/strings.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

Future<void> _show(WidgetTester tester, Widget page) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = const Size(1200, 1600);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ProviderScope(
    overrides: [
      stringsProvider.overrideWithValue(const T(false)),
      usersProvider.overrideWith((ref) async => [
            {'id': 1, 'name': 'Mona Admin', 'email': 'mona@example.test', 'role': 'admin', 'isActive': true},
            {'id': 2, 'name': 'Omar Driver', 'phone': '+201000000000', 'role': 'driver', 'isActive': false},
          ]),
      levelsProvider.overrideWith((ref) async => [
            {'id': 1, 'name': 'Bronze', 'minPoints': 0, 'multiplier': '1.00'},
            {'id': 2, 'name': 'Silver', 'minPoints': 500, 'multiplier': '1.10'},
          ]),
      factoriesProvider.overrideWith((ref) async => []),
      materialsProvider.overrideWith((ref) async => []),
    ],
    child: MaterialApp(theme: buildTheme(Brightness.light), home: Scaffold(body: page)),
  ));
  await tester.pump(const Duration(seconds: 5));
}

Future<void> _settle(WidgetTester tester) async {
  await tester.pumpWidget(const SizedBox());
  await tester.pump(const Duration(seconds: 5));
}

void main() {
  testWidgets('users page lists accounts with their role and a switch each', (tester) async {
    await _show(tester, const UsersPage());
    expect(find.text('Mona Admin'), findsOneWidget);
    expect(find.text('Omar Driver'), findsOneWidget);
    expect(find.text('driver'), findsOneWidget);
    expect(find.byType(Switch), findsNWidgets(2));
    await _settle(tester);
  });

  testWidgets('setup page shows the levels with minimum points and multiplier', (tester) async {
    await _show(tester, const SetupPage());
    expect(find.text('Levels'), findsOneWidget);
    expect(find.text('Silver'), findsOneWidget);
    expect(find.textContaining('Minimum points 500'), findsOneWidget);
    expect(find.textContaining('Multiplier 1.1'), findsOneWidget);
    await _settle(tester);
  });
}
