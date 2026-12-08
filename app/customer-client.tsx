'use client';

import { CustomerRequests } from '@/components/requests/customer-requests';
import { useRealtime } from '@/components/realtime/use-realtime';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flame,
  Info,
  Minus,
  Plus,
  QrCode,
  Receipt,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  Utensils,
  Wifi,
} from 'lucide-react';
import { Menu, OrderStatus, State, statusLabel, total } from './lib/pos';
import {
  buildNoteWithOptions,
  DishArtwork,
  getDishMeta,
} from '@/components/pos/menu-visuals';
import { ModalDialog } from '@/components/pos/modal-dialog';
import {
  ConnectionBanner,
  EmptyStateCard,
  ErrorBanner,
} from '@/components/pos/status-banners';
import { formatMoney, formatTime } from '@/components/pos/use-pos-client';
import './customer.css';

interface CartLine {
  lineKey: string;
  menuId: string;
  name: string;
  price: number;
  quantity: number;
  optionSummary: string;
}

const ORDER_STEPS: { key: OrderStatus; label: string }[] = [
  { key: 'payment_due', label: '결제대기' },
  { key: 'pending', label: '확인대기' },
  { key: 'received', label: '접수완료' },
  { key: 'cooking', label: '조리중' },
  { key: 'done', label: '조리완료' },
];

