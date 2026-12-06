import 'dart:typed_data';

import 'package:dio/dio.dart' show Dio, Options, ResponseType;
import 'package:eco_ui/eco_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart' show ImageSource;
import 'package:latlong2/latlong.dart';
import 'package:printing/printing.dart';

import '../../app/strings.dart';
import '../../core/api.dart';
import '../../core/session.dart';
import '../../features/staff/scale_photo.dart' show ScalePhoto, takeScalePhoto, uploadScalePhoto;
import '../business/business_app.dart';
import '../buyer/buyer_app.dart';
import '../citizen/citizen_app.dart';
import '../common/kit.dart';
import '../common/receipts.dart' show ReceiptsPage;
import '../common/ship_receipt.dart' show PhotoStrip;
import '../driver/driver_app.dart';
import '../employee/employee_app.dart';
import 'admin_data.dart';
import 'admin_labeling.dart';
import 'admin_logic.dart';
import 'admin_pages_sys.dart';

String _tx(Tx t, Cell c) => t(c.ar, c.en);
Color _tone(BuildContext context, String? tone) => switch (tone) {
      'ok' => context.eco.primary,
      'warn' => context.eco.amber,
      'bad' => context.eco.danger,
      _ => context.eco.ink,
    };

/// Admin web dashboard: sidebar, tables, details panel, and support mode that opens a user's account.
class AdminApp extends ConsumerWidget {
  const AdminApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final support = ref.watch(adminProvider.select((s) => s.support));
    return support == null ? const _Shell() : _SupportShell(support);
  }
}

class _SupportShell extends ConsumerWidget {
  const _SupportShell(this.s);
  final SupportSession s;

  Widget _app() => switch (s.role) {
        'citizen' => const CitizenApp(),
        'business' => const BusinessApp(),
        'driver' => const DriverApp(),
        'employee' => const EmployeeApp(),
        _ => const BuyerApp(),
      };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(txProvider);
    return Scaffold(
      body: Column(children: [
        Material(
          color: EcoColors.admin,
          child: SafeArea(
            bottom: false,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: Row(children: [
                const Icon(Icons.support_agent_rounded, color: Colors.white),
                const SizedBox(width: 10),
                Expanded(child: Text('${t('وضع الدعم', 'Support mode')}: ${_tx(t, s.name)}', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700))),
                TextButton(onPressed: ref.read(adminProvider.notifier).exitSupport, style: TextButton.styleFrom(foregroundColor: Colors.white, backgroundColor: Colors.white24, minimumSize: const Size(0, 40)), child: Text(t('خروج', 'Exit'))),
              ]),
            ),
          ),
        ),
        Expanded(child: PhoneColumn(child: _app())),
      ]),
    );
  }
}

class _Shell extends ConsumerStatefulWidget {
  const _Shell();

  @override
  ConsumerState<_Shell> createState() => _ShellState();
}

class _ShellState extends ConsumerState<_Shell> {
  final _search = TextEditingController();

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = ref.watch(txProvider);
    final s = ref.watch(adminProvider);
    ref.listen(adminProvider.select((x) => x.page), (_, _) => _search.clear());
    final page = s.live[s.page] ?? adminPages.firstWhere((p) => p.id == s.page);
    return LayoutBuilder(builder: (context, box) {
      final wide = box.maxWidth >= 900;
      final nav = _Nav(onPick: wide ? null : () => Navigator.of(context).pop());
      return Scaffold(
        backgroundColor: context.eco.surfaceAlt,
        drawer: wide ? null : Drawer(child: SafeArea(child: nav)),
        body: Row(children: [
          if (wide) SizedBox(width: 248, child: Material(color: context.eco.surface, child: SafeArea(child: nav))),
          Expanded(
            child: Column(children: [
              Material(
                color: context.eco.surface,
                child: SafeArea(
                  bottom: false,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    child: Row(children: [
                      if (!wide) Builder(builder: (c) => IconButton(icon: const Icon(Icons.menu_rounded), onPressed: () => Scaffold.of(c).openDrawer())),
                      Expanded(child: TextField(controller: _search, onChanged: ref.read(adminProvider.notifier).setQuery, decoration: InputDecoration(prefixIcon: const Icon(Icons.search_rounded), hintText: t('ابحث في الصفحة', 'Search this page'), isDense: true))),
                      const SizedBox(width: 8),
                      TextButton(onPressed: ref.read(arabicProvider.notifier).toggle, child: Text(ref.watch(stringsProvider).language)),
                      if (wide) ...[Text(t('الأدمن', 'Admin'), style: TextStyle(color: context.eco.inkSoft)), const SizedBox(width: 8), const CircleAvatar(radius: 16, backgroundColor: EcoColors.admin, child: Text('E', style: TextStyle(color: Colors.white)))],
                      IconButton(tooltip: t('تسجيل خروج', 'Sign out'), icon: const Icon(Icons.logout_rounded), onPressed: ref.read(sessionProvider.notifier).logout),
                    ]),
                  ),
                ),
              ),
              Expanded(child: _PageBody(page: page, wide: wide)),
            ]),
          ),
        ]),
      );
    });
  }
}

