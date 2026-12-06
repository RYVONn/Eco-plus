/// Admin pages are data driven. All numbers and names are design examples.
class Cell {
  const Cell(this.ar, this.en, {this.tone});
  final String ar, en;

  /// ok, warn or bad. Null for plain text.
  final String? tone;
}

Cell c(String a, String e) => Cell(a, e);
Cell s(String v) => Cell(v, v);
Cell ok(String a, String e) => Cell(a, e, tone: 'ok');
Cell wn(String a, String e) => Cell(a, e, tone: 'warn');
Cell bd(String a, String e) => Cell(a, e, tone: 'bad');

sealed class Block {
  const Block();
}

class StatsBlock extends Block {
  const StatsBlock(this.items);

  /// label, value, delta
  final List<(Cell, String, String)> items;
}

/// A button on a table row: POST to [path], or PATCH with [body] when a body is given.
/// With [ask], the admin first types the numbers (key, label, current value) and they become the PATCH body.
class RowOp {
  const RowOp(this.label, this.path, [this.body, this.ask, this.method]);
  final Cell label;
  final String path;
  final Map<String, dynamic>? body;
  final List<(String, Cell, String)>? ask;
  final String? method;
}

class TableBlock extends Block {
  const TableBlock(this.title, this.cols, this.flex, this.rows, {this.keys, this.acts, this.ops, this.photos, this.extraPhotos, this.photoTypes, this.facts});
  final Cell title;
  final List<Cell> cols;
  final List<double> flex;
  final List<List<Cell>> rows;

  /// Role of the account in each row. A row with a key can be opened in support mode.
  final List<String>? keys;

  /// Recent activity per row, Arabic and English, lines separated by '|'.
  final List<(String, String)>? acts;

  /// Buttons per row. Only real accounts get them.
  final List<List<RowOp>>? ops;

  /// A private photo per row (an upload path), shown at the top of the detail panel.
  final List<String?>? photos;

  /// More photos of the same bag per row (upload paths), shown after the main one.
  final List<List<String>>? extraPhotos;

  /// What each photo of a row shows: the main one, then the extras.
  final List<List<String?>>? photoTypes;

  /// Extra label and value lines per row for the detail panel.
  final List<List<(Cell, Cell)>>? facts;
}

class BarsBlock extends Block {
  const BarsBlock(this.title, this.items);
  final Cell title;
  final List<(Cell, double)> items;
}

class CardsBlock extends Block {
  const CardsBlock(this.title, this.items);
  final Cell title;
  final List<(Cell, Cell, String)> items;
}

/// A spot on the live map: a driver (true) or the place the driver is heading to (false).
class MapPoint {
  const MapPoint(this.lat, this.lng, this.label, this.driver);
  final double lat, lng;
  final String label;
  final bool driver;
}

class MapBlock extends Block {
  const MapBlock(this.title, {this.points = const []});
  final Cell title;
  final List<MapPoint> points;
}

class AdminPage {
  const AdminPage(this.id, this.title, this.sub, this.blocks, {this.acts = const []});
  final String id;
  final Cell title, sub;
  final List<Block> blocks;
  final List<Cell> acts;
}

const adminNav = [
  (Cell('العمليات', 'Operations'), ['overview', 'live', 'pickups', 'drivers', 'shifts', 'warehouse', 'purchases']),
  (Cell('السوق', 'Marketplace'), ['lots', 'orders', 'requests']),
  (Cell('العملاء', 'Accounts'), ['accounts', 'buyers', 'payroll']),
  (Cell('المالية والنظام', 'Finance and system'), ['finance', 'receipts', 'ledger', 'pricing', 'reports', 'ai', 'support', 'audit', 'settings']),
];