export default function Customer({
  initial,
  mobile = false,
  preview = false,
}: {
  initial: State;
  mobile?: boolean;
  preview?: boolean;
}) {
  const [state, setState] = useState<State | null>(initial);
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState(false);
  const [dataConnected, setConnected] = useState(true);
  const [streamConnected,setStreamConnected]=useState(false);
  const connected=dataConnected&&streamConnected;
  const [reconnecting, setReconnecting] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);

  // Navigation & UI state
  const [mobileView, setMobileView] = useState<
    'entry' | 'menu' | 'orders' | 'call'
  >(mobile ? 'entry' : 'menu');
  const [category, setCategory] = useState('전체');
  const [searchQuery, setSearchQuery] = useState('');

  // Dish detail & Cart
  const [detailDish, setDetailDish] = useState<Menu | null>(null);
  const [detailQty, setDetailQty] = useState(1);
  const [detailOptions, setDetailOptions] = useState<Record<string, string>>(
    {}
  );
  const [cart, setCart] = useState<CartLine[]>([]);
  const [note, setNote] = useState('');
  const [cartExpanded, setCartExpanded] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [resultMode, setResultMode] = useState<
    'payment_due' | 'pending' | 'received' | null
  >(null);

  // Utility modals
  const [historyOpen, setHistoryOpen] = useState(false);
  const [callOpen, setCallOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);


  const sequence = useRef(0);
  const submitting = useRef(false);

  const refresh = async (manual = false) => {
    const seq = ++sequence.current;
    if (manual) setReconnecting(true);
    try {
      const r = await fetch(preview?`/api/preview/customer?table=${initial.tables[0].id}`:'/api/customer', { cache: 'no-store' });
      const data = await r.json();
      if (seq !== sequence.current) return;
      if (r.status === 401 || r.status === 403) {
        setState(null);
        setBlocked(true);
        setError(data.error || '방문이 종료되었거나 기기 등록이 해제되었습니다.');
        setCart([]);
        return;
      }
      if (!r.ok) throw new Error();
      setState((old) => (!old || data.version >= old.version ? data : old));
      setConnected(true);
      setReconnecting(false);
      setLastSyncedAt(new Date());
    } catch {
      if (seq === sequence.current) {
        setConnected(false);
        setReconnecting(false);
      }
    }
  };

  useEffect(() => {
    setLastSyncedAt(new Date());

    return () => {
      sequence.current += 10000;

    };
  }, []);

  useRealtime(preview?'/api/events':'/api/customer/events',()=>refresh(false),()=>{setStreamConnected(false);setConnected(false);setReconnecting(true);},()=>{setState(null);setBlocked(true);setCart([]);setError('기기 등록 또는 현재 방문을 확인하세요.');},!blocked,()=>setStreamConnected(true));

  const table = state?.tables[0];

  useEffect(() => {
    setCart([]);
    setNote('');
    setResultMode(null);
  }, [table?.visitId, table?.status]);

  const categories = useMemo(() => {
    if (!state) return ['전체'];
    const base = ['전체', ...(!mobile ? ['인기 메뉴'] : [])];
    return [...base, ...Array.from(new Set(state.menu.map((m) => m.category)))];
  }, [state, mobile]);

  if (blocked || !state || !table) {
    return (
      <main className="customer-access">
        <div className="ep-qr-entry-card">
          <Sparkles size={36} className="ep-end-icon" />
          <span className="ep-state-pill tone-paid">방문 종료 · 접근 만료</span>
          <h1>방문이 종료되었거나 기기 확인이 필요합니다</h1>
          <p role="alert">
            {error || '이전 방문 정보 보호를 위해 접근이 차단되었습니다. 직원에게 새 등록 코드를 요청하세요.'}
          </p>
          <a href="/device" className="ep-btn ep-btn-primary ep-btn-lg">
            새 코드로 기기 등록
          </a>
        </div>
      </main>
    );
  }

  const canBrowse=preview||(table.status==='occupied'&&Boolean(table.visitId));
  const canOrder = !preview && table.status === 'occupied' && Boolean(table.visitId);
  const cartQty = cart.reduce((s, c) => s + c.quantity, 0);
  const cartAmount = cart.reduce((s, c) => s + c.price * c.quantity, 0);
  const visitTotal = total(state.orders);
  const validVisitOrders = state.orders.filter((o) => o.status !== 'cancelled');

  const filteredMenu = state.menu.filter((m) => {
    if (category === '인기 메뉴' && !getDishMeta(m).popular) return false;
    if (category !== '전체' && category !== '인기 메뉴' && m.category !== category)
      return false;
    const q = searchQuery.trim().toLowerCase();
    if (q && !m.name.toLowerCase().includes(q) && !m.category.toLowerCase().includes(q))
      return false;
    return true;
  });

  const openDishDetail = (dish: Menu) => {
    if (dish.soldOut || !canBrowse) return;
    const meta = getDishMeta(dish);
    const defaults: Record<string, string> = {};
    for (const grp of (preview?meta.optionGroups:[])) {
      if (grp.choices[0]) defaults[grp.id] = grp.choices[0].id;
    }
    setDetailOptions(defaults);
    setDetailQty(1);
    setDetailDish(dish);
  };

  const addCartLine = (
    dish: Menu,
    qty: number,
    opts: Record<string, string>
  ) => {
    if (!canBrowse || dish.soldOut) return;
    const optSummary = buildNoteWithOptions(opts, '');
    const lineKey = `${dish.id}::${optSummary}`;
    setCart((prev) => {
      const existing = prev.find((l) => l.lineKey === lineKey);
      if (existing) {
        return prev.map((l) =>
          l.lineKey === lineKey
            ? { ...l, quantity: Math.min(99, l.quantity + qty) }
            : l
        );
      }
      return [
        ...prev,
        {
          lineKey,
          menuId: dish.id,
          name: dish.name,
          price: dish.price,
          quantity: qty,
          optionSummary: optSummary,
        },
      ];
    });
  };

  const changeLineQty = (lineKey: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((l) =>
          l.lineKey === lineKey ? { ...l, quantity: l.quantity + delta } : l
        )
        .filter((l) => l.quantity > 0)
    );
  };

  const submitCustomerOrder = async () => {
    if (preview || !state || !table || submitting.current || cart.length === 0) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    ++sequence.current;

    const qtyByMenu = new Map<string, number>();
    const optStrings: string[] = [];
    for (const line of cart) {
      qtyByMenu.set(line.menuId, (qtyByMenu.get(line.menuId) || 0) + line.quantity);
      if (line.optionSummary) {
        optStrings.push(`${line.name}(${line.optionSummary})`);
      }
    }
    const mergedNote = [...optStrings, note.trim()]
      .filter(Boolean)
      .join(' / ')
      .slice(0, 200);

    const expected: 'payment_due' | 'pending' | 'received' =
      state.settings.paymentMode === 'prepaid'
        ? 'payment_due'
        : state.settings.approval
        ? 'pending'
        : 'received';

    try {
      const r = await fetch('/api/customer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'order',
          tableId: table.id,
          visitId: table.visitId,
          version: state.version,
          requestId: Array.from(
            crypto.getRandomValues(new Uint8Array(16)),
            (b) => b.toString(16).padStart(2, '0')
          ).join(''),
          items: Array.from(qtyByMenu.entries()).map(([id, quantity]) => ({
            id,
            quantity,
          })),
          note: mergedNote,
        }),
      });
      const data = await r.json();
      if (r.status === 401 || r.status === 403) {
        setState(null);
        setBlocked(true);
        setError(data.error);
        return;
      }
      if (!r.ok) throw new Error(data.error);
      setState((old) => (!old || data.version >= old.version ? data : old));
      setCart([]);
      setNote('');
      setConfirmOpen(false);
      setResultMode(expected);
      if (mobile) setMobileView('orders');
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : '연결을 확인하세요. 주문 내역을 확인한 뒤 다시 시도하세요.'
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const sendService = async (extra:Record<string,unknown>) => {
    if(submitting.current || !connected || !canOrder)return false;
    submitting.current=true;setBusy(true);setError('');++sequence.current;
    try {const r=await fetch('/api/customer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'serviceRequest',tableId:table.id,visitId:table.visitId,version:state.version,requestId:Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''),...extra})});const data=await r.json();if(r.status===401||r.status===403){setState(null);setBlocked(true);}if(!r.ok)throw new Error(data.error);setState(old=>!old||data.version>=old.version?data:old);return true;}
    catch(e){setError(e instanceof Error?e.message:'요청을 보내지 못했습니다.');await refresh(true);return false;}
    finally{submitting.current=false;setBusy(false);}
  };
  const requestsPanel=<CustomerRequests key={table.visitId} state={state} disabled={busy||!connected||!canOrder} send={sendService}/>;

  // ==================== MOBILE QR MODE (/qr) ====================
  if (mobile) {
    return (
      <div className={`ep-app-root ep-qr-stage ${preview?'ep-customer-preview':''}`}>
        {preview&&<div className="ep-design-preview-note">직원 전용 디자인 미리보기 · 실제 주문 전송 없음 <a href="/">직원 POS로 돌아가기 →</a></div>}
        <div className="ep-mobile-frame">
          <header className="ep-mobile-topbar">
            <button
              type="button"
              className="ep-mobile-store-btn"
              onClick={() => setMobileView('entry')}
            >
              <QrCode size={16} />
              <strong>{state.settings.name}</strong>
              <span className="ep-mobile-table-chip">
                {String(table.id).padStart(2, '0')}번석
              </span>
            </button>
            <button
              type="button"
              className="ep-mobile-wifi-btn"
              onClick={() => setGuideOpen(true)}
            >
              <Wifi size={15} />
              <span>Wi-Fi</span>
            </button>
          </header>

          <ConnectionBanner
            compact
            connected={connected}
            reconnecting={reconnecting}
            lastSyncedAt={lastSyncedAt}
            onRetry={() => void refresh(true)}
          />
          <ErrorBanner
            error={error}
            onDismiss={() => setError('')}
            onRetry={() => void refresh(true)}
          />

          {mobileView === 'entry' ? (
            <main className="ep-mobile-body ep-mobile-centered">
              <div className="ep-qr-entry-card">
                <div className="ep-qr-icon-ring">
                  <QrCode size={30} />
                </div>
                <span className="ep-qr-eyebrow">{preview?'직원 전용 디자인 미리보기':'매장 테이블 인증 완료'}</span>
                <h1>
                  <strong>{String(table.id).padStart(2, '0')}번 테이블</strong>에서
                  <br />
                  주문을 시작할까요?
                </h1>
                <p>
                  {preview?'메뉴와 장바구니를 살펴보세요. 실제 주문은 전송되지 않습니다.':canOrder
                    ? '자리에서 한 손으로 메뉴를 고르고 주문 진행 상태를 실시간으로 확인하세요.'
                    : '직원이 테이블 착석을 확인하면 바로 주문하실 수 있습니다.'}
                </p>
                <button
                  type="button"
                  disabled={!canBrowse}
                  className="ep-btn ep-btn-primary ep-btn-lg ep-btn-block"
                  onClick={() => setMobileView('menu')}
                >
                  메뉴판 열기 <ChevronRight size={18} />
                </button>
                <button
                  type="button"
                  className="ep-btn ep-btn-ghost ep-btn-block"
                  onClick={() => setGuideOpen(true)}
                >
                  <Wifi size={15} /> 매장 내부망 Wi-Fi 안내
                </button>
              </div>
            </main>
          ) : mobileView === 'menu' ? (
            <main className="ep-mobile-body">
              <div className="ep-mobile-search-sticky">
                <div className="ep-search-box">
                  <Search size={16} />
                  <input
                    type="search"
                    placeholder="메뉴 검색 (예: 김치찌개, 음료)"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    aria-label="메뉴 검색"
                  />
                </div>
                <div className="ep-mobile-cats">
                  {categories.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`ep-mobile-cat-chip ${
                        category === c ? 'is-active' : ''
                      }`}
                      onClick={() => setCategory(c)}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>

              <div className="ep-mobile-menu-list">
                {filteredMenu.map((dish) => {
                  const meta = getDishMeta(dish);
                  return (
                    <article
                      key={dish.id}
                      className={`ep-mobile-dish-row ${
                        dish.soldOut ? 'is-soldout' : ''
                      }`}
                      onClick={() => openDishDetail(dish)}
                    >
                      <div className="ep-mobile-dish-info">
                        <div className="ep-mobile-dish-badges">
                          {meta.popular && !dish.soldOut && (
                            <span className="ep-popular-inline">인기</span>
                          )}
                          <span className="ep-cat-inline">{dish.category}</span>
                        </div>
                        <h3>{dish.name}</h3>
                        <p>{preview?meta.description:'메뉴 상세에서 수량을 선택하고 필요한 사항을 요청에 남겨 주세요.'}</p>
                        <strong>{formatMoney(dish.price)}</strong>
                      </div>
                      <div className="ep-mobile-dish-thumb">
                        <DishArtwork item={dish} compact />
                        {!dish.soldOut && canBrowse && (
                          <button
                            type="button"
                            disabled={!connected || busy}
                            className="ep-mobile-quick-add"
                            aria-label={`${dish.name} 추가`}
                            onClick={(e) => {
                              e.stopPropagation();
                              addCartLine(dish, 1, {});
                            }}
                          >
                            <Plus size={17} />
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </main>
          ) : mobileView === 'orders' ? (
            <main className="ep-mobile-body">
              {resultMode && (
                <div
                  className={`ep-mobile-result-card ${
                    resultMode === 'received' ? 'is-received' : 'is-pending'
                  }`}
                >
                  {resultMode === 'received' ? (
                    <CheckCircle2 size={24} />
                  ) : (
                    <Clock size={24} />
                  )}
                  <div>
                    <strong>
                      {resultMode === 'payment_due'
                        ? '선불 결제 확인 대기 중입니다'
                        : resultMode === 'pending'
                        ? '직원 확인 대기 중입니다'
                        : '주방에 주문이 접수되었습니다!'}
                    </strong>
                    <p>
                      {resultMode === 'payment_due'
                        ? '카운터에서 결제 확인 후 조리가 시작됩니다.'
                        : resultMode === 'pending'
                        ? '직원이 확인하는 즉시 주방으로 전달됩니다.'
                        : '조리 진행 상태를 아래에서 확인하세요.'}
                    </p>
                  </div>
                </div>
              )}

              {requestsPanel}
              <div className="ep-mobile-section-head">
                <h2>이번 방문 주문 ({validVisitOrders.length}건)</h2>
                <strong>{formatMoney(visitTotal)}</strong>
              </div>

              {state.orders.length === 0 ? (
                <EmptyStateCard
                  compact
                  icon={<Receipt size={24} />}
                  title="아직 주문 내역이 없습니다"
                  description="메뉴판에서 음식을 담아 주문해 보세요."
                />
              ) : (
                <div className="ep-mobile-orders-list">
                  {state.orders
                    .slice()
                    .reverse()
                    .map((o) => {
                      const stepIdx = ORDER_STEPS.findIndex(
                        (s) => s.key === o.status
                      );
                      return (
                        <article key={o.id} className="ep-mobile-order-card">
                          <div className="ep-order-ticket-head">
                            <span className={`ep-order-badge status-${o.status}`}>
                              {statusLabel[o.status]}
                            </span>
                            <small>{formatTime(o.createdAt)}</small>
                          </div>
                          {o.status !== 'cancelled' && (
                            <div className="ep-step-track">
                              {ORDER_STEPS.map((st, idx) => {
                                if (
                                  st.key === 'payment_due' &&
                                  o.paymentMode !== 'prepaid' &&
                                  o.status !== 'payment_due'
                                )
                                  return null;
                                if (
                                  st.key === 'pending' &&
                                  !o.approval &&
                                  o.status !== 'pending'
                                )
                                  return null;
                                return (
                                  <div
                                    key={st.key}
                                    className={`ep-step-node ${
                                      idx <= stepIdx ? 'is-done' : ''
                                    } ${o.status === st.key ? 'is-current' : ''}`}
                                  >
                                    <span className="ep-step-dot" />
                                    <small>{st.label}</small>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                          {o.items.map((i, idx) => (
                            <div key={idx} className="ep-ticket-line">
                              <span>
                                {i.name} × {i.quantity}
                              </span>
                              <b>{formatMoney(i.price * i.quantity)}</b>
                            </div>
                          ))}
                          {o.note && <p className="ep-ticket-note">요청: {o.note}</p>}
                        </article>
                      );
                    })}
                </div>
              )}
            </main>
          ) : (
            <main className="ep-mobile-body">
              {requestsPanel}
            </main>
          )}

          {mobileView !== 'entry' && (
            <div className="ep-mobile-bottom-dock">
              {cartQty > 0 && mobileView === 'menu' && (
                <button
                  type="button"
                  className="ep-mobile-floating-cart"
                  onClick={() => setConfirmOpen(true)}
                >
                  <span className="ep-cart-count-circle">{cartQty}</span>
                  <strong>장바구니 · 주문하기</strong>
                  <b>{formatMoney(cartAmount)}</b>
                </button>
              )}
              <nav className="ep-mobile-tabbar" aria-label="모바일 하단 메뉴">
                <button
                  type="button"
                  className={mobileView === 'menu' ? 'is-active' : ''}
                  onClick={() => setMobileView('menu')}
                >
                  <Utensils size={19} />
                  <span>메뉴판</span>
                </button>
                <button
                  type="button"
                  className={mobileView === 'orders' ? 'is-active' : ''}
                  onClick={() => setMobileView('orders')}
                >
                  <Receipt size={19} />
                  <span>주문내역 ({validVisitOrders.length})</span>
                </button>
                <button
                  type="button"
                  className={mobileView === 'call' ? 'is-active' : ''}
                  onClick={() => setMobileView('call')}
                >
                  <Bell size={19} />
                  <span>직원호출</span>
                </button>
              </nav>
            </div>
          )}
        </div>

        {/* Shared Dish & Cart Modals */}
        <ModalDialog
          open={Boolean(detailDish)}
          onClose={() => setDetailDish(null)}
          title={detailDish?.name || '메뉴 상세'}
          subtitle={detailDish ? formatMoney(detailDish.price) : ''}
          size="sheet"
        >
          {detailDish && (() => {
            const meta = getDishMeta(detailDish);
            return (
              <div className="ep-dish-detail-modal">
                <div className="ep-dish-detail-hero">
                  <DishArtwork item={detailDish} />
                </div>
                <p className="ep-dish-detail-desc">{preview?meta.description:'메뉴 상세에서 수량을 선택하고 필요한 사항을 요청에 남겨 주세요.'}</p>
                <div className="ep-allergen-box">
                  <span>알레르기 안내: {preview?`디자인 예시 · ${meta.allergens.join(', ')}`:'직원에게 재료와 알레르기 정보를 확인해 주세요.'}</span>
                </div>
                {(preview?meta.optionGroups:[]).map((grp) => (
                  <div key={grp.id} className="ep-option-group">
                    <div className="ep-option-head">
                      <strong>{grp.label}</strong>
                      <span>{grp.required ? '필수' : '선택'}</span>
                    </div>
                    <div className="ep-tag-row">
                      {grp.choices.map((ch) => (
                        <button
                          key={ch.id}
                          type="button"
                          className={`ep-chip-btn ${
                            detailOptions[grp.id] === ch.id ? 'is-selected' : ''
                          }`}
                          onClick={() =>
                            setDetailOptions((prev) => ({
                              ...prev,
                              [grp.id]: ch.id,
                            }))
                          }
                        >
                          {ch.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
                <div className="ep-dish-detail-footer">
                  <div className="ep-qty-control is-lg">
                    <button
                      type="button"
                      onClick={() => setDetailQty((q) => Math.max(1, q - 1))}
                    >
                      <Minus size={18} />
                    </button>
                    <span>{detailQty}</span>
                    <button
                      type="button"
                      onClick={() => setDetailQty((q) => Math.min(99, q + 1))}
                    >
                      <Plus size={18} />
                    </button>
                  </div>
                  <button
                    type="button"
                    className="ep-btn ep-btn-primary ep-btn-lg"
                    onClick={() => {
                      addCartLine(detailDish, detailQty, detailOptions);
                      setDetailDish(null);
                    }}
                  >
                    {formatMoney(detailDish.price * detailQty)} 담기
                  </button>
                </div>
              </div>
            );
          })()}
        </ModalDialog>

        <ModalDialog
          open={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          title={`장바구니 · ${String(table.id).padStart(2, '0')}번석`}
          size="sheet"
        >
          <div className="ep-stack-form">
            <div className="ep-confirm-list">
              {cart.map((line) => (
                <div key={line.lineKey} className="ep-cart-line">
                  <div className="ep-cart-line-top">
                    <div>
                      <strong>{line.name}</strong>
                      {line.optionSummary && <small>{line.optionSummary}</small>}
                    </div>
                    <button
                      type="button"
                      className="ep-icon-btn ep-icon-btn-sm"
                      onClick={() => changeLineQty(line.lineKey, -line.quantity)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                  <div className="ep-cart-line-bottom">
                    <div className="ep-qty-control">
                      <button
                        type="button"
                        onClick={() => changeLineQty(line.lineKey, -1)}
                      >
                        <Minus size={14} />
                      </button>
                      <span>{line.quantity}</span>
                      <button
                        type="button"
                        onClick={() => changeLineQty(line.lineKey, 1)}
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                    <b>{formatMoney(line.price * line.quantity)}</b>
                  </div>
                </div>
              ))}
            </div>
            <input
              maxLength={140}
              placeholder="주방 요청 사항 (선택)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="ep-input"
            />
            <div className="ep-bill-summary">
              <span>총 주문 금액</span>
              <strong>{formatMoney(cartAmount)}</strong>
            </div>
            <button
              type="button"
              disabled={!canOrder || busy || !connected || cart.length === 0}
              className="ep-btn ep-btn-primary ep-btn-lg ep-btn-block"
              onClick={() => void submitCustomerOrder()}
            >
              {busy ? '주문 전송 중...' : `${formatMoney(cartAmount)} 주문 확정`}
            </button>
          </div>
        </ModalDialog>

        <ModalDialog
          open={guideOpen}
          onClose={() => setGuideOpen(false)}
          title="매장 내부망 Wi-Fi 연결 안내"
          size="sm"
        >
          <div className="ep-guide-list">
            <div>
              <strong>매장 Wi-Fi 연결</strong>
              <p>모바일 데이터 대신 매장 공유기 Wi-Fi에 연결하면 주문 화면이 빠르게 동작합니다.</p>
            </div>
            <div>
              <strong>이용 문의</strong>
              <p>주문 변경·취소 요청을 보내면 직원 확인 후 반영됩니다.</p>
            </div>
          </div>
        </ModalDialog>
      </div>
    );
  }

  // ==================== LANDSCAPE TABLET MODE (/tablet) ====================
  if (!canBrowse) {
    return (
      <main className="ep-tablet-end-screen">
        <div className="ep-tablet-end-card">
          <span className="ep-end-badge">
            {String(table.id).padStart(2, '0')}번 테이블
          </span>
          <Sparkles size={40} className="ep-end-icon" />
          <h1>
            {table.status === 'cleaning'
              ? '다음 손님을 위해 테이블을 정돈하고 있습니다'
              : `${state.settings.name}에 오신 것을 환영합니다`}
          </h1>
          <p>
            {table.status === 'cleaning'
              ? '이전 방문의 주문 정보는 안전하게 초기화되었습니다.'
              : '직원이 착석을 확인하면 바로 메뉴를 선택해 주문하실 수 있습니다.'}
          </p>
        </div>
      </main>
    );
  }

  return (
    <div className={`ep-app-root ${preview?'ep-customer-preview':''}`}>
      {preview&&<div className="ep-design-preview-note">직원 전용 디자인 미리보기 · 실제 주문 전송 없음 <a href="/">직원 POS로 돌아가기 →</a></div>}
      <div className="ep-tablet-shell">
        <aside className="ep-tablet-rail">
          <div className="ep-tablet-store">
            <span className="ep-tablet-table-pill">
              <strong>{String(table.id).padStart(2, '0')}번</strong> 테이블
            </span>
            <h1>{state.settings.name}</h1>
            <small>
              {state.settings.paymentMode === 'prepaid'
                ? '선불 매장 · 카운터 결제'
                : '식사 후 카운터 계산'}
            </small>
          </div>

          <nav className="ep-tablet-cats" aria-label="메뉴 카테고리">
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                className={`ep-tablet-cat-btn ${category === c ? 'is-active' : ''}`}
                onClick={() => setCategory(c)}
              >
                {c === '인기 메뉴' && <Flame size={16} />}
                <span>{c}</span>
              </button>
            ))}
          </nav>

          <div className="ep-tablet-rail-bottom">
            <button
              type="button"
              className="ep-tablet-util-btn"
              onClick={() => setCallOpen(true)}
            >
              <Bell size={17} />
              <span>직원 호출</span>
            </button>
            <button
              type="button"
              className="ep-tablet-util-btn"
              onClick={() => setHistoryOpen(true)}
            >
              <Receipt size={17} />
              <span>주문 내역</span>
              {validVisitOrders.length > 0 && <b>{validVisitOrders.length}</b>}
            </button>
            <button
              type="button"
              className="ep-tablet-util-btn is-subtle"
              onClick={() => setGuideOpen(true)}
            >
              <Info size={16} />
              <span>이용 안내</span>
            </button>
          </div>
        </aside>

        <main className="ep-tablet-center">
          <ConnectionBanner
            connected={connected}
            reconnecting={reconnecting}
            lastSyncedAt={lastSyncedAt}
            onRetry={() => void refresh(true)}
          />
          <ErrorBanner
            error={error}
            onDismiss={() => setError('')}
            onRetry={() => void refresh(true)}
          />

          <header className="ep-tablet-header">
            <div>
              <h2>{category}</h2>
              <p>메뉴를 터치해 수량을 선택하세요. 필요한 사항은 주문 요청에 남겨 주세요.</p>
            </div>
            <div className="ep-tablet-header-actions"><button className="ep-btn ep-btn-secondary" onClick={()=>setHistoryOpen(true)}>주문내역</button><button className="ep-btn ep-btn-dark" onClick={()=>setCallOpen(true)}>직원호출</button></div>
          </header>

          <div className="ep-tablet-menu-container">
            <div className="ep-tablet-menu-grid">
              {filteredMenu.map((item) => {
                const meta = getDishMeta(item);
                return (
                  <article
                    key={item.id}
                    className={`ep-dish-card ${item.soldOut ? 'is-soldout' : ''}`}
                    onClick={() => openDishDetail(item)}
                  >
                    <div className="ep-dish-card-media">
                      <DishArtwork item={item} />
                      {meta.popular && !item.soldOut && (
                        <span className="ep-popular-badge">인기</span>
                      )}
                    </div>
                    <div className="ep-dish-card-body">
                      <div className="ep-dish-title-row">
                        <h3>{item.name}</h3>
                      </div>
                      <p className="ep-dish-desc">{preview?meta.description:'메뉴 상세에서 수량을 선택하고 필요한 사항을 요청에 남겨 주세요.'}</p>
                      <div className="ep-dish-foot">
                        <strong>{formatMoney(item.price)}</strong>
                        <button
                          type="button"
                          disabled={item.soldOut || !connected || busy}
                          className="ep-btn ep-btn-sm ep-btn-primary"
                          onClick={(e) => {
                            e.stopPropagation();
                            addCartLine(item, 1, {});
                          }}
                        >
                          {item.soldOut ? '품절' : '+ 담기'}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </main>

        <button className="ep-tablet-floating-cart" onClick={()=>setCartExpanded(!cartExpanded)} aria-expanded={cartExpanded}><span className="ep-cart-count-circle">{cartQty}</span><strong>{formatMoney(cartAmount)}</strong><b>{cartExpanded?'장바구니 닫기':'장바구니 보기'}</b></button>
        <aside className={`ep-tablet-cart ${cartExpanded?'is-expanded':''}`} aria-label="장바구니">
          <header className="ep-cart-head">
            <div className="ep-cart-title">
              <ShoppingBag size={19} />
              <h2>장바구니</h2>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                className="ep-text-danger"
                onClick={() => setCart([])}
              >
                비우기
              </button>
            )}
          </header>

          {cart.length === 0 ? (
            <div className="ep-cart-empty">
              <ShoppingBag size={30} />
              <strong>메뉴를 골라 주세요</strong>
              <p>원하시는 메뉴를 터치하면 이곳에 담깁니다.</p>
            </div>
          ) : (
            <div className="ep-cart-lines">
              {cart.map((line) => (
                <div key={line.lineKey} className="ep-cart-line">
                  <div className="ep-cart-line-top">
                    <div>
                      <strong>{line.name}</strong>
                      {line.optionSummary && <small>{line.optionSummary}</small>}
                    </div>
                    <button
                      type="button"
                      className="ep-icon-btn ep-icon-btn-sm"
                      onClick={() => changeLineQty(line.lineKey, -line.quantity)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                  <div className="ep-cart-line-bottom">
                    <div className="ep-qty-control">
                      <button
                        type="button"
                        onClick={() => changeLineQty(line.lineKey, -1)}
                      >
                        <Minus size={14} />
                      </button>
                      <span>{line.quantity}</span>
                      <button
                        type="button"
                        onClick={() => changeLineQty(line.lineKey, 1)}
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                    <b>{formatMoney(line.price * line.quantity)}</b>
                  </div>
                </div>
              ))}
            </div>
          )}

          <footer className="ep-cart-foot">
            <div className="ep-cart-total-row">
              <span>총 {cartQty}개 예상 합계</span>
              <strong>{formatMoney(cartAmount)}</strong>
            </div>
            <button
              type="button"
              disabled={cart.length === 0 || !connected || busy}
              className="ep-btn ep-btn-primary ep-btn-lg ep-btn-block"
              onClick={() => setConfirmOpen(true)}
            >
              주문하기 ({cartQty}개)
            </button>
          </footer>
        </aside>
      </div>

      {/* Tablet Modals */}
      <ModalDialog
        open={Boolean(detailDish)}
        onClose={() => setDetailDish(null)}
        title={detailDish?.name || '메뉴 상세'}
        subtitle={detailDish ? formatMoney(detailDish.price) : ''}
        size="md"
      >
        {detailDish && (() => {
          const meta = getDishMeta(detailDish);
          return (
            <div className="ep-dish-detail-modal">
              <div className="ep-dish-detail-hero">
                <DishArtwork item={detailDish} />
              </div>
              <p className="ep-dish-detail-desc">{preview?meta.description:'메뉴 상세에서 수량을 선택하고 필요한 사항을 요청에 남겨 주세요.'}</p>
              <div className="ep-allergen-box">
                <AlertCircle size={15} />
                <span>알레르기 정보: {preview?`디자인 예시 · ${meta.allergens.join(', ')}`:'직원에게 재료와 알레르기 정보를 확인해 주세요.'}</span>
              </div>
              {(preview?meta.optionGroups:[]).map((grp) => (
                <div key={grp.id} className="ep-option-group">
                  <div className="ep-option-head">
                    <strong>{grp.label}</strong>
                    <span>{grp.required ? '필수' : '선택'}</span>
                  </div>
                  <div className="ep-tag-row">
                    {grp.choices.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        className={`ep-chip-btn ${
                          detailOptions[grp.id] === ch.id ? 'is-selected' : ''
                        }`}
                        onClick={() =>
                          setDetailOptions((prev) => ({
                            ...prev,
                            [grp.id]: ch.id,
                          }))
                        }
                      >
                        {ch.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div className="ep-dish-detail-footer">
                <div className="ep-qty-control is-lg">
                  <button
                    type="button"
                    onClick={() => setDetailQty((q) => Math.max(1, q - 1))}
                  >
                    <Minus size={18} />
                  </button>
                  <span>{detailQty}개</span>
                  <button
                    type="button"
                    onClick={() => setDetailQty((q) => Math.min(99, q + 1))}
                  >
                    <Plus size={18} />
                  </button>
                </div>
                <button
                  type="button"
                  className="ep-btn ep-btn-primary ep-btn-lg"
                  onClick={() => {
                    addCartLine(detailDish, detailQty, detailOptions);
                    setDetailDish(null);
                  }}
                >
                  {formatMoney(detailDish.price * detailQty)} 담기
                </button>
              </div>
            </div>
          );
        })()}
      </ModalDialog>

      <ModalDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="주문 최종 확인"
        subtitle={`${String(table.id).padStart(2, '0')}번 테이블`}
        size="md"
      >
        <div className="ep-stack-form">
          <div className="ep-confirm-list">
            {cart.map((line) => (
              <div key={line.lineKey} className="ep-confirm-row">
                <div>
                  <strong>
                    {line.name} × {line.quantity}
                  </strong>
                  {line.optionSummary && <small>{line.optionSummary}</small>}
                </div>
                <b>{formatMoney(line.price * line.quantity)}</b>
              </div>
            ))}
          </div>
          <input
            maxLength={140}
            placeholder="주방 요청 사항 (선택)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="ep-input"
          />
          <div className="ep-bill-summary">
            <span>최종 주문 금액</span>
            <strong>{formatMoney(cartAmount)}</strong>
          </div>
          <div className="ep-dialog-actions">
            <button
              type="button"
              className="ep-btn ep-btn-secondary ep-btn-lg"
              onClick={() => setConfirmOpen(false)}
            >
              돌아가기
            </button>
            <button
              type="button"
              disabled={busy || !connected || preview}
              className="ep-btn ep-btn-primary ep-btn-lg"
              onClick={() => void submitCustomerOrder()}
            >
              <Check size={18} /> 주문 확정
            </button>
          </div>
        </div>
      </ModalDialog>

      <ModalDialog
        open={Boolean(resultMode)}
        onClose={() => setResultMode(null)}
        title={
          resultMode === 'payment_due'
            ? '선불 결제 확인 대기 중'
            : resultMode === 'pending'
            ? '직원 확인 대기 중'
            : '주문이 접수되었습니다!'
        }
        size="sm"
      >
        <div className="ep-result-modal">
          <div
            className={`ep-result-badge-icon ${
              resultMode === 'received' ? 'is-received' : 'is-pending'
            }`}
          >
            {resultMode === 'received' ? (
              <CheckCircle2 size={34} />
            ) : (
              <Clock size={34} />
            )}
          </div>
          <p>
            {resultMode === 'payment_due'
              ? '카운터에서 결제를 마쳐주시면 주방 조리가 시작됩니다.'
              : resultMode === 'pending'
              ? '직원이 주문 내용을 확인한 뒤 주방으로 전달합니다.'
              : '주방으로 주문이 전달되었습니다. 맛있게 준비해 드릴게요!'}
          </p>
          <button
            type="button"
            className="ep-btn ep-btn-primary ep-btn-lg ep-btn-block"
            onClick={() => setResultMode(null)}
          >
            확인
          </button>
        </div>
      </ModalDialog>

      <ModalDialog
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title="이번 방문 주문 내역"
        subtitle="변경·취소 요청을 보내면 직원 확인 후 반영됩니다."
        size="md"
      >
        {requestsPanel}

        <div className="ep-stack-list">
          {state.orders.length === 0 ? (
            <EmptyStateCard
              compact
              icon={<Receipt size={24} />}
              title="아직 주문 내역이 없습니다"
              description="메뉴를 담아 주문해 보세요."
            />
          ) : (
            state.orders.map((o) => (
              <article key={o.id} className="ep-order-ticket">
                <div className="ep-order-ticket-head">
                  <span className={`ep-order-badge status-${o.status}`}>
                    {statusLabel[o.status]}
                  </span>
                  <small>{formatTime(o.createdAt)}</small>
                </div>
                {o.items.map((i, idx) => (
                  <div key={idx} className="ep-ticket-line">
                    <span>
                      {i.name} × {i.quantity}
                    </span>
                    <b>{formatMoney(i.price * i.quantity)}</b>
                  </div>
                ))}
                {o.note && <p className="ep-ticket-note">요청: {o.note}</p>}
              </article>
            ))
          )}
          <div className="ep-bill-summary">
            <span>주문 합계</span>
            <strong>{formatMoney(visitTotal)}</strong>
          </div>
        </div>
      </ModalDialog>

      <ModalDialog
        open={callOpen}
        onClose={() => setCallOpen(false)}
        title="직원 호출"
        size="sm"
      >
        {requestsPanel}
      </ModalDialog>

      <ModalDialog
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        title="매장 이용 안내"
        size="sm"
      >
        <div className="ep-guide-list">
          <div>
            <strong>와이파이 안내</strong>
            <p>매장 공유기(EasyPOS_Guest)를 이용해 주세요.</p>
          </div>
          <div>
            <strong>주문 및 계산 안내</strong>
            <p>주문 변경·취소 및 식사 후 계산은 카운터 직원에게 말씀해 주세요.</p>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
