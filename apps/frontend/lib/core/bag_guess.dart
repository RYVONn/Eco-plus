/// Same order as CLASSES in apps/ml/common.py; the model's probabilities come back in this order.
const bagClasses = ['plastic', 'paper', 'cardboard', 'glass', 'metal', 'mixed', 'other'];

class BagGuess {
  const BagGuess(this.label, this.confidence);
  final String label;
  final double confidence;
}

BagGuess bestGuess(List<double> probabilities) {
  var best = 0;
  for (var i = 1; i < probabilities.length; i++) {
    if (probabilities[i] > probabilities[best]) best = i;
  }
  return BagGuess(bagClasses[best], probabilities[best]);
}
