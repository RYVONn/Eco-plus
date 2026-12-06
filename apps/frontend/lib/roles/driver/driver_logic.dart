import 'dart:async';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';

import '../../core/api.dart';
import '../../core/session.dart';

class Stop {
  const Stop(this.nameAr, this.nameEn, this.addrAr, this.addrEn, this.bags, this.eta, this.kg, this.noteAr, this.noteEn, {this.lat, this.lng, this.phone, this.photoUrl, this.extraPhotos = const [], this.extraPhotoTypes = const [], this.material, this.fill});
  final String nameAr, nameEn, addrAr, addrEn;
  final int bags;
  final String eta;
  final double kg;
  final String noteAr, noteEn;
  final double? lat, lng;
  final String? phone, photoUrl, material;
  final List<String> extraPhotos;
  final List<String> extraPhotoTypes;

  /// How full the bag is, 0..1, from the AI or the customer.
  final double? fill;
}

const sampleStops = [
  Stop('كافيه المثال', 'Example Café', 'شارع المثال 1', 'Example St 1', 3, '10:10', 12, 'ادخل من الباب الخلفي.', 'Use the back door.'),
  Stop('سارة', 'Sara', 'شارع المثال 2', 'Example St 2', 1, '10:35', 4, 'الدور التاني، شقة 4.', 'Second floor, flat 4.'),
  Stop('مطعم المثال', 'Example Restaurant', 'شارع المثال 3', 'Example St 3', 5, '11:05', 20, 'اتصل قبل الوصول.', 'Call before arrival.'),
  Stop('عميل 4', 'Customer 4', 'شارع المثال 4', 'Example St 4', 2, '11:30', 7, '—', '—'),
];

String _note(Object? v) {
  final text = '${v ?? ''}'.trim();
  return text.isEmpty ? '—' : text;
}

/// Preview only. In the real app the code is checked by the server and never shown to the driver.
const demoHandoverCode = '4821';

enum StopStatus { todo, done, skipped }

class DriverState {
  DriverState({
    this.stops = sampleStops,
    this.started = false,
    this.checks = const [false, false, false, false],
    List<StopStatus>? status,
    List<int>? bags,
    this.warehouseOk = false,
    this.prefs = const [true, true, false],
    this.routeId,
    this.shipmentIds = const [],
    this.qrCodes = const [],
    this.loading = false,
  })  : status = status ?? List.filled(stops.length, StopStatus.todo),
        bags = bags ?? [for (final s in stops) s.bags];
  final List<Stop> stops;
  final bool started;
  final List<bool> checks;
  final List<StopStatus> status;
  final List<int> bags;
  final bool warehouseOk;
  final List<bool> prefs;

  /// Set only for a real route loaded from the server.
  final int? routeId;
  final List<int> shipmentIds;
  final List<String> qrCodes;
  final bool loading;

  int count(StopStatus s) => status.where((x) => x == s).length;
  int get nextIndex => status.indexOf(StopStatus.todo);
  bool get allHandled => nextIndex < 0;
  bool get ready => checks.every((x) => x);
  int get bagsCollected {
    var n = 0;
    for (var i = 0; i < status.length; i++) {
      if (status[i] == StopStatus.done) n += bags[i];
    }
    return n;
  }

  DriverState copyWith({bool? started, List<bool>? checks, List<StopStatus>? status, List<int>? bags, bool? warehouseOk, List<bool>? prefs, bool? loading}) => DriverState(
        stops: stops,
        started: started ?? this.started,
        checks: checks ?? this.checks,
        status: status ?? this.status,
        bags: bags ?? this.bags,
        warehouseOk: warehouseOk ?? this.warehouseOk,
        prefs: prefs ?? this.prefs,
        routeId: routeId,
        shipmentIds: shipmentIds,
        qrCodes: qrCodes,
        loading: loading ?? this.loading,
      );
}

final driverProvider = NotifierProvider<DriverNotifier, DriverState>(DriverNotifier.new);

class DriverNotifier extends Notifier<DriverState> {
  Timer? _reporter;
  Duration? _every;

  /// While a real driver has the app open, tells the server where they are: every 10 s on a route (the customer follows
  /// the van) and every minute otherwise, so a new pickup goes to a driver who is really nearby.
  void _syncReporter() {
    if (!_real) return;
    final every = Duration(seconds: state.started ? 10 : 60);
    if (_reporter != null && _every == every) return;
    _reporter?.cancel();
    _every = every;
    _report();
    _reporter = Timer.periodic(every, (_) => _report());
  }

