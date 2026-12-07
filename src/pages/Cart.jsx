import { useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState, PageHero, QtyInput } from '../components/Blocks';
import { ArrowLeft, Truck, X } from '../components/Icons';
import OrderLookup from '../components/OrderLookup';
import { ProductThumb } from '../components/ProductArt';
import { api } from '../lib/api';
import { useShop } from '../lib/ShopContext';
import { money } from '../lib/utils';

// Ô nhập mã giảm giá: máy chủ kiểm tra mã còn dùng được không rồi mới áp vào giỏ.
// Dùng được cùng lúc 1 mã miễn phí vận chuyển + 1 mã giảm %; nhập mã cùng loại thì thay mã cũ.
function CouponBox() {
  const { cart, coupons, addCoupon, removeCoupon, toast } = useShop();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Không dùng <form> để đặt được bên trong form thanh toán (form lồng nhau không hợp lệ)
  const apply = async e => {
    e?.preventDefault();
    if (!code.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const d = await api('/coupon-check', { method: 'POST', body: { code, items: cart.map(l => ({ id: l.id, qty: l.qty })) } });
      const replaced = addCoupon(d.coupon);
      setCode('');
      toast(replaced ? `Đã đổi ${replaced.code} sang ${d.coupon.code}` : `Đã áp dụng mã ${d.coupon.code}`);
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };
  const kinds = coupons.map(c => c.kind);
  const missing = !kinds.includes('freeship') ? 'mã miễn phí ship' : !kinds.includes('percent') ? 'mã giảm %' : null;
  return (
    <div className="coupon-wrap">
      {coupons.map(c => (
        <div className="coupon-on" key={c.code}>
          <span><b>{c.code}</b><small>{c.label}</small></span>
          <button type="button" className="link-btn" onClick={() => removeCoupon(c.code)}>Bỏ mã</button>
        </div>
      ))}
      <div className="coupon">
        <input className="input" value={code} onChange={e => { setCode(e.target.value); setError(''); }}
          placeholder={coupons.length && missing ? `Thêm ${missing}` : coupons.length ? 'Nhập mã khác để thay' : 'Nhập mã giảm giá'}
          aria-label="Mã giảm giá" autoComplete="off" spellCheck={false} maxLength={40} onKeyDown={e => { if (e.key === 'Enter') apply(e); }} />
        <button type="button" className="btn btn-sm btn-yellow" onClick={apply} disabled={busy || !code.trim()}>{busy ? '…' : 'Áp dụng'}</button>
        {error && <p className="coupon-err" role="alert">{error}</p>}
      </div>
      <p className="coupon-hint">Dùng cùng lúc được 1 mã freeship + 1 mã giảm %.</p>
    </div>
  );
}

export function OrderSummary({ withCoupon }) {
  const { totals: t } = useShop();
  return (
    <>
      <div className="sum-line"><span>Tạm tính</span><span>{money(t.sub)}</span></div>
      {t.discount > 0 && <div className="sum-line discount"><span>Giảm giá {t.pct}%</span><span>−{money(t.discount)}</span></div>}
      <div className="sum-line">
        <span>Phí vận chuyển</span>
        <span className="nowrap">{t.ship ? money(t.ship) : t.baseShip ? <><s className="muted">{money(t.baseShip)}</s> Miễn phí</> : 'Miễn phí'}</span>
      </div>
      {withCoupon && <CouponBox />}
      <div className="sum-line total"><span>Tổng cộng</span><span>{money(t.total)}</span></div>
    </>
  );
}

export default function Cart() {
  const { totals: t, changeQty, removeFromCart } = useShop();
  const hero = <PageHero title="Giỏ hàng của bạn">Giỏ hàng</PageHero>;

  if (!t.lines.length) return (
    <>
      {hero}
      <section className="section">
        <div className="container panel">
          <EmptyState pic="kids-sit" title="Giỏ hàng đang trống" action={<Link to="/san-pham" className="btn">Xem sản phẩm</Link>}>
            Chưa có gì trong giỏ. Xem Bộ 1 cho bé 5–8 tuổi hoặc Bộ 2 cho trẻ 9–15 tuổi nhé!
          </EmptyState>
        </div>
        <div className="container lookup-wrap"><OrderLookup /></div>
      </section>
    </>
  );

  const freeLeft = 500000 - t.sub;
  return (
    <>
      {hero}
      <section className="section">
        <div className="container cart-layout">
          <div className="panel">
            <h3>Sản phẩm ({t.count})</h3>
            {freeLeft > 0 && (
              <div className="result-box" style={{ margin: '0 0 10px' }}>
                <span className="with-ic"><Truck size={20} /><span>Mua thêm <b>{money(freeLeft)}</b> để được <b>miễn phí vận chuyển</b></span></span>
                <div className="jar-bar" style={{ background: '#fff' }}><i style={{ width: `${t.sub / 5000}%`, background: 'var(--green)' }} /></div>
              </div>
            )}
            {t.lines.map(l => (
              <div className="cart-row" key={l.id}>
                <Link to={`/san-pham/${l.id}`} className="cart-thumb"><ProductThumb p={l.p} size="sm" /></Link>
                <div><h4>{l.p.name}</h4><span style={{ fontSize: 13, color: 'var(--muted)' }}>{money(l.p.price)}</span></div>
                <QtyInput value={l.qty} onChange={v => changeQty(l.id, v - l.qty)} />
                <b className="line-total" style={{ color: 'var(--red)' }}>{money(l.p.price * l.qty)}</b>
                <button className="remove" onClick={() => removeFromCart(l.id)} aria-label="Xóa"><X size={14} /></button>
              </div>
            ))}
            <div style={{ marginTop: 16 }}><Link to="/san-pham" className="btn btn-ghost btn-sm"><ArrowLeft /> Tiếp tục mua sắm</Link></div>
          </div>
          <div className="panel">
            <h3>Tóm tắt đơn hàng</h3>
            <OrderSummary withCoupon />
            <Link to="/thanh-toan" className="btn btn-block" style={{ marginTop: 16 }}>Tiến hành thanh toán</Link>
          </div>
        </div>
        <div className="container lookup-wrap"><OrderLookup /></div>
      </section>
    </>
  );
}
