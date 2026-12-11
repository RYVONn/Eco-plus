import 'package:flutter/cupertino.dart' show CupertinoPageTransitionsBuilder;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// EcoPlus brand tokens: green, black, white and gray.
class EcoColors {
  const EcoColors._({
    required this.bg,
    required this.surface,
    required this.surfaceAlt,
    required this.ink,
    required this.inkSoft,
    required this.line,
    required this.primary,
    required this.onPrimary,
    required this.amber,
    required this.danger,
  });

  final Color bg, surface, surfaceAlt, ink, inkSoft, line, primary, onPrimary, amber, danger;

  /// One accent for every role: the deep EcoPlus green.
  Color get accent => green;
  Color get onAccent => Colors.white;

  /// Palette: green, black, white and gray. Red only for errors.
  static const green = Color(0xFF1A5838);
  static const soft = Color(0xFFF2F3F4);
  static const gray = Color(0xFFA4A7AC);

  /// Highlight used on dark green panels.
  static const bloom = Color(0xFFFFFFFF);
  static const leaf = Color(0xFF7FB095);
  static const mint = soft;

  /// Roles share the same green.
  static const driver = green;
  static const buyer = green;
  static const admin = green;

  /// Hero panels are always deep green with white text, in light and dark mode.
  static const canopyFrom = Color(0xFF1F6244);
  static const canopyTo = Color(0xFF15452F);
  static const canopyGlow = Color(0xFF3F8A63);
  static const onCanopy = Color(0xFFFFFFFF);
  static const canopyGradient = LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [canopyFrom, canopyTo]);

  static const light = EcoColors._(
    bg: Color(0xFFFFFFFF),
    surface: Color(0xFFFFFFFF),
    surfaceAlt: Color(0xFFF2F3F4),
    ink: Color(0xFF111111),
    inkSoft: Color(0xFF6B6F76),
    line: Color(0xFFE6E7E9),
    primary: Color(0xFF1A5838),
    onPrimary: Color(0xFFFFFFFF),
    amber: Color(0xFF6B6F76),
    danger: Color(0xFFC23B33),
  );

  static const dark = EcoColors._(
    bg: Color(0xFF0F0F0F),
    surface: Color(0xFF1A1A1A),
    surfaceAlt: Color(0xFF242424),
    ink: Color(0xFFF5F5F5),
    inkSoft: Color(0xFFA4A7AC),
    line: Color(0xFF2E2E2E),
    primary: Color(0xFF3E8F63),
    onPrimary: Color(0xFFFFFFFF),
    amber: Color(0xFFA4A7AC),
    danger: Color(0xFFFF8A80),
  );
}

extension EcoTheme on BuildContext {
  EcoColors get eco => Theme.of(this).brightness == Brightness.dark ? EcoColors.dark : EcoColors.light;
}

const kRadius = 22.0;
/// Package fonts are registered as packages/<package>/<family>.
const kFont = 'packages/eco_ui/ReadexPro';

/// Motion tokens: short and soft. Things ease out, they never bounce except for celebrations.
class Motion {
  static const fast = Duration(milliseconds: 160);
  static const base = Duration(milliseconds: 320);
  static const slow = Duration(milliseconds: 700);
  static const stagger = Duration(milliseconds: 70);
  static const curve = Curves.easeOutCubic;
}

final themeModeProvider = NotifierProvider<ThemeModeNotifier, ThemeMode>(ThemeModeNotifier.new);

class ThemeModeNotifier extends Notifier<ThemeMode> {
  @override
  ThemeMode build() => ThemeMode.light;
  void cycle() => state = switch (state) {
        ThemeMode.system => ThemeMode.light,
        ThemeMode.light => ThemeMode.dark,
        ThemeMode.dark => ThemeMode.system,
      };
}