class _Nav extends ConsumerWidget {
  const _Nav({this.onPick});
  final VoidCallback? onPick;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(txProvider);
    final cur = ref.watch(adminProvider.select((s) => s.page));
    return ListView(padding: const EdgeInsets.all(12), children: [
      Padding(padding: const EdgeInsets.fromLTRB(8, 8, 8, 12), child: Row(children: [const LogoMark(size: 40), const SizedBox(width: 8), const Flexible(child: Wordmark(size: 22))])),
      for (final g in adminNav) ...[
        Padding(padding: const EdgeInsets.fromLTRB(8, 14, 8, 6), child: Text(_tx(t, g.$1), style: Theme.of(context).textTheme.labelMedium?.copyWith(color: context.eco.inkSoft))),
        for (final id in g.$2)
          ListTile(
            dense: true,
            selected: cur == id,
            selectedTileColor: EcoColors.admin.withValues(alpha: 0.12),
            selectedColor: EcoColors.admin,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            title: Text(_tx(t, adminPages.firstWhere((p) => p.id == id).title)),
            onTap: () {
              ref.read(adminProvider.notifier).openPage(id);
              onPick?.call();
            },
          ),
      ],
    ]);
  }
}

/// Pages whose figures follow the chosen days.
const _dated = {'overview', 'pickups', 'orders', 'support', 'audit', 'finance', 'payroll', 'reports', 'receipts'};

class _RangeChip extends ConsumerWidget {
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(txProvider);
    ref.watch(adminProvider);
    final n = ref.read(adminProvider.notifier);
    final r = n.range;
    final today = DateTime.now();
    final isToday = r.start.year == today.year && r.start.month == today.month && r.start.day == today.day && r.end == r.start;
    final label = r.start == r.end ? AdminNotifier.ymd(r.start) : '${AdminNotifier.ymd(r.start)} → ${AdminNotifier.ymd(r.end)}';
    return Align(
      alignment: AlignmentDirectional.centerStart,
      child: ActionChip(
        avatar: const Icon(Icons.date_range_rounded, size: 18),
        label: Text(isToday ? '${t('النهارده', 'Today')} · $label' : label),
        onPressed: () async {
          final picked = await showDateRangePicker(context: context, firstDate: DateTime(today.year - 3), lastDate: today, initialDateRange: r);
          if (picked != null) await n.setRange(picked);
        },
      ),
    );
  }
}

class _PageBody extends ConsumerWidget {
  const _PageBody({required this.page, required this.wide});
  final AdminPage page;
  final bool wide;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(txProvider);
    final s = ref.watch(adminProvider);
    final content = ListView(padding: const EdgeInsets.all(20), children: [
      Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(_tx(t, page.title), style: Theme.of(context).textTheme.headlineSmall), const SizedBox(height: 2), Text(_tx(t, page.sub), style: TextStyle(color: context.eco.inkSoft))])),
        for (final a in page.acts) Padding(padding: const EdgeInsetsDirectional.only(start: 8), child: FilledButton(style: FilledButton.styleFrom(minimumSize: const Size(0, 44)), onPressed: () => s.live.containsKey(page.id) ? _runAct(context, ref, t, a.en) : toast(context, t('ده تصميم للتجربة', 'Design demo action')), child: Text(_tx(t, a)))),
      ]),
      if (page.id == 'accounts' && ref.read(adminProvider.notifier).isReal) ...[
        const SizedBox(height: 12),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final r in const [(null, 'الكل', 'All'), ('citizen', 'مواطنين', 'Citizens'), ('business', 'كافيهات وبيزنس', 'Cafés and businesses'), ('driver', 'سواقين', 'Drivers'), ('employee', 'موظفين', 'Employees'), ('factory', 'مصانع', 'Factories'), ('admin', 'أدمن', 'Admins')])
            ChoiceChip(label: Text(t(r.$2, r.$3)), selected: s.accountRole == r.$1, onSelected: (_) => ref.read(adminProvider.notifier).setAccountRole(r.$1)),
        ]),
      ],
      if (_dated.contains(page.id) && ref.read(adminProvider.notifier).isReal) ...[
        const SizedBox(height: 12),
        _RangeChip(),
      ],
      const SizedBox(height: 16),
      for (var i = 0; i < page.blocks.length; i++) _BlockView(page: page, block: page.blocks[i], index: i),
    ]);
    final sel = _selected(s);
    final panel = sel == null ? null : _Panel(sel: sel);
    if (panel == null) return content;
    if (wide) return Row(children: [Expanded(child: content), SizedBox(width: 340, child: panel)]);
    return Stack(children: [content, Align(alignment: Alignment.bottomCenter, child: ConstrainedBox(constraints: const BoxConstraints(maxHeight: 440), child: panel))]);
  }

  _Selected? _selected(AdminState s) {
    final key = s.sel;
    if (key == null) return null;
    final parts = key.split(':');
    final b = int.parse(parts[0]);
    final r = int.parse(parts[1]);
    final block = page.blocks[b];
    if (block is! TableBlock) return null;
    return _Selected(block, r);
  }
}

