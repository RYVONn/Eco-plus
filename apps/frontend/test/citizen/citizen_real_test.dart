import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:ecoplus_app/app/theme.dart';
import 'package:ecoplus_app/core/api.dart';
import 'package:ecoplus_app/features/notifications/notifications_screen.dart' show notificationsProvider;
import 'package:ecoplus_app/roles/citizen/citizen_app.dart';
import 'package:ecoplus_app/roles/citizen/citizen_logic.dart';
import 'package:ecoplus_app/roles/citizen/citizen_map.dart';
import 'package:ecoplus_app/roles/common/kit.dart' show BigButton;
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';

class _FakeSession extends SessionNotifier {
  @override
  Future<User?> build() async => User(id: 7, name: 'Sara', role: 'citizen', phone: '01012345678');
}

class _Recorder implements HttpClientAdapter {
  final calls = <String>[];
  final bodies = <Object?>[];

  @override
  Future<ResponseBody> fetch(RequestOptions options, Stream<Uint8List>? requestStream, Future<void>? cancelFuture) async {
    calls.add('${options.method} ${options.path}');
    bodies.add(options.data);
    return ResponseBody.fromString('{}', 200, headers: {Headers.contentTypeHeader: ['application/json']});
  }

  @override
  void close({bool force = false}) {}
}

Future<_Recorder> _open(WidgetTester tester, Widget page, {List<Override> extra = const []}) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = const Size(800, 1800);
  addTearDown(tester.view.reset);
  final rec = _Recorder();
  final dio = Dio()..httpClientAdapter = rec;
  await tester.pumpWidget(ProviderScope(
    overrides: [realAccountProvider.overrideWithValue(true), sessionProvider.overrideWith(_FakeSession.new), dioProvider.overrideWithValue(dio), ...extra],
    child: MaterialApp(theme: buildTheme(Brightness.light), home: page),
  ));
  await tester.pumpAndSettle();
  return rec;
}

void main() {
  testWidgets('real alerts list comes from the server and mark-all posts read-all', (tester) async {
    final rec = await _open(tester, const NotifsPage(), extra: [
      notificationsProvider.overrideWith((ref) async => [
            {'id': 1, 'title': 'Driver assigned', 'body': 'A driver is on the way', 'isRead': false},
          ]),
    ]);
    expect(find.text('Driver assigned'), findsOneWidget);
    await tester.tap(find.byType(TextButton).first);
    await tester.pumpAndSettle();
    expect(rec.calls, contains('POST /notifications/read-all'));
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('real contact form sends the message to support', (tester) async {
    final rec = await _open(tester, const ContactPage());
    await tester.enterText(find.byType(TextField).last, 'The driver did not arrive');
    await tester.pump();
    await tester.tap(find.byType(BigButton));
    await tester.pumpAndSettle();
    expect(rec.calls, contains('POST /contact'));
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('real map shows OpenStreetMap and no sample pins', (tester) async {
    await _open(tester, const MapPage());
    expect(find.byType(FlutterMap), findsOneWidget);
    expect(find.textContaining('نقطة تجميع 1'), findsNothing);
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 5));
  });
}
