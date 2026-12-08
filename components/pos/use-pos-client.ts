'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRealtime } from '@/components/realtime/use-realtime';
import { State } from '@/app/lib/pos';

export type PreviewNetworkMode = 'live' | 'reconnecting' | 'offline' | 'loading';

export function formatMoney(amount: number): string {
  return amount.toLocaleString('ko-KR') + '원';
}

export function formatTime(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  return date.toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTimeWithSeconds(date: Date): string {
  return date.toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function getElapsedMinutes(createdAt: string, nowMs: number): number {
  const diff = Math.max(0, nowMs - new Date(createdAt).getTime());
  return Math.floor(diff / 60000);
}

export function formatElapsed(createdAt: string, nowMs: number): string {
  const sec = Math.max(0, Math.floor((nowMs - new Date(createdAt).getTime()) / 1000));
  if (sec < 60) return `${sec}초 전`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}분 경과`;
  const hr = Math.floor(min / 60);
  return `${hr}시간 ${min % 60}분`;
}

function makeRequestId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
}

export function usePosClient(initial: State) {
  const [state, setState] = useState<State>(initial);
  const [rawConnected, setRawConnected] = useState<boolean>(true);
  const [rawReconnecting, setRawReconnecting] = useState<boolean>(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [previewMode, setPreviewMode] = useState<PreviewNetworkMode>('live');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [streamConnected,setStreamConnected]=useState(false);
  const hadDisconnectRef = useRef(false);

  const refresh = useCallback(async (manual = false) => {
    if (manual || hadDisconnectRef.current) {
      setRawReconnecting(true);
    }
    try {
      const r = await fetch('/api/pos', { cache: 'no-store' });
      if(r.status===401||r.status===403){window.location.assign('/login');return false;}
      if (!r.ok) throw new Error('서버 응답 오류');
      const next: State = await r.json();
      setState((old) => (!old || next.version >= old.version ? next : old));
      setRawConnected(true);
      setRawReconnecting(false);
      hadDisconnectRef.current = false;
      setLastSyncedAt(new Date());
      return true;
    } catch {
      hadDisconnectRef.current = true;
      setRawConnected(false);
      setRawReconnecting(false);
      return false;
    }
  }, []);

  useEffect(() => {
    const clockTimer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {

      clearInterval(clockTimer);
    };
  }, [refresh]);

  useRealtime('/api/events',()=>refresh(false),()=>{hadDisconnectRef.current=true;setStreamConnected(false);setRawConnected(false);setRawReconnecting(true);},()=>window.location.assign('/login'),true,()=>setStreamConnected(true));

  const connected =
    previewMode === 'offline' || previewMode === 'reconnecting'
      ? false
      : rawConnected && streamConnected;

  const reconnecting =
    previewMode === 'reconnecting' ? true : rawReconnecting || (!streamConnected && rawConnected);

  const isLoading = previewMode === 'loading' || !state;

  const command = useCallback(
    async (type: string, extra: Record<string, unknown> = {}): Promise<boolean> => {
      if (!state || busy) return false;
      if (previewMode === 'offline' || previewMode === 'reconnecting') {
        setError('현재 연결 끊김 미리보기 상태입니다. 상단 바에서 [정상 연결]로 전환하거나 네트워크를 확인하세요.');
        return false;
      }
      setBusy(true);
      setError('');
      try {
        const r = await fetch('/api/pos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type,
            version: state.version,
            requestId: makeRequestId(),
            ...extra,
          }),
        });
        const data = await r.json();
        if (!r.ok) {
          throw new Error(data.error || '요청을 처리하지 못했습니다.');
        }
        setState(old=>data.version>=old.version?data:old);
        setRawConnected(true);
        setRawReconnecting(false);
        hadDisconnectRef.current = false;
        setLastSyncedAt(new Date());
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : '매장 서버 연결을 확인하세요.');
        await refresh(true);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [state, busy, previewMode, refresh]
  );

  return {
    state,
    connected,
    reconnecting,
    isLoading,
    lastSyncedAt,
    busy,
    error,
    setError,
    clearError: () => setError(''),
    previewMode,
    setPreviewMode,
    nowMs,
    refresh: () => refresh(true),
    command,
  };
}
