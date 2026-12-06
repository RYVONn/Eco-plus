import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/strings.dart';
import '../../app/theme.dart';
import '../../core/api.dart';
import '../../core/session.dart';
import '../../roles/common/qr_camera.dart';
import '../../roles/common/ship_receipt.dart' show AuthPhoto, PhotoStrip, photoList, photoTypes;
import '../../widgets/brand.dart';
import '../../widgets/common.dart';
import 'scale_photo.dart';

typedef Json = Map<String, dynamic>;

final materialsProvider = FutureProvider.autoDispose<List<Json>>((ref) async => ((await ref.watch(dioProvider).get('/materials')).data as List).cast<Json>());

/// Bags a driver collected and has not weighed yet. Empty for other roles.
final toWeighProvider = FutureProvider.autoDispose<List<Json>>((ref) async {
  try {
    return ((await ref.watch(dioProvider).get('/driver/to-weigh')).data as List).cast<Json>();
  } catch (_) {
    return const [];
  }
});

/// Employee: find a shipment by its QR code, then accept it with material, weight and grade, or reject it with a reason.
class WeighScreen extends ConsumerStatefulWidget {
  const WeighScreen({super.key, this.qr});

  /// A bag to open at once, for a driver weighing at the customer.
  final String? qr;

  @override
  ConsumerState<WeighScreen> createState() => _WeighScreenState();
}

class _Invalid implements Exception {
  _Invalid(this.message);
  final String message;
}

