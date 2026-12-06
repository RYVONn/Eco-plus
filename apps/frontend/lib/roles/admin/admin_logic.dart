import 'package:dio/dio.dart';
import 'package:flutter/material.dart' show DateTimeRange;
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api.dart';
import '../../core/session.dart';
import '../../features/staff/scale_photo.dart' show ScalePhoto, gradeName;

import '../common/kit.dart' show txProvider;
import '../common/shift_format.dart';
import 'admin_data.dart';
import 'admin_pages_sys.dart';

/// An admin looking at someone else's account to help them. Every start is written to the audit log.
class SupportSession {
  const SupportSession(this.role, this.name, this.target);
  final String role;
  final Cell name;
  final String target;
}

class AdminState {
  const AdminState({this.page = 'overview', this.query = '', this.sel, this.support, this.audit = const [], this.live = const {}, this.range, this.accountRole});
  final String page, query;

  /// The days the data pages show. Null means today.
  final DateTimeRange? range;

  /// Which role the accounts page shows; null is everyone.
  final String? accountRole;

  /// "block:row" of the selected table row.
  final String? sel;
  final SupportSession? support;

  /// Entries added during this session, newest first: time, action in Arabic and English, target.
  final List<(String, Cell, String)> audit;

  /// Pages filled with real data. Pages not in here show the design samples.
  final Map<String, AdminPage> live;

  AdminState copyWith({Map<String, AdminPage>? live, String? page, String? query, Object? sel = _keep, Object? support = _keep, List<(String, Cell, String)>? audit, DateTimeRange? range, Object? accountRole = _keep}) => AdminState(
        page: page ?? this.page,
        query: query ?? this.query,
        sel: identical(sel, _keep) ? this.sel : sel as String?,
        support: identical(support, _keep) ? this.support : support as SupportSession?,
        audit: audit ?? this.audit,
        live: live ?? this.live,
        range: range ?? this.range,
        accountRole: identical(accountRole, _keep) ? this.accountRole : accountRole as String?,
      );
}

const Object _keep = Object();

final adminProvider = NotifierProvider<AdminNotifier, AdminState>(AdminNotifier.new);

class AdminNotifier extends Notifier<AdminState> {
  @override
  AdminState build() {
    final user = ref.read(sessionProvider).value;
    if (user != null && !user.isDemo) Future.microtask(refresh);
    return const AdminState();
  }

  bool get isReal {
    final user = ref.read(sessionProvider).value;
    return user != null && !user.isDemo;
  }

  DateTimeRange get range {
    final n = DateTime.now();
    return state.range ?? DateTimeRange(start: DateTime(n.year, n.month, n.day), end: DateTime(n.year, n.month, n.day));
  }

