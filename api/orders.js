// POST /api/orders – khách đặt hàng
// Body: { items: [{ id, qty }], customer: { name, phone, email, city, district, address, note }, pay: 'cod' | 'bank', coupon? }
// Trả về: { order, accessKey, payment } – payment có mã QR khi chuyển khoản
import { query } from './_lib/db.js';
import { fail, handler, readJson, send } from './_lib/http.js';
import { applyCoupons, claim, findCoupon, problem, readCodes, release } from './_lib/coupons.js';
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

    // Mã giảm giá: tối đa 1 mã miễn phí ship + 1 mã giảm %. Kiểm tra hết rồi mới giữ lượt dùng;
    // một mã lỗi thì trả lại lượt các mã đã giữ. Lỗi ghi rõ mã nào để trình duyệt bỏ đúng mã đó.
    const claimed = [];
    const giveBack = () => Promise.all(claimed.map(c => release(c.code).catch(() => {})));
    const codes = readCodes(body);
    const found = [];
    for (const code of codes) {
      const c = await findCoupon(code);
      const why = problem(c);
      if (why) return fail(res, 400, `${why}: ${code.toUpperCase()}`);
      if (found.some(f => f.kind === c.kind)) {
        return fail(res, 400, `Mỗi đơn chỉ dùng 1 mã ${c.kind === 'freeship' ? 'miễn phí vận chuyển' : 'giảm %'}: ${c.code}`);
      }
      found.push(c);
    }
    for (const c of found) {
      const got = await claim(c.code);
      if (!got) {
        await giveBack();
        return fail(res, 400, `${problem(await findCoupon(c.code)) || 'Mã giảm giá không dùng được'}: ${c.code}`);
      }
      claimed.push(got);
    }
    cart = applyCoupons(cart, claimed);

    // Thêm đơn + các dòng sản phẩm trong MỘT câu lệnh (không có đơn thiếu sản phẩm). Trùng mã thì thử mã khác.
    const insert = async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          return await query(
            `WITH o AS (
               INSERT INTO orders (code, access_key, name, phone, email, city, district, address, note, pay_method,
                                   subtotal, discount, shipping, total, coupon, ship_coupon)
               VALUES ($1, $2, $3, $4, NULLIF($5, ''), $6, $7, $8, NULLIF($9, ''), $10, $11, $12, $13, $14, $15, $17)
               RETURNING *
             ), i AS (
               INSERT INTO order_items (order_id, product_id, name, price, qty)
               SELECT o.id, x.product_id, x.name, x.price, x.qty
               FROM o, jsonb_to_recordset($16::jsonb) AS x(product_id TEXT, name TEXT, price INT, qty INT)
               RETURNING product_id
             )
             SELECT o.*, (SELECT count(*) FROM i) AS item_rows FROM o`,
            [newOrderCode(), accessKey, c.name, c.phone, c.email, c.city, c.district, c.address, c.note, pay,
              cart.subtotal, cart.discount, cart.shipping, cart.total, cart.coupon ?? null, JSON.stringify(cart.lines), cart.shipCoupon ?? null],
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
      await giveBack(); // tạo đơn lỗi → trả lại lượt dùng mã
      throw e;
    }
    const o = rows[0];
    const payment = pay === 'bank'
      ? { method: 'bank', ...bank, amount: o.total, content: o.code, qr: qrUrl(bank, o.total, o.code) }
      : { method: 'cod' };
    send(res, 201, { order: publicOrder(o, cart.lines), accessKey, payment, now: new Date().toISOString() });
  },
});
