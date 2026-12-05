// POST /api/coupon-check – khách nhập mã ở giỏ hàng, máy chủ kiểm tra và tính lại tiền
// Body: { code, items: [{ id, qty }] } → { coupon: { code, kind, value, label, expiresAt }, subtotal, discount, shipping, total }
// Chỉ kiểm tra, chưa giữ lượt dùng: lượt chỉ bị trừ khi đặt hàng thành công.
import { applyCoupon, findCoupon, label, problem } from './_lib/coupons.js';
import { fail, handler, readJson, send, tooManyRequests } from './_lib/http.js';
import { priceCart } from './_lib/shop.js';

export default handler({
  async POST(req, res) {
    if (tooManyRequests(req, 'coupon', 20, 10 * 60_000)) return fail(res, 429, 'Bạn thử mã nhiều quá, đợi vài phút rồi thử lại nhé');
    const body = await readJson(req);
    if (!String(body.code ?? '').trim()) return fail(res, 400, 'Nhập mã giảm giá');
    const c = await findCoupon(body.code);
    const why = problem(c);
    if (why) return fail(res, 400, why);
    const cart = applyCoupon(priceCart(body.items), c);
    send(res, 200, {
      coupon: { code: c.code, kind: c.kind, value: c.value, label: label(c), expiresAt: c.expires_at },
      subtotal: cart.subtotal, discount: cart.discount, shipping: cart.shipping, total: cart.total,
    });
  },
});