class _Selected {
  const _Selected(this.block, this.row);
  final TableBlock block;
  final int row;
  List<Cell> get cells => block.rows[row];
  String? get role => block.keys?[row];
  (String, String)? get acts => block.acts?[row];
  List<RowOp>? get ops => block.ops?[row];
  String? get photo => block.photos?[row];
  List<String> get extraPhotos => block.extraPhotos?[row] ?? const [];
  List<String?> get photoTypes => block.photoTypes?[row] ?? const [];
  List<(Cell, Cell)> get facts => block.facts?[row] ?? const [];
}

class _BlockView extends ConsumerWidget {
  const _BlockView({required this.page, required this.block, required this.index});
  final AdminPage page;
  final Block block;
  final int index;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(txProvider);
    final c = context.eco;
    return switch (block) {
      StatsBlock b => Padding(
          padding: const EdgeInsets.only(bottom: 16),
          child: Wrap(spacing: 12, runSpacing: 12, children: [
            for (final it in b.items)
              SizedBox(
                width: 210,
                child: EcoCard(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(_tx(t, it.$1), style: TextStyle(color: c.inkSoft)), const SizedBox(height: 4), Text(it.$2, style: Theme.of(context).textTheme.headlineSmall), if (it.$3.isNotEmpty) Text(it.$3, style: TextStyle(color: c.primary))])),
              ),
          ]),
        ),
      BarsBlock b => _section(context, _tx(t, b.title), [
          for (final it in b.items)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 5),
              child: Row(children: [
                SizedBox(width: 90, child: Text(_tx(t, it.$1))),
                Expanded(child: ClipRRect(borderRadius: BorderRadius.circular(6), child: LinearProgressIndicator(value: it.$2 / b.items.map((x) => x.$2).reduce((a, z) => a > z ? a : z), minHeight: 12, color: c.primary, backgroundColor: c.surfaceAlt))),
                const SizedBox(width: 10),
                Text('${fmt(it.$2)} ${t('كجم', 'kg')}'),
              ]),
            ),
        ]),
      CardsBlock b => _section(context, _tx(t, b.title), [
          for (final it in b.items) Padding(padding: const EdgeInsets.only(bottom: 8), child: EcoCard(child: Row(children: [Icon(it.$3 == 'warn' ? Icons.warning_amber_rounded : Icons.check_circle_rounded, color: _tone(context, it.$3)), const SizedBox(width: 12), Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(_tx(t, it.$1), style: Theme.of(context).textTheme.titleSmall), Text(_tx(t, it.$2), style: TextStyle(color: c.inkSoft))]))]))),
        ]),
      MapBlock b => _section(context, _tx(t, b.title), [
          if (b.points.isEmpty)
            Container(height: 220, decoration: BoxDecoration(color: c.surfaceAlt, borderRadius: BorderRadius.circular(16), border: Border.all(color: c.primary.withValues(alpha: 0.2))), child: Center(child: Icon(Icons.map_rounded, size: 56, color: c.primary.withValues(alpha: 0.4))))
          else
            ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: SizedBox(
                height: 280,
                child: FlutterMap(
                  options: MapOptions(initialCenter: LatLng(b.points.first.lat, b.points.first.lng), initialZoom: 9, minZoom: 3, maxZoom: 18),
                  children: [
                    TileLayer(urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', userAgentPackageName: 'com.azteac.ecoplus'),
                    MarkerLayer(markers: [
                      for (final p in b.points)
                        Marker(point: LatLng(p.lat, p.lng), width: 40, height: 40, alignment: Alignment.topCenter, child: Tooltip(message: p.label, triggerMode: TooltipTriggerMode.tap, child: Icon(p.driver ? Icons.local_shipping_rounded : Icons.flag_rounded, color: p.driver ? EcoColors.admin : c.danger, size: 36))),
                    ]),
                  ],
                ),
              ),
            ),
        ]),
      TableBlock b => _TableView(page: page, block: b, index: index),
    };
  }
}

