// GET /api/admin/customers?q= – danh sách khách hàng, gộp từ các đơn theo số điện thoại
// (số 0912…, +84912… được coi là một người). Lấy tên, email, địa chỉ của đơn gần nhất.
import { query } from '../_lib/db.js';
import { fail, getQuery, handler, isAdmin, send } from '../_lib/http.js';

export default handler({
  async GET(req, res) {
    if (!isAdmin(req)) return fail(res, 401, 'Sai mật khẩu quản trị');
    const q = String(getQuery(req).q || '').trim();
    const params = [];
    let having = '';
    if (q) {
      params.push(`%${q.toLowerCase()}%`);
      having = `HAVING bool_or(lower(o.name) LIKE $1 OR o.phone LIKE $1 OR lower(coalesce(o.email, '')) LIKE $1 OR o.np LIKE $1)`;
    }
    const rows = await query(
      `SELECT o.np AS phone,
              (array_agg(o.name ORDER BY o.created_at DESC))[1] AS name,
              (array_agg(o.email ORDER BY o.created_at DESC) FILTER (WHERE o.email IS NOT NULL))[1] AS email,
              (array_agg(concat_ws(', ', o.address, o.district, o.city) ORDER BY o.created_at DESC))[1] AS address,
              count(*)::int AS orders,
              count(*) FILTER (WHERE o.status <> 'cancelled')::int AS active_orders,
              COALESCE(sum(o.total) FILTER (WHERE o.status <> 'cancelled'), 0)::bigint AS spent,
              COALESCE(sum(o.paid_amount) FILTER (WHERE o.status <> 'cancelled'), 0)::bigint AS paid,
              max(o.created_at) AS last_order, min(o.created_at) AS first_order,
              json_agg(json_build_object('code', o.code, 'total', o.total, 'status', o.status, 'payment_status', o.payment_status, 'created_at', o.created_at)
                       ORDER BY o.created_at DESC) AS history
       FROM (SELECT *, regexp_replace(regexp_replace(phone, '[^0-9+]', '', 'g'), '^\\+?84', '0') AS np FROM orders) o
       GROUP BY o.np ${having}
       ORDER BY max(o.created_at) DESC LIMIT 1000`,
      params,
    );
    send(res, 200, { customers: rows.map(r => ({ ...r, spent: Number(r.spent), paid: Number(r.paid) })) });
  },
});
