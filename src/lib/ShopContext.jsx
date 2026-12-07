import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_PRODUCTS, PRODUCT_ALIAS, isSoon } from '../data';
import { adminPass } from './api';
import { storage } from './utils';

const ShopContext = createContext(null);
export const useShop = () => useContext(ShopContext);

// State được đồng bộ vào localStorage
function usePersisted(key, initial) {
  const [value, setValue] = useState(() => storage.get(key, initial));
  useEffect(() => { storage.set(key, value); }, [key, value]);
  return [value, setValue];
}

export function ShopProvider({ children }) {
  const [products, setProducts] = usePersisted('my_products_v11', DEFAULT_PRODUCTS);
  const [cart, setCart] = usePersisted('my_cart_v2', []);
  const [messages, setMessages] = usePersisted('my_msgs', []);
  // Mã giảm giá đã được máy chủ chấp nhận, tối đa 1 mã mỗi loại: { freeship: {...}, percent: {...} }.
  // Mỗi mã: { code, kind, value, label }. Máy chủ kiểm tra và tính lại khi đặt hàng.
  const [couponSlots, setCouponSlots] = usePersisted('my_coupons_v2', {});
  const coupons = useMemo(() => ['freeship', 'percent'].map(k => couponSlots?.[k]).filter(Boolean), [couponSlots]);
  // Thêm mã: cùng loại thì thay mã cũ (trả về mã bị thay để báo cho khách)
  const addCoupon = useCallback(c => {
    const old = couponSlots?.[c.kind];
    setCouponSlots(s => ({ ...s, [c.kind]: c }));
    return old && old.code !== c.code ? old : null;
  }, [couponSlots, setCouponSlots]);
  const removeCoupon = useCallback(code => setCouponSlots(s => Object.fromEntries(Object.entries(s || {}).filter(([, c]) => c?.code !== code))), [setCouponSlots]);
  // Đã đăng nhập quản trị trong phiên này (mật khẩu lưu sessionStorage, máy chủ kiểm tra ở mỗi lần gọi API)
  const [isAdmin, setIsAdmin] = useState(() => !!adminPass.get());
  const [toastMsg, setToastMsg] = useState({ text: '', show: false });
  const toastTimer = useRef();

  const toast = useCallback(text => {
    setToastMsg({ text, show: true });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(t => ({ ...t, show: false })), 2200);
  }, []);

  const findProduct = useCallback(id => products.find(p => p.id === (PRODUCT_ALIAS[id] || id)), [products]);

  const addToCart = useCallback((id, qty = 1, silent = false) => {
    const p = products.find(x => x.id === id);
    if (!p || isSoon(p)) { toast('Sản phẩm sắp ra mắt, chưa thể đặt mua'); return false; }
    setCart(c => c.some(l => l.id === id) ? c.map(l => l.id === id ? { ...l, qty: l.qty + qty } : l) : [...c, { id, qty }]);
    if (!silent) toast('Đã thêm vào giỏ hàng 🛒');
    return true;
  }, [products, setCart, toast]);

  const changeQty = (id, delta) => setCart(c => c.map(l => l.id === id ? { ...l, qty: l.qty + delta } : l).filter(l => l.qty > 0));
  const removeFromCart = id => setCart(c => c.filter(l => l.id !== id));

  const totals = useMemo(() => {
    const lines = cart.map(l => ({ ...l, p: products.find(p => p.id === l.id) })).filter(l => l.p && !isSoon(l.p));
    const sub = lines.reduce((s, l) => s + l.p.price * l.qty, 0);
    const baseShip = sub === 0 || sub >= 500000 ? 0 : 30000;
    // Cùng công thức với máy chủ (api/_lib/coupons.js): % tính trên tiền hàng, freeship bỏ phí ship
    const pct = couponSlots?.percent;
    const discount = pct ? Math.round(sub * pct.value / 100) : 0;
    const ship = couponSlots?.freeship ? 0 : baseShip;
    const count = lines.reduce((s, l) => s + l.qty, 0);
    return { lines, sub, baseShip, discount, pct: pct?.value || 0, ship, count, total: sub - discount + ship };
  }, [cart, products, couponSlots]);

  // Đơn đã tạo trên máy chủ → làm trống giỏ
  const clearCart = useCallback(() => { setCart([]); setCouponSlots({}); }, [setCart, setCouponSlots]);

  const value = {
    products, setProducts, findProduct,
    cart, addToCart, changeQty, removeFromCart, totals, coupons, addCoupon, removeCoupon,
    clearCart,
    messages, setMessages,
    isAdmin, setIsAdmin,
    toast, toastMsg,
  };
  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}
