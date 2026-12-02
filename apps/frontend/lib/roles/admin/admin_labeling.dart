import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api.dart';
import '../common/kit.dart';

const _classes = [
  ('plastic', 'بلاستيك', 'Plastic'),
  ('paper', 'ورق', 'Paper'),
  ('cardboard', 'كرتون', 'Cardboard'),
  ('glass', 'زجاج', 'Glass'),
  ('metal', 'معادن', 'Metal'),
  ('mixed', 'مخلوط', 'Mixed'),
  ('other', 'حاجة تانية', 'Other'),
];
const _fills = [0.0, 0.25, 0.5, 0.75, 1.0];
const _dirt = [0.0, 0.1, 0.25, 0.5, 1.0];

String _pct(double v) => '${(v * 100).round()}%';

/// Blind labelling: the photo comes without the AI guess or the user's choice.
Future<void> showLabeling(BuildContext context) => showDialog<void>(context: context, builder: (_) => const Dialog.fullscreen(child: LabelingScreen()));

class LabelingScreen extends ConsumerStatefulWidget {
  const LabelingScreen({super.key});
  @override
  ConsumerState<LabelingScreen> createState() => _LabelingScreenState();
}

class _LabelingScreenState extends ConsumerState<LabelingScreen> {
  List<Map<String, dynamic>> _queue = [];
  int _i = 0;
  int _done = 0;
  bool _loading = true;
  bool _busy = false;
  String? _error;
  Uint8List? _photo;
  String? _cls;
  double? _fill;
  double? _dirtiness;

  Map<String, dynamic>? get _cur => _i < _queue.length ? _queue[_i] : null;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref.read(dioProvider).get('/admin/ai/labeling-queue', queryParameters: {'limit': 20});
      _queue = (res.data as List).cast<Map<String, dynamic>>();
      _i = 0;
      await _showPhoto();
    } catch (_) {
      _error = 'load';
    }
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _showPhoto() async {
    _photo = null;
    _cls = null;
    _fill = null;
    _dirtiness = null;
    final cur = _cur;
    if (cur == null) return;
    try {
      final res = await ref.read(dioProvider).get<List<int>>('${cur['photoUrl']}', options: Options(responseType: ResponseType.bytes));
      _photo = Uint8List.fromList(res.data!);
    } catch (_) {
      _photo = null;
    }
  }

  Future<void> _next() async {
    _i++;
    setState(() => _loading = true);
    await _showPhoto();
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _save() async {
    final cur = _cur;
    if (cur == null || _cls == null || _fill == null || _dirtiness == null) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(dioProvider).put('/admin/ai/scans/${cur['id']}/label', data: {'contentType': _cls, 'fillLevel': _fill, 'contamination': _dirtiness});
      _done++;
      await _next();
    } catch (_) {
      _error = 'save';
    }
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final t = ref.watch(txProvider);
    final cur = _cur;
    final ready = _cls != null && _fill != null && _dirtiness != null && !_busy;
    return Scaffold(
      appBar: AppBar(
        title: Text(t('تسمية الصور', 'Label photos')),
        leading: IconButton(icon: const Icon(Icons.close_rounded), onPressed: () => Navigator.of(context).pop()),
        actions: [Padding(padding: const EdgeInsetsDirectional.only(end: 16), child: Center(child: Text(t('اتسمّى $_done', 'Labelled $_done'))))],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error == 'load'
              ? Center(child: Column(mainAxisSize: MainAxisSize.min, children: [Text(t('مش قادر أحمّل الصور', 'Could not load the photos')), const SizedBox(height: 12), FilledButton(onPressed: _load, child: Text(t('جرّب تاني', 'Try again')))]))
              : cur == null
                  ? Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(t('مفيش صور تانية محتاجة تسمية (من اللي وافقوا على التدريب)', 'No more photos to label (from users who agreed to training)'), textAlign: TextAlign.center)))
                  : Center(
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 560),
                        child: ListView(padding: const EdgeInsets.all(16), children: [
                          AspectRatio(
                            aspectRatio: 4 / 3,
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(16),
                              child: _photo == null ? ColoredBox(color: Colors.black12, child: Center(child: Text(t('الصورة مش بتفتح', 'Photo did not load')))) : Image.memory(_photo!, fit: BoxFit.contain),
                            ),
                          ),
                          const SizedBox(height: 16),
                          Text(t('الخامة', 'Material'), style: const TextStyle(fontWeight: FontWeight.w700)),
                          Wrap(spacing: 8, runSpacing: 8, children: [
                            for (final k in _classes) ChoiceChip(label: Text(t(k.$2, k.$3)), selected: _cls == k.$1, onSelected: (_) => setState(() => _cls = k.$1)),
                          ]),
                          const SizedBox(height: 16),
                          Text(t('الكيس مليان قد إيه', 'How full is the bag'), style: const TextStyle(fontWeight: FontWeight.w700)),
                          Wrap(spacing: 8, children: [
                            for (final v in _fills) ChoiceChip(label: Text(_pct(v)), selected: _fill == v, onSelected: (_) => setState(() => _fill = v)),
                          ]),
                          const SizedBox(height: 16),
                          Text(t('نسبة الشوائب (أكل، خامة غلط، وسخ)', 'Contamination (food, wrong material, dirt)'), style: const TextStyle(fontWeight: FontWeight.w700)),
                          Wrap(spacing: 8, children: [
                            for (final v in _dirt) ChoiceChip(label: Text(_pct(v)), selected: _dirtiness == v, onSelected: (_) => setState(() => _dirtiness = v)),
                          ]),
                          if (_error == 'save') Padding(padding: const EdgeInsets.only(top: 12), child: Text(t('ماتحفظش، جرّب تاني', 'Not saved, try again'), style: const TextStyle(color: Colors.red))),
                          const SizedBox(height: 20),
                          Row(children: [
                            Expanded(child: OutlinedButton(onPressed: _busy ? null : _next, child: Text(t('تخطّي', 'Skip')))),
                            const SizedBox(width: 12),
                            Expanded(flex: 2, child: FilledButton(onPressed: ready ? _save : null, child: Text(t('احفظ والتالي', 'Save and next')))),
                          ]),
                        ]),
                      ),
                    ),
    );
  }
}
