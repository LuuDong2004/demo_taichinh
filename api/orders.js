// POST /api/orders – khách đặt hàng
// Body: { items: [{ id, qty }], customer: { name, phone, email, city, district, address, note }, pay: 'cod' | 'bank', coupon? }
// Trả về: { order, accessKey, payment } – payment có mã QR khi chuyển khoản
import { query } from './_lib/db.js';
import { fail, handler, readJson, send } from './_lib/http.js';
import { applyCoupon, claim, findCoupon, problem, release } from './_lib/coupons.js';
import { bankInfo, newAccessKey, newOrderCode, priceCart, publicOrder, qrUrl, readCustomer } from './_lib/shop.js';

export default handler({
  async POST(req, res) {
    const body = await readJson(req);
    const pay = body.pay === 'bank' ? 'bank' : body.pay === 'cod' ? 'cod' : null;
    if (!pay) return fail(res, 400, 'Vui lòng chọn phương thức thanh toán');
    const bank = bankInfo();
    if (pay === 'bank' && !bank) return fail(res, 503, 'Chuyển khoản đang tạm ngưng, vui lòng chọn thanh toán khi nhận hàng');

    const c = readCustomer(body.customer);
    let cart = priceCart(body.items);
    const accessKey = newAccessKey();

    // Mã giảm giá: kiểm tra rồi giữ 1 lượt dùng; tạo đơn lỗi thì trả lại lượt
    let claimed = null;
    if (String(body.coupon ?? '').trim()) {
      const found = await findCoupon(body.coupon);
      const why = problem(found);
      if (why) return fail(res, 400, why);
      claimed = await claim(found.code);
      if (!claimed) return fail(res, 400, problem(await findCoupon(found.code)) || 'Mã giảm giá không dùng được');
      cart = applyCoupon(cart, claimed);
    }

    // Thêm đơn + các dòng sản phẩm trong MỘT câu lệnh (không có đơn thiếu sản phẩm). Trùng mã thì thử mã khác.
    const insert = async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          return await query(
            `WITH o AS (
               INSERT INTO orders (code, access_key, name, phone, email, city, district, address, note, pay_method,
                                   subtotal, discount, shipping, total, coupon)
               VALUES ($1, $2, $3, $4, NULLIF($5, ''), $6, $7, $8, NULLIF($9, ''), $10, $11, $12, $13, $14, $15)
               RETURNING *
             ), i AS (
               INSERT INTO order_items (order_id, product_id, name, price, qty)
               SELECT o.id, x.product_id, x.name, x.price, x.qty
               FROM o, jsonb_to_recordset($16::jsonb) AS x(product_id TEXT, name TEXT, price INT, qty INT)
               RETURNING product_id
             )
             SELECT o.*, (SELECT count(*) FROM i) AS item_rows FROM o`,
            [newOrderCode(), accessKey, c.name, c.phone, c.email, c.city, c.district, c.address, c.note, pay,
              cart.subtotal, cart.discount, cart.shipping, cart.total, cart.coupon, JSON.stringify(cart.lines)],
          );
        } catch (e) {
          if (e.code !== '23505' || attempt === 3) throw e; // 23505 = trùng mã đơn
        }
      }
    };
    let rows;
    try {
      rows = await insert();
    } catch (e) {
      if (claimed) await release(claimed.code).catch(() => {}); // tạo đơn lỗi → trả lại lượt dùng mã
      throw e;
    }
    const o = rows[0];
    const payment = pay === 'bank'
      ? { method: 'bank', ...bank, amount: o.total, content: o.code, qr: qrUrl(bank, o.total, o.code) }
      : { method: 'cod' };
    send(res, 201, { order: publicOrder(o, cart.lines), accessKey, payment, now: new Date().toISOString() });
  },
});
