// PATCH  /api/admin/coupons/GIAM10-X7K2P – body { active: true | false } để bật / tắt mã
// DELETE /api/admin/coupons/GIAM10-X7K2P – xóa mã chưa từng gắn với đơn nào
import { query } from '../db.js';
import { fail, getQuery, handler, isAdmin, readJson, send } from '../http.js';

const codeOf = req => String(getQuery(req).code || '').toUpperCase();

export default handler({
  async PATCH(req, res) {
    if (!isAdmin(req)) return fail(res, 401, 'Sai mật khẩu quản trị');
    const body = await readJson(req);
    if (typeof body.active !== 'boolean') return fail(res, 400, 'Thiếu trạng thái bật/tắt');
    const [c] = await query(
      `UPDATE coupons SET active = $2 WHERE code = $1 AND ($2 OR used_count < max_uses) RETURNING code, active`, [codeOf(req), body.active]);
    if (!c) {
      const [exists] = await query('SELECT 1 FROM coupons WHERE code = $1', [codeOf(req)]);
      return fail(res, exists ? 409 : 404, exists ? 'Mã đã dùng hết lượt, không cần tắt' : 'Không tìm thấy mã');
    }
    send(res, 200, { coupon: c });
  },
  async DELETE(req, res) {
    if (!isAdmin(req)) return fail(res, 401, 'Sai mật khẩu quản trị');
    const code = codeOf(req);
    const [c] = await query(
      `DELETE FROM coupons c WHERE c.code = $1 AND NOT EXISTS (SELECT 1 FROM orders o WHERE c.code IN (o.coupon, o.ship_coupon)) RETURNING code`, [code]);
    if (!c) {
      const [exists] = await query('SELECT 1 FROM coupons WHERE code = $1', [code]);
      return fail(res, exists ? 409 : 404, exists ? 'Mã đã gắn với đơn hàng, chỉ có thể tắt' : 'Không tìm thấy mã');
    }
    send(res, 200, { deleted: c.code });
  },
});
