// Các màn quản trị: chi tiết đơn (đủ thông tin khách, địa chỉ), Khách hàng, Mã giảm giá
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Arrow, ArrowLeft, Check, Copy, Mail, Phone, Pin, X } from './Icons';
import Select from './Select';
import { api, ORDER_STATUS, PAY_METHOD, PAY_STATUS } from '../lib/api';
import { useShop } from '../lib/ShopContext';
import { fmtDate, money } from '../lib/utils';

const STATUS_OPTS = Object.entries(ORDER_STATUS).map(([v, [l]]) => [v, l]);
const fmtTime = d => (d ? new Date(d).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '');

function useAdminApi() {
  const { setIsAdmin, toast } = useShop();
  return useCallback(async (path, opts = {}) => {
    try { return await api(path, { ...opts, admin: true }); }
    catch (e) {
      if (e.status === 401) setIsAdmin(false);
      else toast(e.message);
      throw e;
    }
  }, [setIsAdmin, toast]);
}

function CopyBtn({ text, label = 'Chép', icon = false }) {
  const [done, setDone] = useState(false);
  const copy = () => navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1200); });
  // Bản chỉ có biểu tượng (cạnh từng mã): chép xong đổi thành dấu tích
  if (icon) return (
    <button type="button" className={`copy-icon ${done ? 'done' : ''}`} onClick={copy} aria-label={done ? 'Đã chép' : `Chép ${text}`} title={done ? 'Đã chép' : 'Chép mã'}>
      {done ? <Check size={15} /> : <Copy size={15} />}
    </button>
  );
  return <button type="button" className="copy-btn" onClick={copy}>{done ? 'Đã chép' : label}</button>;
}

/* ---------------- Phân trang (cắt danh sách ở trình duyệt) ---------------- */
// Danh sách đổi số dòng (đổi bộ lọc, tìm kiếm) → về trang 1; bật/tắt một mã thì vẫn ở trang đang xem
export function usePaged(list, size = 20) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil((list?.length || 0) / size));
  useEffect(() => { setPage(1); }, [list?.length]);
  const cur = Math.min(page, pages);
  return { rows: list ? list.slice((cur - 1) * size, cur * size) : list, page: cur, pages, setPage, size, total: list?.length || 0 };
}

