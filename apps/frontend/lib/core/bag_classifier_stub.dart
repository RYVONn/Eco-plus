import 'dart:typed_data';

import 'bag_guess.dart';

/// The web build has no on-device model; the person picks the material.
Future<BagGuess?> classifyBag(Uint8List photo) async => null;
