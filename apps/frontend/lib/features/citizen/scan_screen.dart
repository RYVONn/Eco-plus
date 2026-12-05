import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:latlong2/latlong.dart' show LatLng;
import 'package:qr_flutter/qr_flutter.dart';

import '../../app/strings.dart';
import '../../app/theme.dart';
import '../../core/api.dart';
import '../../widgets/motion.dart';
import 'citizen_data.dart';
import 'prep_guide.dart';
import 'scan_ai.dart';

const _materials = ['plastic', 'paper', 'cardboard', 'glass', 'aluminium', 'metal', 'mixed'];

class ScanScreen extends ConsumerStatefulWidget {
  const ScanScreen({super.key, this.reward});

  /// 'points' or 'cash'. Only businesses can pick cash; the server ignores it for citizens.
  final String? reward;
  @override
  ConsumerState<ScanScreen> createState() => _ScanScreenState();
}

class _ScanScreenState extends ConsumerState<ScanScreen> {
  final _picker = ImagePicker();
  XFile? _photo;
  Uint8List? _bytes;
  final List<({XFile file, Uint8List bytes, String type})> _more = [];
  AiRead? _ai;
  bool _reading = false;
  String _material = 'plastic';
  double _fill = 0.7;
  final _notes = TextEditingController();
  ({double lat, double lng})? _where;
  final _map = MapController();
  bool _locating = false;
  bool _busy = false;
  String? _error;
  Json? _result;

  Future<void> _pick(ImageSource source) async {
    final file = await _picker.pickImage(source: source, maxWidth: 1600, imageQuality: 82);
    if (file == null) return;
    final bytes = await file.readAsBytes();
    setState(() {
      _photo = file;
      _bytes = bytes;
    });
    _read(bytes);
  }

  Future<void> _pickMore(ImageSource source) async {
    final file = await _picker.pickImage(source: source, maxWidth: 1600, imageQuality: 82);
    if (file == null) return;
    final bytes = await file.readAsBytes();
    if (mounted) setState(() => _more.add((file: file, bytes: bytes, type: _material)));
  }

  /// Returns the stored URL, or null when photo storage is down (the pickup still goes ahead). A bad file (4xx) still shows its error.
  Future<String?> _upload(Dio dio, XFile file, Uint8List bytes) async {
    try {
      final up = await dio.post('/uploads/image', data: FormData.fromMap({'file': MultipartFile.fromBytes(bytes, filename: file.name.isEmpty ? 'bag.jpg' : file.name)}));
      return (up.data as Json)['url'] as String;
    } on DioException catch (e) {
      if ((e.response?.statusCode ?? 500) < 500 && e.response != null) rethrow;
      return null;
    }
  }

  Future<void> _read(Uint8List bytes) async {
    setState(() {
      _ai = null;
      _reading = true;
    });
    final read = await readBag(ref, bytes);
    if (!mounted || !identical(_bytes, bytes)) return;
    setState(() {
      _reading = false;
      _ai = read;
      if (read != null && read.sure && _materials.contains(read.guess.label)) _material = read.guess.label;
      final seen = read?.guess.fill;
      if (seen != null) _fill = seen.clamp(0.0, 1.0).toDouble();
    });
  }

