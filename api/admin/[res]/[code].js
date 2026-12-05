// /api/admin/<res>/<code> – chi tiết một đơn (orders) hoặc một mã giảm giá (coupons), gộp chung một hàm Vercel.
import { fail } from '../../_lib/http.js';
import coupon from '../../_lib/admin/coupon.js';
import order from '../../_lib/admin/order.js';

const ROUTES = { orders: order, coupons: coupon };

export default function adminItem(req, res) {
  const res_ = String(req.query?.res || new URL(req.url, 'http://x').pathname.split('/')[3] || '');
  const fn = Object.hasOwn(ROUTES, res_) ? ROUTES[res_] : null;
  return fn ? fn(req, res) : fail(res, 404, 'Không tìm thấy');
}