Widget _section(BuildContext context, String title, List<Widget> children) => Padding(
      padding: const EdgeInsets.only(bottom: 20),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(title, style: Theme.of(context).textTheme.titleMedium)), ...children]),
    );

class _TableView extends ConsumerWidget {
  const _TableView({required this.page, required this.block, required this.index});
  final AdminPage page;
  final TableBlock block;
  final int index;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(txProvider);
    final s = ref.watch(adminProvider);
    final c = context.eco;
    final q = s.query.trim().toLowerCase();
    final extra = page.id == 'audit' ? [for (final a in s.audit) [Cell(a.$1, a.$1), const Cell('أدمن', 'Admin'), a.$2, Cell(a.$3, a.$3)]] : <List<Cell>>[];
    final all = [...extra, ...block.rows];
    final shown = <int>[for (var i = 0; i < all.length; i++) if (q.isEmpty || all[i].map((x) => _tx(t, x)).join(' ').toLowerCase().contains(q)) i];
    final off = extra.length;
    Widget line(List<Cell> cells, {bool head = false, bool on = false, VoidCallback? tap}) {
      final child = Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        child: Row(children: [
          for (var i = 0; i < cells.length; i++)
            Expanded(
              flex: (block.flex[i] * 10).round(),
              child: cells[i].tone != null && !head
                  ? Align(alignment: AlignmentDirectional.centerStart, child: Tag(_tx(t, cells[i]), color: _tone(context, cells[i].tone)))
                  : Text(_tx(t, cells[i]), style: head ? Theme.of(context).textTheme.labelMedium?.copyWith(color: c.inkSoft) : null),
            ),
        ]),
      );
      return Material(color: on ? EcoColors.admin.withValues(alpha: 0.08) : Colors.transparent, child: tap == null ? child : InkWell(onTap: tap, child: child));
    }

    return _section(context, _tx(t, block.title), [
      EcoCard(
        padding: EdgeInsets.zero,
        child: LayoutBuilder(builder: (context, box) {
          final w = box.maxWidth < 640 ? 640.0 : box.maxWidth;
          return SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: SizedBox(
              width: w,
              child: Column(children: [
                line(block.cols, head: true),
                const Divider(height: 1),
                if (shown.isEmpty) Padding(padding: const EdgeInsets.all(20), child: Text(t('مفيش نتائج.', 'No results.'), style: TextStyle(color: c.inkSoft))),
                for (final i in shown) ...[
                  line(all[i], on: s.sel == '$index:${i - off}' && i >= off, tap: i < off ? null : () => ref.read(adminProvider.notifier).select('$index:${i - off}')),
                  const Divider(height: 1),
                ],
              ]),
            ),
          );
        }),
      ),
    ]);
  }
}

class _Panel extends ConsumerWidget {
  const _Panel({required this.sel});
  final _Selected sel;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(txProvider);
    final c = context.eco;
    final acts = sel.acts == null ? <String>[] : t(sel.acts!.$1, sel.acts!.$2).split('|');
    final role = sel.role;
    return Material(
      color: c.surface,
      elevation: 6,
      child: SafeArea(
        child: ListView(padding: const EdgeInsets.all(18), children: [
          Row(children: [Expanded(child: Text(_tx(t, sel.cells.first), style: Theme.of(context).textTheme.titleLarge)), TextButton(onPressed: () => ref.read(adminProvider.notifier).select(null), child: Text(t('إغلاق', 'Close')))]),
          const SizedBox(height: 8),
          if (sel.photo != null) ...[PhotoStrip([sel.photo!, ...sel.extraPhotos], types: sel.photoTypes), const SizedBox(height: 8)],
          for (final f in sel.facts) Padding(padding: const EdgeInsets.symmetric(vertical: 5), child: Row(children: [Expanded(child: Text(_tx(t, f.$1), style: TextStyle(color: c.inkSoft))), const SizedBox(width: 8), Flexible(child: Text(_tx(t, f.$2), textAlign: TextAlign.end, style: Theme.of(context).textTheme.titleSmall))])),
          for (var i = 0; i < sel.block.cols.length; i++) Padding(padding: const EdgeInsets.symmetric(vertical: 5), child: Row(children: [Expanded(child: Text(_tx(t, sel.block.cols[i]), style: TextStyle(color: c.inkSoft))), const SizedBox(width: 8), Flexible(child: Text(_tx(t, sel.cells[i]), textAlign: TextAlign.end, style: Theme.of(context).textTheme.titleSmall))])),
          if (role != null) ...[
            const SizedBox(height: 12),
            Text(t('آخر نشاط', 'Recent activity'), style: Theme.of(context).textTheme.titleSmall),
            for (final a in acts) Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Text(a, style: TextStyle(color: c.inkSoft))),
            const SizedBox(height: 16),
            BigButton(t('ادخل على حسابه (وضع الدعم)', 'Open their account (support mode)'), color: EcoColors.admin, icon: Icons.support_agent_rounded, onTap: () {
              switch (role) {
                case 'citizen':
                  ref.read(citizenOnboardedProvider.notifier).done();
                case 'business':
                  ref.read(bizOnboardedProvider.notifier).done();
                case 'buyer' || 'factory':
                  ref.read(buyerOnboardedProvider.notifier).done();
              }
              ref.read(adminProvider.notifier).startSupport(role, sel.cells.first);
            }),
          ],
          if (sel.ops != null && sel.ops!.isNotEmpty) ...[
            const SizedBox(height: 12),
            for (final o in sel.ops!)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: BigButton(_tx(t, o.label), color: EcoColors.admin, onTap: () async {
                  Map<String, dynamic>? body;
                  if (o.ask != null) {
                    body = await _askNumbers(context, t, o);
                    if (body == null) return;
                  }
                  final err = await ref.read(adminProvider.notifier).act(o, body);
                  if (context.mounted) toast(context, err ?? t('تم', 'Done'));
                }),
              ),
          ],
          const SizedBox(height: 8),
          BigButton(t('افتح التفاصيل', 'Open full details'), outlined: true, onTap: () => toast(context, t('ده تصميم للتجربة', 'Design demo action'))),
        ]),
      ),
    );
  }
}

