// /api/admin/<res> – một hàm Vercel cho mọi danh sách quản trị (gói Vercel miễn phí giới hạn 12 hàm).
// Mỗi phần nằm trong api/_lib/admin/*.js: orders, payments, stats, coupons, customers.
import { fail } from '../_lib/http.js';
import coupons from '../_lib/admin/coupons.js';
import customers from '../_lib/admin/customers.js';
import orders from '../_lib/admin/orders.js';
import payments from '../_lib/admin/payments.js';
import stats from '../_lib/admin/stats.js';

const ROUTES = { orders, payments, stats, coupons, customers };

export default function admin(req, res) {
  const res_ = String(req.query?.res || new URL(req.url, 'http://x').pathname.split('/')[3] || '');
  const fn = Object.hasOwn(ROUTES, res_) ? ROUTES[res_] : null;
  return fn ? fn(req, res) : fail(res, 404, 'Không tìm thấy');
}
