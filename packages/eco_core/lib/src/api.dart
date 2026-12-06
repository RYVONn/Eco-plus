import 'dart:io' show Platform;

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

const _definedUrl = String.fromEnvironment('API_URL');

/// Local development: the Android emulator reaches the host machine at 10.0.2.2; everything else uses localhost.
String get apiBaseUrl {
  if (_definedUrl.isNotEmpty) return _definedUrl;
  if (!kIsWeb && Platform.isAndroid) return 'http://10.0.2.2:3000';
  return 'http://localhost:3000';
}

class TokenStore {
  const TokenStore();
  static const _storage = FlutterSecureStorage();

  Future<String?> get access => _storage.read(key: 'access');
  Future<String?> get refresh => _storage.read(key: 'refresh');

  Future<void> save(String access, String refresh) async {
    await _storage.write(key: 'access', value: access);
    await _storage.write(key: 'refresh', value: refresh);
  }

  Future<void> clear() async {
    await _storage.delete(key: 'access');
    await _storage.delete(key: 'refresh');
  }
}

/// The API's one error shape is { code, message, details?, requestId }.
class ApiError implements Exception {
  ApiError(this.status, this.code, this.message);
  final int status;
  final String code;
  final String message;

  bool get isNetwork => status == 0;

  /// Text for the screen: Arabic by status when the UI is Arabic (the server speaks English), else the server message.
  String text({required bool ar}) {
    if (!ar) return message.isEmpty ? 'Something went wrong' : message;
    if (isNetwork) return 'مفيش اتصال بالخادم';
    return switch (status) {
      400 || 422 => 'البيانات مش صحيحة، راجعها وجرّب تاني',
      401 => 'لازم تسجل دخول تاني',
      403 => 'مش مسموحلك بالخطوة دي',
      404 => 'مش موجود',
      409 => 'الخطوة دي مش ممكنة دلوقتي',
      429 => 'محاولات كتير، استنى شوية وجرّب تاني',
      >= 500 => 'في مشكلة في الخادم، جرّب بعد شوية',
      _ => message.isEmpty ? 'حصلت مشكلة' : message,
    };
  }

  factory ApiError.from(Object e) {
    if (e is DioException) {
      final data = e.response?.data;
      if (data is Map && data['code'] is String) {
        return ApiError(e.response?.statusCode ?? 0, data['code'] as String, '${data['message'] ?? ''}');
      }
      return ApiError(e.response?.statusCode ?? 0, 'network', e.message ?? 'network error');
    }
    return ApiError(0, 'unknown', '$e');
  }

  @override
  String toString() => 'ApiError($status $code: $message)';
}

final tokenStoreProvider = Provider((_) => const TokenStore());

/// Called when a refresh fails, so the session can drop back to the login screen.
final sessionExpiredProvider = NotifierProvider<_ExpiredNotifier, int>(_ExpiredNotifier.new);

class _ExpiredNotifier extends Notifier<int> {
  @override
  int build() => 0;
  void fire() => state++;
}

Future<String?>? refreshing;

Future<String?> _refreshTokens(Dio plain, TokenStore tokens) async {
  final refresh = await tokens.refresh;
  if (refresh == null) return null;
  final res = await plain.post('/auth/refresh', data: {'refreshToken': refresh});
  await tokens.save(res.data['accessToken'] as String, res.data['refreshToken'] as String);
  return res.data['accessToken'] as String;
}

/// A cold database or a dropped connection often clears in a second: reads retry once on a network drop or 502/503/504,
/// writes only when the request never reached the server, so nothing is sent twice.
bool _isTransient(DioException e) {
  final neverSent = e.type == DioExceptionType.connectionError || e.type == DioExceptionType.connectionTimeout;
  if (neverSent) return true;
  final isRead = e.requestOptions.method == 'GET';
  if (!isRead) return false;
  final code = e.response?.statusCode;
  return e.type == DioExceptionType.receiveTimeout || code == 502 || code == 503 || code == 504;
}

final dioProvider = Provider<Dio>((ref) {
  final tokens = ref.watch(tokenStoreProvider);
  final dio = Dio(BaseOptions(baseUrl: apiBaseUrl, connectTimeout: const Duration(seconds: 10), receiveTimeout: const Duration(seconds: 20)));
  final plain = Dio(BaseOptions(baseUrl: apiBaseUrl)); // no interceptors, used for refresh itself

  dio.interceptors.add(InterceptorsWrapper(
    onRequest: (options, handler) async {
      final token = await tokens.access;
      if (token != null) options.headers['Authorization'] = 'Bearer $token';
      handler.next(options);
    },
    onError: (e, handler) async {
      if (_isTransient(e) && e.requestOptions.extra['transientRetry'] != true) {
        await Future<void>.delayed(const Duration(milliseconds: 800));
        try {
          final opts = e.requestOptions..extra['transientRetry'] = true;
          return handler.resolve(await dio.fetch(opts));
        } on DioException catch (err) {
          return handler.next(err);
        }
      }
      final retried = e.requestOptions.extra['retried'] == true;
      final isAuthCall = e.requestOptions.path.startsWith('/auth/');
      if (e.response?.statusCode == 401 && !retried && !isAuthCall) {
        try {
          // Several screens poll at once; they share one refresh, because the server revokes every session when a used refresh token comes back.
          final sent = (e.requestOptions.headers['Authorization'] as String?)?.replaceFirst('Bearer ', '');
          final current = await tokens.access;
          String? access = current != null && current != sent ? current : null;
          if (access == null) {
            final inFlight = refreshing ??= _refreshTokens(plain, tokens).whenComplete(() => refreshing = null);
            access = await inFlight;
          }
          if (access != null) {
            final opts = e.requestOptions..extra['retried'] = true;
            opts.headers['Authorization'] = 'Bearer $access';
            return handler.resolve(await dio.fetch(opts));
          }
        } on DioException catch (err) {
          // Only a refused refresh token ends the session; a network drop must not sign the person out.
          if (err.requestOptions.path.startsWith('/auth/') && err.response?.statusCode == 401) {
            await tokens.clear();
            ref.read(sessionExpiredProvider.notifier).fire();
          }
        }
      }
      handler.next(e);
    },
  ));
  return dio;
});