  void _photoSheet(S s, {bool extra = false}) {
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(leading: const Icon(Icons.photo_camera_rounded), title: Text(s.camera), onTap: () { Navigator.pop(ctx); extra ? _pickMore(ImageSource.camera) : _pick(ImageSource.camera); }),
          ListTile(leading: const Icon(Icons.photo_library_rounded), title: Text(s.gallery), onTap: () { Navigator.pop(ctx); extra ? _pickMore(ImageSource.gallery) : _pick(ImageSource.gallery); }),
        ]),
      ),
    );
  }

  Future<void> _locate() async {
    final s = ref.read(stringsProvider);
    setState(() {
      _locating = true;
      _error = null;
    });
    try {
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) throw Exception('denied');
      final p = await Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 12)));
      setState(() => _where = (lat: p.latitude, lng: p.longitude));
      WidgetsBinding.instance.addPostFrameCallback((_) {
        try {
          _map.move(LatLng(p.latitude, p.longitude), 16);
        } catch (_) {}
      });
    } catch (_) {
      if (mounted) setState(() => _error = s.locationDenied);
    } finally {
      if (mounted) setState(() => _locating = false);
    }
  }

  Future<void> _submit() async {
    final s = ref.read(stringsProvider);
    if (_where == null) {
      setState(() => _error = s.needLocation);
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    final dio = ref.read(dioProvider);
    try {
      String? imageUrl;
      final extras = <String>[];
      final extraTypes = <String>[];
      if (_bytes != null) {
        imageUrl = await _upload(dio, _photo!, _bytes!);
        if (imageUrl != null) {
          for (final m in _more) {
            final url = await _upload(dio, m.file, m.bytes);
            if (url != null) {
              extras.add(url);
              extraTypes.add(m.type);
            }
          }
        }
      }
      final ai = _ai;
      final scan = await dio.post('/scans', data: {
        'imageUrl': ?imageUrl,
        if (extras.isNotEmpty) ...{'extraImageUrls': extras, 'extraContentTypes': extraTypes},
        'contentType': ai?.guess.label ?? _material,
        if (ai != null) ...{
          'source': 'ai',
          'modelVersion': ai.modelVersion,
          'confidence': double.parse(ai.guess.confidence.toStringAsFixed(3)),
          if (ai.guess.label != _material) 'correctedContentType': _material,
        },
        if (ai?.guess.fill != null) 'aiFillLevel': double.parse(ai!.guess.fill!.toStringAsFixed(3)),
        if (ai?.guess.contamination != null) 'contamination': double.parse(ai!.guess.contamination!.toStringAsFixed(3)),
        'fillLevel': double.parse(_fill.toStringAsFixed(2)),
        if (_notes.text.trim().isNotEmpty) 'notes': _notes.text.trim(),
        'lat': _where!.lat,
        'lng': _where!.lng,
      });
      final req = await dio.post('/pickup-requests', data: {'scanId': (scan.data as Json)['id'], 'reward': ?widget.reward});
      ref.invalidate(shipmentsProvider);
      ref.invalidate(unreadProvider);
      setState(() => _result = req.data as Json);
    } catch (e) {
      final err = ApiError.from(e);
      if (mounted) setState(() => _error = err.isNetwork ? s.noConnection : err.text(ar: s.ar));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  void dispose() {
    _notes.dispose();
    _map.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = ref.watch(stringsProvider);
    if (_result != null) return _ResultView(result: _result!);
    final c = context.eco;
    final t = Theme.of(context).textTheme;

    return Scaffold(
      appBar: AppBar(title: Text(s.scanTitle, style: const TextStyle(fontWeight: FontWeight.w800))),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 520),
            child: ListView(padding: const EdgeInsets.fromLTRB(20, 4, 20, 32), children: [
              _label(t, c, s.photo),
              GestureDetector(
                onTap: () => _photoSheet(s),
                child: Container(
                  height: 200,
                  clipBehavior: Clip.antiAlias,
                  decoration: BoxDecoration(
                    color: c.surface,
                    borderRadius: BorderRadius.circular(kRadius),
                    border: Border.all(color: c.line, width: 1.5),
                  ),
                  child: _bytes == null
                      ? Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                          Container(width: 64, height: 64, decoration: BoxDecoration(color: c.accent, shape: BoxShape.circle), child: Icon(Icons.photo_camera_rounded, color: c.onAccent, size: 30)),
                          const SizedBox(height: 12),
                          Text(s.photoHint, style: t.bodyMedium?.copyWith(color: c.inkSoft)),
                        ])
                      : Stack(fit: StackFit.expand, children: [
                          Image.memory(_bytes!, fit: BoxFit.cover),
                          Positioned(
                            bottom: 10,
                            right: 10,
                            left: 10,
                            child: Align(
                              alignment: AlignmentDirectional.centerEnd,
                              child: Chip(avatar: const Icon(Icons.edit_rounded, size: 16), label: Text(s.changePhoto), backgroundColor: c.surface),
                            ),
                          ),
                        ]),
                ),
              ),
              if (_bytes != null) ...[
                const SizedBox(height: 10),
                SizedBox(
                  height: 72,
                  child: ListView(scrollDirection: Axis.horizontal, children: [
                    for (var i = 0; i < _more.length; i++)
                      Padding(
                        padding: const EdgeInsetsDirectional.only(end: 8),
                        child: Stack(children: [
                          ClipRRect(borderRadius: BorderRadius.circular(12), child: Image.memory(_more[i].bytes, width: 72, height: 72, fit: BoxFit.cover)),
                          PositionedDirectional(
                            start: 0,
                            end: 0,
                            bottom: 0,
                            child: PopupMenuButton<String>(
                              tooltip: s.material,
                              onSelected: (m) => setState(() => _more[i] = (file: _more[i].file, bytes: _more[i].bytes, type: m)),
                              itemBuilder: (_) => [for (final m in _materials) PopupMenuItem(value: m, child: Text(s.mat(m)))],
                              child: Container(
                                alignment: Alignment.center,
                                padding: const EdgeInsets.symmetric(vertical: 3),
                                decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.6), borderRadius: const BorderRadius.vertical(bottom: Radius.circular(12))),
                                child: Row(mainAxisSize: MainAxisSize.min, children: [
                                  Flexible(child: Text(s.mat(_more[i].type), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700))),
                                  const Icon(Icons.arrow_drop_down, size: 14, color: Colors.white),
                                ]),
                              ),
                            ),
                          ),
                          PositionedDirectional(
                            top: 2,
                            end: 2,
                            child: GestureDetector(
                              onTap: () => setState(() => _more.removeAt(i)),
                              child: CircleAvatar(radius: 11, backgroundColor: c.surface, child: Icon(Icons.close_rounded, size: 14, color: c.ink)),
                            ),
                          ),
                        ]),
                      ),
                    if (_more.length < 4)
                      GestureDetector(
                        onTap: () => _photoSheet(s, extra: true),
                        child: Container(
                          width: 72,
                          height: 72,
                          decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(12), border: Border.all(color: c.line, width: 1.5)),
                          child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                            Icon(Icons.add_a_photo_rounded, color: c.primary),
                            Text(s.addPhoto, style: t.labelSmall, textAlign: TextAlign.center),
                          ]),
                        ),
                      ),
                  ]),
                ),
              ],
              if (_reading || _ai != null) ...[
                const SizedBox(height: 10),
                Row(children: [
                  Icon(_reading ? Icons.hourglass_top_rounded : Icons.auto_awesome_rounded, size: 18, color: c.primary),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      _reading
                          ? s.aiReading
                          : _ai!.sure && _materials.contains(_ai!.guess.label)
                              ? s.aiSure(s.mat(_ai!.guess.label), (_ai!.guess.confidence * 100).round())
                              : s.aiUnsure,
                      style: t.bodyMedium?.copyWith(color: c.ink, fontWeight: FontWeight.w700),
                    ),
                  ),
                ]),
              ],
              const SizedBox(height: 10),
              for (final tip in s.photoTips.split('\n'))
                Padding(
                  padding: const EdgeInsets.only(bottom: 2),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Icon(Icons.check_rounded, size: 16, color: c.primary),
                    const SizedBox(width: 6),
                    Expanded(child: Text(tip, style: t.bodySmall?.copyWith(color: c.inkSoft))),
                  ]),
                ),
              const SizedBox(height: 22),
              _label(t, c, s.material),
              Wrap(spacing: 8, runSpacing: 8, children: [
                for (final m in _materials)
                  ChoiceChip(
                    label: Text(s.mat(m)),
                    selected: _material == m,
                    showCheckmark: false,
                    selectedColor: c.accent,
                    labelStyle: TextStyle(color: _material == m ? c.onAccent : c.ink, fontWeight: FontWeight.w700),
                    backgroundColor: c.surface,
                    side: BorderSide(color: _material == m ? c.accent : c.line),
                    onSelected: (_) => setState(() => _material = m),
                  ),
              ]),
              PrepGuide(material: _material, ar: s.ar),
              const SizedBox(height: 24),
              Row(children: [
                Expanded(child: _label(t, c, s.fillLevel, bottom: 0)),
                Text('${(_fill * 100).round()}%', style: t.titleLarge?.copyWith(fontWeight: FontWeight.w800, color: c.primary)),
              ]),
              Slider(value: _fill, min: 0, max: 1, divisions: 20, onChanged: (v) => setState(() => _fill = v)),
              if (_ai?.guess.fill != null) Text(s.ar ? 'ده تقدير الذكاء الاصطناعي من الصورة. تقدر تعدّله.' : 'Estimated by the AI from the photo. You can adjust it.', style: t.bodySmall?.copyWith(color: c.inkSoft)),
              const SizedBox(height: 12),
              TextField(
                controller: _notes,
                maxLength: 300,
                maxLines: 2,
                decoration: InputDecoration(
                  labelText: s.ar ? 'ملاحظات (اختياري)' : 'Notes (optional)',
                  hintText: s.ar ? 'مثلاً: الوزن حوالي 8 كجم، زجاجتين مش فاضيين' : 'For example: about 8 kg, two bottles are not empty',
                ),
              ),
              const SizedBox(height: 16),
              _label(t, c, s.location),
              EcoCard(
                padding: const EdgeInsets.all(14),
                child: Row(children: [
                  Icon(_where == null ? Icons.location_searching_rounded : Icons.check_circle_rounded, color: _where == null ? c.inkSoft : c.primary),
                  const SizedBox(width: 12),
                  Expanded(
                    child: _where == null
                        ? Text(s.needLocation, style: t.bodyMedium?.copyWith(color: c.inkSoft))
                        : Directionality(textDirection: TextDirection.ltr, child: Text('${s.locationSet}\n${_where!.lat.toStringAsFixed(5)}, ${_where!.lng.toStringAsFixed(5)}', style: t.bodyMedium)),
                  ),
                  _locating
                      ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5))
                      : TextButton(onPressed: _locate, child: Text(s.useMyLocation)),
                ]),
              ),
              if (_where != null) ...[
                const SizedBox(height: 10),
                ClipRRect(
                  borderRadius: BorderRadius.circular(kRadius),
                  child: SizedBox(
                    height: 220,
                    child: FlutterMap(
                      mapController: _map,
                      options: MapOptions(
                        initialCenter: LatLng(_where!.lat, _where!.lng),
                        initialZoom: 16,
                        minZoom: 3,
                        maxZoom: 18,
                        onTap: (_, point) => setState(() => _where = (lat: point.latitude, lng: point.longitude)),
                      ),
                      children: [
                        TileLayer(urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', userAgentPackageName: 'com.azteac.ecoplus'),
                        MarkerLayer(markers: [
                          Marker(point: LatLng(_where!.lat, _where!.lng), width: 44, height: 44, alignment: Alignment.topCenter, child: Icon(Icons.location_on_rounded, color: c.danger, size: 44)),
                        ]),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 6),
                Text(s.ar ? 'دوس على الخريطة لو الدبوس مش في مكانك بالظبط.' : 'Tap the map if the pin is not exactly where you are.', style: t.bodySmall?.copyWith(color: c.inkSoft)),
              ],
              if (kDebugMode)
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: TextButton.icon(
                    onPressed: () => setState(() => _where = (lat: 30.0444, lng: 31.2357)),
                    icon: const Icon(Icons.bug_report_outlined, size: 18),
                    label: Text(s.testLocation),
                  ),
                ),
              if (_error != null) ...[
                const SizedBox(height: 8),
                Row(children: [
                  Icon(Icons.error_outline_rounded, size: 18, color: c.danger),
                  const SizedBox(width: 8),
                  Expanded(child: Text(_error!, style: t.bodyMedium?.copyWith(color: c.danger))),
                ]),
              ],
              const SizedBox(height: 20),
              FilledButton(
                onPressed: _busy ? null : _submit,
                child: _busy ? Row(mainAxisSize: MainAxisSize.min, children: [const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2.5)), const SizedBox(width: 12), Text(s.sending)]) : Text(s.requestPickup),
              ),
            ]),
          ),
        ),
      ),
    );
  }

  Widget _label(TextTheme t, EcoColors c, String text, {double bottom = 10}) =>
      Padding(padding: EdgeInsets.only(bottom: bottom), child: Text(text, style: t.titleSmall?.copyWith(fontWeight: FontWeight.w800, color: c.inkSoft)));
}

