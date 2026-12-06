import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:image_picker/image_picker.dart';

/// A photo of the scale display, taken while weighing. The server refuses a weighing without one.
class ScalePhoto {
  const ScalePhoto(this.bytes, this.name);
  final Uint8List bytes;
  final String name;
}

Future<ScalePhoto?> takeScalePhoto({ImageSource source = ImageSource.camera}) async {
  final f = await ImagePicker().pickImage(source: source, maxWidth: 1600, imageQuality: 82);
  if (f == null) return null;
  return ScalePhoto(await f.readAsBytes(), f.name.isEmpty ? 'scale.jpg' : f.name);
}

/// Uploads the photo and returns the url the weighing call needs.
Future<String> uploadScalePhoto(Dio dio, ScalePhoto photo) async {
  final up = await dio.post('/uploads/image', data: FormData.fromMap({'file': MultipartFile.fromBytes(photo.bytes, filename: photo.name)}));
  return (up.data as Map<String, dynamic>)['url'] as String;
}

/// Stored grades stay A to D; people see a plain word and one line saying what it means.
const grades = [
  ('A', 'ممتازة', 'Excellent', 'نضيفة وجافة ومفروزة، جاهزة للمصنع.', 'Clean, dry and sorted, ready for the factory.'),
  ('B', 'جيدة', 'Good', 'نضيفة تقريبًا وفيها شوائب قليلة.', 'Mostly clean with a few impurities.'),
  ('C', 'مقبولة', 'Fair', 'متّسخة أو مخلوطة شوية وتحتاج فرز.', 'Somewhat dirty or mixed, needs sorting.'),
  ('D', 'ضعيفة', 'Poor', 'متّسخة جدًا أو مبلولة، سعرها أقل.', 'Very dirty or wet, worth less.'),
];

String gradeName(String? code, {required bool ar}) {
  for (final g in grades) {
    if (g.$1 == code) return ar ? g.$2 : g.$3;
  }
  return code ?? '—';
}