  Future<void> _report() async {
    try {
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) return;
      final p = await Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 8)));
      await ref.read(dioProvider).post('/driver/location', data: {'lat': p.latitude, 'lng': p.longitude});
    } catch (_) {
      // The next tick tries again.
    }
  }

  @override
  DriverState build() {
    ref.onDispose(() => _reporter?.cancel());
    final user = ref.read(sessionProvider).value;
    if (user != null && !user.isDemo) {
      Future.microtask(refresh);
      final poll = Timer.periodic(const Duration(seconds: 15), (_) => refresh());
      ref.onDispose(poll.cancel);
      return DriverState(stops: const [], loading: true);
    }
    return DriverState();
  }

  bool get isReal => _real;

  /// Uploads the bag photo and attaches it to the collected stop. Returns an error message or null.
  Future<String?> sendProof(int i, Uint8List bytes, String filename) async {
    try {
      final dio = ref.read(dioProvider);
      final up = await dio.post('/uploads/image', data: FormData.fromMap({'file': MultipartFile.fromBytes(bytes, filename: filename)}));
      final url = (up.data as Map<String, dynamic>)['url'] as String;
      await dio.post('/driver/stops/${state.shipmentIds[i]}/proof', data: {'imageUrl': url});
      return null;
    } catch (e) {
      return ApiError.from(e).message;
    }
  }

  bool get _real {
    final user = ref.read(sessionProvider).value;
    return user != null && !user.isDemo;
  }

  /// Loads today's real route. Does nothing in preview mode.
  Future<void> refresh() async {
    if (!_real) return;
    try {
      final res = await ref.read(dioProvider).get('/driver/routes');
      final routes = ((res.data as Map<String, dynamic>)['routes'] as List).cast<Map<String, dynamic>>();
      final route = routes.where((r) => r['status'] != 'done').firstOrNull;
      if (route == null) {
        state = DriverState(stops: const [], prefs: state.prefs);
        _syncReporter();
        return;
      }
      final raw = (route['stops'] as List).cast<Map<String, dynamic>>().where((s) => s['status'] != 'cancelled' && s['status'] != 'rejected').toList();
      final list = [
        for (final s in raw)
          Stop(
            ((s['customer'] as Map?)?['name'] ?? '') as String,
            ((s['customer'] as Map?)?['name'] ?? '') as String,
            '${(s['lat'] as num).toStringAsFixed(4)}, ${(s['lng'] as num).toStringAsFixed(4)}',
            '${(s['lat'] as num).toStringAsFixed(4)}, ${(s['lng'] as num).toStringAsFixed(4)}',
            1,
            '—',
            (s['estimatedKg'] as num?)?.toDouble() ?? 0,
            _note(s['note']),
            _note(s['note']),
            lat: (s['lat'] as num).toDouble(),
            lng: (s['lng'] as num).toDouble(),
            phone: (s['customer'] as Map?)?['phone'] as String?,
            photoUrl: s['photoUrl'] as String?,
            extraPhotos: ((s['extraPhotoUrls'] as List?) ?? const []).whereType<String>().toList(),
            extraPhotoTypes: ((s['extraPhotoTypes'] as List?) ?? const []).whereType<String>().toList(),
            material: s['material'] as String?,
            fill: (s['fillLevel'] as num?)?.toDouble(),
          ),
      ];
      final ids = [for (final s in raw) (s['shipmentId'] as num).toInt()];
      // A refresh must not forget what only this phone knows: deferred stops, bag counts and the warehouse step.
      StopStatus kept(int k) {
        if (raw[k]['collectedAt'] != null) return StopStatus.done;
        final before = state.shipmentIds.indexOf(ids[k]);
        return before >= 0 && before < state.status.length && state.status[before] == StopStatus.skipped ? StopStatus.skipped : StopStatus.todo;
      }

      int bagsOf(int k) {
        final before = state.shipmentIds.indexOf(ids[k]);
        return before >= 0 && before < state.bags.length ? state.bags[before] : list[k].bags;
      }

      state = DriverState(
        stops: list,
        started: route['status'] == 'in_progress',
        checks: state.checks,
        status: [for (var k = 0; k < raw.length; k++) kept(k)],
        bags: [for (var k = 0; k < raw.length; k++) bagsOf(k)],
        warehouseOk: state.warehouseOk,
        prefs: state.prefs,
        routeId: (route['id'] as num).toInt(),
        shipmentIds: ids,
        qrCodes: [for (final s in raw) '${s['qrCode'] ?? ''}'],
      );
      _syncReporter();
    } catch (_) {
      state = state.copyWith(loading: false);
    }
  }

  /// Types the customer's code. The server checks it. Returns null on success, or a message to show.
  Future<String?> collect(int i, String code) async {
    if (!_real) return null;
    try {
      await ref.read(dioProvider).post('/driver/stops/${state.shipmentIds[i]}/collect', data: {'handoverCode': code});
      return null;
    } catch (e) {
      return ApiError.from(e).message;
    }
  }

  void toggleCheck(int i) => state = state.copyWith(checks: [for (var k = 0; k < 4; k++) k == i ? !state.checks[k] : state.checks[k]]);
  Future<void> start() async {
    if (!state.ready) return;
    final id = state.routeId;
    if (_real && id == null) return;
    if (_real && id != null) {
      try {
        await ref.read(dioProvider).post('/driver/routes/$id/start');
      } catch (_) {
        return;
      }
    }
    state = state.copyWith(started: true);
    _syncReporter();
  }

  void _mark(int i, StopStatus s) {
    if (state.status[i] != StopStatus.todo) return;
    state = state.copyWith(status: [for (var k = 0; k < state.status.length; k++) k == i ? s : state.status[k]]);
  }

  void complete(int i, int bagCount) {
    if (state.status[i] != StopStatus.todo) return;
    state = state.copyWith(bags: [for (var k = 0; k < state.bags.length; k++) k == i ? bagCount : state.bags[k]]);
    _mark(i, StopStatus.done);
  }

  void skip(int i) => _mark(i, StopStatus.skipped);
  void confirmWarehouse() => state = state.copyWith(warehouseOk: true);
  void togglePref(int i) => state = state.copyWith(prefs: [for (var k = 0; k < 3; k++) k == i ? !state.prefs[k] : state.prefs[k]]);

  /// Ends the shift. For a real route the server frees the stops nobody collected; returns an error message or null.
  Future<String?> closeShift() async {
    final id = state.routeId;
    if (_real && id != null) {
      try {
        await ref.read(dioProvider).post('/driver/routes/$id/finish');
      } catch (e) {
        return ApiError.from(e).message;
      }
    }
    finishShift();
    if (_real) await refresh();
    return null;
  }

  /// Closing the shift is only possible after the warehouse employee confirmed the handover.
  bool finishShift() {
    if (!state.warehouseOk) return false;
    state = DriverState(prefs: state.prefs, stops: state.stops, routeId: state.routeId, shipmentIds: state.shipmentIds, qrCodes: state.qrCodes);
    return true;
  }
}

