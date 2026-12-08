'use client';

import { reservationConflict } from './lib/reservation-availability';
import { Reservations } from '@/components/reservations/reservations';
import { StaffRequests } from '@/components/requests/staff-requests';
import { NotificationSound } from '@/components/realtime/notification-sound';
import { StaffIdentity, roleLabel } from './lib/staff-permissions';
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  BellRing,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  CreditCard,
  Database,
  ExternalLink,
  LayoutGrid,
  ListOrdered,
  Minus,
  Plus,
  Receipt,
  Settings,
  Sparkles,
  Store,
  Trash2,
  UserPlus,
  Users,
  Utensils,
  Wifi,
} from 'lucide-react';
import {
  Order,
  paidOrder,
  State,
  statusLabel,
  Table,
  total,
  unpaidOrders,
} from './lib/pos';
import {
  formatElapsed,
  formatMoney,
  formatTime,
  formatTimeWithSeconds,
  usePosClient,
} from '@/components/pos/use-pos-client';
import { ModalDialog } from '@/components/pos/modal-dialog';
import { DishArtwork } from '@/components/pos/menu-visuals';
import {
  ConnectionBanner,
  EmptyStateCard,
  ErrorBanner,
  LoadingScreen,
} from '@/components/pos/status-banners';
import { DevicePreviewBar } from '@/components/pos/device-preview-bar';

type PosTab = '예약' | '테이블' | '현장 대기' | '메뉴 관리' | '접수·설정';
type FloorFilter = 'all' | 'empty' | 'occupied' | 'paid' | 'cleaning';

const QUICK_NOTES = [
  '덜 맵게 부탁드려요',
  '매콤하게 해주세요',
  '아이와 함께 먹어요',
  '앞접시·가위 부탁드려요',
  '음료 먼저 주세요',
];

const CANCEL_REASONS = [
  '손님 단순 변심',
  '메뉴 변경을 위한 재주문',
  '직원 입력 실수',
  '재료 소진 안내',
];

const SEAT_PREFS = ['좌석 무관', '창가석 희망', '유아 동반', '일행 합류 예정'];

function getTableVisualState(state: State, table: Table, tableOrders: Order[]) {
  if (table.status === 'empty') {
    if(reservationConflict(state,table.id,new Date().toISOString(),state.settings.reservationProtectionMinutes,undefined,false))return {key:'pending' as const,label:'예약·정리 보호',sublabel:'예약 목록에서 확인',tone:'pending'};
    return {
      key: 'empty' as const,
      label: '빈자리',
      sublabel: '착석 가능',
      tone: 'empty',
    };
  }
  if (table.status === 'cleaning') {
    return {
      key: 'cleaning' as const,
      label: '정리 중',
      sublabel: '정리 완료 후 착석',
      tone: 'cleaning',
    };
  }
  const hasUnknownPayment = state.payments.some(
    (p) => p.visitId === table.visitId && p.status === 'unknown'
  );
  if (hasUnknownPayment) {
    return {
      key: 'pending' as const,
      label: '결제 확인 필요',
      sublabel: '응답 미확인 결제',
      tone: 'pending',
    };
  }
  const pendingCount = tableOrders.filter((o) => o.status === 'pending').length;
  if (pendingCount > 0) {
    return {
      key: 'pending' as const,
      label: `확인 대기 ${pendingCount}건`,
      sublabel: '직원 승인 필요',
      tone: 'pending',
    };
  }
  const paymentDueCount = tableOrders.filter(
    (o) => o.status === 'payment_due'
  ).length;
  if (paymentDueCount > 0) {
    return {
      key: 'pending' as const,
      label: `선불 대기 ${paymentDueCount}건`,
      sublabel: '결제 확인 후 전달',
      tone: 'pending',
    };
  }
  if (table.paid) {
    return {
      key: 'paid' as const,
      label: '계산 완료',
      sublabel: '퇴석 대기 중',
      tone: 'paid',
    };
  }
  return {
    key: 'occupied' as const,
    label: '이용 중',
    sublabel: '식사 · 주문 진행',
    tone: 'occupied',
  };
}

