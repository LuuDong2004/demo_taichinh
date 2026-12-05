// Mã giảm giá: lưu ở bảng coupons. Mỗi mã có số lượt dùng (mặc định 1), hạn dùng, và có thể tắt.
// - freeship: miễn phí vận chuyển
// - percent : giảm value% trên tiền hàng (không tính phí ship)
// Lượt dùng được giữ khi tạo đơn, trả lại khi đơn bị hủy (khách hủy, quản trị hủy, hoặc quá hạn chuyển khoản).
import { randomInt } from 'node:crypto';
import { query } from './db.js';

export const KINDS = ['freeship', 'percent'];
// Bỏ các ký tự dễ nhầm (0/O, 1/I/L) để khách gõ tay không sai
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

// Khách gõ " giam10 - ab12c " → "GIAM10AB12C" để so với mã lưu trong database (bỏ dấu gạch, dấu cách)
export const compact = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export function label(c) {
  return c.kind === 'freeship' ? 'Miễn phí vận chuyển' : `Giảm ${c.value}% tiền hàng`;
}

// Mã còn dùng được không; trả lời lý do cho khách nếu không
export function problem(c, now = new Date()) {
  if (!c) return 'Mã giảm giá không đúng';
  if (!c.active) return 'Mã giảm giá đã ngừng sử dụng';
  if (c.expires_at && new Date(c.expires_at) <= now) return 'Mã giảm giá đã hết hạn';
  if (c.used_count >= c.max_uses) return 'Mã giảm giá đã được sử dụng';
  return null;
}

export async function findCoupon(code) {
  const k = compact(code);
  if (!k || k.length > 40) return null;
  const [c] = await query(`SELECT * FROM coupons WHERE replace(code, '-', '') = $1`, [k]);
  return c || null;
}

// Giữ 1 lượt dùng (nguyên tử: hai khách dùng cùng lúc mã cuối cùng thì chỉ một người được)
export async function claim(code) {
  const [c] = await query(
    `UPDATE coupons SET used_count = used_count + 1
     WHERE code = $1 AND active AND used_count < max_uses AND (expires_at IS NULL OR expires_at > now())
     RETURNING *`, [code]);
  return c || null;
}

export function release(code) {
  if (!code) return null;
  return query('UPDATE coupons SET used_count = GREATEST(used_count - 1, 0) WHERE code = $1', [code]);
}

// Đơn hủy rồi được mở lại (tiền về muộn, quản trị đổi trạng thái) → tính lại lượt dùng, không chặn theo giới hạn
export function reclaim(code) {
  if (!code) return null;
  return query('UPDATE coupons SET used_count = used_count + 1 WHERE code = $1', [code]);
}

// Áp mã vào giỏ đã tính giá ở máy chủ
export function applyCoupon(cart, c) {
  if (!c) return cart;
  const discount = c.kind === 'percent' ? Math.round(cart.subtotal * c.value / 100) : 0;
  const shipping = c.kind === 'freeship' ? 0 : cart.shipping;
  return { ...cart, discount, shipping, total: cart.subtotal - discount + shipping, coupon: c.code };
}

// Tạo hàng loạt mã: PREFIX-XXXXX (5 ký tự ngẫu nhiên), bỏ qua mã trùng
export async function generate({ prefix, kind, value, count, maxUses = 1, expiresAt = null, note = null }) {
  const made = [];
  for (let round = 0; round < 5 && made.length < count; round++) {
    const want = count - made.length;
    const codes = Array.from({ length: want }, () => `${prefix}-${Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`);
    const rows = await query(
      `INSERT INTO coupons (code, kind, value, batch, max_uses, expires_at, note)
       SELECT x, $2, $3, $4, $5, $6, $7 FROM unnest($1::text[]) AS x
       ON CONFLICT (code) DO NOTHING RETURNING code`,
      [codes, kind, kind === 'percent' ? value : 0, prefix, maxUses, expiresAt, note]);
    made.push(...rows.map(r => r.code));
  }
  return made;
}