/// A pickup waiting for a driver near this one. Nothing about the customer is shown before the driver accepts.
class Offer {
  const Offer({required this.shipmentId, required this.distanceKm, this.material, this.estimatedKg});
  final int shipmentId;
  final double distanceKm;
  final String? material;
  final double? estimatedKg;
}

class OffersState {
  const OffersState(this.items, {this.locationNeeded = false});
  final List<Offer> items;
  final bool locationNeeded;
}

/// Pickups waiting near the driver, reloaded every 10 seconds while a screen shows them.
final offersProvider = FutureProvider.autoDispose<OffersState>((ref) async {
  final user = ref.watch(sessionProvider).value;
  if (user == null || user.isDemo) return const OffersState([]);
  final timer = Timer(const Duration(seconds: 10), ref.invalidateSelf);
  ref.onDispose(timer.cancel);
  final data = (await ref.read(dioProvider).get('/driver/offers')).data as Map<String, dynamic>;
  return OffersState(
    [
      for (final o in (data['items'] as List).cast<Map<String, dynamic>>())
        Offer(
          shipmentId: (o['shipmentId'] as num).toInt(),
          distanceKm: (o['distanceKm'] as num).toDouble(),
          material: o['material'] as String?,
          estimatedKg: (o['estimatedKg'] as num?)?.toDouble(),
        ),
    ],
    locationNeeded: data['locationNeeded'] == true,
  );
});

/// Takes a waiting pickup. Returns an error message for the screen, or null when it is now this driver's.
Future<String?> acceptOffer(WidgetRef ref, int shipmentId, {required bool ar}) async {
  try {
    await ref.read(dioProvider).post('/driver/offers/$shipmentId/accept');
    ref.invalidate(offersProvider);
    await ref.read(driverProvider.notifier).refresh();
    return null;
  } catch (e) {
    ref.invalidate(offersProvider);
    final err = ApiError.from(e);
    return switch (err.code) {
      'taken' => ar ? 'سواق تاني قبل الطلب ده' : 'Another driver already took this pickup',
      'too_far' => ar ? 'الطلب بعيد عنك' : 'This pickup is too far from you',
      'location_needed' => ar ? 'شغّل الموقع عشان نعرف إنت قريب منه' : 'Turn on your location so we know you are close',
      'no_vehicle' => ar ? 'مفيش عربية متاحة. كلّم الأدمن' : 'No vehicle is free. Ask an admin',
      _ => err.text(ar: ar),
    };
  }
}

/// The driver's past and running shifts, newest first: times, vehicle and every stop with what was collected and weighed.
final shiftsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final user = ref.watch(sessionProvider).value;
  if (user == null || user.isDemo) return const [];
  final data = (await ref.read(dioProvider).get('/driver/shifts', queryParameters: {'limit': 30})).data as Map<String, dynamic>;
  return (data['items'] as List).cast<Map<String, dynamic>>();
});
