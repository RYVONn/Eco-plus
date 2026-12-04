/// Same order as CLASSES in apps/ml/common.py; the model's probabilities come back in this order.
const bagClasses = ['plastic', 'paper', 'cardboard', 'glass', 'metal', 'mixed', 'other'];

class BagGuess {
  const BagGuess(this.label, this.confidence, {this.fill, this.contamination});
  final String label;
  final double confidence;

  /// The model's own reading of how full the bag is and how dirty it looks, both 0..1. Null when the model gives none.
  final double? fill, contamination;
}

BagGuess bestGuess(List<double> probabilities, {double? fill, double? contamination}) {
  var best = 0;
  for (var i = 1; i < probabilities.length; i++) {
    if (probabilities[i] > probabilities[best]) best = i;
  }
  return BagGuess(bagClasses[best], probabilities[best], fill: fill, contamination: contamination);
}
