import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:printing/printing.dart';

import '../../core/api.dart';
import '../../core/session.dart';
import '../../features/staff/scale_photo.dart' show gradeName;
import '../business/business_logic.dart' show materialSlot;

/// Lots and prices are design placeholders until real quotes exist.
class Lot {
  const Lot(this.id, this.mat, this.ar, this.en, this.gradeAr, this.gradeEn, this.formAr, this.formEn, this.avail, this.price, this.min);
  final int id;

  /// Index into bMats: 0 plastic, 1 paper, 2 cardboard, 3 metal.
  final int mat;
  final String ar, en, gradeAr, gradeEn, formAr, formEn;
  final double avail, price, min;
}

const _sampleLots = [
  Lot(1, 0, 'PET نضيف', 'Clean PET', 'نضيفة ومفروزة', 'Clean and sorted', 'بالات', 'Baled', 1800, 11, 500),
  Lot(2, 0, 'بلاستيك مخلوط', 'Mixed plastic', 'مخلوطة', 'Mixed', 'سايب', 'Loose', 240, 7, 20),
  Lot(3, 1, 'ورق أبيض مكتب', 'White office paper', 'نضيفة ومفروزة', 'Clean and sorted', 'بالات', 'Baled', 600, 6, 100),
  Lot(4, 2, 'كرتون بالات', 'Baled cardboard', 'نضيفة ومفروزة', 'Clean and sorted', 'بالات', 'Baled', 2400, 4.5, 500),
  Lot(5, 3, 'علب ألومنيوم', 'Aluminium cans', 'نضيفة ومفروزة', 'Clean and sorted', 'سايب', 'Loose', 90, 26, 10),
  Lot(6, 0, 'HDPE نضيف', 'Clean HDPE', 'نضيفة ومفروزة', 'Clean and sorted', 'بالات', 'Baled', 400, 10, 50),
];

/// The lots on offer. Sample lots in preview mode; the live catalogue in real mode.
List<Lot> lots = [..._sampleLots];

final Map<int, ({int materialTypeId, String? grade})> _lotKeys = {};

const deliveryFee = 150.0;
double bR1(double v) => (v * 10).round() / 10;
Lot lotOf(int id) => lots.firstWhere((l) => l.id == id, orElse: () => const Lot(0, 0, '—', '—', '—', '—', '—', '—', 0, 0, 0));

class BuyOrder {
  const BuyOrder({required this.id, required this.lot, required this.qty, required this.delivery, required this.stage, this.at, this.amount});
  final int id, lot;
  final double qty;
  final bool delivery;

  /// Real orders only: when it was placed, and its price from the order lines.
  final DateTime? at;
  final double? amount;

  /// 0 confirmed, 1 preparing, 2 ready or on the way, 3 delivered.
  final int stage;
  bool get done => stage >= 3;
  double get fee => delivery ? deliveryFee : 0;
  double get total => amount ?? bR1(qty * lotOf(lot).price + fee);
  BuyOrder withStage(int s) => BuyOrder(id: id, lot: lot, qty: qty, delivery: delivery, stage: s, at: at, amount: amount);
}

/// The invoice of a delivered order and what the factory said about paying it.
class InvInfo {
  const InvInfo({required this.id, required this.number, required this.status, this.method, this.proofUrl, this.paidAt});
  final int id;
  final String number, status;
  final String? method, proofUrl;
  final DateTime? paidAt;
  bool get paid => status == 'paid';
  bool get waiting => !paid && method != null;
}

class Contract {
  const Contract(this.ar, this.en, this.subAr, this.subEn, this.active);
  final String ar, en, subAr, subEn;
  final bool active;
}

class BuyerState {
  const BuyerState({
    this.factory = false,
    this.name = '',
    this.interests = const [true, false, false, false],
    this.orders = const [BuyOrder(id: 2031, lot: 1, qty: 500, delivery: true, stage: 1), BuyOrder(id: 2024, lot: 4, qty: 1000, delivery: false, stage: 3)],
    this.saved = const [],
    this.lastId = 2031,
    this.spent = 5800,
    this.requests = 0,
    this.scrapRequests = 0,
    this.prefs = const [true, true, true, false],
    this.invoices = const {},
    this.contracts = const [
      Contract('PET نضيف · شهري', 'Clean PET · monthly', '2000 كجم كل شهر · تسليم أول الشهر', '2000 kg monthly · delivered at month start', true),
      Contract('كرتون بالات · أسبوعي', 'Baled cardboard · weekly', '1000 كجم كل أسبوع · قيد المراجعة', '1000 kg weekly · in review', false),
    ],
  });
  final bool factory;
  final String name;
  final List<bool> interests;
  final List<BuyOrder> orders;
  final List<int> saved;
  final int lastId, requests, scrapRequests;
  final double spent;
  final List<bool> prefs;
  final List<Contract> contracts;

