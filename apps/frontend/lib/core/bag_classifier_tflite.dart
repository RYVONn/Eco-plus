import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:tflite_flutter/tflite_flutter.dart';

import 'bag_guess.dart';

const _asset = 'assets/models/ecoplus.tflite';
const _size = 224;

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
Future<BagGuess?> classifyBag(Uint8List photo) async {
  final interpreter = await _interpreter();
  if (interpreter == null) return null;
  try {
    final input = await _toInput(photo);
    if (input == null) return null;
    final outputs = interpreter.getOutputTensors();
    final probabilitiesAt = outputs.indexWhere((t) => t.shape.last == bagClasses.length);
    if (probabilitiesAt < 0) return null;
    final results = <int, Object>{
      for (var i = 0; i < outputs.length; i++) i: [List<double>.filled(outputs[i].shape.last, 0)],
    };
    interpreter.runForMultipleInputs([input.reshape([1, _size, _size, 3])], results);
    final probabilities = ((results[probabilitiesAt]! as List).first as List).cast<double>();
    return bestGuess(probabilities);
  } catch (_) {
    return null;
  }
}

/// 224x224 RGB as floats in 0..1; the model does the ImageNet normalisation itself.
Future<Float32List?> _toInput(Uint8List photo) async {
  final codec = await ui.instantiateImageCodec(photo, targetWidth: _size, targetHeight: _size);
  final frame = await codec.getNextFrame();
  final data = await frame.image.toByteData(format: ui.ImageByteFormat.rawRgba);
  frame.image.dispose();
  codec.dispose();
  if (data == null || data.lengthInBytes != _size * _size * 4) return null;
  final rgba = data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes);
  final out = Float32List(_size * _size * 3);
  var j = 0;
  for (var i = 0; i < rgba.length; i += 4) {
    out[j++] = rgba[i] / 255;
    out[j++] = rgba[i + 1] / 255;
    out[j++] = rgba[i + 2] / 255;
  }
  return out;
}