ThemeData buildTheme(Brightness brightness) {
  final c = brightness == Brightness.dark ? EcoColors.dark : EcoColors.light;
  final base = ThemeData(brightness: brightness, useMaterial3: true, fontFamily: kFont);

  TextStyle ts(double size, FontWeight w, {double height = 1.3, double spacing = 0}) =>
      TextStyle(fontFamily: kFont, fontSize: size, fontWeight: w, height: height, letterSpacing: spacing, color: c.ink);

  final text = base.textTheme.copyWith(
    displayLarge: ts(56, FontWeight.w700, height: 1.05, spacing: -1.5),
    displayMedium: ts(44, FontWeight.w700, height: 1.05, spacing: -1),
    displaySmall: ts(34, FontWeight.w700, height: 1.1, spacing: -0.5),
    headlineLarge: ts(30, FontWeight.w700, height: 1.15, spacing: -0.4),
    headlineMedium: ts(26, FontWeight.w700, height: 1.2, spacing: -0.3),
    headlineSmall: ts(22, FontWeight.w700, height: 1.25, spacing: -0.2),
    titleLarge: ts(20, FontWeight.w700),
    titleMedium: ts(16, FontWeight.w600),
    titleSmall: ts(14, FontWeight.w600),
    bodyLarge: ts(16, FontWeight.w400, height: 1.5),
    bodyMedium: ts(14, FontWeight.w400, height: 1.5),
    bodySmall: ts(12, FontWeight.w400, height: 1.4),
    labelLarge: ts(14, FontWeight.w600),
    labelMedium: ts(12, FontWeight.w600, spacing: 0.2),
    labelSmall: ts(11, FontWeight.w600, spacing: 0.3),
  );

  OutlineInputBorder border(Color color, [double w = 1.2]) =>
      OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide(color: color, width: w));

  return base.copyWith(
    scaffoldBackgroundColor: c.bg,
    textTheme: text,
    primaryTextTheme: text,
    colorScheme: ColorScheme.fromSeed(seedColor: c.primary, brightness: brightness).copyWith(
      primary: c.primary,
      onPrimary: c.onPrimary,
      surface: c.surface,
      onSurface: c.ink,
      error: c.danger,
    ),
    dividerColor: c.line,
    splashFactory: InkSparkle.splashFactory,
    pageTransitionsTheme: const PageTransitionsTheme(builders: {
      TargetPlatform.android: FadeForwardsPageTransitionsBuilder(),
      TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
    }),
    appBarTheme: AppBarTheme(backgroundColor: c.bg, foregroundColor: c.ink, elevation: 0, scrolledUnderElevation: 0, centerTitle: false),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: c.surfaceAlt,
      contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 18),
      border: border(Colors.transparent),
      enabledBorder: border(Colors.transparent),
      focusedBorder: border(c.primary, 2),
      errorBorder: border(c.danger),
      focusedErrorBorder: border(c.danger, 2),
      labelStyle: TextStyle(color: c.inkSoft),
      errorStyle: TextStyle(color: c.danger, fontWeight: FontWeight.w500),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: c.primary,
        foregroundColor: c.onPrimary,
        disabledBackgroundColor: c.surfaceAlt,
        minimumSize: const Size.fromHeight(56),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        textStyle: ts(16, FontWeight.w700),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: c.ink,
        minimumSize: const Size(0, 48),
        side: BorderSide(color: c.line, width: 1.4),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        textStyle: ts(15, FontWeight.w600),
      ),
    ),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(foregroundColor: c.primary, textStyle: ts(14, FontWeight.w600))),
    chipTheme: base.chipTheme.copyWith(labelStyle: ts(14, FontWeight.w600)),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: c.surface,
      surfaceTintColor: Colors.transparent,
      height: 70,
      indicatorColor: c.primary,
      labelTextStyle: WidgetStatePropertyAll(ts(12, FontWeight.w600)),
      iconTheme: WidgetStateProperty.resolveWith((s) => IconThemeData(color: s.contains(WidgetState.selected) ? Colors.white : c.inkSoft)),
    ),
    bottomSheetTheme: BottomSheetThemeData(backgroundColor: c.surface, surfaceTintColor: Colors.transparent, shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(28)))),
    dialogTheme: DialogThemeData(backgroundColor: c.surface, surfaceTintColor: Colors.transparent, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24))),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: c.ink,
      contentTextStyle: ts(14, FontWeight.w500).copyWith(color: c.bg),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
    ),
  );
}