  /// Real invoices by order id.
  final Map<int, InvInfo> invoices;

  /// Independent recyclers only see small lots; factories see everything.
  List<Lot> market(int cat) {
    final l = lots.where((x) => (factory || x.min <= 100) && (cat < 0 || x.mat == cat)).toList();
    l.sort((a, b) => (interests[b.mat] ? 1 : 0) - (interests[a.mat] ? 1 : 0));
    return l;
  }

  BuyerState copyWith({bool? factory, String? name, List<bool>? interests, List<BuyOrder>? orders, List<int>? saved, int? lastId, double? spent, int? requests, int? scrapRequests, List<bool>? prefs, List<Contract>? contracts, Map<int, InvInfo>? invoices}) => BuyerState(
        factory: factory ?? this.factory,
        name: name ?? this.name,
        interests: interests ?? this.interests,
        orders: orders ?? this.orders,
        saved: saved ?? this.saved,
        lastId: lastId ?? this.lastId,
        spent: spent ?? this.spent,
        requests: requests ?? this.requests,
        scrapRequests: scrapRequests ?? this.scrapRequests,
        prefs: prefs ?? this.prefs,
        contracts: contracts ?? this.contracts,
        invoices: invoices ?? this.invoices,
      );
}

final buyerProvider = NotifierProvider<BuyerNotifier, BuyerState>(BuyerNotifier.new);

class BuyerNotifier extends Notifier<BuyerState> {
  @override
  BuyerState build() {
    final user = ref.read(sessionProvider).value;
    if (user != null && !user.isDemo) {
      lots = [];
      _lotKeys.clear();
      Future.microtask(refresh);
      return BuyerState(factory: true, name: user.name, orders: const [], spent: 0, contracts: const []);
    }
    lots = [..._sampleLots];
    return const BuyerState();
  }

  bool get isReal {
    final user = ref.read(sessionProvider).value;
    return user != null && !user.isDemo;
  }

  /// Loads the live catalogue and this factory's orders. Contracts and scrap selling have no backend yet.
  Future<void> refresh() async {
    if (!isReal) return;
    try {
      final dio = ref.read(dioProvider);
      final cat = await dio.get('/catalog');
      final built = <Lot>[];
      _lotKeys.clear();
      var n = 0;
      for (final it in (((cat.data as Map<String, dynamic>)['items'] ?? const []) as List).cast<Map<String, dynamic>>()) {
        n++;
        final name = '${it['material']}';
        final grade = it['grade'] as String?;
        _lotKeys[n] = (materialTypeId: it['materialTypeId'] as int, grade: grade);
        built.add(Lot(n, materialSlot(name) ?? 0, name, name, gradeName(grade, ar: true), gradeName(grade, ar: false), '—', '—', double.tryParse('${it['availableKg']}') ?? 0, double.tryParse('${it['pricePerKg']}') ?? 0, 1));
      }
      lots = built;
      final ores = await dio.get('/orders', queryParameters: {'limit': 50});
      final orders = <BuyOrder>[];
      var spent = 0.0;
      for (final o in (((ores.data as Map<String, dynamic>)['items'] ?? const []) as List).cast<Map<String, dynamic>>()) {
        final st = '${o['status']}';
        if (st == 'cancelled') continue;
        final items = (o['items'] as List? ?? const []).cast<Map<String, dynamic>>();
        final qty = items.fold(0.0, (a, i) => a + (double.tryParse('${i['quantityKg']}') ?? 0));
        final mid = items.isEmpty ? null : items.first['materialTypeId'];
        final lotId = _lotKeys.entries.where((e) => e.value.materialTypeId == mid).firstOrNull?.key ?? 0;
        final stage = switch (st) { 'confirmed' => 1, 'dispatched' => 2, 'delivered' => 3, _ => 0 };
        final amount = items.fold(0.0, (a, i) => a + (double.tryParse('${i['quantityKg']}') ?? 0) * (double.tryParse('${i['unitPrice']}') ?? 0));
        final order = BuyOrder(id: o['id'] as int, lot: lotId, qty: qty, delivery: false, stage: stage, at: DateTime.tryParse('${o['orderedAt']}')?.toLocal(), amount: bR1(amount));
        if (order.done) spent += amount;
        orders.add(order);
      }
      final invs = <int, InvInfo>{};
      try {
        final ires = await dio.get('/invoices', queryParameters: {'limit': 100});
        for (final i in (((ires.data as Map<String, dynamic>)['items'] ?? const []) as List).cast<Map<String, dynamic>>()) {
          invs[i['orderId'] as int] = InvInfo(id: i['id'] as int, number: '${i['number']}', status: '${i['status']}', method: i['paymentMethod'] as String?, proofUrl: i['proofUrl'] as String?, paidAt: DateTime.tryParse('${i['paidAt']}')?.toLocal());
        }
      } catch (_) {}
      final contracts = <Contract>[];
      try {
        final cres = await dio.get('/factory-contracts', queryParameters: {'limit': 50});
        for (final k in (((cres.data as Map<String, dynamic>)['items'] ?? const []) as List).cast<Map<String, dynamic>>()) {
          final name = '${(k['materialType'] as Map<String, dynamic>)['name']}';
          final weekly = k['period'] == 'weekly';
          final kg = double.tryParse('${k['kgPerPeriod']}') ?? 0;
          final price = '${k['pricePerKg']}';
          contracts.add(Contract('$name · ${weekly ? 'أسبوعي' : 'شهري'}', '$name · ${weekly ? 'weekly' : 'monthly'}', '${bR1(kg)} كجم كل ${weekly ? 'أسبوع' : 'شهر'} · $price جنيه/كجم', '${bR1(kg)} kg per ${weekly ? 'week' : 'month'} · $price EGP/kg', k['isActive'] == true));
        }
      } catch (_) {}
      state = state.copyWith(orders: orders, spent: spent, invoices: invs, contracts: contracts);
    } catch (_) {}
  }