class _WeighScreenState extends ConsumerState<WeighScreen> {
  final _qr = TextEditingController();
  final _weight = TextEditingController();
  final _grade = TextEditingController(text: 'A');
  final _reason = TextEditingController();
  Json? _shipment;
  ScalePhoto? _photo;
  int? _materialId;
  bool _accept = true;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final code = widget.qr;
    if (code != null && code.isNotEmpty) {
      _qr.text = code;
      Future.microtask(_find);
    }
  }

  @override
  void dispose() {
    for (final c in [_qr, _weight, _grade, _reason]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _run(Future<void> Function() job) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await job();
    } on _Invalid catch (e) {
      if (mounted) setState(() => _error = e.message);
    } catch (e) {
      final err = ApiError.from(e);
      if (mounted) setState(() => _error = err.isNetwork ? ref.read(stringsProvider).noConnection : err.text(ar: ref.read(stringsProvider).ar));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _find() => _run(() async {
        final res = await ref.read(dioProvider).get('/shipments/by-qr/${Uri.encodeComponent(_qr.text.trim())}');
        setState(() => _shipment = res.data as Json);
        await _guessMaterial();
      });

  Future<void> _scan() async {
    final code = await Navigator.of(context).push<String>(MaterialPageRoute(
      builder: (ctx) => Scaffold(
        appBar: AppBar(title: Text(ref.read(stringsProvider).ar ? 'امسح كود الشحنة' : 'Scan the shipment code')),
        body: Padding(padding: const EdgeInsets.all(16), child: QrCamera(height: 360, onCode: (c) => Navigator.of(ctx).pop(c))),
      ),
    ));
    if (code == null || !mounted) return;
    _qr.text = code.trim();
    await _find();
  }

  /// The AI's material for this bag is the starting point; the person weighing only corrects it.
  Future<void> _guessMaterial() async {
    if (_materialId != null) return;
    final label = '${(((_shipment?['request'] as Json?)?['scan'] as Json?)?['contentType']) ?? ''}'.toLowerCase();
    final list = await ref.read(materialsProvider.future);
    if (list.isEmpty || !mounted) return;
    final hit = label.isEmpty ? null : list.cast<Json?>().firstWhere((m) => '${m!['name']}'.toLowerCase().contains(label), orElse: () => null);
    setState(() => _materialId = (hit ?? list.first)['id'] as int);
  }

  Future<void> _collect() => _run(() async {
        await ref.read(dioProvider).post('/shipments/${_shipment!['id']}/collect');
        await _refreshShipment();
      });

  Future<void> _refreshShipment() async {
    final res = await ref.read(dioProvider).get('/shipments/${_shipment!['id']}');
    setState(() => _shipment = res.data as Json);
    await _guessMaterial();
  }

  Future<void> _save() => _run(() async {
        final ar = ref.read(stringsProvider).ar;
        final kg = double.tryParse(_weight.text.trim().replaceAll(',', '.').replaceAll('٫', '.'));
        if (_accept) {
          if (kg == null || kg <= 0) throw _Invalid(ar ? 'اكتب الوزن بالكيلو، مثلًا 2.5' : 'Enter the weight in kg, for example 2.5');
          if (_materialId == null) throw _Invalid(ar ? 'اختار نوع الخامة' : 'Choose the material');
        } else if (_reason.text.trim().length < 3) {
          throw _Invalid(ar ? 'اكتب سبب الرفض' : 'Give a reason for rejecting');
        }
        final photo = _photo;
        if (photo == null) throw _Invalid(ar ? 'صوّر شاشة الميزان الأول' : 'Photograph the scale display first');
        final scaleUrl = await uploadScalePhoto(ref.read(dioProvider), photo);
        await ref.read(dioProvider).post('/shipments/${_shipment!['id']}/weigh', data: {
          'scalePhotoUrl': scaleUrl,
          'actualWeightKg': kg ?? 0.001,
          'accepted': _accept,
          if (_accept) 'materialTypeId': _materialId,
          if (_accept && _grade.text.trim().isNotEmpty) 'grade': _grade.text.trim(),
          if (!_accept) 'rejectReason': _reason.text.trim(),
        });
        await _refreshShipment();
        ref.invalidate(toWeighProvider);
        if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(ref.read(stringsProvider).weighedOk)));
      });

  List<String> get _photos {
    final scan = (_shipment?['request'] as Json?)?['scan'] as Json?;
    return photoList(scan?['imageUrl'], scan?['extraImageUrls']);
  }

  List<String?> get _photoTypes {
    final scan = (_shipment?['request'] as Json?)?['scan'] as Json?;
    return photoTypes(scan?['correctedContentType'] ?? scan?['contentType'], scan?['extraContentTypes'], _photos.length - 1);
  }

  String? get _note {
    final text = '${(((_shipment?['request'] as Json?)?['scan'] as Json?)?['notes']) ?? ''}'.trim();
    return text.isEmpty ? null : text;
  }

  void _reset() => setState(() {
        _shipment = null;
        _qr.clear();
        _weight.clear();
        _reason.clear();
        _materialId = null;
        _photo = null;
        _accept = true;
        _error = null;
      });

  @override
  Widget build(BuildContext context) {
    final s = ref.watch(stringsProvider);
    final c = context.eco;
    final t = Theme.of(context).textTheme;
    final status = _shipment?['status'] as String?;
    final isDriver = ref.watch(sessionProvider).value?.role == 'driver';
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 24), children: [
              Row(children: [
                const LogoMark(size: 56),
                const SizedBox(width: 12),
                Expanded(child: Text(s.weighTitle, style: t.titleLarge?.copyWith(fontWeight: FontWeight.w800))),
                IconButton(icon: Icon(Icons.translate_rounded, color: c.ink), onPressed: ref.read(arabicProvider.notifier).toggle),
                IconButton(icon: Icon(Icons.logout_rounded, color: c.ink), onPressed: ref.read(sessionProvider.notifier).logout),
              ]),
              const SizedBox(height: 20),
              Row(children: [
                Expanded(
                  child: TextField(controller: _qr, enabled: _shipment == null, textCapitalization: TextCapitalization.characters, decoration: InputDecoration(labelText: s.qrCode), onSubmitted: (_) => _find()),
                ),
                const SizedBox(width: 6),
                IconButton.filledTonal(tooltip: s.ar ? 'امسح الكود' : 'Scan code', onPressed: _busy || _shipment != null ? null : _scan, icon: const Icon(Icons.qr_code_scanner_rounded)),
                const SizedBox(width: 6),
                FilledButton(style: FilledButton.styleFrom(minimumSize: const Size(96, 56)), onPressed: _busy || _shipment != null ? null : _find, child: Text(s.findShipment)),
              ]),
              if (_shipment == null) _Pending(onPick: (qr) {
                _qr.text = qr;
                _find();
              }),
              if (_error != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_error!, style: TextStyle(color: Colors.red.shade700))),
              if (_shipment != null) ...[
                const SizedBox(height: 20),
                EcoCard(
                  child: Row(children: [
                    Expanded(child: Text('#${_shipment!['id']}  ${_shipment!['qrCode']}', style: t.titleMedium)),
                    StatusChip(status ?? ''),
                  ]),
                ),
                if (_photos.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  PhotoStrip(_photos, types: _photoTypes),
                ],
                if (_note != null) ...[
                  const SizedBox(height: 12),
                  EcoCard(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(s.ar ? 'ملاحظة العميل' : 'Customer note', style: t.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
                      const SizedBox(height: 4),
                      Text(_note!),
                    ]),
                  ),
                ],
                const SizedBox(height: 16),
                if (status == 'weighed' || status == 'rejected')
                  _Done(text: s.alreadyWeighed, again: s.weighAnother, onAgain: _reset)
                else if (status != 'collected')
                  Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(s.notCollectedYet, style: TextStyle(color: c.inkSoft)),
                    const SizedBox(height: 12),
                    if (status == 'created' && !isDriver)
                      FilledButton(onPressed: _busy ? null : _collect, child: Text(s.markCollected))
                    else if (status == 'created')
                      Text(s.ar ? 'استلم الشحنة من العميل بكود التسليم من شاشة الرحلة، وبعدها تقدر تزنها هنا.' : 'Collect it from the customer with the handover code on the route screen, then weigh it here.', style: TextStyle(color: c.inkSoft)),
                  ])
                else
                  _Form(
                    s: s,
                    accept: _accept,
                    busy: _busy,
                    materialId: _materialId,
                    weight: _weight,
                    grade: _grade,
                    photo: _photo,
                    onPhoto: () async {
                      final p = await takeScalePhoto();
                      if (p != null && mounted) setState(() => _photo = p);
                    },
                    reason: _reason,
                    onAccept: (v) => setState(() => _accept = v),
                    onMaterial: (v) => setState(() => _materialId = v),
                    onSave: _save,
                  ),
              ],
            ]),
          ),
        ),
      ),
    );
  }
}

