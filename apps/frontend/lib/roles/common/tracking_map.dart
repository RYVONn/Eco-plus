import 'dart:async';
import 'dart:math' as math;

import 'package:dio/dio.dart';
import 'package:eco_ui/eco_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';

import '../../core/session.dart';
import 'kit.dart';

double _km(LatLng a, LatLng b) => const Distance().as(LengthUnit.Kilometer, a, b);

/// Live tracking of a pickup: the driver's van, the pickup address, the road between them and how far it is.
/// A real account polls the server for the driver's position; a preview account sees a van driving in.
class TrackingMap extends ConsumerStatefulWidget {
  const TrackingMap({super.key, required this.destination, this.shipmentId});
  final LatLng destination;

  /// The server id of the shipment. Null in preview mode.
  final int? shipmentId;

  @override
  ConsumerState<TrackingMap> createState() => _TrackingMapState();
}

class _TrackingMapState extends ConsumerState<TrackingMap> {
  final _map = MapController();
  Timer? _tick;
  LatLng? _car;
  String? _driverName;
  List<LatLng> _road = const [];
  double? _roadKm, _roadMin;
  DateTime _lastRoute = DateTime.fromMillisecondsSinceEpoch(0);
  bool _ready = false;
  int _demoStep = 0;
  late final LatLng _demoStart = LatLng(widget.destination.latitude + 0.022, widget.destination.longitude - 0.028);

  bool get _demo => widget.shipmentId == null;

  @override
  void initState() {
    super.initState();
    if (_demo) {
      _driverName = 'Driver';
      _tick = Timer.periodic(const Duration(seconds: 1), (_) => _advanceDemo());
      _setCar(_demoStart);
    } else {
      _poll();
      _tick = Timer.periodic(const Duration(seconds: 8), (_) => _poll());
    }
  }

  @override
  void dispose() {
    _tick?.cancel();
    _map.dispose();
    super.dispose();
  }

  void _advanceDemo() {
    _demoStep = math.min(_demoStep + 1, 60);
    final k = _demoStep / 60;
    final path = _road.length > 1 ? _road : [_demoStart, widget.destination];
    final at = (path.length - 1) * k;
    final i = at.floor().clamp(0, path.length - 2);
    final f = at - i;
    _setCar(LatLng(path[i].latitude + (path[i + 1].latitude - path[i].latitude) * f, path[i].longitude + (path[i + 1].longitude - path[i].longitude) * f), fetchRoad: _demoStep == 1);
  }

  Future<void> _poll() async {
    try {
      final res = await ref.read(dioProvider).get('/shipments/${widget.shipmentId}/tracking');
      final d = (res.data as Map<String, dynamic>)['driver'] as Map<String, dynamic>?;
      if (d == null || d['lat'] == null) return;
      _driverName = d['name'] as String?;
      _setCar(LatLng((d['lat'] as num).toDouble(), (d['lng'] as num).toDouble()));
    } catch (_) {}
  }

  void _setCar(LatLng p, {bool fetchRoad = true}) {
    if (!mounted) return;
    setState(() => _car = p);
    if (fetchRoad && DateTime.now().difference(_lastRoute).inSeconds >= 20) _loadRoad(p);
    _fit();
  }

  Future<void> _loadRoad(LatLng from) async {
    _lastRoute = DateTime.now();
    final to = widget.destination;
    try {
      final res = await Dio().get<Map<String, dynamic>>(
        'https://router.project-osrm.org/route/v1/driving/${from.longitude},${from.latitude};${to.longitude},${to.latitude}',
        queryParameters: {'overview': 'full', 'geometries': 'geojson'},
        options: Options(receiveTimeout: const Duration(seconds: 8), sendTimeout: const Duration(seconds: 8)),
      );
      final route = (res.data!['routes'] as List).first as Map<String, dynamic>;
      final coords = ((route['geometry'] as Map)['coordinates'] as List).map((c) => LatLng((c[1] as num).toDouble(), (c[0] as num).toDouble())).toList();
      if (!mounted) return;
      setState(() {
        _road = coords;
        _roadKm = (route['distance'] as num) / 1000;
        _roadMin = (route['duration'] as num) / 60;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _road = [from, to];
        _roadKm = null;
        _roadMin = null;
      });
    }
  }

  void _fit() {
    if (!_ready || _car == null) return;
    _map.fitCamera(CameraFit.coordinates(coordinates: [_car!, widget.destination], padding: const EdgeInsets.all(56), maxZoom: 16));
  }

  @override
  Widget build(BuildContext context) {
    final t = ref.watch(txProvider);
    final c = context.eco;
    final car = _car;
    final km = car == null ? null : (_roadKm ?? _km(car, widget.destination) * 1.3);
    final min = km == null ? null : (_roadMin ?? km / 25 * 60);
    final arrived = km != null && km < 0.05;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      ClipRRect(
        borderRadius: BorderRadius.circular(kRadius),
        child: SizedBox(
          height: 260,
          child: FlutterMap(
            mapController: _map,
            options: MapOptions(
              initialCenter: widget.destination,
              initialZoom: 14,
              minZoom: 3,
              maxZoom: 18,
              onMapReady: () {
                _ready = true;
                _fit();
              },
            ),
            children: [
              TileLayer(urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', userAgentPackageName: 'com.azteac.ecoplus'),
              if (_road.length > 1)
                PolylineLayer(polylines: [Polyline(points: _road, strokeWidth: 5, color: c.primary)])
              else if (car != null)
                PolylineLayer(polylines: [Polyline(points: [car, widget.destination], strokeWidth: 4, color: c.primary, pattern: StrokePattern.dashed(segments: const [10, 8]))]),
              MarkerLayer(markers: [
                Marker(point: widget.destination, width: 44, height: 44, child: Container(decoration: BoxDecoration(color: c.primary, shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 3)), child: const Icon(Icons.home_rounded, color: Colors.white, size: 22))),
                if (car != null) Marker(point: car, width: 46, height: 46, child: Container(decoration: BoxDecoration(color: const Color(0xFF0B3D2E), shape: BoxShape.circle, border: Border.all(color: EcoColors.bloom, width: 3)), child: const Icon(Icons.local_shipping_rounded, color: EcoColors.bloom, size: 22))),
              ]),
            ],
          ),
        ),
      ),
      const SizedBox(height: 10),
      EcoCard(
        child: Row(children: [
          Icon(Icons.local_shipping_rounded, color: c.primary),
          const SizedBox(width: 12),
          Expanded(
            child: car == null
                ? Text(t('مستنيين موقع السواق. بيظهر أول ما يبدأ المشوار.', 'Waiting for the driver location. It shows once the trip starts.'))
                : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(arrived ? t('السواق وصل', 'The driver has arrived') : '${t('فاضل', 'About')} ${fmt(km!)} ${t('كم', 'km')} · ${min!.ceil()} ${t('دقيقة', 'min')}', style: Theme.of(context).textTheme.titleMedium),
                    Text(t('${_driverName ?? 'السواق'} في الطريق ليك', '${_driverName ?? 'The driver'} is on the way to you'), style: TextStyle(color: c.inkSoft)),
                  ]),
          ),
        ]),
      ),
    ]);
  }
}
