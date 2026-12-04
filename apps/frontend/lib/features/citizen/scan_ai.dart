import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api.dart';
import '../../core/bag_classifier.dart';
import 'citizen_data.dart' show Json;

/// For trying a model before the server announces one: flutter run --dart-define=AI_MODEL_VERSION=dev
const _localModelVersion = String.fromEnvironment('AI_MODEL_VERSION');

class AiSettings {
  const AiSettings(this.modelVersion, this.threshold);
  final String modelVersion;
  final double threshold;
}

/// Null means no model is in use and the person picks the material, as before.
final aiSettingsProvider = FutureProvider<AiSettings?>((ref) async {
  var version = _localModelVersion;
  var threshold = 0.8;
  try {
    final res = await ref.watch(dioProvider).get('/ai/config');
    final data = res.data as Json;
    if (data['enabled'] == true) version = data['modelVersion'] as String;
    threshold = (data['confidenceThreshold'] as num).toDouble();
  } catch (_) {
    // Offline or an older server: keep the local version and the default threshold.
  }
  return version.isEmpty ? null : AiSettings(version, threshold);
});

class AiRead {
  const AiRead({required this.guess, required this.threshold, required this.modelVersion});
  final BagGuess guess;
  final double threshold;
  final String modelVersion;
  bool get sure => guess.confidence >= threshold;
}

Future<AiRead?> readBag(WidgetRef ref, Uint8List photo) async {
  final settings = await ref.read(aiSettingsProvider.future);
  if (settings == null) return null;
  final guess = await classifyBag(photo);
  if (guess == null) return null;
  return AiRead(guess: guess, threshold: settings.threshold, modelVersion: settings.modelVersion);
}