/// Asks for the numbers of a row edit. Returns the PATCH body, or null when cancelled or a value is not a number.
Future<Map<String, dynamic>?> _askNumbers(BuildContext context, Tx t, RowOp op) {
  final ctrls = {for (final f in op.ask!) f.$1: TextEditingController(text: f.$3)};
  return showDialog<Map<String, dynamic>>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(_tx(t, op.label)),
      content: Column(mainAxisSize: MainAxisSize.min, children: [
        for (final f in op.ask!) TextField(controller: ctrls[f.$1], keyboardType: f.$1 == 'reason' ? TextInputType.text : const TextInputType.numberWithOptions(decimal: true, signed: true), decoration: InputDecoration(labelText: _tx(t, f.$2))),
      ]),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: Text(t('إلغاء', 'Cancel'))),
        FilledButton(
          onPressed: () {
            final body = <String, dynamic>{};
            for (final f in op.ask!) {
              if (f.$1 == 'reason') {
                final text = ctrls[f.$1]!.text.trim();
                if (text.length < 3) return;
                body[f.$1] = text;
                continue;
              }
              final v = num.tryParse(ctrls[f.$1]!.text.trim());
              if (v == null) return;
              body[f.$1] = f.$1 == 'minPoints' || f.$1 == 'points' || f.$1 == 'materialTypeId' ? v.toInt() : v;
            }
            Navigator.pop(ctx, body);
          },
          child: Text(t('حفظ', 'Save')),
        ),
      ],
    ),
  );
}

const _newRoles = [('citizen', 'مواطن', 'Citizen'), ('business', 'بيزنس / كافيه', 'Business / café'), ('driver', 'سواق', 'Driver'), ('employee', 'موظف مخزن', 'Warehouse employee'), ('admin', 'أدمن', 'Admin'), ('buyer', 'مشتري (مصنع)', 'Buyer (factory)')];