  static String ymd(DateTime d) => '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  Future<void> setRange(DateTimeRange r) async {
    state = state.copyWith(range: r);
    await refresh();
  }

  /// True when the ISO time from the server falls on one of the chosen days (local time).
  bool _inRange(Object? iso) {
    final d = DateTime.tryParse('$iso')?.toLocal();
    if (d == null) return true;
    final day = DateTime(d.year, d.month, d.day);
    final r = range;
    return !day.isBefore(r.start) && !day.isAfter(r.end);
  }

  List<Map<String, dynamic>> _users = const [];

  void setAccountRole(String? role) {
    state = state.copyWith(accountRole: role, sel: null);
    if (_users.isNotEmpty) state = state.copyWith(live: {...state.live, 'accounts': _accountsPage()});
  }

  AdminPage _accountsPage() {
    final role = state.accountRole;
    final users = role == null ? _users : _users.where((u) => u['role'] == role || (role == 'business' && u['role'] == 'business')).toList();
    final me = ref.read(sessionProvider).value?.id;
    return _with('accounts', [
      StatsBlock([
        (c('الحسابات', 'Accounts'), '${users.length}', ''),
        (c('نشطة', 'Active'), '${users.where((u) => u['isActive'] == true).length}', ''),
        (c('نقاط المواطنين', 'Citizen points'), '${users.fold<int>(0, (a, u) => a + ((u['points'] as num?)?.toInt() ?? 0))}', ''),
      ]),
      TableBlock(
        c('الحسابات', 'Accounts'),
        [c('الاسم', 'Name'), c('الدور', 'Role'), c('الإيميل', 'Email'), c('الموبايل', 'Phone'), c('النقاط', 'Points'), c('المستوى', 'Level'), c('الحالة', 'Status')],
        [2, 1.3, 2.6, 1.8, 1, 1.3, 1.2],
        [
          for (final u in users)
            [
              s('${u['name']}'),
              s('${u['role']}'),
              s('${u['email'] ?? '-'}'),
              s('${u['phone'] ?? '-'}'),
              s('${u['points'] ?? '-'}'),
              s('${u['level'] ?? '-'}'),
              u['isActive'] == true ? ok('نشط', 'Active') : bd('موقوف', 'Disabled'),
            ],
        ],
        keys: [for (final u in users) '${u['role']}'],
        ops: [
          for (final u in users)
            [
              if (u['points'] != null) RowOp(c('إضافة أو خصم نقاط', 'Add or take points'), '/admin/users/${u['id']}/points', null, [('points', c('النقاط (سالب للخصم)', 'Points (negative to take)'), ''), ('reason', c('السبب', 'Reason'), '')], 'POST'),
              if (u['id'] != me)
                u['isActive'] == true
                    ? RowOp(c('إيقاف الحساب', 'Disable account'), '/admin/users/${u['id']}', {'isActive': false})
                    : RowOp(c('تفعيل الحساب', 'Enable account'), '/admin/users/${u['id']}', {'isActive': true}),
            ],
        ],
      ),
    ]);
  }

  AdminPage pageFor(String id) => state.live[id] ?? adminPages.firstWhere((p) => p.id == id);
  AdminPage get current => pageFor(state.page);

  AdminPage _with(String id, List<Block> blocks) {
    final base = adminPages.firstWhere((p) => p.id == id);
    return AdminPage(id, base.title, base.sub, blocks, acts: base.acts);
  }

  static Cell _tone(String status) => switch (status) {
        'weighed' || 'delivered' || 'paid' => ok(status, status),
        'rejected' || 'cancelled' => bd(status, status),
        _ => wn(status, status),
      };

  /// Fills overview, pickups, orders and buyers from the backend. Other pages keep the design samples.
  Future<void> refresh() async {
    if (!isReal) return;
    final dio = ref.read(dioProvider);
    final live = <String, AdminPage>{};
    try {
      final ov = (await dio.get('/admin/overview', queryParameters: {'from': ymd(range.start), 'to': ymd(range.end)})).data as Map<String, dynamic>;
      final byMat = (ov['kgByMaterial'] as List).cast<Map<String, dynamic>>();
      String money(Object? v) => (v as num).toStringAsFixed(0);
      live['overview'] = _with('overview', [
        StatsBlock([
          (c('شحنات', 'Shipments'), '${ov['shipments']}', ''),
          (c('عملاء', 'Customers'), '${ov['customers']}', ''),
          (c('كجم اتوزنت', 'kg weighed'), (ov['totalKg'] as num).toStringAsFixed(1), ''),
          (c('سواقين اشتغلوا', 'Drivers worked'), '${ov['driversWorked']}', ''),
        ]),
        StatsBlock([
          (c('فلوس دخلت (جنيه)', 'Money in (EGP)'), money(ov['moneyIn']), ''),
          (c('فلوس خرجت للعملاء', 'Paid out to customers'), money(ov['moneyOut']), ''),
          (c('الربح التقريبي', 'Rough profit'), money(ov['profit']), ''),
        ]),
        if (byMat.isNotEmpty) BarsBlock(c('الكجم لكل خامة', 'kg per material'), [for (final r in byMat) (s('${r['material']}'), (r['kg'] as num).toDouble())]),
      ]);
    } catch (_) {}
    try {
      final q = {'from': ymd(range.start), 'to': ymd(range.end), 'limit': 50};
      final items = (((await dio.get('/receipts', queryParameters: q)).data as Map<String, dynamic>)['items'] as List).cast<Map<String, dynamic>>();
      final kg = items.where((r) => r['accepted'] == true).fold<num>(0, (a, r) => a + (num.tryParse('${r['weightKg']}') ?? 0));
      live['receipts'] = _with('receipts', [
        StatsBlock([(c('إيصالات', 'Receipts'), '${items.length}', ''), (c('كجم متقبّل', 'Accepted kg'), kg.toStringAsFixed(1), '')]),
        TableBlock(c('الإيصالات', 'Receipts'), [c('الرقم', 'Number'), c('العميل', 'Customer'), c('الوزن', 'Weight'), c('المبلغ', 'Amount'), c('الدفع', 'Paid')], [1.6, 2.4, 1.2, 1.4, 1.2], [
          for (final r in items)
            [
              s('${r['number']}'),
              s('${(r['customer'] as Map<String, dynamic>)['businessName'] ?? (r['customer'] as Map<String, dynamic>)['name']}'),
              s('${r['weightKg']}'),
              s(r['payoutEgp'] != null ? '${r['payoutEgp']}' : '${r['points']} pts'),
              r['accepted'] != true ? wn('مرفوضة', 'Rejected') : (r['paidAt'] != null ? ok('اتدفع', 'Paid') : s('-')),
            ],
        ]),
      ]);
    } catch (_) {}
    try {
      final q = {'from': ymd(range.start), 'to': ymd(range.end)};
      final rows = (((await dio.get('/admin/payroll', queryParameters: q)).data as Map<String, dynamic>)['rows'] as List).cast<Map<String, dynamic>>();
      num sum(String k) => rows.fold<num>(0, (a, r) => a + (r[k] as num));
      String m(num v) => v.toStringAsFixed(0);
      final modes = {'monthly': c('شهري', 'Monthly'), 'per_shift': c('بالوردية', 'Per shift'), 'per_kg': c('بالكيلو', 'Per kg')};
      live['payroll'] = _with('payroll', [
        StatsBlock([(c('المستحق', 'Due'), m(sum('due')), ''), (c('المدفوع', 'Paid'), m(sum('paid')), ''), (c('المتبقي', 'Remaining'), m(sum('remaining')), '')]),
        TableBlock(
          c('السواقين والموظفين', 'Drivers and employees'),
          [c('الاسم', 'Name'), c('الدور', 'Role'), c('النظام', 'Pay mode'), c('الأساس', 'Base'), c('مكافآت', 'Bonuses'), c('خصومات', 'Deductions'), c('المستحق', 'Due'), c('المدفوع', 'Paid')],
          [2, 1.2, 1.4, 1.2, 1.2, 1.2, 1.3, 1.3],
          [
            for (final r in rows)
              [s('${r['name']}'), s(r['role'] == 'driver' ? 'سواق' : 'موظف'), r['mode'] == null ? c('لسه', 'Not set') : (modes['${r['mode']}'] ?? s('${r['mode']}')), s(m(r['base'] as num)), s(m(r['bonus'] as num)), s(m(r['deduction'] as num)), s(m(r['due'] as num)), s(m(r['paid'] as num))],
          ],
          ops: [
            for (final r in rows)
              [
                RowOp(c('راتب شهري', 'Monthly salary'), '/admin/pay/${r['userId']}', {'mode': 'monthly'}, [('monthlySalary', c('الراتب الشهري (جنيه)', 'Monthly salary (EGP)'), '')], 'PUT'),
                RowOp(c('بالوردية', 'Per shift'), '/admin/pay/${r['userId']}', {'mode': 'per_shift'}, [('rate', c('السعر للوردية (جنيه)', 'Rate per shift (EGP)'), '')], 'PUT'),
                RowOp(c('بالكيلو', 'Per kg'), '/admin/pay/${r['userId']}', {'mode': 'per_kg'}, [('rate', c('السعر للكيلو (جنيه)', 'Rate per kg (EGP)'), '')], 'PUT'),
                RowOp(c('مكافأة', 'Bonus'), '/admin/pay/${r['userId']}/adjustments', {'kind': 'bonus'}, [('amount', c('المبلغ', 'Amount'), ''), ('reason', c('السبب', 'Reason'), '')], 'POST'),
                RowOp(c('خصم', 'Deduction'), '/admin/pay/${r['userId']}/adjustments', {'kind': 'deduction'}, [('amount', c('المبلغ', 'Amount'), ''), ('reason', c('السبب', 'Reason'), '')], 'POST'),
                RowOp(c('سجّل دفع (كاش)', 'Record payment (cash)'), '/admin/pay/${r['userId']}/payments', {'method': 'cash', 'from': q['from'], 'to': q['to']}, [('amount', c('المبلغ المدفوع', 'Amount paid'), '${r['remaining']}')], 'POST'),
              ],
          ],
        ),
      ]);
    } catch (_) {}
    try {
      final stock = (await dio.get('/warehouse/stock')).data as Map<String, dynamic>;
      final batches = ((await dio.get('/warehouse/batches', queryParameters: {'limit': 30})).data as Map<String, dynamic>)['items'] as List;
      final st = {'in_stock': ok('في المخزن', 'In stock'), 'reserved': wn('محجوزة', 'Reserved'), 'sold': bd('اتباعت', 'Sold')};
      live['warehouse'] = _with('warehouse', [
        StatsBlock([
          (c('كجم في المخزن', 'kg in stock'), num.parse('${stock['totalKg']}').toStringAsFixed(0), ''),
          (c('السعة', 'Capacity'), num.parse('${stock['capacityKg']}').toStringAsFixed(0), ''),
          (c('نسبة الامتلاء', 'Filled'), '${stock['usagePercent']}%', ''),
        ]),
        TableBlock(c('الدفعات', 'Batches'), [c('رقم', 'No.'), c('الخامة', 'Material'), c('كجم', 'kg'), c('الدرجة', 'Grade'), c('الحالة', 'Status')], [1, 2, 1.4, 1.4, 1.6], [
          for (final b in batches.cast<Map<String, dynamic>>())
            [s('${b['id']}'), s('${(b['materialType'] as Map?)?['name'] ?? ''}'), s(num.parse('${b['weightKg']}').toStringAsFixed(1)), s(gradeName('${b['grade']}', ar: true)), st['${b['status']}'] ?? s('${b['status']}')],
        ]),
      ]);
    } catch (_) {}
    try {
      final sh = (((await dio.get('/supplier-shipments', queryParameters: {'limit': 30})).data as Map<String, dynamic>)['items'] as List).cast<Map<String, dynamic>>();
      final ct = (((await dio.get('/supplier-contracts', queryParameters: {'limit': 30})).data as Map<String, dynamic>)['items'] as List).cast<Map<String, dynamic>>();
      final next = {'scheduled': 'picked_up', 'picked_up': null, 'weighed_at_pickup': 'delivered', 'delivered': null, 'weighed_at_factory': 'closed'};
      final nextLabel = {'picked_up': c('اتسلّمت من المورد', 'Picked up'), 'delivered': c('وصلت', 'Delivered'), 'closed': c('اقفل', 'Close')};
      live['purchases'] = _with('purchases', [
        StatsBlock([
          (c('شحنات', 'Shipments'), '${sh.length}', ''),
          (c('مفتوحة', 'Open'), '${sh.where((x) => x['status'] != 'closed' && x['status'] != 'cancelled').length}', ''),
          (c('عقود', 'Contracts'), '${ct.length}', ''),
        ]),
        TableBlock(c('الشحنات', 'Shipments'), [c('رقم', 'No.'), c('عقد', 'Contract'), c('الحالة', 'Status'), c('مخزن', 'Warehouse'), c('كجم للدفع', 'Payable kg'), c('أُدخلت المخزن', 'In stock')], [1, 1, 2, 1.2, 1.6, 1.4], [
          for (final x in sh) [s('${x['id']}'), s('${x['contractId']}'), s('${x['status']}'), s('${x['warehouseId'] ?? '-'}'), s('${x['payableKg'] ?? '-'}'), x['stockBatchId'] == null ? s('-') : ok('اه', 'Yes')],
        ], ops: [
          for (final x in sh) [if (next[x['status']] != null) RowOp(nextLabel[next[x['status']]]!, '/supplier-shipments/${x['id']}/status', {'status': next[x['status']]}, const [], 'PATCH')],
        ]),
        TableBlock(c('العقود', 'Contracts'), [c('رقم', 'No.'), c('المورد', 'Supplier'), c('الخامة', 'Material'), c('سعر الشراء/كجم', 'Buy price/kg'), c('سماحية %', 'Tolerance %'), c('دفع بعد (يوم)', 'Pay after (days)')], [1, 1.4, 1.4, 1.8, 1.4, 1.6], [
          for (final x in ct) [s('${x['id']}'), s('${x['businessUserId']}'), s('${x['materialTypeId']}'), s('${x['buyPricePerKg'] ?? '-'}'), s('${x['tolerancePct']}'), s('${x['paymentTermsDays']}')],
        ]),
      ]);
    } catch (_) {}
    try {
      final q = {'from': ymd(range.start), 'to': ymd(range.end)};
      final ov = (await dio.get('/admin/overview', queryParameters: q)).data as Map<String, dynamic>;
      final fin = (await dio.get('/admin/finance', queryParameters: q)).data as Map<String, dynamic>;
      final byMat = (ov['kgByMaterial'] as List).cast<Map<String, dynamic>>();
      final byCat = (fin['expensesByCategory'] as List).cast<Map<String, dynamic>>();
      final costs = fin['costs'] as Map<String, dynamic>;
      String m(num v) => v.toStringAsFixed(0);
      live['reports'] = _with('reports', [
        StatsBlock([
          (c('كجم اتوزنت', 'kg weighed'), (ov['totalKg'] as num).toStringAsFixed(1), ''),
          (c('شحنات', 'Shipments'), '${ov['shipments']}', ''),
          (c('عملاء', 'Customers'), '${ov['customers']}', ''),
        ]),
        StatsBlock([
          (c('الدخل', 'Income'), m(fin['income'] as num), ''),
          (c('التكاليف', 'Costs'), m(costs['total'] as num), ''),
          (c('الربح', 'Profit'), m(fin['profit'] as num), ''),
        ]),
        if (byMat.isNotEmpty) BarsBlock(c('الكجم لكل خامة', 'kg per material'), [for (final r in byMat) (s('${r['material']}'), (r['kg'] as num).toDouble())]),
        if (byCat.isNotEmpty) BarsBlock(c('المصروفات حسب النوع', 'Expenses by category'), [for (final r in byCat) (s('${r['category']}'), (r['total'] as num).toDouble())]),
      ]);
    } catch (_) {}
    try {
      final tips = ((await dio.get('/admin/tips')).data as List).cast<Map<String, dynamic>>();
      final aud = {'all': c('الكل', 'Everyone'), 'citizen': c('مواطنين', 'Citizens'), 'business': c('كافيهات', 'Cafés')};
      live['settings'] = _with('settings', [
        ...adminPages.firstWhere((p) => p.id == 'settings').blocks,
        TableBlock(
          c('النصايح اللي بتظهر في التطبيق', 'Tips shown in the app'),
          [c('العنوان', 'Title'), c('النص', 'Text'), c('لمين', 'For'), c('الحالة', 'Status')],
          [2, 4, 1.4, 1.2],
          [
            for (final x in tips) [s('${x['title']}'), s('${x['body']}'), aud['${x['audience']}'] ?? s('${x['audience']}'), x['isActive'] == true ? ok('ظاهرة', 'Visible') : bd('مخفية', 'Hidden')],
          ],
          ops: [
            for (final x in tips)
              [x['isActive'] == true ? RowOp(c('إخفاء', 'Hide'), '/admin/tips/${x['id']}', {'isActive': false}) : RowOp(c('إظهار', 'Show'), '/admin/tips/${x['id']}', {'isActive': true})],
          ],
        ),
      ]);
    } catch (_) {}
    try {
      final q = {'from': ymd(range.start), 'to': ymd(range.end)};
      final fin = (await dio.get('/admin/finance', queryParameters: q)).data as Map<String, dynamic>;
      final ex = ((await dio.get('/admin/expenses', queryParameters: q)).data as Map<String, dynamic>)['items'] as List;
      final costs = fin['costs'] as Map<String, dynamic>;
      String m(Object? v) => (v as num).toStringAsFixed(0);
      final cat = {'electricity': c('كهربا', 'Electricity'), 'fuel': c('بنزين وسولار', 'Fuel'), 'rent': c('إيجار', 'Rent'), 'salaries': c('مرتبات', 'Salaries'), 'maintenance': c('صيانة', 'Maintenance'), 'other': c('أخرى', 'Other')};
      live['finance'] = _with('finance', [
        StatsBlock([
          (c('الدخل (فواتير اتدفعت)', 'Income (paid invoices)'), m(fin['income']), ''),
          (c('إجمالي المصروفات', 'Total costs'), m(costs['total']), ''),
          (c('الربح', 'Profit'), m(fin['profit']), ''),
        ]),
        StatsBlock([
          (c('دفعات للموردين', 'Paid to suppliers'), m(costs['suppliers']), ''),
          (c('دفعات للعملاء', 'Paid to customers'), m(costs['customers']), ''),
          (c('مصروفات تشغيل', 'Operating expenses'), m(costs['expenses']), ''),
        ]),
        TableBlock(c('المصروفات', 'Expenses'), [c('التاريخ', 'Date'), c('النوع', 'Category'), c('المبلغ', 'Amount'), c('الدفع', 'Method'), c('ملاحظة', 'Note')], [1.6, 1.6, 1.4, 1.4, 3], [
          for (final e in ex.cast<Map<String, dynamic>>())
            [s('${e['spentOn']}'.substring(0, 10)), cat[e['category']] ?? s('${e['category']}'), s('${e['amount']}'), s('${e['method'] ?? '-'}'), s('${e['note'] ?? ''}')],
        ]),
      ]);
    } catch (_) {}
    try {
      final lv = ((await dio.get('/admin/live')).data as Map<String, dynamic>)['items'] as List;
      final routes = lv.cast<Map<String, dynamic>>();
      final pts = <MapPoint>[];
      for (final r in routes) {
        final pos = r['position'] as Map<String, dynamic>?;
        final nx = r['next'] as Map<String, dynamic>?;
        if (pos != null) pts.add(MapPoint((pos['lat'] as num).toDouble(), (pos['lng'] as num).toDouble(), '${r['driver']} · ${r['plate']}', true));
        if (nx != null) pts.add(MapPoint((nx['lat'] as num).toDouble(), (nx['lng'] as num).toDouble(), '${nx['customer']} · ${nx['governorate']}', false));
      }
      live['live'] = _with('live', [
        MapBlock(c('الخريطة', 'Map'), points: pts),
        TableBlock(c('المسارات النشطة', 'Active routes'), [c('السواق', 'Driver'), c('المحافظة', 'Governorate'), c('الوجهة الجاية', 'Next stop'), c('الحمولة', 'Cargo')], [2, 1.6, 3, 2.4], [
          for (final r in routes)
            [
              s('${r['driver']} · ${r['plate']}'),
              s('${r['governorate'] ?? '-'}'),
              s(r['next'] == null ? '-' : '${(r['next'] as Map<String, dynamic>)['customer']} · ${(r['next'] as Map<String, dynamic>)['governorate']}'),
              s('${r['collected']}/${r['stops']} ${((r['cargoContents'] as List?) ?? const []).join('، ')}'),
            ],
        ]),
      ]);
    } catch (_) {}
    try {
      final rows = (((await dio.get('/shipments', queryParameters: {'limit': 50})).data as Map<String, dynamic>)['items'] as List).where((r) => _inRange((r as Map<String, dynamic>)['createdAt'])).toList();
      final extra = <int, Map<String, dynamic>>{};
      try {
        final pk = (await dio.get('/admin/pickups', queryParameters: {'from': ymd(range.start), 'to': ymd(range.end)})).data as Map<String, dynamic>;
        for (final x in (pk['items'] as List).cast<Map<String, dynamic>>()) {
          extra[x['id'] as int] = x;
        }
      } catch (_) {}
      live['pickups'] = _with('pickups', [
        TableBlock(c('الاستلامات', 'Pickups'), [c('الرقم', 'ID'), c('العميل', 'Customer'), c('السواق', 'Driver'), c('الخامة', 'Category'), c('الكجم', 'kg'), c('الحالة', 'Status')], [1, 2, 2, 2, 1, 2], [
          for (final r in rows.cast<Map<String, dynamic>>())
            [
              s('#${r['id']}'),
              s('${extra[r['id']]?['customer'] ?? (r['sourceType'] == 'business' ? 'بيزنس' : 'مواطن')}'),
              s('${extra[r['id']]?['driver'] ?? '-'}'),
              s('${extra[r['id']]?['category'] ?? '-'}'),
              s('${(r['weighing'] as Map<String, dynamic>?)?['actualWeightKg'] ?? '-'}'),
              _tone('${r['status']}'),
            ],
        ], photos: [
          for (final r in rows.cast<Map<String, dynamic>>()) (((r['request'] as Map<String, dynamic>?)?['scan']) as Map<String, dynamic>?)?['imageUrl'] as String?,
        ], extraPhotos: [
          for (final r in rows.cast<Map<String, dynamic>>()) ((((r['request'] as Map<String, dynamic>?)?['scan']) as Map<String, dynamic>?)?['extraImageUrls'] as List? ?? const []).whereType<String>().toList(),
        ], photoTypes: [
          for (final r in rows.cast<Map<String, dynamic>>()) _photoTypesOf(((r['request'] as Map<String, dynamic>?)?['scan']) as Map<String, dynamic>?),
        ], facts: [
          for (final r in rows.cast<Map<String, dynamic>>())
            [
              if (extra[r['id']] != null) ...[
                (c('العميل', 'Customer'), s('${extra[r['id']]!['customer']}')),
                (c('السواق', 'Driver'), s('${extra[r['id']]!['driver'] ?? '-'}')),
                (c('كود QR', 'QR code'), s('${extra[r['id']]!['qrCode']}')),
                (c('المحافظة', 'Governorate'), s('${extra[r['id']]!['governorate']}')),
              ],
              ..._bagFacts(r),
            ],
        ]),
      ]);
    } catch (_) {}
    try {
      final rows = (((await dio.get('/orders', queryParameters: {'limit': 50})).data as Map<String, dynamic>)['items'] as List).where((r) => _inRange((r as Map<String, dynamic>)['orderedAt'])).toList();
      live['orders'] = _with('orders', [
        TableBlock(c('الطلبات', 'Orders'), [c('الرقم', 'ID'), c('المصنع', 'Factory'), c('الكجم', 'kg'), c('الحالة', 'Status')], [1.5, 3, 1.5, 2], [
          for (final r in rows.cast<Map<String, dynamic>>())
            [
              s('#${r['id']}'),
              s('${(r['factory'] as Map<String, dynamic>?)?['name'] ?? '-'}'),
              s(((r['items'] as List? ?? const []).cast<Map<String, dynamic>>().fold(0.0, (a, i) => a + (double.tryParse('${i['quantityKg']}') ?? 0))).toStringAsFixed(1)),
              _tone('${r['status']}'),
            ],
        ], ops: [
          for (final r in rows.cast<Map<String, dynamic>>())
            switch ('${r['status']}') {
              'placed' => [RowOp(c('تأكيد', 'Confirm'), '/orders/${r['id']}/confirm'), RowOp(c('إلغاء', 'Cancel'), '/orders/${r['id']}/cancel')],
              'confirmed' => [RowOp(c('إرسال', 'Dispatch'), '/orders/${r['id']}/dispatch'), RowOp(c('إلغاء', 'Cancel'), '/orders/${r['id']}/cancel')],
              'dispatched' => [RowOp(c('تسليم', 'Deliver'), '/orders/${r['id']}/deliver')],
              _ => const <RowOp>[],
            },
        ]),
      ]);
    } catch (_) {}
    try {
      final rows = (((await dio.get('/invoices', queryParameters: {'limit': 50})).data as Map<String, dynamic>)['items'] as List).where((r) => _inRange((r as Map<String, dynamic>)['issuedAt'])).toList();
      final inv = TableBlock(c('الفواتير', 'Invoices'), [c('الرقم', 'No.'), c('الطلب', 'Order'), c('الإجمالي', 'Total'), c('الحالة', 'Status')], [2, 1.5, 2, 2], [
        for (final r in rows.cast<Map<String, dynamic>>()) [s('${r['number']}'), s('#${r['orderId']}'), s('${r['total']}'), _tone('${r['status']}')],
      ], ops: [
        for (final r in rows.cast<Map<String, dynamic>>()) '${r['status']}' == 'paid' ? const <RowOp>[] : [RowOp(c('تسجيل الدفع', 'Mark paid'), '/invoices/${r['id']}/pay')],
      ]);
      final base = live['orders'] ?? _with('orders', const []);
      live['orders'] = _with('orders', [...base.blocks, inv]);
    } catch (_) {}
    try {
      final rows = (((await dio.get('/admin/contact-messages', queryParameters: {'limit': 50})).data as Map<String, dynamic>)['items'] as List).where((r) => _inRange((r as Map<String, dynamic>)['createdAt'])).toList();
      live['support'] = _with('support', [
        TableBlock(c('الرسائل والبلاغات', 'Messages and reports'), [c('الوقت', 'Time'), c('من', 'From'), c('التواصل', 'Contact'), c('الرسالة', 'Message')], [1.6, 1.6, 1.8, 4], [
          for (final r in rows.cast<Map<String, dynamic>>())
            [
              s('${r['createdAt']}'.replaceFirst('T', ' ').substring(0, 16)),
              s('${r['name']}'),
              s('${r['contact']}'),
              s('${r['message']}'),
            ],
        ], facts: [
          for (final r in rows.cast<Map<String, dynamic>>())
            [
              (c('الاسم', 'Name'), s('${r['name']}')),
              (c('التواصل', 'Contact'), s('${r['contact']}')),
              (c('الرسالة', 'Message'), s('${r['message']}')),
            ],
        ]),
      ]);
    } catch (_) {}
    try {
      final rows = (((await dio.get('/admin/audit', queryParameters: {'limit': 50})).data as Map<String, dynamic>)['items'] as List).where((r) => _inRange((r as Map<String, dynamic>)['createdAt'])).toList();
      live['audit'] = _with('audit', [
        TableBlock(c('سجل المراجعة', 'Audit log'), [c('الوقت', 'Time'), c('من', 'By'), c('الإجراء', 'Action'), c('الحساب', 'Account')], [2, 2, 3, 2], [
          for (final r in rows.cast<Map<String, dynamic>>())
            [
              s('${r['createdAt']}'.replaceFirst('T', ' ').substring(0, 16)),
              s('${(r['actor'] as Map<String, dynamic>?)?['name'] ?? '-'}'),
              s('${r['action']}'),
              s('${(r['target'] as Map<String, dynamic>?)?['name'] ?? '-'}'),
            ],
        ]),
      ]);
    } catch (_) {}
    try {
      final al = ((await dio.get('/admin/alerts')).data as Map<String, dynamic>)['items'] as List;
      final base = live['overview'] ?? _with('overview', const []);
      live['overview'] = _with('overview', [
        ...base.blocks,
        StatsBlock([
          (c('تنبيهات', 'Alerts'), '${al.length}', ''),
        ]),
        if (al.isNotEmpty)
          TableBlock(c('تنبيهات', 'Alerts'), [c('النوع', 'Type'), c('العدد', 'Count')], [4, 1], [
            for (final a in al.cast<Map<String, dynamic>>()) [Cell('${a['type']}', '${a['type']}', tone: a['severity'] == 'bad' ? 'bad' : 'warn'), s('${a['count']}')],
          ]),
      ]);
    } catch (_) {}
    try {
      final rows = ((await dio.get('/factories', queryParameters: {'limit': 50})).data as Map<String, dynamic>)['items'] as List;
      final fac = rows.cast<Map<String, dynamic>>().take(20).toList();
      final mats = ((await dio.get('/materials')).data as List).cast<Map<String, dynamic>>();
      final matIds = mats.map((m) => '${m['id']} ${m['name']}').join('، ');
      final facts = <List<(Cell, Cell)>>[];
      final ops = <List<RowOp>>[];
      for (final f in fac) {
        final lines = <(Cell, Cell)>[];
        final rowOps = <RowOp>[];
        try {
          final sm = (await dio.get('/factories/${f['id']}/summary')).data as Map<String, dynamic>;
          final cs = ((await dio.get('/factory-contracts', queryParameters: {'factoryId': f['id'], 'limit': 50})).data as Map<String, dynamic>)['items'] as List;
          lines.addAll([
            (c('الطلبات (مفتوحة)', 'Orders (open)'), s('${sm['orders']} (${sm['openOrders']})')),
            (c('كجم اتسلّمت', 'Delivered kg'), s('${sm['deliveredKg']}')),
            (c('اشترى بقيمة', 'Bought for'), s('${sm['boughtAmount']}')),
            (c('اتدفع', 'Paid'), s('${sm['paidAmount']}')),
            (c('لسه عليه', 'Still owes'), s('${sm['unpaidAmount']}')),
          ]);
          for (final k in cs.cast<Map<String, dynamic>>()) {
            final on = k['isActive'] == true;
            final per = k['period'] == 'weekly' ? c('أسبوع', 'week') : c('شهر', 'month');
            lines.add((c('عقد #${k['id']}${on ? '' : ' (انتهى)'}', 'Contract #${k['id']}${on ? '' : ' (ended)'}'), Cell('${(k['materialType'] as Map<String, dynamic>)['name']} · ${k['kgPerPeriod']} كجم/${per.ar} · ${k['pricePerKg']}', '${(k['materialType'] as Map<String, dynamic>)['name']} · ${k['kgPerPeriod']} kg/${per.en} · ${k['pricePerKg']}')));
            if (on) rowOps.add(RowOp(c('إنهاء عقد #${k['id']}', 'End contract #${k['id']}'), '/factory-contracts/${k['id']}/end', null, null, 'POST'));
          }
        } catch (_) {}
        for (final period in ['monthly', 'weekly']) {
          rowOps.add(RowOp(
            period == 'monthly' ? c('عقد شهري جديد', 'New monthly contract') : c('عقد أسبوعي جديد', 'New weekly contract'),
            '/factory-contracts',
            {'factoryId': f['id'], 'period': period, 'startsAt': DateTime.now().toUtc().toIso8601String()},
            [('materialTypeId', Cell('رقم الخامة ($matIds)', 'Material id ($matIds)'), ''), ('kgPerPeriod', c('الكمية كجم', 'Quantity kg'), ''), ('pricePerKg', c('السعر/كجم', 'Price per kg'), '')],
            'POST',
          ));
        }
        facts.add(lines);
        ops.add(rowOps);
      }
      live['buyers'] = _with('buyers', [
        TableBlock(c('المصانع', 'Factories'), [c('الرقم', 'ID'), c('الاسم', 'Name')], [1.5, 4], [
          for (final r in fac) [s('#${r['id']}'), s('${r['name']}')],
        ], facts: facts, ops: ops),
      ]);
    } catch (_) {}
    try {
      final users = <Map<String, dynamic>>[];
      int? cursor;
      for (var i = 0; i < 6; i++) {
        final page = (await dio.get('/admin/users', queryParameters: {'limit': 50, 'cursor': ?cursor})).data as Map<String, dynamic>;
        users.addAll((page['items'] as List).cast<Map<String, dynamic>>());
        cursor = (page['nextCursor'] as num?)?.toInt();
        if (cursor == null) break;
      }
      _users = users;
      live['accounts'] = _accountsPage();
    } catch (_) {}
    try {
      final mats = ((await dio.get('/materials')).data as List).cast<Map<String, dynamic>>();
      final lvls = ((await dio.get('/admin/levels')).data as List).cast<Map<String, dynamic>>();
      String n(Object? v) => '${v ?? ''}';
      live['pricing'] = _with('pricing', [
        TableBlock(c('الخامات والأسعار', 'Materials and prices'), [c('الخامة', 'Material'), c('السعر/كجم', 'Price/kg'), c('معامل النقاط', 'Points factor'), c('الحالة', 'Status')], [2.4, 1.6, 1.6, 1.6], [
          for (final m in mats) [s(n(m['name'])), s(n(m['pricePerKg'])), s(n(m['pointFactor'])), m['isActive'] == true ? ok('شغالة', 'Active') : wn('موقوفة', 'Inactive')],
        ], ops: [
          for (final m in mats)
            [
              RowOp(c('تعديل السعر والمعامل', 'Edit price and factor'), '/materials/${m['id']}', null, [('pricePerKg', c('السعر/كجم', 'Price per kg'), n(m['pricePerKg'])), ('pointFactor', c('معامل النقاط', 'Points factor'), n(m['pointFactor']))]),
              RowOp(m['isActive'] == true ? c('إيقاف الخامة', 'Deactivate') : c('تفعيل الخامة', 'Activate'), '/materials/${m['id']}', {'isActive': m['isActive'] != true}),
            ],
        ]),
        TableBlock(c('مضاعف المستوى', 'Level multiplier'), [c('المستوى', 'Level'), c('من نقطة', 'From points'), c('المضاعف', 'Multiplier')], [2, 2, 2], [
          for (final l in lvls) [s(n(l['name'])), s(n(l['minPoints'])), s(n(l['multiplier']))],
        ], ops: [
          for (final l in lvls) [RowOp(c('تعديل المضاعف', 'Edit multiplier'), '/admin/levels/${l['id']}', null, [('multiplier', c('المضاعف', 'Multiplier'), n(l['multiplier'])), ('minPoints', c('من نقطة', 'From points'), n(l['minPoints']))])],
        ]),
      ]);
    } catch (_) {}
    try {
      final shifts = _items((await dio.get('/admin/shifts', queryParameters: {'limit': 50})).data);
      final tx = ref.read(txProvider);
      live['shifts'] = _with('shifts', [
        TableBlock(c('الورديات', 'Shifts'), [c('السواق', 'Driver'), c('التاريخ', 'Date'), c('من', 'From'), c('إلى', 'To'), c('المحطات', 'Stops'), c('الحالة', 'Status')], [2, 1.6, 1, 1, 1.2, 1.4], [
          for (final r in shifts)
            [
              s('${(r['driver'] as Map?)?['name'] ?? ''}'),
              s(dayOf(r['routeDate'])),
              s(hhmm(r['startedAt'])),
              s(hhmm(r['finishedAt'])),
              s('${(r['totals'] as Map)['collected']} / ${(r['totals'] as Map)['stops']}'),
              r['status'] == 'done' ? ok('اتقفلت', 'Closed') : wn('شغالة', 'Running'),
            ],
        ], facts: [
          for (final r in shifts)
            [
              (c('العربية', 'Vehicle'), s('${(r['vehicle'] as Map)['plate']}')),
              (c('المدة', 'Duration'), s(durationText(tx, r['durationMinutes']))),
              (c('الوزن', 'Weighed'), s('${(r['totals'] as Map)['weighedKg']} kg')),
              for (final st in (r['stops'] as List).cast<Map<String, dynamic>>())
                (s('${st['stopOrder']}. ${st['qrCode']}'), s([for (final l in stopLines(tx, st)) '${l.$1}: ${l.$2}'].join('\n'))),
            ],
        ]),
      ]);
    } catch (_) {}
    try {
      final drivers = _items((await dio.get('/drivers', queryParameters: {'limit': 50})).data);
      final vehicles = _items((await dio.get('/vehicles', queryParameters: {'limit': 50})).data);
      final routes = _items((await dio.get('/routes', queryParameters: {'limit': 30})).data);
      String n(Object? v) => '${v ?? ''}';
      Map? user(Map<String, dynamic> d) => d['user'] as Map?;
      live['drivers'] = _with('drivers', [
        StatsBlock([
          (c('سواقين', 'Drivers'), '${drivers.length}', ''),
          (c('عربيات', 'Vehicles'), '${vehicles.length}', ''),
          (c('مسارات', 'Routes'), '${routes.length}', ''),
        ]),
        TableBlock(c('السواقين', 'Drivers'), [c('الاسم', 'Name'), c('الموبايل', 'Phone'), c('الرخصة', 'Licence'), c('الحالة', 'Status')], [2, 2, 2, 1.6], [
          for (final d in drivers) [s(n(user(d)?['name'])), s(n(user(d)?['phone'])), s(n(d['licenseNo'])), d['status'] == 'available' ? ok('متاح', 'Available') : wn('خارج الخدمة', 'Off duty')],
        ]),
        TableBlock(c('العربيات', 'Vehicles'), [c('اللوحة', 'Plate'), c('النوع', 'Type'), c('الحمولة كجم', 'Capacity kg'), c('الحالة', 'Status')], [2, 2, 1.6, 1.6], [
          for (final v in vehicles) [s(n(v['plate'])), s(n(v['type'])), s(n(v['capacityKg'])), v['isActive'] == true ? ok('شغالة', 'Active') : wn('موقوفة', 'Inactive')],
        ], ops: [
          for (final v in vehicles) [RowOp(v['isActive'] == true ? c('إيقاف العربية', 'Deactivate') : c('تفعيل العربية', 'Activate'), '/vehicles/${v['id']}', {'isActive': v['isActive'] != true})],
        ]),
        TableBlock(c('المسارات', 'Routes'), [c('الرقم', 'ID'), c('التاريخ', 'Date'), c('السواق', 'Driver'), c('الشحنات', 'Stops'), c('الحالة', 'Status')], [1, 1.6, 2, 1, 1.6], [
          for (final r in routes) [s('#${r['id']}'), s(n(r['routeDate']).split('T').first), s(n(((r['driver'] as Map?)?['user'] as Map?)?['name'])), s('${(r['stops'] as List? ?? const []).length}'), r['status'] == 'done' ? ok('خلص', 'Done') : wn(r['status'] == 'in_progress' ? 'شغال' : 'مخطط', r['status'] == 'in_progress' ? 'In progress' : 'Planned')],
        ], ops: [
          for (final r in routes) [if (r['status'] == 'planned') RowOp(c('إلغاء المسار', 'Cancel route'), '/routes/${r['id']}', null, null, 'DELETE')],
        ]),
      ]);
    } catch (_) {}
    try {
      final unpaidRes = (await dio.get('/admin/payouts', queryParameters: {'status': 'unpaid', 'limit': 30})).data;
      final unpaid = _items(unpaidRes);
      final receipts = _items((await dio.get('/receipts', queryParameters: {'limit': 30})).data);
      String n(Object? v) => '${v ?? ''}';
      String who(Map<String, dynamic> x) {
        final u = (((x['shipment'] as Map?)?['request'] as Map?)?['scan'] as Map?)?['user'] as Map?;
        return n((u?['businessProfile'] as Map?)?['businessName'] ?? u?['name']);
      }
      live['ledger'] = _with('ledger', [
        StatsBlock([
          (c('مستحق دفعه', 'Cash due'), '${(unpaidRes as Map)['totalEgp']} EGP', ''),
          (c('إيصالات', 'Receipts'), '${receipts.length}', ''),
        ]),
        TableBlock(c('مبالغ لسه ما اتدفعتش', 'Unpaid payouts'), [c('الإيصال', 'Receipt'), c('العميل', 'Customer'), c('الوزن كجم', 'Weight kg'), c('المبلغ', 'Amount')], [1.6, 2.4, 1.4, 1.6], [
          for (final p in unpaid) [s('RC-${'${p['id']}'.padLeft(6, '0')}'), s(who(p)), s(n(p['actualWeightKg'])), s('${n(p['payout'])} EGP')],
        ], ops: [
          for (final p in unpaid) [RowOp(c('اتدفع', 'Mark paid'), '/admin/payouts/${p['id']}/pay')],
        ]),
        TableBlock(c('الإيصالات', 'Receipts'), [c('الرقم', 'Number'), c('العميل', 'Customer'), c('الخامة', 'Material'), c('الوزن كجم', 'Weight kg'), c('القيمة', 'Value')], [1.6, 2.2, 1.6, 1.4, 1.6], [
          for (final r in receipts) [s(n(r['number'])), s(n((r['customer'] as Map?)?['businessName'] ?? (r['customer'] as Map?)?['name'])), s(n(r['material'])), s(n(r['weightKg'])), s(r['payoutEgp'] != null ? '${n(r['payoutEgp'])} EGP${r['paidAt'] != null ? ' ✓' : ''}' : '${n(r['points'])} pts')],
        ]),
      ]);
    } catch (_) {}
    try {
      final rows = _items((await dio.get('/admin/alert-settings')).data);
      String n(Object? v) => '${v ?? ''}';
      live['settings'] = _with('settings', [
        TableBlock(c('قواعد التنبيه', 'Alert rules'), [c('القاعدة', 'Rule'), c('الرقم', 'Value'), c('الافتراضي', 'Default'), c('الحالة', 'Status')], [3, 1.4, 1.4, 1.4], [
          for (final r in rows) [s(n(r['label'] ?? r['rule'])), s('${n(r['threshold'])} ${n(r['unit'])}'.trim()), s(n(r['defaultThreshold'])), r['enabled'] == true ? ok('شغالة', 'On') : wn('مقفولة', 'Off')],
        ], ops: [
          for (final r in rows)
            [
              RowOp(r['enabled'] == true ? c('قفل القاعدة', 'Turn off') : c('تشغيل القاعدة', 'Turn on'), '/admin/alert-settings/${r['rule']}', {'enabled': r['enabled'] != true}, null, 'PUT'),
              if (r['threshold'] != null) RowOp(c('تغيير الرقم', 'Change value'), '/admin/alert-settings/${r['rule']}', null, [('threshold', c('الرقم', 'Value'), n(r['threshold']))], 'PUT'),
            ],
        ]),
      ]);
    } catch (_) {}
    try {
      final d = (await dio.get('/admin/ai/dataset')).data as Map<String, dynamic>;
      String n(Object? v) => '${v ?? ''}';
      final agree = d['aiAgreement'] as Map<String, dynamic>;
      final cls = (d['perClass'] as List).cast<Map<String, dynamic>>();
      const names = {'plastic': ('بلاستيك', 'Plastic'), 'paper': ('ورق', 'Paper'), 'cardboard': ('كرتون', 'Cardboard'), 'glass': ('زجاج', 'Glass'), 'metal': ('معادن', 'Metal'), 'mixed': ('مخلوط', 'Mixed'), 'other': ('حاجة تانية', 'Other')};
      live['ai'] = _with('ai', [
        StatsBlock([
          (c('صور (وافقوا على التدريب)', 'Photos (agreed to training)'), n(d['photos']), ''),
          (c('اتسمّى', 'Labelled'), n(d['labeled']), ''),
          (c('توافق الـAI مع التسمية', 'AI matched the label'), agree['rate'] == null ? '-' : '${((agree['rate'] as num) * 100).round()}%', ''),
        ]),
        CardsBlock(c('إيه هي داتا الـAI؟', 'What is the AI data?'), [
          (c('الصور', 'Photos'), c('صور الشنط اللي المستخدمين وافقوا إنها تتستخدم لتدريب الموديل.', 'Bag photos users agreed to share for training the model.'), ''),
          (c('التسمية', 'Labelling'), c('إنت بتحدد الخامة الصح لكل صورة، والموديل بيتعلم منها.', 'You pick the right material for each photo; the model learns from it.'), ''),
          (c('تدريب / تحقق / اختبار', 'Train / Val / Test'), c('الصورة بتروح لواحدة من التلاتة تلقائيًا وبشكل ثابت: التدريب للتعلّم، التحقق للضبط، الاختبار لقياس الدقة ومبيتغيرش.', 'Each photo lands in one of three sets, fixed by its id: training to learn, validation to tune, test to measure accuracy and never changes.'), ''),
          (c('توافق الـAI', 'AI agreement'), c('نسبة الصور اللي تخمين الـAI فيها طلع زي تسميتك. كل ما زادت، الموديل أدق.', 'How often the AI guess matched your label. Higher means a better model.'), ''),
          (c('الهدف', 'Target'), c('رقم مبدئي لعدد الصور لكل خامة لحد ما التجربة الفعلية تحدد الرقم الحقيقي.', 'A placeholder number of photos per class until the pilot sets the real one.'), ''),
        ]),
        TableBlock(c('لكل خامة (الهدف ${(d['targets'] as Map)['perClass']} صورة)', 'Per class (target ${(d['targets'] as Map)['perClass']} photos)'), [c('الخامة', 'Class'), c('الكل', 'Total'), c('تدريب', 'Train'), c('تحقق', 'Val'), c('اختبار', 'Test'), c('ناقص', 'Missing')], [2, 1, 1, 1, 1, 1], [
          for (final k in cls) [Cell(names['${k['label']}']?.$1 ?? n(k['label']), names['${k['label']}']?.$2 ?? n(k['label'])), s(n(k['total'])), s(n(k['train'])), s(n(k['val'])), s(n(k['test'])), (k['missing'] as num) > 0 ? wn(n(k['missing']), n(k['missing'])) : ok('0', '0')],
        ]),
      ]);
    } catch (_) {}
    if (live.isNotEmpty) state = state.copyWith(live: {...state.live, ...live});
  }

  void openPage(String id) => state = state.copyWith(page: id, query: '', sel: null);
  void setQuery(String q) => state = state.copyWith(query: q, sel: null);
  /// Runs a write action on the backend, reloads the pages and returns an error text, or null on success.
  Future<String?> act(RowOp op, [Map<String, dynamic>? body]) async {
    try {
      final dio = ref.read(dioProvider);
      final data = op.body == null && body == null ? null : <String, dynamic>{...?op.body, ...?body};
      if (op.method == 'PUT') {
        await dio.put(op.path, data: data);
      } else if (op.method == 'POST') {
        data == null ? await dio.post(op.path) : await dio.post(op.path, data: data);
      } else if (op.method == 'DELETE') {
        await dio.delete(op.path);
      } else {
        data == null ? await dio.post(op.path) : await dio.patch(op.path, data: data);
      }
    } on DioException catch (e) {
      final data = e.response?.data;
      return data is Map ? '${data['message'] ?? 'Error'}' : 'Error';
    }
    await refresh();
    state = state.copyWith(sel: null);
    return null;
  }

  /// Uploads a file with its fields (a signed weigh slip) and reloads.
  Future<String?> sendFile(String path, Map<String, String> fields, ScalePhoto file) async {
    try {
      await ref.read(dioProvider).post(path, data: FormData.fromMap({...fields, 'file': MultipartFile.fromBytes(file.bytes, filename: file.name)}));
    } on DioException catch (e) {
      return _message(e);
    }
    await refresh();
    return null;
  }

  /// Sends a create request (vehicle, route, material, factory) and reloads. Returns an error text, or null on success.
  Future<String?> send(String path, Map<String, dynamic> body) async {
    try {
      await ref.read(dioProvider).post(path, data: body);
    } on DioException catch (e) {
      return _message(e);
    }
    await refresh();
    return null;
  }

  /// Active drivers and vehicles as (id, label) pairs for the new-route form.
  Future<({List<(String, String)> drivers, List<(String, String)> vehicles})> routeOptions() async {
    final dio = ref.read(dioProvider);
    final drivers = _items((await dio.get('/drivers', queryParameters: {'limit': 50})).data);
    final vehicles = _items((await dio.get('/vehicles', queryParameters: {'limit': 50})).data);
    return (
      drivers: [for (final d in drivers) if ((d['user'] as Map?)?['isActive'] != false) ('${d['userId']}', '${(d['user'] as Map?)?['name'] ?? ''} #${d['userId']}')],
      vehicles: [for (final v in vehicles) if (v['isActive'] != false) ('${v['id']}', '${v['plate']} · ${v['capacityKg']} kg')],
    );
  }

  static List<Map<String, dynamic>> _items(Object? data) => ((data is Map ? data['items'] : data) as List? ?? const []).cast<Map<String, dynamic>>();

  static String _message(DioException e) {
    final data = e.response?.data;
    final m = data is Map ? data['message'] : null;
    return m is List ? m.join(', ') : '${m ?? 'Error'}';
  }

  /// Creates a login of the given role and reloads the pages. Returns an error text, or null on success.
  /// role: driver, employee, admin or buyer (a buyer is a factory login, so the factory is created with it).
  Future<String?> createAccount(String role, Map<String, String> f) async {
    final dio = ref.read(dioProvider);
    final person = <String, dynamic>{
      'name': f['name'],
      if ((f['phone'] ?? '').isNotEmpty) 'phone': f['phone'],
      if ((f['email'] ?? '').isNotEmpty) 'email': f['email'],
      'password': f['password'],
    };
    try {
      switch (role) {
        case 'driver':
          await dio.post('/drivers', data: {...person, 'licenseNo': f['licenseNo']});
        case 'citizen':
          await dio.post('/auth/register', data: {...person, 'role': 'citizen'});
        case 'business':
          await dio.post('/auth/register', data: {...person, 'role': 'business', 'businessName': f['company'], 'businessType': f['businessType'], 'commercialRegNo': f['commercialRegNo']});
        case 'buyer':
          final factory = (await dio.post('/factories', data: {'name': f['company'], if ((f['commercialRegNo'] ?? '').isNotEmpty) 'commercialRegNo': f['commercialRegNo']})).data as Map<String, dynamic>;
          await dio.post('/factories/${factory['id']}/users', data: person);
        default:
          await dio.post('/admin/users', data: {...person, 'role': role});
      }
    } on DioException catch (e) {
      return _message(e);
    }
    await refresh();
    return null;
  }

  void select(String? key) => state = state.copyWith(sel: key == state.sel ? null : key);

  void startSupport(String role, Cell name) {
    state = state.copyWith(
      support: SupportSession(role, name, name.en),
      sel: null,
      audit: [('now', const Cell('دخل على حساب (وضع الدعم)', 'Opened an account (support mode)'), name.en), ...state.audit],
    );
  }

  void exitSupport() => state = state.copyWith(support: null);
}

