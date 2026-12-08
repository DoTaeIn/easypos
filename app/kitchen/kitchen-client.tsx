'use client';

import { StaffRequests } from '@/components/requests/staff-requests';
import { NotificationSound } from '@/components/realtime/notification-sound';
import type { StaffRole } from '../lib/staff-permissions';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  Bell,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  History,
  MessageSquareWarning,
  RefreshCw,
  RotateCcw,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Order, State, statusLabel } from '@/app/lib/pos';
import {
  formatElapsed,
  formatTime,
  formatTimeWithSeconds,
  getElapsedMinutes,
  usePosClient,
} from '@/components/pos/use-pos-client';
import {
  ConnectionBanner,
  EmptyStateCard,
  ErrorBanner,
  LoadingScreen,
} from '@/components/pos/status-banners';
import { DevicePreviewBar } from '@/components/pos/device-preview-bar';
import { ModalDialog } from '@/components/pos/modal-dialog';

type KdsTab = 'active' | 'alerts' | 'done';

const ACK_STORAGE_KEY = 'easypos_kds_ack_cancelled_v1';
const PINNED_DONE_KEY = 'easypos_kds_pinned_done_v1';

export default function KitchenClient({ initial,role }: { initial: State;role:StaffRole }) {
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

  const [tab, setTab] = useState<KdsTab>('active');
  const [ackedCancels, setAckedCancels] = useState<string[]>([]);
  const [pinnedDoneIds, setPinnedDoneIds] = useState<string[]>([]);
  const [detailOrder, setDetailOrder] = useState<Order | null>(null);

  useEffect(() => {
    try {
      const savedAck = localStorage.getItem(ACK_STORAGE_KEY);
      if (savedAck) setAckedCancels(JSON.parse(savedAck));
      const savedPinned = localStorage.getItem(PINNED_DONE_KEY);
      if (savedPinned) setPinnedDoneIds(JSON.parse(savedPinned));
    } catch {
      // ignore storage errors
    }
  }, []);

  const acknowledgeCancel = (orderId: string) => {
    setAckedCancels((prev) => {
      const next = Array.from(new Set([...prev, orderId]));
      try {
        localStorage.setItem(ACK_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const togglePinDone = (orderId: string) => {
    setPinnedDoneIds((prev) => {
      const next = prev.includes(orderId)
        ? prev.filter((id) => id !== orderId)
        : [...prev, orderId];
      try {
        localStorage.setItem(PINNED_DONE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  // Map visitId -> ordered list of order IDs to detect 추가 주문 (2nd+ order)
  const visitOrderIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    const counts = new Map<string, number>();
    if (!state) return map;
    for (const o of state.orders) {
      if (o.status === 'pending' || o.status === 'payment_due') continue;
      const seq = (counts.get(o.visitId) || 0) + 1;
      counts.set(o.visitId, seq);
      map.set(o.id, seq);
    }
    return map;
  }, [state]);

  if (isLoading) {
    return (
      <>
        <DevicePreviewBar
          role={role} activeDevice="kitchen"
          previewMode={previewMode}
          onPreviewModeChange={setPreviewMode}
        />
        <LoadingScreen
          dark
          title="주방 실시간 주문 보드"
          message="매장 서버에서 조리 목록을 불러오고 있습니다..."
          onRetry={refresh}
        />
      </>
    );
  }

  // STRICT RULE: 직원 확인 대기(pending) 주문은 승인 전 주방 조리 목록에 표시하지 않음!
  const cookingBoardOrders = state.orders.filter(
    (o) =>
      o.status === 'received' ||
      o.status === 'cooking' ||
      (o.status === 'done' && pinnedDoneIds.includes(o.id))
  );

  const cancelledOrders = state.orders
    .filter((o) => o.status === 'cancelled')
    .slice()
    .reverse();

  const unackedCancels = cancelledOrders.filter(
    (o) => !ackedCancels.includes(o.id)
  );

  const completedOrders = state.orders
    .filter((o) => o.status === 'done')
    .slice()
    .reverse();

  const detailVisitOrders = detailOrder
    ? state.orders.filter(
        (o) =>
          o.visitId === detailOrder.visitId &&
          o.status !== 'pending' &&
          o.status !== 'payment_due'
      )
    : [];

  return (
    <div className="ep-app-root is-kds-theme">
      <DevicePreviewBar
        role={role} activeDevice="kitchen"
        previewMode={previewMode}
        onPreviewModeChange={setPreviewMode}
      />

      <div className="ep-kds-shell">
        {/* High-Visibility Kitchen Top Header */}
        <header className="ep-kds-header">
          <div className="ep-kds-brand">
            <span className="ep-kds-icon">
              <ChefHat size={26} />
            </span>
            <div>
              <h1>{state.settings.name} · 주방 보드</h1>
              <p>
                {state.settings.approval
                  ? '직원 승인 완료 주문만 표시됩니다 (미승인 대기 주문 제외)'
                  : '주문 즉시 실시간 표시 모드'}
              </p>
            </div>
          </div>

          <nav className="ep-kds-tabs" aria-label="주방 보드 보기 전환">
            <button
              type="button"
              className={`ep-kds-tab ${tab === 'active' ? 'is-active' : ''}`}
              onClick={() => setTab('active')}
            >
              <Flame size={18} />
              <span>실시간 조리 보드</span>
              <b>{cookingBoardOrders.length}</b>
            </button>

            <button
              type="button"
              className={`ep-kds-tab ${tab === 'alerts' ? 'is-active' : ''} ${
                unackedCancels.length > 0 ? 'has-urgent' : ''
              }`}
              onClick={() => setTab('alerts')}
            >
              <AlertOctagon size={18} />
              <span>변경 · 취소 알림</span>
              <b className={unackedCancels.length > 0 ? 'is-urgent' : ''}>
                {unackedCancels.length > 0
                  ? `미확인 ${unackedCancels.length}`
                  : cancelledOrders.length}
              </b>
            </button>

            <button
              type="button"
              className={`ep-kds-tab ${tab === 'done' ? 'is-active' : ''}`}
              onClick={() => setTab('done')}
            >
              <History size={18} />
              <span>완료 주문 목록</span>
              <b>{completedOrders.length}</b>
            </button>
          </nav>

          <div className="ep-kds-status-box">
            <div
              className={`ep-kds-conn-pill ${
                connected
                  ? 'is-online'
                  : reconnecting
                  ? 'is-reconnecting'
                  : 'is-offline'
              }`}
            >
              {connected ? (
                <Wifi size={16} />
              ) : reconnecting ? (
                <RefreshCw size={16} className="ep-spin" />
              ) : (
                <WifiOff size={16} />
              )}
              <span>
                {connected
                  ? '서버 실시간 연결'
                  : reconnecting
                  ? '재연결 시도 중'
                  : '연결 끊김'}
              </span>
            </div>
            <small className="ep-kds-clock">
              마지막 갱신 {lastSyncedAt ? formatTimeWithSeconds(lastSyncedAt) : '--:--:--'}
            </small>
          </div>
        </header>

        <main className="ep-kds-main">
          <NotificationSound state={state} audience="kitchen"/>
          <StaffRequests state={state} disabled={busy||!connected} command={command} kitchen/>
          <ConnectionBanner
            dark
            connected={connected}
            reconnecting={reconnecting}
            lastSyncedAt={lastSyncedAt}
            onRetry={refresh}
          />
          <ErrorBanner error={error} onDismiss={clearError} onRetry={refresh} />

          {/* Urgent Unacknowledged Cancellation Banner */}
          {unackedCancels.length > 0 && tab !== 'alerts' && (
            <div className="ep-kds-urgent-banner" role="alert">
              <div className="ep-kds-urgent-left">
                <Bell size={22} />
                <div>
                  <strong>
                    주문 취소 알림 {unackedCancels.length}건이 도착했습니다!
                  </strong>
                  <span>
                    조리를 중단하고 취소된 메뉴를 확인해 주세요:{' '}
                    {unackedCancels
                      .slice(0, 2)
                      .map(
                        (c) =>
                          `${String(c.tableId).padStart(2, '0')}번 (${c.items
                            .map((i) => `${i.name}×${i.quantity}`)
                            .join(', ')})`
                      )
                      .join(' / ')}
                  </span>
                </div>
              </div>
              <div className="ep-kds-urgent-actions">
                <button
                  type="button"
                  className="ep-btn ep-btn-danger"
                  onClick={() => setTab('alerts')}
                >
                  취소 내역 자세히 보기
                </button>
                <button
                  type="button"
                  className="ep-btn ep-btn-secondary"
                  onClick={() => unackedCancels.forEach((c) => acknowledgeCancel(c.id))}
                >
                  모두 주방 확인 처리
                </button>
              </div>
            </div>
          )}

          {/* ==================== TAB 1: 실시간 조리 보드 ==================== */}
          {tab === 'active' && (
            <>
              {cookingBoardOrders.length === 0 ? (
                <EmptyStateCard
                  dark
                  icon={<ChefHat size={36} />}
                  title="현재 조리 대기 중인 주문이 없습니다"
                  description="새 주문이 접수되거나 직원이 주문을 승인하면 이곳에 큰 글씨로 즉시 표시됩니다."
                />
              ) : (
                <fieldset
                  disabled={busy || !connected}
                  className="ep-pos-fieldset ep-kds-grid-wrap"
                >
                  <div className="ep-kds-grid">
                    {cookingBoardOrders.map((o) => {
                      const mins = getElapsedMinutes(o.createdAt, nowMs);
                      const isWarning = mins >= 7 && mins < 12;
                      const isOverdue = mins >= 12;
                      const isAddon = (visitOrderIndexMap.get(o.id) || 1) > 1;
                      const isPinnedDone =
                        o.status === 'done' && pinnedDoneIds.includes(o.id);

                      return (
                        <article
                          key={o.id}
                          className={`ep-kds-ticket status-${o.status} ${
                            isOverdue
                              ? 'urgency-high'
                              : isWarning
                              ? 'urgency-warn'
                              : ''
                          }`}
                        >
                          <header className="ep-kds-ticket-head">
                            <div className="ep-kds-table-group">
                              <strong className="ep-kds-table-num">
                                {String(o.tableId).padStart(2, '0')}번
                              </strong>
                              {isAddon && (
                                <span className="ep-kds-addon-badge">추가 주문</span>
                              )}
                              {isPinnedDone && (
                                <span className="ep-kds-reopen-badge">복구 확인중</span>
                              )}
                            </div>

                            <div className="ep-kds-timer-group">
                              <span
                                className={`ep-kds-elapsed ${
                                  isOverdue
                                    ? 'is-overdue'
                                    : isWarning
                                    ? 'is-warn'
                                    : ''
                                }`}
                              >
                                <Clock size={16} />
                                {formatElapsed(o.createdAt, nowMs)}
                                {isOverdue && ' · 지연!'}
                              </span>
                              <small>{formatTime(o.createdAt)} 접수</small>
                            </div>
                          </header>

                          <div className="ep-kds-items">
                            {o.items.map((item, idx) => (
                              <div key={idx} className="ep-kds-item-row">
                                <span className="ep-kds-item-name">{item.name}</span>
                                <strong className="ep-kds-item-qty">
                                  × {item.quantity}
                                </strong>
                              </div>
                            ))}
                          </div>

                          {o.note && (
                            <div className="ep-kds-note">
                              <MessageSquareWarning size={18} />
                              <span>{o.note}</span>
                            </div>
                          )}

                          <footer className="ep-kds-ticket-foot">
                            <button
                              type="button"
                              className="ep-kds-detail-btn"
                              onClick={() => setDetailOrder(o)}
                            >
                              전체 주문 보기
                            </button>

                            {isPinnedDone ? (
                              <button
                                type="button"
                                className="ep-kds-cta is-done"
                                onClick={() => togglePinDone(o.id)}
                              >
                                <Check size={20} /> 재확인 완료 (보드에서 내리기)
                              </button>
                            ) : o.status === 'received' ? (
                              <button
                                type="button"
                                className="ep-kds-cta is-start"
                                onClick={() =>
                                  void command('orderStatus', {
                                    id: o.id,
                                    status: 'cooking',
                                  })
                                }
                              >
                                <Flame size={20} /> 조리 시작하기
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="ep-kds-cta is-finish"
                                onClick={() =>
                                  void command('orderStatus', {
                                    id: o.id,
                                    status: 'done',
                                  })
                                }
                              >
                                <CheckCircle2 size={20} /> 조리 완료 처리
                              </button>
                            )}
                          </footer>
                        </article>
                      );
                    })}
                  </div>
                </fieldset>
              )}
            </>
          )}

          {/* ==================== TAB 2: 변경 · 취소 알림 ==================== */}
          {tab === 'alerts' && (
            <section className="ep-kds-list-section" aria-label="주문 변경 및 취소 알림">
              {cancelledOrders.length === 0 ? (
                <EmptyStateCard
                  dark
                  icon={<CheckCircle2 size={34} />}
                  title="취소되거나 변경된 주문이 없습니다"
                  description="홀 POS에서 주문 취소가 발생하면 변경 전후 내역과 함께 이곳에 즉시 강조 표시됩니다."
                />
              ) : (
                <div className="ep-kds-alert-grid">
                  {cancelledOrders.slice(0, 30).map((o) => {
                    const isAcked = ackedCancels.includes(o.id);
                    return (
                      <article
                        key={o.id}
                        className={`ep-kds-cancel-card ${
                          isAcked ? 'is-acked' : 'is-unacked'
                        }`}
                      >
                        <div className="ep-kds-cancel-head">
                          <div>
                            <span className="ep-cancel-badge">
                              {isAcked ? '주방 확인 완료' : '긴급 · 주문 전체 취소'}
                            </span>
                            <h2>{String(o.tableId).padStart(2, '0')}번 테이블</h2>
                          </div>
                          <small>{formatTime(o.createdAt)} 주문분</small>
                        </div>

                        <div className="ep-cancel-diff">
                          <div className="ep-diff-before">
                            <span>변경 전 (접수 내역)</span>
                            {o.items.map((item, idx) => (
                              <p key={idx}>
                                {item.name} × {item.quantity}
                              </p>
                            ))}
                          </div>
                          <div className="ep-diff-after">
                            <span>변경 후 상태</span>
                            <strong>조리 중단 · 전체 취소됨</strong>
                          </div>
                        </div>

                        {!isAcked && (
                          <button
                            type="button"
                            className="ep-kds-cta is-ack"
                            onClick={() => acknowledgeCancel(o.id)}
                          >
                            <Check size={20} /> 주방 확인 완료 처리
                          </button>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* ==================== TAB 3: 완료 주문 목록 & 실수 복구 고정 ==================== */}
          {tab === 'done' && (
            <section className="ep-kds-list-section" aria-label="완료 주문 목록">
              {completedOrders.length === 0 ? (
                <EmptyStateCard
                  dark
                  icon={<History size={34} />}
                  title="아직 완료 처리된 주문이 없습니다"
                  description="조리 완료한 주문이 최신순으로 기록되며, 실수로 완료한 주문은 조리 보드에 다시 고정할 수 있습니다."
                />
              ) : (
                <div className="ep-kds-alert-grid">
                  {completedOrders.slice(0, 40).map((o) => {
                    const isPinned = pinnedDoneIds.includes(o.id);
                    return (
                      <article key={o.id} className="ep-kds-done-card">
                        <div className="ep-kds-cancel-head">
                          <div>
                            <span className="ep-done-badge">조리 완료</span>
                            <h2>{String(o.tableId).padStart(2, '0')}번 테이블</h2>
                          </div>
                          <small>{formatTime(o.createdAt)} 접수</small>
                        </div>

                        <div className="ep-kds-done-items">
                          {o.items.map((i, idx) => (
                            <p key={idx}>
                              <span>{i.name}</span>
                              <strong>× {i.quantity}</strong>
                            </p>
                          ))}
                          {o.note && <small>요청: {o.note}</small>}
                        </div>

                        <button
                          type="button"
                          className="ep-btn ep-btn-secondary ep-btn-block"
                          onClick={() => {
                            togglePinDone(o.id);
                            if (!isPinned) setTab('active');
                          }}
                        >
                          <RotateCcw size={16} />
                          {isPinned
                            ? '조리 보드 고정 해제'
                            : '실수 완료 복구 · 조리 보드에 다시 띄우기'}
                        </button>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </main>
      </div>

      {/* 주문 상세 (테이블 누적 주문 전체 확인 모달) */}
      <ModalDialog
        open={Boolean(detailOrder)}
        onClose={() => setDetailOrder(null)}
        title={
          detailOrder
            ? `${String(detailOrder.tableId).padStart(2, '0')}번 테이블 전체 주문 상세`
            : '주문 상세'
        }
        subtitle="현재 방문 손님의 누적 주문 내역과 추가 주문 구분입니다."
        size="md"
      >
        <div className="ep-stack-list">
          {detailVisitOrders.map((vo, idx) => (
            <article key={vo.id} className="ep-order-ticket">
              <div className="ep-order-ticket-head">
                <div className="ep-ticket-badges">
                  <span className={`ep-order-badge status-${vo.status}`}>
                    {statusLabel[vo.status]}
                  </span>
                  <span className="ep-addon-tag">
                    {idx === 0 ? '첫 주문' : `추가 주문 #${idx}`}
                  </span>
                </div>
                <small>{formatTime(vo.createdAt)}</small>
              </div>
              {vo.items.map((item, i) => (
                <div key={i} className="ep-ticket-line">
                  <span>{item.name}</span>
                  <b>× {item.quantity}</b>
                </div>
              ))}
              {vo.note && <p className="ep-ticket-note">요청: {vo.note}</p>}
            </article>
          ))}
        </div>
      </ModalDialog>
    </div>
  );
}