export default function Home({ initial, identity }: { initial: State; identity:StaffIdentity }) {
  const isOwner=identity.role==='owner';const canCancel=isOwner||identity.canCancelOrders;
  const {
    state,
    connected,
    reconnecting,
    isLoading,
    lastSyncedAt,
    busy,
    error,
    clearError,
    previewMode,
    setPreviewMode,
    nowMs,
    refresh,
    command,
  } = usePosClient(initial);

  const [tab, setTab] = useState<PosTab>('테이블');
  const [zoneFilter,setZoneFilter]=useState('');
  const [floorFilter, setFloorFilter] = useState<FloorFilter>('all');
  const [detailOpen, setDetailOpen] = useState(false);
  const [selected, setSelected] = useState<number>(1);
  const [guests, setGuests] = useState<number>(2);

  // Staff Order Modal state
  const [orderModalOpen, setOrderModalOpen] = useState<boolean>(false);
  const [orderCategory, setOrderCategory] = useState<string>('전체');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [note, setNote] = useState<string>('');

  // Cancel Order Modal state
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState<string>(CANCEL_REASONS[0]);

  // Checkout / Settlement Modal state (fully aligned with pos-engine.ts)
  const [payModalOpen, setPayModalOpen] = useState<boolean>(false);
  const [paySource, setPaySource] = useState<'external' | 'mock'>('external');
  const [payMethod, setPayMethod] = useState<
    'card' | 'cash' | 'transfer' | 'other'
  >('card');
  const [mockOutcome, setMockOutcome] = useState<
    'success' | 'failed' | 'unknown'
  >('success');
  const [payReference, setPayReference] = useState<string>('');
  const [payNote, setPayNote] = useState<string>('');
  const [payConfirmed, setPayConfirmed] = useState<boolean>(false);
  const [discountRate, setDiscountRate] = useState<0 | 5 | 10>(0);
  const [splitCount, setSplitCount] = useState<number>(1);

  // Waiting state
  const [waitName, setWaitName] = useState<string>('');
  const [waitGuests, setWaitGuests] = useState<number>(2);
  const [waitPref, setWaitPref] = useState<string>(SEAT_PREFS[0]);
  const [waitMetaMap, setWaitMetaMap] = useState<
    Record<string, { pref: string; registeredAt: number }>
  >({});

  // Menu Admin state
  const [menuName, setMenuName] = useState<string>('');
  const [menuCategory, setMenuCategory] = useState<string>('식사');
  const [menuPrice, setMenuPrice] = useState<string>('');
  const [menuFilter, setMenuFilter] = useState<string>('전체');

  // Settings state
  const [storeName, setStoreName] = useState<string>('');
  const [savedNotice, setSavedNotice] = useState<string>('');

  const categories = useMemo(() => {
    if (!state) return ['전체'];
    const unique = Array.from(new Set(state.menu.map((m) => m.category)));
    return ['전체', ...unique];
  }, [state]);

  if (isLoading) {
    return (
      <>
        <DevicePreviewBar
          role={identity.role}
        activeDevice="pos"
          previewMode={previewMode}
          onPreviewModeChange={setPreviewMode}
          tableId={selected}
        />
        <LoadingScreen
          title="EasyPOS 직원 단말"
          message="매장 테이블·주문·대기 현황을 동기화하고 있습니다."
          onRetry={refresh}
        />
      </>
    );
  }

  const table = state.tables.find((t) => t.id === selected) || state.tables[0];
  const tableReservationBlocked=table.status==='empty'&&reservationConflict(state,table.id,new Date(nowMs).toISOString(),state.settings.reservationProtectionMinutes,undefined,false);
  const tableOrders = state.orders.filter(
    (o) => o.visitId && o.visitId === table.visitId
  );
  const validTableOrders = tableOrders.filter((o) => o.status !== 'cancelled');
  const tableUnpaidOrders = table.visitId
    ? unpaidOrders(state, table.visitId)
    : [];
  const visitPaymentRecords = state.payments
    .filter((p) => p.visitId && p.visitId === table.visitId)
    .slice()
    .reverse();
  const hasUnresolvedPayment = visitPaymentRecords.some(
    (p) => p.status === 'unknown'
  );
  const postpaidCookingBlocked = tableUnpaidOrders.some(
    (o) =>
      o.paymentMode === 'postpaid' &&
      ['pending', 'received', 'cooking'].includes(o.status)
  );
  const activeCookingForLeave = tableOrders.some((o) =>
    ['pending', 'received', 'cooking'].includes(o.status)
  );

  const pendingAllOrders = state.orders.filter((o) => o.status === 'pending');
  const activeKitchenOrders = state.orders.filter((o) =>
    ['received', 'cooking'].includes(o.status)
  );
  const waitingActive = state.waiting.filter((w) =>
    ['waiting', 'called'].includes(w.status)
  );

  const today = new Date(nowMs).toLocaleDateString('sv-SE', {
    timeZone: 'Asia/Seoul',
  });
  const todaySales = state.payments
    .filter(
      (p) =>
        p.status === 'success' &&
        p.source !== 'mock' &&
        new Date(p.at).toLocaleDateString('sv-SE', {
          timeZone: 'Asia/Seoul',
        }) === today
    )
    .reduce((sum, p) => sum + p.amount, 0);

  const occupiedUnpaidCount = state.tables.filter(
    (t) => t.status === 'occupied' && !t.paid
  ).length;
  const paidSeatedCount = state.tables.filter(
    (t) => t.status === 'occupied' && t.paid
  ).length;
  const cleaningCount = state.tables.filter(
    (t) => t.status === 'cleaning'
  ).length;
  const emptyCount = state.tables.filter((t) => t.status === 'empty').length;
  const soldOutCount = state.menu.filter((m) => m.soldOut).length;

  const filteredTables = state.tables.filter((t) => {
    if(zoneFilter&&t.zoneId!==zoneFilter)return false;
    if (floorFilter === 'empty') return t.status === 'empty';
    if (floorFilter === 'occupied') return t.status === 'occupied' && !t.paid;
    if (floorFilter === 'paid') return t.status === 'occupied' && t.paid;
    if (floorFilter === 'cleaning') return t.status === 'cleaning';
    return true;
  });

  const cartEntries = Object.entries(cart).filter(([, qty]) => qty > 0);
  const cartTotalCount = cartEntries.reduce((s, [, q]) => s + q, 0);
  const cartTotalAmount = cartEntries.reduce((s, [id, q]) => {
    const item = state.menu.find((m) => m.id === id);
    return s + (item ? item.price * q : 0);
  }, 0);

  const tableBillTotal = total(tableOrders);
  const unpaidBillTotal = total(tableUnpaidOrders);
  const discountedPreviewTotal = Math.round(
    unpaidBillTotal * (1 - discountRate / 100)
  );
  const perPersonAmount = Math.ceil(
    discountedPreviewTotal / Math.max(1, splitCount)
  );

  const eligibleWaitingForTable = waitingActive.filter(
    (w) => !tableReservationBlocked && w.guests <= table.seats
  );

  const selectTable = (t: Table) => {
    setSelected(t.id);
    setDetailOpen(true);
    setGuests(Math.min(2, t.seats));
    clearError();
  };

  const openOrderPad = () => {
    setCart({});
    setNote('');
    setOrderCategory('전체');
    setOrderModalOpen(true);
  };

  const openPayModal = () => {
    setPaySource('external');
    setPayMethod('card');
    setMockOutcome('success');
    setPayReference('');
    setPayNote('');
    setPayConfirmed(false);
    setDiscountRate(0);
    setSplitCount(Math.max(1, table.guests));
    setPayModalOpen(true);
  };

  const updateCartQty = (menuId: string, delta: number) => {
    setCart((prev) => {
      const nextQty = Math.max(0, Math.min(99, (prev[menuId] || 0) + delta));
      if (nextQty === 0) {
        const clone = { ...prev };
        delete clone[menuId];
        return clone;
      }
      return { ...prev, [menuId]: nextQty };
    });
  };

  const submitStaffOrder = async () => {
    if (cartEntries.length === 0) return;
    const ok = await command('order', {
      tableId: table.id,
      items: cartEntries.map(([id, quantity]) => ({ id, quantity })),
      note,
    });
    if (ok) {
      setCart({});
      setNote('');
      setOrderModalOpen(false);
    }
  };

  const confirmCancelOrder = async () => {
    if (!cancelTarget) return;
    const ok = await command('orderStatus', {
      id: cancelTarget.id,
      status: 'cancelled',
    });
    if (ok) {
      setCancelTarget(null);
    }
  };

  const confirmSettlement = async () => {
    const isMock = paySource === 'mock';
    const ok = await command('pay', {
      tableId: table.id,
      source: paySource,
      method: payMethod,
      ...(isMock ? { outcome: mockOutcome } : { confirmed: payConfirmed }),
      reference: payReference,
      note: payNote,
    });
    if (ok) {
      setPayConfirmed(false);
      setPayReference('');
      setPayNote('');
      if (!isMock || mockOutcome === 'success') {
        setPayModalOpen(false);
      }
    }
  };

  const tableStateMeta = getTableVisualState(state, table, tableOrders);

  return (
    <div className="ep-app-root">
      <DevicePreviewBar
        role={identity.role}
        activeDevice="pos"
        previewMode={previewMode}
        onPreviewModeChange={setPreviewMode}
        tableId={table.id}
      />

      <div className="ep-pos-shell">
        {/* Left Navigation Dock */}
        <aside className="ep-pos-sidebar">
          <div className="ep-brand-block">
            <Link href="/" className="ep-brand-logo">
              <span className="ep-brand-mark">
                식
              </span>
              <div>
                <strong>EasyPOS</strong>
                <small>LOCAL STORE OS</small>
              </div>
            </Link>
            <div className="ep-store-chip">
              <Store size={15} />
              <span title={state.settings.name}>{state.settings.name}</span>
            </div>
          </div>

          <nav className="ep-pos-nav" aria-label="직원 POS 주요 메뉴">
            <button type="button" className={`ep-nav-btn ${tab==='예약'?'is-active':''}`} onClick={()=>{setTab('예약');clearError();}}><Users size={20}/><span>예약</span></button>
            <button
              type="button"
              className={`ep-nav-btn ${tab === '테이블' ? 'is-active' : ''}`}
              onClick={() => {
                setTab('테이블');
                clearError();
              }}
            >
              <LayoutGrid size={20} />
              <span>홀 · 테이블</span>
              {pendingAllOrders.length > 0 && (
                <b className="ep-badge-amber">{pendingAllOrders.length}</b>
              )}
            </button>

            <button
              type="button"
              className={`ep-nav-btn ${tab === '현장 대기' ? 'is-active' : ''}`}
              onClick={() => {
                setTab('현장 대기');
                clearError();
              }}
            >
              <ListOrdered size={20} />
              <span>현장 대기</span>
              {waitingActive.length > 0 && (
                <b className="ep-badge-forest">{waitingActive.length}</b>
              )}
            </button>

            {isOwner&&<>
            <button
              type="button"
              className={`ep-nav-btn ${tab === '메뉴 관리' ? 'is-active' : ''}`}
              onClick={() => {
                setTab('메뉴 관리');
                clearError();
              }}
            >
              <Utensils size={20} />
              <span>메뉴 · 품절</span>
              {soldOutCount > 0 && (
                <b className="ep-badge-muted">품절 {soldOutCount}</b>
              )}
            </button>

            <button
              type="button"
              className={`ep-nav-btn ${tab === '접수·설정' ? 'is-active' : ''}`}
              onClick={() => {
                setTab('접수·설정');
                setStoreName(state.settings.name);
                clearError();
              }}
            >
              <Settings size={20} />
              <span>접수 · 설정</span>
            </button>

            </>}
            <div className="ep-nav-divider" />

            {isOwner&&            <Link href="/kitchen" className="ep-nav-kds-link">
              <ChefHat size={20} />
              <div>
                <span>주방 주문 보드</span>
                <small>조리 중 {activeKitchenOrders.length}건 · 전용 화면</small>
              </div>
              <ExternalLink size={15} />
            </Link>}
            <Link href="/devices" className="ep-nav-kds-link">테이블 기기 등록</Link>
            {isOwner&&<Link href="/owner" className="ep-nav-kds-link">사장 관리 화면</Link>}
            <small>{roleLabel[identity.role]} · {identity.name}</small>
          </nav>

          <div className="ep-sidebar-status">
            <div className="ep-conn-indicator">
              <span
                className={`ep-status-dot ${
                  connected
                    ? 'is-online'
                    : reconnecting
                    ? 'is-reconnecting'
                    : 'is-offline'
                }`}
              />
              <strong>
                {connected
                  ? '매장 서버 연결됨'
                  : reconnecting
                  ? '서버 재연결 시도 중'
                  : '서버 연결 확인 필요'}
              </strong>
            </div>
            <p className="ep-sidebar-meta">
              {state.settings.paymentMode === 'prepaid' ? '선불' : '후불'} ·{' '}
              {state.settings.approval ? '직원 확인 전달' : '주방 즉시 전달'}
              {lastSyncedAt && ` · ${formatTimeWithSeconds(lastSyncedAt)}`}
            </p>
          </div>
        </aside>

        {/* Main Touch Workspace */}
        <main className="ep-pos-main">
          <header className="ep-workspace-top"><div><h1>{tab}</h1><p>{state.settings.name}</p></div><div><span className="ep-state-pill tone-occupied">{state.settings.approval?'직원 승인':'즉시 접수'}</span><span className="ep-state-pill tone-paid">{connected?'서버 연결됨':'연결 확인 필요'}</span><button className="ep-btn ep-btn-dark" onClick={()=>{setTab('테이블');setDetailOpen(true);}}>착석 등록</button></div></header>
          <ConnectionBanner
            connected={connected}
            reconnecting={reconnecting}
            lastSyncedAt={lastSyncedAt}
            onRetry={refresh}
          />
          <ErrorBanner error={error} onDismiss={clearError} onRetry={refresh} />

          <NotificationSound state={state} audience="staff"/>
          {tab!=='테이블'&&<StaffRequests state={state} disabled={busy||!connected} command={command} canChange={canCancel}/>}
          {/* Pending Approval Global Alert Strip */}
          {tab!=='테이블' && pendingAllOrders.length > 0 && (
            <div className="ep-approval-strip" role="region" aria-label="승인 대기 고객 주문">
              <div className="ep-approval-strip-info">
                <BellRing size={18} />
                <div>
                  <strong>
                    직원 확인 대기 주문이 {pendingAllOrders.length}건 있습니다
                  </strong>
                  <span>
                    승인 전에는 주방 조리 보드에 표시되지 않습니다. 확인 후 주방으로 전달하세요.
                  </span>
                </div>
              </div>
              <div className="ep-approval-strip-actions">
                {pendingAllOrders.slice(0, 3).map((po) => (
                  <button
                    key={po.id}
                    type="button"
                    className="ep-btn ep-btn-sm ep-btn-amber"
                    onClick={() => {
                      setTab('테이블');
                      const target = state.tables.find((t) => t.id === po.tableId);
                      if (target) selectTable(target);
                    }}
                  >
                    {String(po.tableId).padStart(2, '0')}번 테이블 확인 →
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Top KPI Dashboard Strip */}
          <section className="ep-kpi-strip" aria-label="매장 실시간 요약">
            <div className="ep-kpi-card">
              <span className="ep-kpi-label">홀 테이블 현황</span>
              <div className="ep-kpi-value">
                <strong>{occupiedUnpaidCount + paidSeatedCount}</strong>
                <small>/ {state.tables.length}테이블 사용 중</small>
              </div>
              <p className="ep-kpi-foot">
                빈자리 {emptyCount} · 계산완료 {paidSeatedCount} · 정리중 {cleaningCount}
              </p>
            </div>

            <div className="ep-kpi-card">
              <span className="ep-kpi-label">미처리 · 조리 주문</span>
              <div className="ep-kpi-value">
                <strong>{pendingAllOrders.length + activeKitchenOrders.length}</strong>
                <small>건 진행 중</small>
              </div>
              <p className="ep-kpi-foot">
                확인대기 {pendingAllOrders.length}건 · 주방조리 {activeKitchenOrders.length}건
              </p>
            </div>

            <div
              className="ep-kpi-card is-clickable"
              onClick={() => setTab('현장 대기')}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') setTab('현장 대기');
              }}
            >
              <span className="ep-kpi-label">현장 대기 팀</span>
              <div className="ep-kpi-value">
                <strong>{waitingActive.length}</strong>
                <small>팀 대기 중</small>
              </div>
              <p className="ep-kpi-foot">
                호출됨 {waitingActive.filter((w) => w.status === 'called').length}팀 · 탭하여 배정
              </p>
            </div>

            <div className="ep-kpi-card">
              <span className="ep-kpi-label">{isOwner?'오늘 계산 기록 합계':'현재 방문 결제 기록'}</span>
              <div className="ep-kpi-value">
                <strong>{formatMoney(todaySales)}</strong>
              </div>
              <p className="ep-kpi-foot">
                {isOwner?'한국 시간 기준 · 모의 결제 제외 실정산 합계':'현재 이용·정리 중인 방문 기준'}
              </p>
            </div>
          </section>

          <fieldset disabled={busy || !connected} className="ep-pos-fieldset">
            {/* ==================== 1. POS 테이블 배치도 · 상세 · 주문 · 계산 ==================== */}
            {tab === '테이블' && (
              <div className="ep-floor-workspace">
                {/* Left: Floor Plan */}
                <section className="ep-floor-panel" aria-label="테이블 배치도">
                  <div className="ep-panel-header">
                    <div>
                      <h1 className="ep-panel-title">홀 테이블 배치도</h1>
                      <p className="ep-panel-subtitle">
                        빈자리 · 이용 중 · 계산 완료(퇴석 전) · 정리 중이 각각 구분 표시됩니다.
                      </p>
                    </div>
                    <div
                      className="ep-filter-pills"
                      role="tablist"
                      aria-label="테이블 상태 필터"
                    >
                      {[
                        { id: 'all', label: `전체 ${state.tables.length}` },
                        { id: 'empty', label: `빈자리 ${emptyCount}` },
                        { id: 'occupied', label: `이용 중 ${occupiedUnpaidCount}` },
                        { id: 'paid', label: `계산 완료 ${paidSeatedCount}` },
                        { id: 'cleaning', label: `정리 중 ${cleaningCount}` },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          role="tab"
                          aria-selected={floorFilter === f.id}
                          className={`ep-filter-pill ${
                            floorFilter === f.id ? 'is-active' : ''
                          }`}
                          onClick={() => setFloorFilter(f.id as FloorFilter)}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {state.zones.length>0&&<select className="ep-input ep-zone-filter" aria-label="좌석 구역 필터" value={zoneFilter} onChange={e=>setZoneFilter(e.target.value)}><option value="">모든 구역</option>{state.zones.map(z=><option key={z.id} value={z.id}>{z.name}</option>)}</select>}
                  {filteredTables.length === 0 ? (
                    <EmptyStateCard
                      icon={<LayoutGrid size={28} />}
                      title="해당 상태의 테이블이 없습니다"
                      description="다른 상태 필터를 선택하거나 전체 테이블 보기로 전환하세요."
                      action={
                        <button
                          type="button"
                          className="ep-btn ep-btn-secondary"
                          onClick={() => {setFloorFilter('all');setZoneFilter('');}}
                        >
                          전체 테이블 보기
                        </button>
                      }
                    />
                  ) : (
                    <div className="ep-table-grid-container">
                      <div className="ep-table-grid">
                        {filteredTables.map((t) => {
                          const os = state.orders.filter(
                            (o) => o.visitId && o.visitId === t.visitId
                          );
                          const activeOs = os.filter(
                            (o) => o.status !== 'cancelled'
                          );
                          const visual = getTableVisualState(state, t, os);
                          const firstOrderAt = activeOs[0]?.createdAt;
                          const nextReservation=state.reservations.filter(r=>r.tableId===t.id&&['confirmed','arrived'].includes(r.status)&&new Date(r.at).toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'})===new Date(nowMs).toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'})).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at))[0];
                          const isSelected = detailOpen && t.id === table.id;

                          return (
                            <button
                              key={t.id}
                              type="button"
                              className={`ep-table-tile tone-${visual.tone} ${
                                isSelected ? 'is-selected' : ''
                              }`}
                              onClick={() => selectTable(t)}
                            >
                              <div className="ep-table-tile-top">
                                <div className="ep-table-num-wrap">
                                  <strong className="ep-table-num">
                                    {String(t.id).padStart(2, '0')}
                                  </strong>{t.zoneId&&<small className="ep-table-zone-name">{state.zones.find(z=>z.id===t.zoneId)?.name}</small>}
                                  <span className="ep-table-zone">
                                    {t.seats >= 4
                                      ? `홀 ${t.seats}인석`
                                      : `창가 ${t.seats}인석`}
                                  </span>
                                </div>
                                <span
                                  className={`ep-state-pill tone-${visual.tone}`}
                                >
                                  {visual.label}
                                </span>
                              </div>

                              <div className="ep-table-tile-mid">
                                {t.status === 'occupied' ? (
                                  <>
                                    <p className="ep-table-guests">
                                      <Users size={14} /> {t.guests}명 이용 중 · 주문{' '}
                                      {activeOs.length}건
                                    </p>
                                    {activeOs.length > 0 ? (
                                      <p className="ep-table-summary">
                                        {activeOs[activeOs.length - 1].items[0]?.name}
                                        {activeOs.reduce(
                                          (s, o) => s + o.items.length,
                                          0
                                        ) > 1
                                          ? ` 외 ${
                                              activeOs.reduce(
                                                (s, o) => s + o.items.length,
                                                0
                                              ) - 1
                                            }개 품목`
                                          : ''}
                                      </p>
                                    ) : (
                                      <p className="ep-table-summary is-muted">
                                        착석 완료 · 첫 주문 대기
                                      </p>
                                    )}
                                  </>
                                ) : t.status === 'cleaning' ? (
                                  <p className="ep-table-summary">
                                    테이블 정리 필요
                                  </p>
                                ) : (
                                  <p className="ep-table-summary is-muted">
                                    {t.seats}인석
                                  </p>
                                )}
                              </div>

                              <footer className="ep-table-tile-foot">
                                {t.status === 'occupied' ? (
                                  <>
                                    <strong className="ep-table-amount">
                                      {formatMoney(total(os))}
                                    </strong>
                                    <span className="ep-table-elapsed">
                                      {t.paid
                                        ? '정산 완료됨'
                                        : firstOrderAt
                                        ? formatElapsed(firstOrderAt, nowMs)
                                        : '방금 착석'}
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <span>{nextReservation?`${new Date(nextReservation.at).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false})} 예약`:visual.sublabel}</span>
                                    <ArrowRight size={15} />
                                  </>
                                )}
                              </footer>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="ep-local-tip">
                    <Wifi size={15} />
                    <span>
                      외부 인터넷이 끊겨도 매장 공유기(내부망)가 켜져 있으면 착석·주문·주방·계산 기록이 정상 동작합니다.
                    </span>
                  </div>
                </section>

                {/* Right: Contextual Table Detail Panel */}
                {!detailOpen?<aside className="ep-task-panel"><h2>지금 처리할 일</h2><button className="ep-btn ep-btn-secondary ep-btn-block" onClick={()=>setTab('예약')}>예약 확인 · 착석</button><p className="ep-muted-note">새 주문과 손님 요청을 확인하세요.</p>{pendingAllOrders.map(o=><article className="ep-task-order" key={o.id}><span className="ep-state-pill tone-pending">주문 승인 대기</span><h3>{o.tableId}번 테이블</h3><p>{o.items.map(i=>`${i.name} × ${i.quantity}`).join(', ')}</p><strong>{formatMoney(total([o]))}</strong><button className="ep-btn ep-btn-primary ep-btn-block" onClick={()=>void command('orderStatus',{id:o.id,status:'received'})}>주문 승인</button><button className="ep-btn ep-btn-ghost ep-btn-block" onClick={()=>{const t=state.tables.find(t=>t.id===o.tableId);if(t)selectTable(t);}}>주문 상세 보기</button></article>)}<StaffRequests state={state} disabled={busy||!connected} command={command} canChange={canCancel}/>{!pendingAllOrders.length&&<p className="ep-task-clear">승인 대기 주문이 없습니다.</p>}{waitingActive.length>0&&<button className="ep-btn ep-btn-secondary ep-btn-block" onClick={()=>setTab('현장 대기')}>현장 대기 {waitingActive.length}팀 보기</button>}</aside>:<aside
                  className="ep-detail-panel"
                  aria-label={`${table.id}번 테이블 상세 관리`}
                >
                  <button className="ep-detail-back" onClick={()=>setDetailOpen(false)}>← 테이블 현황</button><header className="ep-detail-head">
                    <div>
                      <span className="ep-detail-eyebrow">
                        {state.zones.find(z=>z.id===table.zoneId)?.name||'구역 미지정'} · 최대{' '}
                        {table.seats}인석
                      </span>
                      <h2>{String(table.id).padStart(2, '0')}번 테이블</h2>
                    </div>
                    <span
                      className={`ep-state-pill tone-${tableStateMeta.tone} is-lg`}
                    >
                      {tableStateMeta.label}
                    </span>
                  </header>

                  {/* CASE A: EMPTY TABLE -> 착석 · 방문 등록 & 대기 손님 배정 */}
                  {table.status === 'empty' && (
                    <div className="ep-detail-section">
                      <div className="ep-seat-box">
                        <label
                          className="ep-field-label"
                          htmlFor="pos-seat-guests"
                        >
                          방문 인원 선택 (최대 {table.seats}명)
                        </label>
                        <div className="ep-guest-quick-grid">
                          {Array.from(
                            { length: table.seats },
                            (_, i) => i + 1
                          ).map((num) => (
                            <button
                              key={num}
                              type="button"
                              className={`ep-chip-btn ${
                                guests === num ? 'is-selected' : ''
                              }`}
                              onClick={() => setGuests(num)}
                            >
                              {num}명
                            </button>
                          ))}
                        </div>
                        <div className="ep-stepper-row">
                          <button
                            type="button"
                            className="ep-stepper-btn"
                            disabled={guests <= 1}
                            onClick={() => setGuests((g) => Math.max(1, g - 1))}
                            aria-label="인원 감소"
                          >
                            <Minus size={18} />
                          </button>
                          <input
                            id="pos-seat-guests"
                            type="number"
                            min={1}
                            max={table.seats}
                            value={guests}
                            onChange={(e) =>
                              setGuests(
                                Math.max(
                                  1,
                                  Math.min(
                                    table.seats,
                                    Number(e.target.value) || 1
                                  )
                                )
                              )
                            }
                            className="ep-stepper-input"
                          />
                          <button
                            type="button"
                            className="ep-stepper-btn"
                            disabled={guests >= table.seats}
                            onClick={() =>
                              setGuests((g) => Math.min(table.seats, g + 1))
                            }
                            aria-label="인원 증가"
                          >
                            <Plus size={18} />
                          </button>
                        </div>

                        {tableReservationBlocked&&<p className="ep-muted-note">예약·정리 시간 보호로 일반 착석이 제한됩니다. 예약 목록에서 확인하세요.</p>}
                        <button
                          type="button"
                          disabled={tableReservationBlocked}
                          className="ep-btn ep-btn-primary ep-btn-lg ep-btn-block"
                          onClick={() =>
                            void command('seat', { tableId: table.id, guests })
                          }
                        >
                          <UserPlus size={18} />
                          {guests}명 방문 시작 · 착석 처리
                        </button>
                      </div>

                      {/* Quick assign waiting guest */}
                      <div className="ep-subcard">
                        <div className="ep-subcard-head">
                          <strong>현장 대기 손님 바로 배정</strong>
                          <span>{eligibleWaitingForTable.length}팀 가능</span>
                        </div>
                        {eligibleWaitingForTable.length === 0 ? (
                          <p className="ep-muted-note">
                            현재 {table.seats}인 이하로 배정 가능한 대기 팀이 없습니다.
                          </p>
                        ) : (
                          <div className="ep-mini-wait-list">
                            {eligibleWaitingForTable.slice(0, 4).map((w) => (
                              <div key={w.id} className="ep-mini-wait-item">
                                <div>
                                  <strong>{w.name}</strong>
                                  <span>
                                    {w.guests}명 ·{' '}
                                    {w.status === 'called' ? '호출됨' : '대기 중'}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  className="ep-btn ep-btn-sm ep-btn-secondary"
                                  onClick={() =>
                                    void command('seat', {
                                      id: w.id,
                                      tableId: table.id,
                                      guests: w.guests,
                                    })
                                  }
                                >
                                  이 테이블 배정
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="ep-customer-links">
                        <Link
                          href={`/preview/tablet?table=${table.id}`}
                          className="ep-inline-link"
                        >
                          태블릿 미리보기 →
                        </Link>
                        <Link
                          href={`/preview/qr?table=${table.id}`}
                          className="ep-inline-link"
                        >
                          QR 미리보기 →
                        </Link>
                        <Link href="/devices" className="ep-inline-link">
                          기기 등록코드 발급 →
                        </Link>
                      </div>
                    </div>
                  )}

                  {/* CASE B: CLEANING -> 테이블 정리 중 */}
                  {table.status === 'cleaning' && (
                    <div className="ep-detail-section">
                      <div className="ep-state-callout tone-cleaning">
                        <Sparkles size={24} />
                        <div>
                          <h3>손님이 퇴석한 테이블입니다</h3>
                          <p>
                            식기 수거와 테이블 소독·기본 세팅을 마친 뒤 아래 버튼을 눌러 빈자리로 전환하세요.
                          </p>
                        </div>
                      </div>
                      <ul className="ep-clean-checklist">
                        <li>✓ 잔여 식기 및 물컵 수거 확인</li>
                        <li>✓ 테이블 상판 닦기 및 수저·냅킨 보충</li>
                        <li>✓ 이전 방문 주문 기록 자동 분리 완료</li>
                      </ul>
                      <button
                        type="button"
                        className="ep-btn ep-btn-primary ep-btn-lg ep-btn-block"
                        onClick={() =>
                          void command('clean', { tableId: table.id })
                        }
                      >
                        <CheckCircle2 size={19} />
                        테이블 정리 완료 · 빈자리로 전환
                      </button>
                    </div>
                  )}

                  {/* CASE C: OCCUPIED (이용 중 & 계산 완료 모두 포함, 추가 주문 지원!) */}
                  {table.status === 'occupied' && (
                    <div className="ep-detail-section">
                      <div className="ep-visit-meta-bar">
                        <span>
                          <Users size={15} /> 방문 인원{' '}
                          <strong>{table.guests}명</strong>
                        </span>
                        <div className="ep-customer-links">
                          <Link
                            href={`/preview/tablet?table=${table.id}`}
                            className="ep-inline-link"
                          >
                            태블릿
                          </Link>
                          <Link
                            href={`/preview/qr?table=${table.id}`}
                            className="ep-inline-link"
                          >
                            QR화면
                          </Link>
                          <Link href="/devices" className="ep-inline-link">
                            기기코드
                          </Link>
                        </div>
                      </div>

                      {table.paid && (
                        <div className="ep-state-callout tone-paid">
                          <CheckCircle2 size={22} />
                          <div>
                            <h3>계산 완료 · 손님 재석 중</h3>
                            <p>
                              현재 주문분({formatMoney(tableBillTotal)}) 정산이 완료되었습니다. 손님이 자리에서 일어나시면 퇴석 처리를 눌러 주세요.
                            </p>
                          </div>
                        </div>
                      )}

                      {hasUnresolvedPayment && (
                        <div className="ep-cooking-warn">
                          <AlertCircle size={18} />
                          <div>
                            <strong>결과 확인 필요한 모의 결제가 있습니다</strong>
                            <p>
                              중복 결제를 막기 위해 아래 [결제·정산] 창에서 성공 또는 실패를 먼저 확정해 주세요.
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Primary Fast Action: Staff Order Input */}
                      <button
                        type="button"
                        className={`ep-btn ep-btn-lg ep-btn-block ${
                          table.paid ? 'ep-btn-secondary' : 'ep-btn-primary'
                        }`}
                        onClick={openOrderPad}
                      >
                        <Plus size={19} />
                        {table.paid
                          ? '추가 주문 입력 (새 잔액 발생)'
                          : '직원 주문 입력 · 메뉴 추가'}
                      </button>

                      {/* Cumulative Orders List */}
                      <div className="ep-orders-header">
                        <h3>누적 주문 내역 ({validTableOrders.length}건)</h3>
                        {tableUnpaidOrders.length > 0 && (
                          <span className="ep-unfinished-tag">
                            미결제 {formatMoney(unpaidBillTotal)}
                          </span>
                        )}
                      </div>

                      {tableOrders.length === 0 ? (
                        <EmptyStateCard
                          compact
                          icon={<Utensils size={22} />}
                          title="아직 접수된 주문이 없습니다"
                          description="[직원 주문 입력] 버튼을 눌러 첫 주문을 등록하거나 손님 태블릿·QR 주문을 기다리세요."
                        />
                      ) : (
                        <div className="ep-order-scroll">
                          {tableOrders.map((o, idx) => {
                            const isOrderPaid = paidOrder(state, o.id);
                            return (
                              <article
                                key={o.id}
                                className={`ep-order-ticket status-${o.status}`}
                              >
                                <div className="ep-order-ticket-head">
                                  <div className="ep-ticket-badges">
                                    <span
                                      className={`ep-order-badge status-${o.status}`}
                                    >
                                      {statusLabel[o.status]}
                                    </span>
                                    {isOrderPaid && (
                                      <span className="ep-addon-tag is-paid">
                                        결제됨
                                      </span>
                                    )}
                                    {idx > 0 && o.status !== 'cancelled' && (
                                      <span className="ep-addon-tag">추가</span>
                                    )}
                                  </div>
                                  <small>
                                    {formatTime(o.createdAt)} ·{' '}
                                    {formatElapsed(o.createdAt, nowMs)}
                                  </small>
                                </div>

                                <div className="ep-ticket-items">
                                  {o.items.map((item, i) => (
                                    <div key={i} className="ep-ticket-line">
                                      <span>
                                        {item.name} <em>× {item.quantity}</em>
                                      </span>
                                      <b>
                                        {formatMoney(item.price * item.quantity)}
                                      </b>
                                    </div>
                                  ))}
                                </div>

                                {o.note && (
                                  <p className="ep-ticket-note">요청: {o.note}</p>
                                )}

                                {o.status !== 'cancelled' && (
                                  <div className="ep-ticket-actions">
                                    {o.status === 'pending' && (
                                      <button
                                        type="button"
                                        className="ep-btn ep-btn-sm ep-btn-amber"
                                        onClick={() =>
                                          void command('orderStatus', {
                                            id: o.id,
                                            status: 'received',
                                          })
                                        }
                                      >
                                        <Check size={14} /> 승인 · 주방 전달
                                      </button>
                                    )}
                                    {isOwner && o.status === 'received' && (
                                      <button
                                        type="button"
                                        className="ep-btn ep-btn-sm ep-btn-secondary"
                                        onClick={() =>
                                          void command('orderStatus', {
                                            id: o.id,
                                            status: 'cooking',
                                          })
                                        }
                                      >
                                        조리 시작 표시
                                      </button>
                                    )}
                                    {isOwner && o.status === 'cooking' && (
                                      <button
                                        type="button"
                                        className="ep-btn ep-btn-sm ep-btn-secondary"
                                        onClick={() =>
                                          void command('orderStatus', {
                                            id: o.id,
                                            status: 'done',
                                          })
                                        }
                                      >
                                        조리 완료 처리
                                      </button>
                                    )}
                                    {canCancel && !isOrderPaid && !hasUnresolvedPayment && (
                                      <button
                                        type="button"
                                        className="ep-btn ep-btn-sm ep-btn-danger-ghost"
                                        onClick={() => {
                                          setCancelReason(CANCEL_REASONS[0]);
                                          setCancelTarget(o);
                                        }}
                                      >
                                        {o.status === 'pending'
                                          ? '거절·취소'
                                          : '주문 취소'}
                                      </button>
                                    )}
                                  </div>
                                )}
                              </article>
                            );
                          })}
                        </div>
                      )}

                      {/* Settlement & Leave Footer */}
                      <div className="ep-detail-checkout">
                        <div className="ep-bill-summary">
                          <span>
                            {tableUnpaidOrders.length > 0
                              ? '결제할 미정산 잔액'
                              : '누적 결제 합계'}
                          </span>
                          <strong>
                            {formatMoney(
                              tableUnpaidOrders.length > 0
                                ? unpaidBillTotal
                                : tableBillTotal
                            )}
                          </strong>
                        </div>

                        {postpaidCookingBlocked && (
                          <p className="ep-checkout-guard">
                            <AlertCircle size={14} /> 후불 미처리 주문을 먼저 조리 완료하거나 취소한 뒤 계산할 수 있습니다.
                          </p>
                        )}

                        {tableUnpaidOrders.length > 0 || hasUnresolvedPayment ? (
                          <button
                            type="button"
                            className="ep-btn ep-btn-checkout ep-btn-lg ep-btn-block"
                            onClick={openPayModal}
                          >
                            <CreditCard size={18} />
                            {hasUnresolvedPayment
                              ? '결제 결과 확인 · 중복 방지 처리'
                              : `계산 · 결제 확인 (${formatMoney(unpaidBillTotal)})`}
                          </button>
                        ) : (
                          <>
                            {visitPaymentRecords.length > 0 && (
                              <button
                                type="button"
                                className="ep-btn ep-btn-ghost ep-btn-sm"
                                onClick={openPayModal}
                              >
                                <Receipt size={15} /> 이번 방문 결제 기록 ({visitPaymentRecords.length}건) 보기
                              </button>
                            )}
                            {activeCookingForLeave && (
                              <p className="ep-checkout-guard">
                                <AlertCircle size={14} /> 진행 중인 조리 주문이 모두 완료된 후 퇴석 처리할 수 있습니다.
                              </p>
                            )}
                            <button
                              type="button"
                              disabled={activeCookingForLeave}
                              className="ep-btn ep-btn-primary ep-btn-lg ep-btn-block"
                              onClick={() =>
                                void command('leave', { tableId: table.id })
                              }
                            >
                              퇴석 처리 · 테이블 정리 시작
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </aside>}
              </div>
            )}

            {tab==='예약'&&<Reservations state={state} disabled={busy||!connected} command={command} onSeated={id=>{setSelected(id);setDetailOpen(true);setTab('테이블');}}/>}
            {/* ==================== 5. 현장 대기 목록 · 등록 · 테이블 배정 ==================== */}
            {tab === '현장 대기' && (
              <div className="ep-two-col-workspace">
                <section className="ep-card-panel">
                  <div className="ep-panel-header">
                    <div>
                      <h1 className="ep-panel-title">현장 대기 등록</h1>
                      <p className="ep-panel-subtitle">
                        손님 성함(또는 식별명)과 인원을 빠르게 등록하세요.
                      </p>
                    </div>
                  </div>

                  <form
                    className="ep-stack-form"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const trimmed = waitName.trim();
                      if (!trimmed) return;
                      const beforeSize = state.waiting.length;
                      const ok = await command('wait', {
                        name: trimmed,
                        guests: waitGuests,
                      });
                      if (ok) {
                        setWaitName('');
                        setWaitPref(SEAT_PREFS[0]);
                        setWaitMetaMap((prev) => ({
                          ...prev,
                          [`${trimmed}:${beforeSize}`]: {
                            pref: waitPref,
                            registeredAt: Date.now(),
                          },
                        }));
                      }
                    }}
                  >
                    <label className="ep-field">
                      <span className="ep-field-label">
                        대기 고객명 또는 식별 특징
                      </span>
                      <input
                        required
                        maxLength={100}
                        placeholder="예: 김민수님 / 베이지 코트 일행"
                        value={waitName}
                        onChange={(e) => setWaitName(e.target.value)}
                        className="ep-input ep-input-lg"
                      />
                    </label>

                    <div className="ep-field">
                      <span className="ep-field-label">방문 인원 (1~20명)</span>
                      <div className="ep-guest-quick-grid">
                        {[1, 2, 3, 4, 5, 6].map((n) => (
                          <button
                            key={n}
                            type="button"
                            className={`ep-chip-btn ${
                              waitGuests === n ? 'is-selected' : ''
                            }`}
                            onClick={() => setWaitGuests(n)}
                          >
                            {n}명
                          </button>
                        ))}
                      </div>
                      <div className="ep-stepper-row">
                        <button
                          type="button"
                          className="ep-stepper-btn"
                          onClick={() => setWaitGuests((g) => Math.max(1, g - 1))}
                          aria-label="대기 인원 감소"
                        >
                          <Minus size={18} />
                        </button>
                        <input
                          aria-label="대기 인원"
                          type="number"
                          min={1}
                          max={20}
                          value={waitGuests}
                          onChange={(e) =>
                            setWaitGuests(
                              Math.max(
                                1,
                                Math.min(20, Number(e.target.value) || 1)
                              )
                            )
                          }
                          className="ep-stepper-input"
                        />
                        <button
                          type="button"
                          className="ep-stepper-btn"
                          onClick={() =>
                            setWaitGuests((g) => Math.min(20, g + 1))
                          }
                          aria-label="대기 인원 증가"
                        >
                          <Plus size={18} />
                        </button>
                      </div>
                    </div>

                    <div className="ep-field">
                      <span className="ep-field-label">
                        좌석 참고 메모 (화면 표시용)
                      </span>
                      <div className="ep-tag-row">
                        {SEAT_PREFS.map((p) => (
                          <button
                            key={p}
                            type="button"
                            className={`ep-tag-chip ${
                              waitPref === p ? 'is-selected' : ''
                            }`}
                            onClick={() => setWaitPref(p)}
                          >
                            {p}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="ep-btn ep-btn-primary ep-btn-lg ep-btn-block"
                    >
                      <Plus size={18} /> 대기 명단에 등록하기
                    </button>

                    <p className="ep-muted-note">
                      현장 호출 버튼은 매장 내 대기 화면 상태를 &lsquo;호출됨&rsquo;으로 전환하며 외부 문자·알림톡은 발송하지 않습니다.
                    </p>
                  </form>
                </section>

                <section className="ep-card-panel">
                  <div className="ep-panel-header">
                    <div>
                      <h2 className="ep-panel-title">
                        실시간 대기 목록 ({waitingActive.length}팀)
                      </h2>
                      <p className="ep-panel-subtitle">
                        대기 인원을 수용할 수 있는 빈 테이블({emptyCount}개)만 배정 목록에 활성화됩니다.
                      </p>
                    </div>
                  </div>

                  {waitingActive.length === 0 ? (
                    <EmptyStateCard
                      icon={<ListOrdered size={28} />}
                      title="현재 대기 중인 팀이 없습니다"
                      description="만석 시 좌측 폼에서 손님 성함과 인원을 등록하면 순서대로 표시됩니다."
                    />
                  ) : (
                    <div className="ep-wait-list">
                      {waitingActive.map((w, idx) => {
                        const assignableTables = state.tables.filter(
                          (t) => t.status === 'empty' && t.seats >= w.guests
                        );
                        const metaEntry = Object.entries(waitMetaMap).find(([k]) =>
                          k.startsWith(w.name + ':')
                        )?.[1];

                        return (
                          <article
                            key={w.id}
                            className={`ep-wait-card ${
                              w.status === 'called' ? 'is-called' : ''
                            }`}
                          >
                            <div className="ep-wait-rank">
                              <span>대기</span>
                              <strong>#{String(idx + 1).padStart(2, '0')}</strong>
                            </div>

                            <div className="ep-wait-info">
                              <div className="ep-wait-title-row">
                                <h3>{w.name}</h3>
                                <span
                                  className={`ep-state-pill ${
                                    w.status === 'called'
                                      ? 'tone-pending'
                                      : 'tone-occupied'
                                  }`}
                                >
                                  {w.status === 'called'
                                    ? '현장 호출됨'
                                    : '대기 중'}
                                </span>
                              </div>
                              <p>
                                <strong>{w.guests}명</strong>
                                {metaEntry && metaEntry.pref !== '좌석 무관'
                                  ? ` · ${metaEntry.pref}`
                                  : ''}
                                {metaEntry
                                  ? ` · ${formatElapsed(
                                      new Date(
                                        metaEntry.registeredAt
                                      ).toISOString(),
                                      nowMs
                                    )}`
                                  : ' · 순서 대기'}
                              </p>

                              <div className="ep-assign-row">
                                {assignableTables.length === 0 ? (
                                  <span className="ep-no-table-hint">
                                    현재 {w.guests}명 이상 착석 가능한 빈 테이블 없음
                                  </span>
                                ) : (
                                  <>
                                    <span className="ep-assign-label">
                                      즉시 배정:
                                    </span>
                                    {assignableTables.map((t) => (
                                      <button
                                        key={t.id}
                                        type="button"
                                        className="ep-btn ep-btn-sm ep-btn-primary"
                                        onClick={() =>
                                          void command('seat', {
                                            id: w.id,
                                            tableId: t.id,
                                            guests: w.guests,
                                          })
                                        }
                                      >
                                        {String(t.id).padStart(2, '0')}번 (
                                        {t.seats}인석) 입장
                                      </button>
                                    ))}
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="ep-wait-actions">
                              {w.status === 'waiting' && (
                                <button
                                  type="button"
                                  className="ep-btn ep-btn-amber"
                                  onClick={() =>
                                    void command('waitStatus', {
                                      id: w.id,
                                      status: 'called',
                                    })
                                  }
                                >
                                  <BellRing size={15} /> 현장 호출
                                </button>
                              )}
                              <button
                                type="button"
                                className="ep-btn ep-btn-danger-ghost"
                                onClick={() =>
                                  void command('waitStatus', {
                                    id: w.id,
                                    status: 'cancelled',
                                  })
                                }
                              >
                                취소·미방문
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* ==================== 6-A. 메뉴 관리 (등록 · 분류 · 품절 전환) ==================== */}
            {isOwner && tab === '메뉴 관리' && (
              <div className="ep-two-col-workspace is-menu-admin">
                <section className="ep-card-panel">
                  <div className="ep-panel-header">
                    <div>
                      <h1 className="ep-panel-title">새 메뉴 등록</h1>
                      <p className="ep-panel-subtitle">
                        추가된 메뉴는 직원 POS·고객 태블릿·모바일 QR 화면에 즉시 반영됩니다.
                      </p>
                    </div>
                  </div>

                  <form
                    className="ep-stack-form"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const ok = await command('menu', {
                        name: menuName,
                        category: menuCategory,
                        price: Number(menuPrice),
                      });
                      if (ok) {
                        setMenuName('');
                        setMenuPrice('');
                      }
                    }}
                  >
                    <label className="ep-field">
                      <span className="ep-field-label">메뉴 이름</span>
                      <input
                        required
                        aria-label="메뉴명"
                        placeholder="예: 해물파전, 순두부찌개"
                        value={menuName}
                        onChange={(e) => setMenuName(e.target.value)}
                        className="ep-input ep-input-lg"
                      />
                    </label>

                    <div className="ep-field">
                      <span className="ep-field-label">카테고리 분류</span>
                      <div className="ep-tag-row">
                        {['식사', '곁들임', '음료', '주류'].map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            className={`ep-tag-chip ${
                              menuCategory === cat ? 'is-selected' : ''
                            }`}
                            onClick={() => setMenuCategory(cat)}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                      <input
                        required
                        aria-label="분류"
                        placeholder="직접 분류 입력"
                        value={menuCategory}
                        onChange={(e) => setMenuCategory(e.target.value)}
                        className="ep-input"
                      />
                    </div>

                    <div className="ep-field">
                      <span className="ep-field-label">판매 가격 (원)</span>
                      <input
                        required
                        aria-label="가격"
                        type="number"
                        min={0}
                        max={10000000}
                        step={1}
                        placeholder="예: 9000"
                        value={menuPrice}
                        onChange={(e) => setMenuPrice(e.target.value)}
                        className="ep-input ep-input-lg"
                      />
                      <div className="ep-tag-row">
                        {[1000, 5000, 8000, 10000].map((add) => (
                          <button
                            key={add}
                            type="button"
                            className="ep-tag-chip"
                            onClick={() =>
                              setMenuPrice(
                                String((Number(menuPrice) || 0) + add)
                              )
                            }
                          >
                            +{add.toLocaleString('ko-KR')}원
                          </button>
                        ))}
                        {menuPrice && (
                          <button
                            type="button"
                            className="ep-tag-chip"
                            onClick={() => setMenuPrice('')}
                          >
                            초기화
                          </button>
                        )}
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="ep-btn ep-btn-primary ep-btn-lg ep-btn-block"
                    >
                      <Plus size={18} /> 메뉴 등록하기
                    </button>
                  </form>
                </section>

                <section className="ep-card-panel">
                  <div className="ep-panel-header">
                    <div>
                      <h2 className="ep-panel-title">
                        매장 메뉴 · 품절 관리 ({state.menu.length}개)
                      </h2>
                      <p className="ep-panel-subtitle">
                        품절 처리 시 고객 단말에서 선택이 즉시 차단되며, 기존 주문 가격은 보존됩니다.
                      </p>
                    </div>
                    <div className="ep-filter-pills">
                      {['전체', '판매 중', '품절', ...categories.slice(1)].map(
                        (f) => (
                          <button
                            key={f}
                            type="button"
                            className={`ep-filter-pill ${
                              menuFilter === f ? 'is-active' : ''
                            }`}
                            onClick={() => setMenuFilter(f)}
                          >
                            {f}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  <div className="ep-admin-menu-grid">
                    {state.menu
                      .filter((m) => {
                        if (menuFilter === '전체') return true;
                        if (menuFilter === '판매 중') return !m.soldOut;
                        if (menuFilter === '품절') return m.soldOut;
                        return m.category === menuFilter;
                      })
                      .map((m) => (
                        <article
                          key={m.id}
                          className={`ep-admin-menu-card ${
                            m.soldOut ? 'is-soldout' : ''
                          }`}
                        >
                          <DishArtwork item={m} compact />
                          <div className="ep-admin-menu-body">
                            <div className="ep-admin-menu-meta">
                              <span className="ep-cat-badge">{m.category}</span>
                              <span
                                className={`ep-state-pill ${
                                  m.soldOut ? 'tone-danger' : 'tone-occupied'
                                }`}
                              >
                                {m.soldOut ? '오늘 품절' : '판매 중'}
                              </span>
                            </div>
                            <h3>{m.name}</h3>
                            <strong className="ep-admin-menu-price">
                              {formatMoney(m.price)}
                            </strong>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={!m.soldOut}
                            className={`ep-btn ep-btn-block ${
                              m.soldOut ? 'ep-btn-primary' : 'ep-btn-secondary'
                            }`}
                            onClick={() =>
                              void command('soldOut', { id: m.id })
                            }
                          >
                            {m.soldOut
                              ? '품절 해제 · 판매 재개'
                              : '품절로 전환'}
                          </button>
                        </article>
                      ))}
                  </div>
                </section>
              </div>
            )}

            {/* ==================== 6-B. 주문 접수 설정 & 결제·운영 설정 ==================== */}
            {isOwner && tab === '접수·설정' && (
              <div className="ep-settings-workspace">
                <section className="ep-card-panel">
                  <div className="ep-panel-header">
                    <div>
                      <h1 className="ep-panel-title">주문 접수 방식 설정</h1>
                      <p className="ep-panel-subtitle">
                        매장 운영 동선에 맞춰 주방 전달 시점을 선택하세요. 새 주문부터 즉시 적용됩니다.
                      </p>
                    </div>
                  </div>

                  <div className="ep-approval-cards">
                    <button
                      type="button"
                      className={`ep-mode-card ${
                        !state.settings.approval ? 'is-chosen' : ''
                      }`}
                      onClick={() =>
                        void command('settings', {
                          name: state.settings.name,
                          approval: false,
                          paymentMode: state.settings.paymentMode,
                          mockEnabled: state.settings.mockEnabled,
                        })
                      }
                    >
                      <div className="ep-mode-card-top">
                        <span className="ep-mode-badge">기본 추천</span>
                        {!state.settings.approval && (
                          <span className="ep-chosen-pill">
                            <Check size={14} /> 현재 사용 중
                          </span>
                        )}
                      </div>
                      <h2>주방 즉시 전달</h2>
                      <p>
                        주문을 확정하는 즉시 주방 실시간 주문 보드에 표시됩니다. 회전이 빠른 식사 매장에 적합합니다.
                      </p>
                      <div className="ep-flow-steps">
                        <span>주문 확정</span>
                        <ArrowRight size={14} />
                        <strong>주방 즉시 표시</strong>
                        <ArrowRight size={14} />
                        <span>조리 · 완료</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      className={`ep-mode-card ${
                        state.settings.approval ? 'is-chosen' : ''
                      }`}
                      onClick={() =>
                        void command('settings', {
                          name: state.settings.name,
                          approval: true,
                          paymentMode: state.settings.paymentMode,
                          mockEnabled: state.settings.mockEnabled,
                        })
                      }
                    >
                      <div className="ep-mode-card-top">
                        <span className="ep-mode-badge is-amber">오주문 방지</span>
                        {state.settings.approval && (
                          <span className="ep-chosen-pill">
                            <Check size={14} /> 현재 사용 중
                          </span>
                        )}
                      </div>
                      <h2>직원 확인 후 주방 전달</h2>
                      <p>
                        주문이 먼저 POS &lsquo;직원 확인 대기&rsquo;로 들어오며, 직원이 승인하기 전까지 주방 조리 목록에 표시되지 않습니다.
                      </p>
                      <div className="ep-flow-steps">
                        <span>주문 접수</span>
                        <ArrowRight size={14} />
                        <strong>직원 승인</strong>
                        <ArrowRight size={14} />
                        <span>주방 전달</span>
                      </div>
                    </button>
                  </div>

                  {/* 결제 운영 모드 (후불 / 선불 / 모의 결제) */}
                  <div className="ep-subcard" style={{ marginTop: 14 }}>
                    <div className="ep-subcard-head">
                      <strong>정산 시점 · 모의 결제 테스트 설정</strong>
                      <span>새 주문부터 적용</span>
                    </div>
                    <div className="ep-tag-row">
                      <button
                        type="button"
                        className={`ep-chip-btn ${
                          state.settings.paymentMode === 'postpaid'
                            ? 'is-selected'
                            : ''
                        }`}
                        onClick={() =>
                          void command('settings', {
                            name: state.settings.name,
                            approval: state.settings.approval,
                            paymentMode: 'postpaid',
                            mockEnabled: state.settings.mockEnabled,
                          })
                        }
                      >
                        후불형 매장 (식사 후 계산 · 기본)
                      </button>
                      <button
                        type="button"
                        className={`ep-chip-btn ${
                          state.settings.paymentMode === 'prepaid'
                            ? 'is-selected'
                            : ''
                        }`}
                        onClick={() =>
                          void command('settings', {
                            name: state.settings.name,
                            approval: state.settings.approval,
                            paymentMode: 'prepaid',
                            mockEnabled: state.settings.mockEnabled,
                          })
                        }
                      >
                        선불형 매장 (결제 확인 후 주방 전달)
                      </button>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={state.settings.mockEnabled}
                        className={`ep-chip-btn ${
                          state.settings.mockEnabled ? 'is-selected' : ''
                        }`}
                        onClick={() =>
                          void command('settings', {
                            name: state.settings.name,
                            approval: state.settings.approval,
                            paymentMode: state.settings.paymentMode,
                            mockEnabled: !state.settings.mockEnabled,
                          })
                        }
                      >
                        모의 결제 테스트 {state.settings.mockEnabled ? '켜짐' : '꺼짐'}
                      </button>
                    </div>
                  </div>
                </section>

                <div className="ep-settings-bottom-grid">
                  <section className="ep-card-panel">
                    <h2 className="ep-panel-title">매장 기본 정보</h2>
                    <p className="ep-panel-subtitle">
                      고객 태블릿 환영 화면과 모바일 QR 상단에 표시되는 매장 이름입니다.
                    </p>
                    <form
                      className="ep-inline-save-form"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const nextName = (
                          storeName || state.settings.name
                        ).trim();
                        if (!nextName) return;
                        const ok = await command('settings', {
                          name: nextName,
                          approval: state.settings.approval,
                          paymentMode: state.settings.paymentMode,
                          mockEnabled: state.settings.mockEnabled,
                        });
                        if (ok) {
                          setSavedNotice('매장 이름이 저장되었습니다.');
                          setTimeout(() => setSavedNotice(''), 2500);
                        }
                      }}
                    >
                      <input
                        aria-label="매장 이름"
                        maxLength={100}
                        placeholder={state.settings.name}
                        value={storeName}
                        onChange={(e) => setStoreName(e.target.value)}
                        className="ep-input ep-input-lg"
                      />
                      <button
                        type="submit"
                        className="ep-btn ep-btn-primary ep-btn-lg"
                      >
                        매장명 저장
                      </button>
                    </form>
                    {savedNotice && <p className="ep-save-toast">{savedNotice}</p>}
                  </section>

                  <section className="ep-card-panel">
                    <h2 className="ep-panel-title">로컬 DB · 백업 및 복원</h2>
                    <p className="ep-panel-subtitle">
                      매장 서버의 SQLite 트랜잭션 저장소 상태와 백업 파일을 점검합니다.
                    </p>
                    <div style={{ marginTop: 16 }}>
                      <Link
                        href="/maintenance"
                        className="ep-btn ep-btn-secondary ep-btn-lg ep-btn-block"
                      >
                        <Database size={18} /> 로컬 저장소 · 수동 백업/복원 열기
                      </Link>
                    </div>
                  </section>
                </div>
              </div>
            )}
          </fieldset>
        </main>
      </div>

      {/* ==================== MODAL 1: 직원 주문 입력 패드 ==================== */}
      <ModalDialog
        open={orderModalOpen}
        onClose={() => setOrderModalOpen(false)}
        title={`${String(table.id).padStart(2, '0')}번 테이블 · 직원 주문 입력`}
        subtitle={`${table.guests}명 이용 중 · 메뉴 터치 시 즉시 담깁니다`}
        size="xl"
      >
        <div className="ep-order-pad-layout">
          <div className="ep-order-pad-menus">
            <div className="ep-filter-pills">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`ep-filter-pill ${
                    orderCategory === cat ? 'is-active' : ''
                  }`}
                  onClick={() => setOrderCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="ep-pad-grid">
              {state.menu
                .filter(
                  (m) => orderCategory === '전체' || m.category === orderCategory
                )
                .map((m) => {
                  const qty = cart[m.id] || 0;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      disabled={m.soldOut}
                      className={`ep-pad-tile ${qty > 0 ? 'has-qty' : ''} ${
                        m.soldOut ? 'is-soldout' : ''
                      }`}
                      onClick={() => updateCartQty(m.id, 1)}
                    >
                      <div className="ep-pad-tile-head">
                        <span className="ep-cat-badge">{m.category}</span>
                        {qty > 0 && (
                          <b className="ep-pad-qty-badge">{qty}개 선택</b>
                        )}
                        {m.soldOut && <span className="ep-sold-tag">품절</span>}
                      </div>
                      <strong>{m.name}</strong>
                      <span className="ep-pad-price">
                        {formatMoney(m.price)}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>

          <div className="ep-order-pad-cart">
            <h3>담은 주문 내역 ({cartTotalCount}개)</h3>

            {cartEntries.length === 0 ? (
              <div className="ep-pad-empty">
                <Utensils size={24} />
                <p>좌측 메뉴 버튼을 터치해 수량을 담아주세요.</p>
              </div>
            ) : (
              <div className="ep-pad-cart-list">
                {cartEntries.map(([id, qty]) => {
                  const item = state.menu.find((m) => m.id === id);
                  if (!item) return null;
                  return (
                    <div key={id} className="ep-pad-cart-row">
                      <div className="ep-pad-cart-info">
                        <strong>{item.name}</strong>
                        <span>{formatMoney(item.price * qty)}</span>
                      </div>
                      <div className="ep-qty-control">
                        <button
                          type="button"
                          onClick={() => updateCartQty(id, -1)}
                          aria-label={`${item.name} 1개 감소`}
                        >
                          <Minus size={15} />
                        </button>
                        <span>{qty}</span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(id, 1)}
                          aria-label={`${item.name} 1개 추가`}
                        >
                          <Plus size={15} />
                        </button>
                        <button
                          type="button"
                          className="is-remove"
                          onClick={() => updateCartQty(id, -qty)}
                          aria-label={`${item.name} 삭제`}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="ep-pad-note-box">
              <span className="ep-field-label">주방 요청 사항</span>
              <div className="ep-quick-notes">
                {QUICK_NOTES.map((qn) => (
                  <button
                    key={qn}
                    type="button"
                    className="ep-note-chip"
                    onClick={() =>
                      setNote((prev) =>
                        prev ? `${prev}, ${qn}`.slice(0, 200) : qn
                      )
                    }
                  >
                    + {qn}
                  </button>
                ))}
              </div>
              <input
                aria-label="주방 요청 사항"
                maxLength={200}
                placeholder="직접 입력 (예: 김치찌개 고기 빼주세요)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="ep-input"
              />
            </div>

            <div className="ep-pad-footer">
              <div className="ep-bill-summary">
                <span>추가 주문 합계</span>
                <strong>{formatMoney(cartTotalAmount)}</strong>
              </div>
              <button
                type="button"
                disabled={cartEntries.length === 0 || busy}
                className="ep-btn ep-btn-primary ep-btn-lg ep-btn-block"
                onClick={() => void submitStaffOrder()}
              >
                <Check size={18} />
                {state.settings.paymentMode === 'prepaid'
                  ? `선불 결제 대기로 접수 (${formatMoney(cartTotalAmount)})`
                  : state.settings.approval
                  ? `확인 대기로 접수 (${formatMoney(cartTotalAmount)})`
                  : `주방으로 즉시 전달 (${formatMoney(cartTotalAmount)})`}
              </button>
            </div>
          </div>
        </div>
      </ModalDialog>

      {/* ==================== MODAL 2: 주문 취소 확인 (조리 진행 경고 포함) ==================== */}
      <ModalDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title="주문 취소 확인"
        subtitle={
          cancelTarget
            ? `${String(cancelTarget.tableId).padStart(2, '0')}번 테이블 · ${
                statusLabel[cancelTarget.status]
              } 상태`
            : ''
        }
        size="sm"
      >
        {cancelTarget && (
          <div className="ep-cancel-dialog-body">
            {['cooking', 'done'].includes(cancelTarget.status) && (
              <div className="ep-cooking-warn">
                <AlertCircle size={18} />
                <div>
                  <strong>이미 조리가 진행 중이거나 완료된 주문입니다!</strong>
                  <p>
                    취소 시 주방 보드에 즉시 취소 알림이 강조 표시됩니다. 주방과 먼저 소통해 주세요.
                  </p>
                </div>
              </div>
            )}

            <div className="ep-cancel-items-preview">
              {cancelTarget.items.map((i, idx) => (
                <div key={idx} className="ep-ticket-line">
                  <span>
                    {i.name} × {i.quantity}
                  </span>
                  <b>{formatMoney(i.price * i.quantity)}</b>
                </div>
              ))}
            </div>

            <div className="ep-field">
              <span className="ep-field-label">취소 사유 확인</span>
              <div className="ep-tag-row">
                {CANCEL_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    className={`ep-tag-chip ${
                      cancelReason === r ? 'is-selected' : ''
                    }`}
                    onClick={() => setCancelReason(r)}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="ep-dialog-actions">
              <button
                type="button"
                className="ep-btn ep-btn-secondary ep-btn-lg"
                onClick={() => setCancelTarget(null)}
                autoFocus
              >
                돌아가기
              </button>
              <button
                type="button"
                className="ep-btn ep-btn-danger ep-btn-lg"
                onClick={() => void confirmCancelOrder()}
              >
                주문 전체 취소 확정
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* ==================== MODAL 3: 계산 · 결제 확인 시트 ==================== */}
      <ModalDialog
        open={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        title={`${String(table.id).padStart(2, '0')}번 테이블 계산 · 결제 기록`}
        subtitle={`방문 인원 ${table.guests}명 · 미결제 주문 ${tableUnpaidOrders.length}건`}
        size="lg"
      >
        <div className="ep-checkout-layout">
          <div className="ep-checkout-receipt">
            <div className="ep-receipt-head">
              <Receipt size={18} />
              <strong>미결제 내역 · 분할 계산기</strong>
            </div>

            {tableUnpaidOrders.length === 0 ? (
              <p className="ep-muted-note">
                현재 미결제 주문이 없습니다. 아래에서 이번 방문의 결제 이력을 확인하세요.
              </p>
            ) : (
              <div className="ep-receipt-lines">
                {tableUnpaidOrders
                  .flatMap((o) => o.items)
                  .map((item, idx) => (
                    <div key={idx} className="ep-ticket-line">
                      <span>
                        {item.name} × {item.quantity}
                      </span>
                      <b>{formatMoney(item.price * item.quantity)}</b>
                    </div>
                  ))}
              </div>
            )}

            <div className="ep-receipt-totals">
              <div className="ep-ticket-line">
                <span>미결제 정가 합계</span>
                <strong>{formatMoney(unpaidBillTotal)}</strong>
              </div>
              {discountRate > 0 && (
                <div className="ep-ticket-line is-discount">
                  <span>단말기 할인 참고 (-{discountRate}%)</span>
                  <b>{formatMoney(discountedPreviewTotal)}</b>
                </div>
              )}
              {splitCount > 1 && unpaidBillTotal > 0 && (
                <div className="ep-ticket-line is-split">
                  <span>1인당 더치페이 참고 ({splitCount}명)</span>
                  <b>약 {formatMoney(perPersonAmount)}</b>
                </div>
              )}
            </div>

            {unpaidBillTotal > 0 && (
              <div className="ep-field" style={{ marginTop: 8 }}>
                <div className="ep-tag-row">
                  {[0, 5, 10].map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      className={`ep-tag-chip ${
                        discountRate === rate ? 'is-selected' : ''
                      }`}
                      onClick={() => setDiscountRate(rate as 0 | 5 | 10)}
                    >
                      {rate === 0 ? '할인 없음' : `${rate}% 참고`}
                    </button>
                  ))}
                </div>
                <div className="ep-split-row">
                  <span>더치페이 인원:</span>
                  <div className="ep-qty-control">
                    <button
                      type="button"
                      onClick={() => setSplitCount((c) => Math.max(1, c - 1))}
                      aria-label="분할 인원 감소"
                    >
                      <Minus size={14} />
                    </button>
                    <span>{splitCount}명</span>
                    <button
                      type="button"
                      onClick={() => setSplitCount((c) => Math.min(20, c + 1))}
                      aria-label="분할 인원 증가"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Visit Payment History & Unknown Mock Resolution */}
            {visitPaymentRecords.length > 0 && (
              <div className="ep-pay-history">
                <strong>이번 방문 결제 기록 ({visitPaymentRecords.length}건)</strong>
                {visitPaymentRecords.map((p) => (
                  <article key={p.id} className="ep-pay-record-item">
                    <div className="ep-ticket-line">
                      <span>
                        {p.source === 'mock' ? '[모의] ' : '[실결제] '}
                        {formatMoney(p.amount)} (
                        {
                          {
                            card: '카드',
                            cash: '현금',
                            transfer: '계좌이체',
                            other: '기타',
                          }[p.method]
                        }
                        )
                      </span>
                      <b
                        className={`ep-pay-status status-${p.status}`}
                      >
                        {
                          {
                            success: '승인 완료',
                            failed: '실패',
                            unknown: '결과 확인 필요',
                          }[p.status]
                        }
                      </b>
                    </div>
                    {p.source === 'mock' && p.status === 'unknown' && (
                      <div className="ep-ticket-actions">
                        <button
                          type="button"
                          className="ep-btn ep-btn-sm ep-btn-primary"
                          onClick={() =>
                            void command('resolveMock', {
                              id: p.id,
                              outcome: 'success',
                            })
                          }
                        >
                          승인 성공으로 확정
                        </button>
                        <button
                          type="button"
                          className="ep-btn ep-btn-sm ep-btn-danger-ghost"
                          onClick={() =>
                            void command('resolveMock', {
                              id: p.id,
                              outcome: 'failed',
                            })
                          }
                        >
                          실패로 확정
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>

          {/* Right Payment Form */}
          <div className="ep-checkout-controls">
            {tableUnpaidOrders.length > 0 && (
              <>
                {state.settings.mockEnabled && (
                  <div className="ep-field">
                    <span className="ep-field-label">처리 방식</span>
                    <div className="ep-tag-row">
                      <button
                        type="button"
                        className={`ep-chip-btn ${
                          paySource === 'external' ? 'is-selected' : ''
                        }`}
                        onClick={() => {
                          setPaySource('external');
                          setPayConfirmed(false);
                        }}
                      >
                        외부 단말 실결제 기록
                      </button>
                      <button
                        type="button"
                        className={`ep-chip-btn ${
                          paySource === 'mock' ? 'is-selected' : ''
                        }`}
                        onClick={() => setPaySource('mock')}
                      >
                        모의 결제 (청구 없음)
                      </button>
                    </div>
                  </div>
                )}

                <div className="ep-field">
                  <span className="ep-field-label">결제 수단 선택</span>
                  <div className="ep-pay-methods is-four">
                    {[
                      { id: 'card', label: '카드' },
                      { id: 'cash', label: '현금' },
                      { id: 'transfer', label: '계좌이체' },
                      { id: 'other', label: '기타' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className={`ep-chip-btn ${
                          payMethod === m.id ? 'is-selected' : ''
                        }`}
                        onClick={() =>
                          setPayMethod(
                            m.id as 'card' | 'cash' | 'transfer' | 'other'
                          )
                        }
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {paySource === 'mock' ? (
                  <div className="ep-field">
                    <span className="ep-field-label">
                      모의 결제 시나리오 선택 (테스트 전용)
                    </span>
                    <div className="ep-tag-row">
                      {[
                        { id: 'success', label: '승인 성공' },
                        { id: 'failed', label: '승인 실패' },
                        { id: 'unknown', label: '응답 없음 (결과 확인중)' },
                      ].map((oc) => (
                        <button
                          key={oc.id}
                          type="button"
                          className={`ep-tag-chip ${
                            mockOutcome === oc.id ? 'is-selected' : ''
                          }`}
                          onClick={() =>
                            setMockOutcome(
                              oc.id as 'success' | 'failed' | 'unknown'
                            )
                          }
                        >
                          {oc.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <>
                    <label className="ep-field">
                      <span className="ep-field-label">
                        승인번호 또는 참조값 (선택 · 카드번호 입력 금지)
                      </span>
                      <input
                        maxLength={100}
                        placeholder="예: 승인 482910"
                        value={payReference}
                        onChange={(e) => setPayReference(e.target.value)}
                        className="ep-input"
                      />
                    </label>

                    <label className="ep-confirm-check">
                      <input
                        type="checkbox"
                        checked={payConfirmed}
                        onChange={(e) => setPayConfirmed(e.target.checked)}
                      />
                      <span>
                        외부 결제 단말기 영수증 또는 현금·입금 수령을 직접 확인했습니다.
                      </span>
                    </label>
                  </>
                )}

                <label className="ep-field">
                  <span className="ep-field-label">정산 메모 (선택)</span>
                  <input
                    maxLength={200}
                    placeholder="예: 2명 분할 카드 결제 확인"
                    value={payNote}
                    onChange={(e) => setPayNote(e.target.value)}
                    className="ep-input"
                  />
                </label>

                <div className="ep-duplicate-guard">
                  <Clock size={16} />
                  <p>
                    <strong>중복 결제 방지:</strong> 결과 확인 중인 결제가 있거나 후불 조리가 끝나지 않은 경우 저장이 자동으로 차단됩니다.
                  </p>
                </div>
              </>
            )}

            <div className="ep-dialog-actions">
              <button
                type="button"
                className="ep-btn ep-btn-secondary ep-btn-lg"
                onClick={() => setPayModalOpen(false)}
              >
                닫기
              </button>
              {tableUnpaidOrders.length > 0 && (
                <button
                  type="button"
                  className="ep-btn ep-btn-primary ep-btn-lg"
                  disabled={
                    busy ||
                    postpaidCookingBlocked ||
                    hasUnresolvedPayment ||
                    (paySource === 'external' && !payConfirmed)
                  }
                  onClick={() => void confirmSettlement()}
                >
                  <CheckCircle2 size={18} />
                  {paySource === 'mock'
                    ? `모의 결제 실행 (${formatMoney(unpaidBillTotal)})`
                    : `결제 확인 저장 (${formatMoney(unpaidBillTotal)})`}
                </button>
              )}
            </div>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