export function Pager({ p, unit = 'mục' }) {
  if (!p.total || p.pages <= 1) return null;
  // Hiện tối đa 7 nút số: 1 … 4 5 6 … 20
  const nums = [...new Set([1, p.pages, p.page - 1, p.page, p.page + 1].filter(n => n >= 1 && n <= p.pages))].sort((a, b) => a - b);
  const go = n => { p.setPage(n); document.querySelector('.admin-main')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  return (
    <nav className="pager admin-pager" aria-label="Phân trang">
      <button type="button" onClick={() => go(p.page - 1)} disabled={p.page === 1} aria-label="Trang trước"><ArrowLeft /></button>
      {nums.map((n, i) => (
        <span key={n} style={{ display: 'contents' }}>
          {i > 0 && n - nums[i - 1] > 1 && <span className="pg-gap">…</span>}
          <button type="button" className={n === p.page ? 'on' : ''} onClick={() => go(n)} aria-current={n === p.page ? 'page' : undefined}>{n}</button>
        </span>
      ))}
      <button type="button" onClick={() => go(p.page + 1)} disabled={p.page === p.pages} aria-label="Trang sau"><Arrow /></button>
      <span className="pg-info">{(p.page - 1) * p.size + 1}–{Math.min(p.page * p.size, p.total)} / {p.total} {unit}</span>
    </nav>
  );
}

/* ---------------- Chi tiết đơn ---------------- */
export function OrderDetail({ code, onClose, onChanged }) {
  const call = useAdminApi();
  const { toast } = useShop();
  const [o, setO] = useState(null);
  useEffect(() => { call(`/admin/orders/${code}`).then(d => setO(d.order)).catch(() => onClose()); }, [code]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [onClose]);
  const patch = async body => {
    try { const d = await call(`/admin/orders/${code}`, { method: 'PATCH', body }); setO(d.order); toast('Đã cập nhật đơn'); onChanged?.(); } catch { /* đã báo */ }
  };
  const fullAddress = o && [o.address, o.district, o.city].filter(Boolean).join(', ');
  return (
    <div className="modal order-modal" role="dialog" aria-modal="true" aria-label={`Đơn ${code}`} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="panel">
        <div className="om-head">
          <h3>Đơn {code}</h3>
          <button type="button" className="om-close" onClick={onClose} aria-label="Đóng"><X size={18} /></button>
        </div>
        {!o ? <p className="empty">Đang tải…</p> : (
          <>
            <p className="muted om-time">Đặt lúc {fmtTime(o.created_at)}{o.cancel_reason === 'expired' ? ' · tự hủy vì quá 15 phút chưa chuyển khoản' : ''}</p>
            <section className="om-sec">
              <h4>Khách hàng</h4>
              <div className="om-cust">
                <b>{o.name}</b>
                <a href={`tel:${o.phone}`}><Phone size={15} />{o.phone}</a>
                {o.email && <a href={`mailto:${o.email}`}><Mail size={15} />{o.email}</a>}
                <span><Pin size={15} />{fullAddress}<CopyBtn text={`${o.name} – ${o.phone} – ${fullAddress}`} label="Chép địa chỉ" /></span>
                {o.note && <span className="om-note">Ghi chú: {o.note}</span>}
              </div>
            </section>
            <section className="om-sec">
              <h4>Sản phẩm</h4>
              {o.items.map(i => <div className="sum-line" key={i.id}><span>{i.name} × {i.qty}</span><span>{money(i.price * i.qty)}</span></div>)}
              <div className="sum-line"><span>Tạm tính</span><span>{money(o.subtotal)}</span></div>
              {o.discount > 0 && <div className="sum-line discount"><span>Giảm giá ({o.coupon})</span><span>−{money(o.discount)}</span></div>}
              <div className="sum-line"><span>Phí vận chuyển{o.ship_coupon ? ` (${o.ship_coupon})` : o.coupon && !o.discount ? ` (${o.coupon})` : ''}</span><span>{o.shipping ? money(o.shipping) : 'Miễn phí'}</span></div>
              <div className="sum-line total"><span>Tổng cộng</span><span>{money(o.total)}</span></div>
            </section>
            <section className="om-sec">
              <h4>Thanh toán</h4>
              <div className="om-row">
                <span className={`status ${(PAY_STATUS[o.payment_status] || PAY_STATUS.unpaid)[1]}`}>{(PAY_STATUS[o.payment_status] || PAY_STATUS.unpaid)[0]}</span>
                <span>{PAY_METHOD[o.pay_method]}</span>
                {o.paid_amount > 0 && <span>Đã nhận {money(o.paid_amount)}{o.paid_at ? ` · ${fmtTime(o.paid_at)}` : ''}</span>}
                {o.payment_status !== 'paid' && <button type="button" className="link-btn" onClick={() => patch({ markPaid: true })}>Đánh dấu đã thu</button>}
              </div>
              {o.payments.length > 0 && (
                <ul className="om-pays">
                  {o.payments.map(p => <li key={p.sepay_id}><b>+{money(p.amount)}</b> · {p.transaction_date} · {p.gateway} · {p.reference_code}</li>)}
                </ul>
              )}
            </section>
            <section className="om-sec">
              <h4>Trạng thái giao hàng</h4>
              <Select size="sm" ariaLabel="Trạng thái đơn" value={o.status} onChange={v => patch({ status: v })} options={STATUS_OPTS} />
            </section>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------------- Khách hàng ---------------- */
export function Customers({ openOrder }) {
  const call = useAdminApi();
  const [q, setQ] = useState('');
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(null);
  const pg = usePaged(list, 20);
  useEffect(() => {
    const t = setTimeout(() => { call(`/admin/customers${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`).then(d => setList(d.customers)).catch(() => {}); }, 250);
    return () => clearTimeout(t);
  }, [q, call]);
  const csv = () => downloadCsv('khach-hang-moniyo.csv', [
    ['Tên', 'Số điện thoại', 'Email', 'Địa chỉ', 'Số đơn', 'Đơn chưa hủy', 'Giá trị đơn', 'Đã thanh toán', 'Đơn gần nhất'],
    ...list.map(c => [c.name, c.phone, c.email || '', c.address, c.orders, c.active_orders, c.spent, c.paid, fmtDate(c.last_order)]),
  ]);
  return (
    <>
      <div className="admin-head">
        <h2>Khách hàng</h2>
        {list?.length > 0 && <button className="btn btn-sm btn-ghost" onClick={csv}>Tải danh sách (CSV)</button>}
      </div>
      <p className="muted admin-sub">Gộp từ các đơn đã đặt theo số điện thoại. Tên, email, địa chỉ lấy theo đơn gần nhất.</p>
      <input className="input admin-search" placeholder="Tìm tên, SĐT, email…" value={q} onChange={e => setQ(e.target.value)} />
      <div className="panel table-wrap">
        {!list ? <p className="empty">Đang tải…</p> : !list.length ? <p className="empty">Chưa có khách hàng nào.</p> : (
          <table className="cust-table">
            <thead><tr><th>Khách hàng</th><th>SĐT</th><th>Địa chỉ</th><th>Số đơn</th><th>Giá trị đơn</th><th>Gần nhất</th></tr></thead>
            <tbody>
              {pg.rows.map(c => (
                <FragmentRows key={c.phone} c={c} open={open === c.phone} toggle={() => setOpen(o => (o === c.phone ? null : c.phone))} openOrder={openOrder} />
              ))}
            </tbody>
          </table>
        )}
        <Pager p={pg} unit="khách" />
      </div>
    </>
  );
}

function FragmentRows({ c, open, toggle, openOrder }) {
  return (
    <>
      <tr className="click-row" onClick={toggle} aria-expanded={open}>
        <td><b>{c.name}</b>{c.email && <div className="muted small">{c.email}</div>}</td>
        <td><a href={`tel:${c.phone}`} onClick={e => e.stopPropagation()}>{c.phone}</a></td>
        <td className="wrap">{c.address}</td>
        <td>{c.active_orders}{c.orders > c.active_orders && <span className="muted small"> (+{c.orders - c.active_orders} hủy)</span>}</td>
        <td>{money(c.spent)}{c.paid < c.spent && <div className="muted small">đã thu {money(c.paid)}</div>}</td>
        <td>{fmtDate(c.last_order)}</td>
      </tr>
      {open && (
        <tr className="sub-row">
          <td colSpan={6}>
            <div className="hist">
              {c.history.map(h => {
                const [sl, sc] = ORDER_STATUS[h.status] || ORDER_STATUS.pending;
                return (
                  <button type="button" key={h.code} className="hist-item" onClick={() => openOrder(h.code)}>
                    <b>{h.code}</b><span>{fmtDate(h.created_at)}</span><span>{money(h.total)}</span><span className={`status ${sc}`}>{sl}</span>
                  </button>
                );
              })}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

/* ---------------- Mã giảm giá ---------------- */
const C_STATUS = [['', 'Mọi trạng thái'], ['available', 'Còn dùng được'], ['used', 'Đã dùng'], ['expired', 'Hết hạn'], ['off', 'Đã tắt']];
const kindLabel = c => (c.kind === 'freeship' ? 'Miễn phí ship' : `Giảm ${c.value}%`);
function couponState(c) {
  if (!c.active) return ['Đã tắt', 'st-cancel'];
  if (c.used_count >= c.max_uses) return ['Đã dùng', 'st-ship'];
  if (c.expires_at && new Date(c.expires_at) <= new Date()) return ['Hết hạn', 'st-cancel'];
  return ['Còn dùng được', 'st-ok'];
}

function downloadCsv(name, rows) {
  const text = '﻿' + rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function NewCoupons({ onDone }) {
  const call = useAdminApi();
  const { toast } = useShop();
  const [f, setF] = useState({ prefix: '', kind: 'percent', value: 10, count: 50, maxUses: 1, expiresAt: `${new Date().getFullYear()}-12-31`, note: '' });
  const [busy, setBusy] = useState(false);
  const set = k => e => setF(s => ({ ...s, [k]: e.target.value }));
  const submit = async e => {
    e.preventDefault();
    setBusy(true);
    try {
      const d = await call('/admin/coupons', { method: 'POST', body: {
        ...f, value: Number(f.value), count: Number(f.count), maxUses: Number(f.maxUses),
        expiresAt: f.expiresAt ? `${f.expiresAt}T23:59:59+07:00` : null,
      } });
      toast(`Đã tạo ${d.codes.length} mã`);
      onDone();
    } catch { /* đã báo */ }
    setBusy(false);
  };
  return (
    <form className="panel new-coupons" onSubmit={submit}>
      <h3>Tạo mã mới</h3>
      <div className="nc-grid">
        <div className="field"><label>Tiền tố mã</label><input className="input" value={f.prefix} onChange={set('prefix')} placeholder="VD: TET2027" required maxLength={12} /></div>
        <div className="field"><label>Loại</label><Select value={f.kind} onChange={v => setF(s => ({ ...s, kind: v }))} options={[['percent', 'Giảm % tiền hàng'], ['freeship', 'Miễn phí vận chuyển']]} ariaLabel="Loại mã" /></div>
        {f.kind === 'percent' && <div className="field"><label>Giảm (%)</label><input className="input" type="number" min="1" max="90" value={f.value} onChange={set('value')} required /></div>}
        <div className="field"><label>Số lượng mã</label><input className="input" type="number" min="1" max="500" value={f.count} onChange={set('count')} required /></div>
        <div className="field"><label>Lượt dùng mỗi mã</label><input className="input" type="number" min="1" value={f.maxUses} onChange={set('maxUses')} required /></div>
        <div className="field"><label>Hạn dùng (hết ngày)</label><input className="input" type="date" value={f.expiresAt} onChange={set('expiresAt')} /></div>
        <div className="field nc-note"><label>Ghi chú</label><input className="input" value={f.note} onChange={set('note')} placeholder="VD: tặng khách mua hội chợ" maxLength={200} /></div>
      </div>
      <p className="muted small">Mã có dạng {(f.prefix || 'TIENTO').toUpperCase().replace(/[^A-Z0-9]/g, '')}-XXXXX, mỗi mã một chuỗi ngẫu nhiên.</p>
      <button className="btn btn-sm" disabled={busy}>{busy ? 'Đang tạo…' : 'Tạo mã'}</button>
    </form>
  );
}

export function Coupons({ openOrder }) {
  const call = useAdminApi();
  const { toast } = useShop();
  const [batch, setBatch] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [creating, setCreating] = useState(false);
  const qs = new URLSearchParams(Object.entries({ batch, status, q: q.trim() }).filter(([, v]) => v)).toString();
  const load = useCallback(() => call(`/admin/coupons${qs ? `?${qs}` : ''}`).then(setData).catch(() => {}), [call, qs]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);
  const batches = data?.batches || [];
  const list = data?.coupons;
  const pg = usePaged(list, 25);
  const batchOpts = useMemo(() => [['', 'Mọi nhóm mã'], ...batches.map(b => [b.batch, b.batch])], [batches]);

  const toggle = async c => { try { await call(`/admin/coupons/${c.code}`, { method: 'PATCH', body: { active: !c.active } }); toast(c.active ? 'Đã tắt mã' : 'Đã bật mã'); load(); } catch { /* đã báo */ } };
  const remove = async c => {
    if (!window.confirm(`Xóa mã ${c.code}? Không khôi phục được.`)) return;
    try { await call(`/admin/coupons/${c.code}`, { method: 'DELETE' }); toast('Đã xóa mã'); load(); } catch { /* đã báo */ }
  };
  const csv = () => downloadCsv(`ma-giam-gia${batch ? '-' + batch : ''}.csv`, [
    ['Mã', 'Nhóm', 'Loại', 'Đã dùng', 'Số lượt', 'Hạn dùng', 'Trạng thái', 'Đơn đã dùng', 'Ghi chú'],
    ...list.map(c => [c.code, c.batch, kindLabel(c), c.used_count, c.max_uses, fmtDate(c.expires_at), couponState(c)[0], c.orders.map(o => o.code).join(' '), c.note || '']),
  ]);

  return (
    <>
      <div className="admin-head">
        <h2>Mã giảm giá</h2>
        <button className="btn btn-sm" onClick={() => setCreating(v => !v)}>{creating ? 'Đóng' : '+ Tạo mã mới'}</button>
      </div>
      {creating && <NewCoupons onDone={() => { setCreating(false); load(); }} />}

      <div className="batch-cards">
        {batches.map(b => (
          <button type="button" key={b.batch} className={`batch-card ${batch === b.batch ? 'on' : ''}`} onClick={() => setBatch(v => (v === b.batch ? '' : b.batch))} aria-pressed={batch === b.batch}>
            <span className="bc-kind">{kindLabel(b)}</span>
            <b>{b.batch}</b>
            <span className="bc-left"><strong>{b.available}</strong> / {b.total} còn dùng được</span>
            <span className="bar"><i style={{ width: `${b.total ? (b.used / b.total) * 100 : 0}%` }} /></span>
            <span className="muted small">Đã dùng {b.used}{b.expired ? ` · hết hạn ${b.expired}` : ''}{b.off ? ` · tắt ${b.off}` : ''}{b.discount_given ? ` · đã giảm ${money(b.discount_given)}` : ''}</span>
            {b.expires_at && <span className="muted small">Hạn {fmtDate(b.expires_at)}</span>}
          </button>
        ))}
      </div>

      <div className="admin-filters">
        <input className="input" placeholder="Tìm mã…" value={q} onChange={e => setQ(e.target.value)} />
        <Select size="sm" ariaLabel="Lọc nhóm mã" value={batch} onChange={setBatch} options={batchOpts} />
        <Select size="sm" ariaLabel="Lọc trạng thái mã" value={status} onChange={setStatus} options={C_STATUS} />
        {list?.length > 0 && (
          <>
            <CopyBtn text={list.map(c => c.code).join('\n')} label={`Chép ${list.length} mã`} />
            <button type="button" className="copy-btn" onClick={csv}>Tải CSV</button>
          </>
        )}
      </div>

      <div className="panel table-wrap">
        {!list ? <p className="empty">Đang tải…</p> : !list.length ? <p className="empty">Không có mã nào.</p> : (
          <table>
            <thead><tr><th>Mã</th><th>Loại</th><th>Lượt dùng</th><th>Hạn dùng</th><th>Trạng thái</th><th>Đơn đã dùng</th><th className="actions-col"><span className="sr-only">Thao tác</span></th></tr></thead>
            <tbody>
              {pg.rows.map(c => {
                const [sl, sc] = couponState(c);
                return (
                  <tr key={c.code}>
                    <td><span className="code-cell"><b className="mono">{c.code}</b><CopyBtn text={c.code} icon /></span></td>
                    <td>{kindLabel(c)}</td>
                    <td>{c.used_count}/{c.max_uses}</td>
                    <td>{c.expires_at ? fmtDate(c.expires_at) : 'Không hạn'}</td>
                    <td><span className={`status ${sc}`}>{sl}</span></td>
                    <td className="wrap">{c.orders.length ? c.orders.map(o => <button type="button" key={o.code} className="link-btn" onClick={() => openOrder(o.code)}>{o.code}{o.status === 'cancelled' ? ' (hủy)' : ''}</button>) : <span className="muted">—</span>}</td>
                    <td>
                      {/* Ô bảng giữ nguyên là table-cell (flex nằm ở div bên trong) để ô trống vẫn thẳng hàng, không lệch đường kẻ */}
                      <div className="row-actions">
                        {/* Mã đã dùng hết lượt thì không cần tắt / xóa (đơn bị hủy sẽ trả lượt và nút hiện lại) */}
                        {!(c.active && c.used_count >= c.max_uses) && <button type="button" className="link-btn" onClick={() => toggle(c)}>{c.active ? 'Tắt' : 'Bật'}</button>}
                        {!c.orders.length && <button type="button" className="link-btn danger" onClick={() => remove(c)}>Xóa</button>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <Pager p={pg} unit="mã" />
      </div>
    </>
  );
}