Future<void> _createAccountDialog(BuildContext context, WidgetRef ref, Tx t, [String first = 'citizen']) {
  var role = first;
  var busy = false;
  String? error;
  final c = {for (final k in ['name', 'phone', 'email', 'password', 'licenseNo', 'company', 'businessType', 'commercialRegNo']) k: TextEditingController()};
  Widget field(String k, String ar, String en, {bool secret = false, TextInputType? type}) =>
      TextField(controller: c[k], obscureText: secret, keyboardType: type, decoration: InputDecoration(labelText: t(ar, en)));
  return showDialog<void>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setState) => AlertDialog(
        title: Text(t('إنشاء حساب', 'Create account')),
        content: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            DropdownButtonFormField<String>(
              initialValue: role,
              decoration: InputDecoration(labelText: t('الدور', 'Role')),
              items: [for (final r in _newRoles) DropdownMenuItem(value: r.$1, child: Text(t(r.$2, r.$3)))],
              onChanged: (v) => setState(() => role = v ?? role),
            ),
            field('name', 'الاسم', 'Name'),
            field('phone', 'الموبايل', 'Phone', type: TextInputType.phone),
            field('email', 'الإيميل', 'Email', type: TextInputType.emailAddress),
            field('password', 'كلمة السر (8 أحرف على الأقل، حروف وأرقام)', 'Password (8+ chars, letters and numbers)', secret: true),
            if (role == 'driver') field('licenseNo', 'رقم الرخصة', 'Licence number'),
            if (role == 'buyer') field('company', 'اسم المصنع', 'Factory name'),
            if (role == 'business' || role == 'buyer') field('commercialRegNo', 'رقم السجل التجاري', 'Commercial register number'),
            if (role == 'business') ...[field('company', 'اسم البيزنس', 'Business name'), field('businessType', 'النوع (كافيه، مطعم...)', 'Type (café, restaurant...)')],
            if (error != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(error!, style: const TextStyle(color: Colors.red))),
          ]),
        ),
        actions: [
          TextButton(onPressed: busy ? null : () => Navigator.pop(ctx), child: Text(t('إلغاء', 'Cancel'))),
          FilledButton(
            onPressed: busy
                ? null
                : () async {
                    setState(() {
                      busy = true;
                      error = null;
                    });
                    final err = await ref.read(adminProvider.notifier).createAccount(role, {for (final e in c.entries) e.key: e.value.text.trim()});
                    if (!ctx.mounted) return;
                    if (err == null) {
                      Navigator.pop(ctx);
                      toast(context, t('تم إنشاء الحساب', 'Account created'));
                    } else {
                      setState(() {
                        busy = false;
                        error = err;
                      });
                    }
                  },
            child: Text(t('إنشاء', 'Create')),
          ),
        ],
      ),
    ),
  );
}

typedef _Opt = List<(String, String)>;

class _F {
  const _F(this.key, this.ar, this.en, {this.options, this.initial = '', this.number = false, this.photo = false});
  final String key, ar, en, initial;
  final _Opt? options;
  final bool number, photo;
}