class _Pending extends ConsumerWidget {
  const _Pending({required this.onPick});
  final ValueChanged<String> onPick;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(stringsProvider);
    final list = ref.watch(toWeighProvider).value ?? const <Json>[];
    if (list.isEmpty) return const SizedBox.shrink();
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      const SizedBox(height: 20),
      Text(s.ar ? 'مستنية الوزن' : 'Waiting to be weighed', style: Theme.of(context).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
      const SizedBox(height: 8),
      for (final x in list)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: EcoCard(
            onTap: () => onPick('${x['qrCode']}'),
            child: Row(children: [
              if (x['photoUrl'] != null)
                AuthPhoto('${x['photoUrl']}', height: 48, width: 48, radius: 10),
              if (x['photoUrl'] != null) const SizedBox(width: 12),
              Expanded(child: Text('#${x['shipmentId']}  ${x['qrCode']}')),
              const Icon(Icons.chevron_right_rounded),
            ]),
          ),
        ),
    ]);
  }
}

class _Form extends ConsumerWidget {
  const _Form({required this.s, required this.accept, required this.busy, required this.materialId, required this.weight, required this.grade, required this.photo, required this.onPhoto, required this.reason, required this.onAccept, required this.onMaterial, required this.onSave});
  final S s;
  final bool accept;
  final bool busy;
  final int? materialId;
  final TextEditingController weight;
  final TextEditingController grade;
  final ScalePhoto? photo;
  final VoidCallback onPhoto;
  final TextEditingController reason;
  final ValueChanged<bool> onAccept;
  final ValueChanged<int?> onMaterial;
  final VoidCallback onSave;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final materials = ref.watch(materialsProvider);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SegmentedButton<bool>(
        segments: [ButtonSegment(value: true, label: Text(s.acceptShipment), icon: const Icon(Icons.check_rounded)), ButtonSegment(value: false, label: Text(s.rejectShipment), icon: const Icon(Icons.close_rounded))],
        selected: {accept},
        onSelectionChanged: (v) => onAccept(v.first),
      ),
      const SizedBox(height: 16),
      TextField(controller: weight, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: s.weightKg)),
      const SizedBox(height: 12),
      OutlinedButton.icon(
        onPressed: busy ? null : onPhoto,
        icon: Icon(photo == null ? Icons.photo_camera_rounded : Icons.check_circle_rounded),
        label: Text(photo == null ? (s.ar ? 'صوّر شاشة الميزان (إجباري)' : 'Photograph the scale display (required)') : (s.ar ? 'صورة الميزان اتحفظت، اضغط للتغيير' : 'Scale photo ready, tap to retake')),
      ),
      const SizedBox(height: 12),
      if (accept) ...[
        materials.when(
          data: (list) => DropdownButtonFormField<int>(
            initialValue: materialId,
            decoration: InputDecoration(labelText: s.materialLabel),
            items: [for (final m in list) DropdownMenuItem(value: m['id'] as int, child: Text('${m['name']}'))],
            onChanged: onMaterial,
          ),
          loading: () => const LinearProgressIndicator(),
          error: (e, _) => ErrorState(error: e, onRetry: () => ref.invalidate(materialsProvider)),
        ),
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(
          initialValue: grades.any((g) => g.$1 == grade.text) ? grade.text : 'A',
          decoration: InputDecoration(labelText: s.grade),
          items: [for (final g in grades) DropdownMenuItem(value: g.$1, child: Text(s.ar ? g.$2 : g.$3))],
          onChanged: (v) => grade.text = v ?? 'A',
        ),
        Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Text(s.ar ? 'ممتازة: نضيفة وجافة ومفروزة. جيدة: شوائب قليلة. مقبولة: محتاجة فرز. ضعيفة: متّسخة أو مبلولة.' : 'Excellent: clean, dry, sorted. Good: few impurities. Fair: needs sorting. Poor: dirty or wet.', style: Theme.of(context).textTheme.bodySmall),
        ),
      ] else
        TextField(controller: reason, decoration: InputDecoration(labelText: s.rejectReason)),
      const SizedBox(height: 20),
      FilledButton(onPressed: busy ? null : onSave, child: Text(s.saveWeighing)),
    ]);
  }
}

class _Done extends StatelessWidget {
  const _Done({required this.text, required this.again, required this.onAgain});
  final String text;
  final String again;
  final VoidCallback onAgain;

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(text, textAlign: TextAlign.center),
        const SizedBox(height: 12),
        OutlinedButton(onPressed: onAgain, child: Text(again)),
      ]);
}
