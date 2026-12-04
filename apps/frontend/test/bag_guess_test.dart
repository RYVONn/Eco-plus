import 'package:ecoplus_app/core/bag_guess.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('picks the class with the highest probability', () {
    final guess = bestGuess([0.05, 0.1, 0.02, 0.7, 0.05, 0.03, 0.05]);
    expect(guess.label, 'glass');
    expect(guess.confidence, 0.7);
  });

  test('the class list matches the model output size', () {
    expect(bagClasses, hasLength(7));
  });
}