Future<void> _runAct(BuildContext context, WidgetRef ref, Tx t, String act) async {
  final admin = ref.read(adminProvider.notifier);
  switch (act) {
    case 'Create account':
      return _createAccountDialog(context, ref, t);
    case 'Export PDF':
      final range = admin.range;
      try {
        final res = await ref.read(dioProvider).get<List<int>>('/admin/reports/pdf', queryParameters: {'from': AdminNotifier.ymd(range.start), 'to': AdminNotifier.ymd(range.end)}, options: Options(responseType: ResponseType.bytes));
        await Printing.sharePdf(bytes: Uint8List.fromList(res.data!), filename: 'ecoplus-report-${AdminNotifier.ymd(range.start)}.pdf');
      } catch (_) {
        if (context.mounted) toast(context, t('مقدرناش نطلّع التقرير', 'Could not export the report'));
      }
      return;
    case 'Open receipts':
      pushPage(context, const ReceiptsPage());
      return;
    case 'Label photos':
      return showLabeling(context);
    case 'Add driver':
      return _createAccountDialog(context, ref, t, 'driver');
    case 'Add vehicle':
      return _form(context, ref, t, t('عربية جديدة', 'Add vehicle'), [const _F('plate', 'رقم اللوحة', 'Plate'), const _F('type', 'النوع (فان، ربع نقل...)', 'Type (van, pickup...)'), const _F('capacityKg', 'الحمولة بالكيلو', 'Capacity in kg', number: true)], (v) => admin.send('/vehicles', {'plate': v['plate'], 'type': v['type'], 'capacityKg': num.tryParse(v['capacityKg'] ?? '')}));
    case 'Add expense':
      return _form(
        context,
        ref,
        t,
        t('مصروف جديد', 'New expense'),
        [
          _F('category', 'النوع', 'Category', options: [('electricity', t('كهربا', 'Electricity')), ('fuel', t('بنزين وسولار', 'Fuel')), ('rent', t('إيجار', 'Rent')), ('salaries', t('مرتبات', 'Salaries')), ('maintenance', t('صيانة', 'Maintenance')), ('other', t('أخرى', 'Other'))]),
          const _F('amount', 'المبلغ (جنيه)', 'Amount (EGP)', number: true),
          _F('method', 'طريقة الدفع', 'Payment method', options: [('cash', t('كاش', 'Cash')), ('transfer', t('تحويل', 'Transfer')), ('wallet', t('محفظة', 'Wallet'))]),
          const _F('note', 'ملاحظة (اختياري)', 'Note (optional)'),
          const _F('receiptUrl', 'صورة الإيصال (اختياري)', 'Receipt photo (optional)', photo: true),
        ],
        (v) => admin.send('/admin/expenses', {'category': v['category'], 'amount': num.tryParse(v['amount'] ?? ''), 'method': v['method'], if ((v['note'] ?? '').isNotEmpty) 'note': v['note'], if ((v['receiptUrl'] ?? '').isNotEmpty) 'receiptUrl': v['receiptUrl']}),
      );
    case 'New tip':
      return _form(
        context,
        ref,
        t,
        t('نصيحة جديدة', 'New tip'),
        [
          const _F('title', 'العنوان', 'Title'),
          const _F('body', 'النص', 'Text'),
          _F('audience', 'تظهر لـ', 'Shown to', options: [('all', t('الكل', 'Everyone')), ('citizen', t('المواطنين', 'Citizens')), ('business', t('كل البيزنس', 'All businesses')), ('cafe', t('الكافيهات بس', 'Cafés only'))]),
          _F('notify', 'تنبيه على التطبيق', 'App notification', options: [('no', t('من غير تنبيه', 'No notification')), ('yes', t('ابعتها كتنبيه دلوقتي', 'Send it as a notification now'))]),
        ],
        (v) => admin.send('/admin/tips', {'title': v['title'], 'body': v['body'], 'audience': v['audience'], 'notify': v['notify'] == 'yes'}),
      );
    case 'New purchase':
      return _form(
        context,
        ref,
        t,
        t('شراء جديد من مورد', 'New purchase from a supplier'),
        [
          const _F('contractId', 'رقم العقد (من جدول العقود)', 'Contract number (from the contracts table)', number: true),
          const _F('warehouseId', 'رقم المخزن اللي هيدخله', 'Warehouse number it goes into', number: true),
          const _F('plannedDate', 'تاريخ الاستلام (YYYY-MM-DD)', 'Pickup date (YYYY-MM-DD)'),
        ],
        (v) => admin.send('/supplier-shipments', {'contractId': int.tryParse(v['contractId'] ?? ''), 'warehouseId': int.tryParse(v['warehouseId'] ?? ''), 'plannedDate': '${v['plannedDate']}T08:00:00Z'}),
      );
    case 'Upload weigh slip':
      ScalePhoto? slip;
      return _form(
        context,
        ref,
        t,
        t('رفع إيصال وزن موقّع', 'Upload a signed weigh slip'),
        [
          const _F('shipmentId', 'رقم شحنة المورد', 'Supplier shipment number', number: true),
          _F('side', 'الجهة', 'Side', options: [('pickup', t('عند المورد', 'At the supplier')), ('factory', t('عند المصنع', 'At the factory'))]),
          const _F('weightKg', 'الوزن الصافي (كجم)', 'Net weight (kg)', number: true),
          const _F('signedByName', 'اسم الموقّع', 'Signed by (name)'),
          const _F('signedByRole', 'وظيفة الموقّع', 'Signer role'),
          const _F('slipNumber', 'رقم الإيصال (اختياري)', 'Slip number (optional)'),
          const _F('file', 'صورة الإيصال', 'Photo of the slip', photo: true),
        ],
        (v) {
          if (slip == null) return Future.value(t('أضف صورة الإيصال', 'Add the slip photo'));
          return admin.sendFile('/supplier-shipments/${int.tryParse(v['shipmentId'] ?? '') ?? 0}/slips', {
            'side': v['side'] ?? 'pickup',
            'weightKg': v['weightKg'] ?? '',
            'signedByName': v['signedByName'] ?? '',
            'signedByRole': v['signedByRole'] ?? '',
            if ((v['slipNumber'] ?? '').isNotEmpty) 'slipNumber': v['slipNumber']!,
          }, slip!);
        },
        onFile: (p) => slip = p,
      );
    case 'Add factory':
      return _form(context, ref, t, t('مصنع جديد', 'Add factory'), [const _F('name', 'اسم المصنع', 'Factory name'), const _F('contact', 'جهة الاتصال (اختياري)', 'Contact (optional)'), const _F('address', 'العنوان (اختياري)', 'Address (optional)')], (v) => admin.send('/factories', {'name': v['name'], if ((v['contact'] ?? '').isNotEmpty) 'contact': v['contact'], if ((v['address'] ?? '').isNotEmpty) 'address': v['address']}));
    case 'Add material':
      return _form(context, ref, t, t('خامة جديدة', 'Add material'), [const _F('name', 'اسم الخامة', 'Material name'), const _F('pricePerKg', 'السعر للكيلو', 'Price per kg', number: true), const _F('pointFactor', 'معامل النقاط', 'Points factor', number: true)], (v) => admin.send('/materials', {'name': v['name'], 'pricePerKg': num.tryParse(v['pricePerKg'] ?? ''), 'pointFactor': num.tryParse(v['pointFactor'] ?? '')}));
    case 'New route':
      ({_Opt drivers, _Opt vehicles})? o;
      try {
        o = await admin.routeOptions();
      } catch (_) {
        o = null;
      }
      if (!context.mounted) return;
      if (o == null || o.drivers.isEmpty || o.vehicles.isEmpty) {
        toast(context, t('محتاج سواق وعربية شغالين الأول', 'Add an active driver and vehicle first'));
        return;
      }
      final d = DateTime.now();
      final today = '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
      return _form(
        context, ref, t, t('مسار جديد', 'New route'),
        [_F('driverId', 'السواق', 'Driver', options: o.drivers), _F('vehicleId', 'العربية', 'Vehicle', options: o.vehicles), _F('routeDate', 'التاريخ (YYYY-MM-DD)', 'Date (YYYY-MM-DD)', initial: today), const _F('shipmentIds', 'أرقام الشحنات مفصولة بفاصلة', 'Shipment numbers, comma separated')],
        (v) => admin.send('/routes', {
          'driverId': int.tryParse(v['driverId'] ?? ''),
          'vehicleId': int.tryParse(v['vehicleId'] ?? ''),
          'routeDate': v['routeDate'],
          'shipmentIds': [for (final x in (v['shipmentIds'] ?? '').split(RegExp(r'[,\s]+'))) if (int.tryParse(x) != null) int.parse(x)],
        }),
      );
  }
}

