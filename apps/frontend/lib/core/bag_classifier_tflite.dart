import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:tflite_flutter/tflite_flutter.dart';

import 'bag_guess.dart';

const _asset = 'assets/models/ecoplus.tflite';
const _size = 224;
/// A slightly larger decode, cropped in the middle, gives a closer look at the bag.
const _zoomSize = 280;

Future<Interpreter?>? _loading;

Future<Interpreter?> _interpreter() => _loading ??= _load();

Future<Interpreter?> _load() async {
  try {
    return await Interpreter.fromAsset(_asset);
  } catch (_) {
    return null;
  }
}

/// Null when there is no model in the app or anything goes wrong, so the person just picks the material.
/// One photo is read four ways (whole, mirrored, closer, closer mirrored) and the answers are averaged, so a small
/// change in framing does not flip the result between two shots of the same bag.
Future<BagGuess?> classifyBag(Uint8List photo) async {
  final interpreter = await _interpreter();
  if (interpreter == null) return null;
  try {
    final views = await _views(photo);
    if (views.isEmpty) return null;
    final outputs = interpreter.getOutputTensors();
    final probabilitiesAt = outputs.indexWhere((t) => t.shape.last == bagClasses.length);
    if (probabilitiesAt < 0) return null;
    final levelsAt = outputs.indexWhere((t) => t.shape.last == 2);
    final sum = List<double>.filled(bagClasses.length, 0);
    final levels = List<double>.filled(2, 0);
    for (final view in views) {
      final results = <int, Object>{
        for (var i = 0; i < outputs.length; i++) i: [List<double>.filled(outputs[i].shape.last, 0)],
      };
      interpreter.runForMultipleInputs([view.reshape([1, _size, _size, 3])], results);
      final probabilities = ((results[probabilitiesAt]! as List).first as List).cast<double>();
      for (var i = 0; i < sum.length; i++) {
        sum[i] += probabilities[i] / views.length;
      }
      if (levelsAt >= 0) {
        final read = ((results[levelsAt]! as List).first as List).cast<double>();
        for (var i = 0; i < levels.length; i++) {
          levels[i] += read[i] / views.length;
        }
      }
    }
    return bestGuess(sum, fill: levelsAt >= 0 ? levels[0].clamp(0.0, 1.0).toDouble() : null, contamination: levelsAt >= 0 ? levels[1].clamp(0.0, 1.0).toDouble() : null);
  } catch (_) {
    return null;
  }
}

Future<List<Float32List>> _views(Uint8List photo) async {
  final whole = await _toInput(photo, _size);
  final zoomed = await _toInput(photo, _zoomSize);
  final views = <Float32List>[];
  if (whole != null) views..add(whole)..add(_mirror(whole));
  if (zoomed != null) {
    final middle = _middle(zoomed);
    views..add(middle)..add(_mirror(middle));
  }
  return views;
}

Float32List _mirror(Float32List src) {
  final out = Float32List(src.length);
  for (var y = 0; y < _size; y++) {
    for (var x = 0; x < _size; x++) {
      final from = (y * _size + (_size - 1 - x)) * 3;
      final to = (y * _size + x) * 3;
      out[to] = src[from];
      out[to + 1] = src[from + 1];
      out[to + 2] = src[from + 2];
    }
  }
  return out;
}

Float32List _middle(Float32List src) {
  final edge = (_zoomSize - _size) ~/ 2;
  final out = Float32List(_size * _size * 3);
  for (var y = 0; y < _size; y++) {
    final from = ((y + edge) * _zoomSize + edge) * 3;
    out.setRange(y * _size * 3, (y + 1) * _size * 3, src, from);
  }
  return out;
}

/// side x side RGB as floats in 0..1; the model does the ImageNet normalisation itself.
Future<Float32List?> _toInput(Uint8List photo, int side) async {
  final codec = await ui.instantiateImageCodec(photo, targetWidth: side, targetHeight: side);
  final frame = await codec.getNextFrame();
  final data = await frame.image.toByteData(format: ui.ImageByteFormat.rawRgba);
  frame.image.dispose();
  codec.dispose();
  if (data == null || data.lengthInBytes != side * side * 4) return null;
  final rgba = data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes);
  final out = Float32List(side * side * 3);
  var j = 0;
  for (var i = 0; i < rgba.length; i += 4) {
    out[j++] = rgba[i] / 255;
    out[j++] = rgba[i + 1] / 255;
    out[j++] = rgba[i + 2] / 255;
  }
  return out;
}