const _materialNames = {
  'plastic': ('بلاستيك', 'Plastic'),
  'paper': ('ورق', 'Paper'),
  'cardboard': ('كرتون', 'Cardboard'),
  'glass': ('زجاج', 'Glass'),
  'metal': ('معدن', 'Metal'),
  'mixed': ('مخلوط', 'Mixed'),
  'other': ('أخرى', 'Other'),
};

/// What the customer's scan says about the bag, for the detail panel.
List<(Cell, Cell)> _bagFacts(Map<String, dynamic> shipment) {
  final scan = (shipment['request'] as Map<String, dynamic>?)?['scan'] as Map<String, dynamic>?;
  if (scan == null) return const [];
  final type = '${scan['contentType']}';
  final name = _materialNames[type];
  final fill = double.tryParse('${scan['fillLevel']}');
  final note = '${scan['notes'] ?? ''}'.trim();
  return [
    (c('النوع (الذكاء الاصطناعي)', 'Type (AI)'), name == null ? s(type) : c(name.$1, name.$2)),
    if (fill != null) (c('الامتلاء', 'Fill'), s('${(fill * 100).round()}%')),
    if (note.isNotEmpty) (c('ملاحظة العميل', 'Customer note'), s(note)),
    (c('الكود', 'Code'), s('${shipment['qrCode']}')),
  ];
}

/// What each photo of a scan shows: the main one, then the extras (an extra without a stored material takes the main one).
List<String?> _photoTypesOf(Map<String, dynamic>? scan) {
  final main = (scan?['correctedContentType'] ?? scan?['contentType']) as String?;
  final extras = ((scan?['extraContentTypes'] as List?) ?? const []).whereType<String>().toList();
  final count = ((scan?['extraImageUrls'] as List?) ?? const []).length;
  return [main, for (var i = 0; i < count; i++) i < extras.length ? extras[i] : main];
}