Future<void> _pickReceipt(BuildContext ctx, Dio dio, ImageSource source, void Function(String? url, String? error) done, {void Function(ScalePhoto photo)? onFile}) async {
  try {
    final p = await takeScalePhoto(source: source);
    if (p == null) return;
    if (onFile != null) {
      onFile(p);
      if (ctx.mounted) done('picked', null);
      return;
    }
    final url = await uploadScalePhoto(dio, p);
    if (ctx.mounted) done(url, null);
  } catch (_) {
    if (ctx.mounted) done(null, 'Upload failed, try again');
  }
}

Future<void> _form(BuildContext context, WidgetRef ref, Tx t, String title, List<_F> fields, Future<String?> Function(Map<String, String>) submit, {void Function(ScalePhoto photo)? onFile}) {
  final values = {for (final f in fields) f.key: f.options?.first.$1 ?? f.initial};
  final ctl = {for (final f in fields) if (f.options == null && !f.photo) f.key: TextEditingController(text: f.initial)};
  final dio = ref.read(dioProvider);
  var busy = false;
  String? error;
  return showDialog<void>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setState) => AlertDialog(
        title: Text(title),
        content: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            for (final f in fields)
              if (f.photo)
                Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: Row(children: [
                    Expanded(child: Text(values[f.key]!.isEmpty ? t(f.ar, f.en) : t('تم رفع الصورة', 'Photo attached'))),
                    IconButton(
                      tooltip: t('كاميرا', 'Camera'),
                      icon: const Icon(Icons.photo_camera_outlined),
                      onPressed: busy ? null : () => _pickReceipt(ctx, dio, ImageSource.camera, (u, e) => setState(() {values[f.key] = u ?? values[f.key]!; error = e;}), onFile: onFile),
                    ),
                    IconButton(
                      tooltip: t('المعرض', 'Gallery'),
                      icon: const Icon(Icons.photo_library_outlined),
                      onPressed: busy ? null : () => _pickReceipt(ctx, dio, ImageSource.gallery, (u, e) => setState(() {values[f.key] = u ?? values[f.key]!; error = e;}), onFile: onFile),
                    ),
                  ]),
                )
              else if (f.options != null)
                DropdownButtonFormField<String>(
                  initialValue: values[f.key],
                  decoration: InputDecoration(labelText: t(f.ar, f.en)),
                  items: [for (final o in f.options!) DropdownMenuItem(value: o.$1, child: Text(o.$2))],
                  onChanged: (v) => values[f.key] = v ?? values[f.key]!,
                )
              else
                TextField(controller: ctl[f.key], keyboardType: f.number ? const TextInputType.numberWithOptions(decimal: true) : null, decoration: InputDecoration(labelText: t(f.ar, f.en))),
            if (error != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(error!, style: const TextStyle(color: Colors.red))),
          ]),
        ),
        actions: [
          TextButton(onPressed: busy ? null : () => Navigator.pop(ctx), child: Text(t('إلغاء', 'Cancel'))),
          FilledButton(
            onPressed: busy
                ? null
                : () async {
                    setState(() {
                      busy = true;
                      error = null;
                    });
                    final err = await submit({for (final f in fields) f.key: f.options != null || f.photo ? values[f.key]! : ctl[f.key]!.text.trim()});
                    if (!ctx.mounted) return;
                    if (err == null) {
                      Navigator.pop(ctx);
                      toast(context, t('تم', 'Done'));
                    } else {
                      setState(() {
                        busy = false;
                        error = err;
                      });
                    }
                  },
            child: Text(t('حفظ', 'Save')),
          ),
        ],
      ),
    ),
  );
}