/// ready and merge produce a shipment with a QR code; wait stores nothing and explains why.
class _ResultView extends ConsumerWidget {
  const _ResultView({required this.result});
  final Json result;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(stringsProvider);
    final c = context.eco;
    final t = Theme.of(context).textTheme;
    final decision = result['decision'] as String;
    final shipment = result['shipment'] as Json?;
    final waiting = decision == 'wait' || shipment == null;
    final (title, body) = switch (decision) {
      'merge' => (s.resultMerge, s.resultMergeSub),
      'wait' => (s.resultWait, s.resultWaitSub),
      _ => (s.resultReady, s.resultReadySub),
    };

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 440),
            child: Padding(
              padding: const EdgeInsets.all(28),
              child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                SizedBox(
                  width: 132,
                  height: 132,
                  child: Stack(alignment: Alignment.center, children: [
                    if (!waiting)
                      Container(width: 88, height: 88, decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: EcoColors.bloom, width: 3)))
                          .animate()
                          .scale(begin: const Offset(0.8, 0.8), end: const Offset(1.5, 1.5), duration: 900.ms, curve: Curves.easeOut)
                          .fadeOut(duration: 900.ms),
                    Container(
                      width: 88,
                      height: 88,
                      decoration: BoxDecoration(color: waiting ? c.amber.withValues(alpha: 0.18) : EcoColors.bloom, shape: BoxShape.circle),
                      child: Icon(waiting ? Icons.hourglass_bottom_rounded : Icons.check_rounded, size: 44, color: waiting ? c.amber : const Color(0xFF0D1B14)),
                    ).animate().scale(begin: const Offset(0.3, 0.3), duration: 650.ms, curve: Curves.elasticOut).fadeIn(duration: 200.ms),
                  ]),
                ),
                const SizedBox(height: 20),
                Text(title, style: t.headlineSmall?.copyWith(fontWeight: FontWeight.w800), textAlign: TextAlign.center),
                const SizedBox(height: 8),
                Text(body, style: t.bodyLarge?.copyWith(color: c.inkSoft), textAlign: TextAlign.center).fadeUp(index: 4),
                if (!waiting) ...[
                  const SizedBox(height: 24),
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20)),
                    child: QrImageView(data: shipment['qrCode'] as String, size: 170, backgroundColor: Colors.white),
                  ).fadeUp(index: 5),
                  const SizedBox(height: 10),
                  Text(s.shipmentCode, style: t.labelMedium?.copyWith(color: c.inkSoft)),
                  Text('${shipment['qrCode']}', style: t.titleLarge?.copyWith(fontWeight: FontWeight.w800, letterSpacing: 1.5)),
                ],
                const SizedBox(height: 28),
                FilledButton(onPressed: () => Navigator.of(context).canPop() ? Navigator.of(context).pop() : context.go('/home'), child: Text(waiting ? s.done : s.viewShipments)),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}