  /// Real order. Returns the new order id or an error message.
  Future<({int? id, String? error})> placeOrderReal(int lotId, double qty) async {
    final key = _lotKeys[lotId];
    if (key == null) return (id: null, error: 'الدفعة دي مش متاحة.');
    try {
      final res = await ref.read(dioProvider).post('/orders', data: {
        'items': [
          {'materialTypeId': key.materialTypeId, 'grade': ?key.grade, 'quantityKg': double.parse(qty.toStringAsFixed(3))},
        ],
      });
      await refresh();
      return (id: (res.data as Map<String, dynamic>)['id'] as int, error: null);
    } catch (e) {
      return (id: null, error: ApiError.from(e).text(ar: true));
    }
  }

  /// Uploads the receipt photo (transfer and wallet) and tells the server how the invoice was paid. Returns an error text or null.
  Future<String?> submitProof(int invoiceId, String method, {Uint8List? photo, String filename = 'receipt.jpg'}) async {
    try {
      final dio = ref.read(dioProvider);
      String? url;
      if (photo != null) {
        final up = await dio.post('/uploads/image', data: FormData.fromMap({'file': MultipartFile.fromBytes(photo, filename: filename)}));
        url = (up.data as Map<String, dynamic>)['url'] as String;
      }
      await dio.post('/invoices/$invoiceId/proof', data: {'method': method, 'proofUrl': ?url});
      await refresh();
      return null;
    } catch (e) {
      return ApiError.from(e).text(ar: true);
    }
  }

  /// Hands the invoice PDF to the system share sheet (save, print or send).
  Future<String?> shareInvoicePdf(int invoiceId, String number) async {
    try {
      final res = await ref.read(dioProvider).get<List<int>>('/invoices/$invoiceId/pdf', options: Options(responseType: ResponseType.bytes));
      await Printing.sharePdf(bytes: Uint8List.fromList(res.data!), filename: '$number.pdf');
      return null;
    } catch (e) {
      return ApiError.from(e).text(ar: true);
    }
  }

  void signup(String name, bool factory) => state = state.copyWith(name: name, factory: factory);
  void toggleInterest(int i) => state = state.copyWith(interests: [for (var k = 0; k < 4; k++) k == i ? !state.interests[k] : state.interests[k]]);
  void toggleSave(int id) => state = state.copyWith(saved: state.saved.contains(id) ? [for (final s in state.saved) if (s != id) s] : [...state.saved, id]);

  /// Returns the new order id, or -1 when the quantity is outside the lot limits.
  int placeOrder(int lotId, double qty, bool delivery) {
    final l = lotOf(lotId);
    if (qty < l.min || qty > l.avail) return -1;
    final id = state.lastId + 1;
    state = state.copyWith(lastId: id, orders: [BuyOrder(id: id, lot: lotId, qty: qty, delivery: delivery, stage: 0), ...state.orders]);
    return id;
  }

  /// Demo step. The spend is counted only when the order is delivered.
  void advance(int id) {
    final i = state.orders.indexWhere((o) => o.id == id);
    if (i < 0 || state.orders[i].done) return;
    final o = state.orders[i].withStage(state.orders[i].stage + 1);
    state = state.copyWith(orders: [for (var k = 0; k < state.orders.length; k++) k == i ? o : state.orders[k]], spent: o.done ? state.spent + o.total : state.spent);
  }

  void postRequest() => state = state.copyWith(requests: state.requests + 1);
  void postScrap() => state = state.copyWith(scrapRequests: state.scrapRequests + 1);
  void newContract() => state = state.copyWith(contracts: [...state.contracts, const Contract('عقد جديد', 'New contract', 'قيد المراجعة', 'In review', false)]);
  void togglePref(int i) => state = state.copyWith(prefs: [for (var k = 0; k < 4; k++) k == i ? !state.prefs[k] : state.prefs[k]]);
}
