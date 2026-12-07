// GET  /api/admin/coupons?batch=&status=&q= – danh sách mã + thống kê theo nhóm
//      status: available (còn dùng được) | used (đã dùng hết lượt) | expired | off (đã tắt)
// POST /api/admin/coupons – tạo hàng loạt: { prefix, kind: 'freeship'|'percent', value, count, maxUses, expiresAt, note }
import { generate, KINDS } from '../coupons.js';
import { query } from '../db.js';
import { fail, getQuery, handler, isAdmin, readJson, send } from '../http.js';

const STATUS_SQL = {
  available: 'c.active AND c.used_count < c.max_uses AND (c.expires_at IS NULL OR c.expires_at > now())',
  used: 'c.used_count >= c.max_uses',
  expired: 'c.expires_at IS NOT NULL AND c.expires_at <= now() AND c.used_count < c.max_uses',
  off: 'NOT c.active',
};

export default handler({
  async GET(req, res) {
    if (!isAdmin(req)) return fail(res, 401, 'Sai mật khẩu quản trị');
    const q = getQuery(req);
    const where = [];
    const params = [];
    if (q.batch) { params.push(String(q.batch)); where.push(`c.batch = $${params.length}`); }
    if (STATUS_SQL[q.status]) where.push(STATUS_SQL[q.status]);
    if (q.q) { params.push(`%${String(q.q).replace(/[^A-Za-z0-9]/g, '').toUpperCase()}%`); where.push(`replace(c.code, '-', '') LIKE $${params.length}`); }

    const coupons = await query(
      `SELECT c.code, c.kind, c.value, c.batch, c.max_uses, c.used_count, c.expires_at, c.active, c.note, c.created_at,
              COALESCE((SELECT json_agg(json_build_object('code', o.code, 'name', o.name, 'status', o.status) ORDER BY o.created_at DESC)
                        FROM orders o WHERE c.code IN (o.coupon, o.ship_coupon)), '[]') AS orders
       FROM coupons c ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY c.batch, c.code LIMIT 2000`,
      params,
    );
    const batches = await query(
      `SELECT c.batch, min(c.kind) AS kind, min(c.value) AS value, count(*)::int AS total,
              count(*) FILTER (WHERE ${STATUS_SQL.available})::int AS available,
              count(*) FILTER (WHERE ${STATUS_SQL.used})::int AS used,
              count(*) FILTER (WHERE ${STATUS_SQL.expired})::int AS expired,
              count(*) FILTER (WHERE ${STATUS_SQL.off})::int AS off,
              max(c.expires_at) AS expires_at,
              (SELECT count(*)::int FROM orders o WHERE (o.coupon IN (SELECT code FROM coupons x WHERE x.batch = c.batch) OR o.ship_coupon IN (SELECT code FROM coupons x WHERE x.batch = c.batch)) AND o.status <> 'cancelled') AS orders,
              (SELECT COALESCE(sum(o.discount), 0)::bigint FROM orders o WHERE o.coupon IN (SELECT code FROM coupons x WHERE x.batch = c.batch) AND o.status <> 'cancelled') AS discount_given
       FROM coupons c GROUP BY c.batch ORDER BY c.batch`,
    );
    send(res, 200, { coupons, batches: batches.map(b => ({ ...b, discount_given: Number(b.discount_given) })) });
  },

  async POST(req, res) {
    if (!isAdmin(req)) return fail(res, 401, 'Sai mật khẩu quản trị');
    const b = await readJson(req);
    const prefix = String(b.prefix || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const kind = b.kind;
    const value = Number(b.value) || 0;
    const count = Number(b.count);
    const maxUses = Number(b.maxUses) || 1;
    const expiresAt = b.expiresAt ? new Date(b.expiresAt) : null;
    if (prefix.length < 2 || prefix.length > 12) return fail(res, 400, 'Tiền tố mã 2–12 ký tự chữ hoặc số');
    if (!KINDS.includes(kind)) return fail(res, 400, 'Loại mã không hợp lệ');
    if (kind === 'percent' && !(Number.isInteger(value) && value >= 1 && value <= 90)) return fail(res, 400, 'Phần trăm giảm từ 1 đến 90');
    if (!Number.isInteger(count) || count < 1 || count > 500) return fail(res, 400, 'Số lượng mã từ 1 đến 500');
    if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 10000) return fail(res, 400, 'Số lượt dùng mỗi mã không hợp lệ');
    if (expiresAt && (Number.isNaN(expiresAt.getTime()) || expiresAt <= new Date())) return fail(res, 400, 'Hạn dùng phải ở tương lai');
    const codes = await generate({ prefix, kind, value, count, maxUses, expiresAt, note: String(b.note || '').slice(0, 200) || null });
    send(res, 201, { codes });
  },
});
