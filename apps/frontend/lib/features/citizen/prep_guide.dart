import 'package:flutter/material.dart';

import '../../app/theme.dart';

/// Short preparation tips per material, shown on the scan screen before the person sends the bag.
const _tips = <String, ({List<String> ar, List<String> en})>{
  'plastic': (
    ar: ['فضّي الزجاجة من أي سائل', 'اشطفها بسرعة وسيب الغطا عليها', 'اضغطها عشان تاخد مكان أقل'],
    en: ['Empty the bottle completely', 'Rinse it quickly and leave the cap on', 'Squash it to save space'],
  ),
  'paper': (
    ar: ['خلّي الورق ناشف ونضيف', 'شيل الدبابيس والبلاستيك', 'ورق المناديل والأكل الملوث مايتحطش'],
    en: ['Keep paper dry and clean', 'Remove staples and plastic', 'Leave out tissues and food-stained paper'],
  ),
  'cardboard': (
    ar: ['فرد الكراتين وسطّحها', 'شيل الشريط اللاصق لو تقدر', 'خليها ناشفة'],
    en: ['Flatten the boxes', 'Peel off tape if you can', 'Keep them dry'],
  ),
  'glass': (
    ar: ['فضّي الإزازة واشطفها', 'ماتخلطش الإزاز مع البلاستيك', 'الإزاز المكسور في كيس لوحده بحرص'],
    en: ['Empty and rinse the bottle', 'Do not mix glass with plastic', 'Put broken glass in its own bag, carefully'],
  ),
  'aluminium': (
    ar: ['فضّي العلبة واشطفها', 'اضغطها لو تقدر', 'ماتحطش فيها سجاير أو أكل'],
    en: ['Empty and rinse the can', 'Crush it if you can', 'Keep ash and food out of it'],
  ),
  'metal': (
    ar: ['شيل أي بلاستيك أو خشب متصل', 'الأجزاء الحادة تتلف أو تتغطى', 'ماتحطش بطاريات هنا'],
    en: ['Remove attached plastic or wood', 'Wrap or cover sharp parts', 'No batteries in this bag'],
  ),
  'mixed': (
    ar: ['لو تقدر افصل الخامات في أكياس', 'فضّي أي سائل', 'الأكل والمخلفات العضوية بره الكيس'],
    en: ['Separate materials into bags if you can', 'Empty any liquid', 'Keep food waste out of the bag'],
  ),
};

class PrepGuide extends StatelessWidget {
  const PrepGuide({super.key, required this.material, required this.ar});
  final String material;
  final bool ar;

  @override
  Widget build(BuildContext context) {
    final tips = _tips[material];
    if (tips == null) return const SizedBox.shrink();
    final c = context.eco;
    final t = Theme.of(context).textTheme;
    return Container(
      key: ValueKey(material),
      width: double.infinity,
      margin: const EdgeInsets.only(top: 14),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(14), border: Border.all(color: c.line)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Icon(Icons.tips_and_updates_outlined, size: 18, color: c.primary),
          const SizedBox(width: 8),
          Text(ar ? 'جهّز الكيس كده' : 'Get the bag ready', style: t.titleSmall?.copyWith(fontWeight: FontWeight.w800)),
        ]),
        const SizedBox(height: 8),
        for (final line in ar ? tips.ar : tips.en)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(Icons.check_rounded, size: 16, color: c.primary),
              const SizedBox(width: 8),
              Expanded(child: Text(line, style: t.bodyMedium?.copyWith(color: c.inkSoft))),
            ]),
          ),
      ]),
    );
  }
}
