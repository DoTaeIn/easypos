'use client';

import React from 'react';
import {
  AlertTriangle,
  Loader2,
  RefreshCw,
  Store,
  WifiOff,
  X,
} from 'lucide-react';
import { formatTimeWithSeconds } from './use-pos-client';

export function LoadingScreen({
  title = 'EasyPOS',
  message = '매장 데이터를 불러오고 있습니다...',
  dark = false,
  onRetry,
}: {
  title?: string;
  message?: string;
  dark?: boolean;
  onRetry?: () => void;
}) {
  return (
    <main className={`ep-loading-screen ${dark ? 'is-dark' : ''}`} aria-busy="true">
      <div className="ep-loading-card">
        <div className="ep-loading-icon">
          <Store size={28} />
          <Loader2 size={18} className="ep-spin ep-loading-spinner" />
        </div>
        <h1>{title}</h1>
        <p>{message}</p>
        <div className="ep-skeleton-group" aria-hidden="true">
          <div className="ep-skeleton-bar" style={{ width: '78%' }} />
          <div className="ep-skeleton-bar" style={{ width: '56%' }} />
        </div>
        {onRetry && (
          <button type="button" className="ep-btn ep-btn-secondary" onClick={onRetry}>
            <RefreshCw size={15} /> 지금 다시 확인
          </button>
        )}
      </div>
    </main>
  );
}

export function ConnectionBanner({
  connected,
  reconnecting,
  lastSyncedAt,
  onRetry,
  dark = false,
  compact = false,
}: {
  connected: boolean;
  reconnecting: boolean;
  lastSyncedAt: Date | null;
  onRetry: () => void;
  dark?: boolean;
  compact?: boolean;
}) {
  if (connected && !reconnecting) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`ep-conn-banner ${reconnecting ? 'is-reconnecting' : 'is-offline'} ${
        dark ? 'is-dark' : ''
      } ${compact ? 'is-compact' : ''}`}
    >
      <div className="ep-conn-banner-main">
        {reconnecting ? (
          <RefreshCw size={18} className="ep-spin" />
        ) : (
          <WifiOff size={18} />
        )}
        <div>
          <strong>
            {!lastSyncedAt?'매장 서버에 연결하고 있습니다...':reconnecting
              ? '매장 서버와 다시 연결하고 있습니다...'
              : '매장 서버와 연결이 끊어졌습니다'}
          </strong>
          <p>
            {reconnecting
              ? '연결이 복구되는 즉시 최신 주문과 테이블 상태를 동기화합니다.'
              : '중복 주문을 막기 위해 연결이 복구될 때까지 변경 입력이 잠시 잠깁니다.'}
            {lastSyncedAt && (
              <span className="ep-sync-stamp">
                {' '}
                · 마지막 확인 {formatTimeWithSeconds(lastSyncedAt)}
              </span>
            )}
          </p>
        </div>
      </div>
      <button
        type="button"
        className="ep-btn ep-btn-sm ep-conn-retry"
        onClick={onRetry}
      >
        <RefreshCw size={14} className={reconnecting ? 'ep-spin' : ''} />
        재연결 시도
      </button>
    </div>
  );
}

export function ErrorBanner({
  error,
  onDismiss,
  onRetry,
}: {
  error: string;
  onDismiss?: () => void;
  onRetry?: () => void;
}) {
  if (!error) return null;

  return (
    <div role="alert" className="ep-error-banner">
      <div className="ep-error-banner-main">
        <AlertTriangle size={18} />
        <span>{error}</span>
      </div>
      <div className="ep-error-banner-actions">
        {onRetry && (
          <button type="button" className="ep-btn ep-btn-sm ep-btn-ghost" onClick={onRetry}>
            최신 상태 불러오기
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            className="ep-icon-btn ep-icon-btn-sm"
            onClick={onDismiss}
            aria-label="오류 안내 닫기"
          >
            <X size={16} />
          </button>
        )}
      </div>
    </div>
  );
}

export function EmptyStateCard({
  icon,
  title,
  description,
  action,
  compact = false,
  dark = false,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  compact?: boolean;
  dark?: boolean;
}) {
  return (
    <div
      className={`ep-empty-card ${compact ? 'is-compact' : ''} ${
        dark ? 'is-dark' : ''
      }`}
    >
      <div className="ep-empty-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action && <div className="ep-empty-action">{action}</div>}
    </div>
  );
}
