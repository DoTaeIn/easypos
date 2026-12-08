'use client';

import { StaffRole } from '@/app/lib/staff-permissions';
import React, { useState } from 'react';
import Link from 'next/link';
import {
  ChefHat,
  LogOut,
  Eye,
  EyeOff,
  Monitor,
  Smartphone,
  Tablet,
  Wifi,
} from 'lucide-react';
import { PreviewNetworkMode } from './use-pos-client';

interface DevicePreviewBarProps {
  activeDevice: 'pos' | 'kitchen' | 'tablet' | 'qr';
  previewMode: PreviewNetworkMode;
  onPreviewModeChange: (mode: PreviewNetworkMode) => void;
  tableId?: number;
  role?:StaffRole;
}

export function DevicePreviewBar({
  activeDevice,
  previewMode,
  onPreviewModeChange,
  tableId = 1,
  role='owner',
}: DevicePreviewBarProps) {
  const [sessionError,setSessionError]=useState('');
  const [minimized, setMinimized] = useState(false);

  if (minimized) {
    return (
      <button
        type="button"
        className="ep-preview-fab"
        onClick={() => setMinimized(false)}
        title="단말 화면 전환 바 열기"
      >
        <Eye size={14} />
        <span>단말 전환</span>
      </button>
    );
  }

  return (
    <div className="ep-preview-bar" role="region" aria-label="단말 화면 미리보기 전환">
      <div className="ep-preview-links">
        {role==='owner'&&<Link href="/owner" className="ep-preview-pill">사장 관리</Link>}
        <span className="ep-preview-label">단말 화면</span>
        {role!=='kitchen'&&        <Link
          href="/"
          className={`ep-preview-pill ${activeDevice === 'pos' ? 'is-active' : ''}`}
        >
          <Monitor size={14} />
          <span>직원 POS</span>
        </Link>}
        {role!=='floor'&&        <Link
          href="/kitchen"
          className={`ep-preview-pill ${activeDevice === 'kitchen' ? 'is-active' : ''}`}
        >
          <ChefHat size={14} />
          <span>주방 보드</span>
        </Link>}
        {role!=='kitchen'&&        <Link
          href={`/preview/tablet?table=${tableId}`}
          className={`ep-preview-pill ${activeDevice === 'tablet' ? 'is-active' : ''}`}
        >
          <Tablet size={14} />
          <span>태블릿 미리보기</span>
        </Link>}
        {role!=='kitchen'&&        <Link
          href={`/preview/qr?table=${tableId}`}
          className={`ep-preview-pill ${activeDevice === 'qr' ? 'is-active' : ''}`}
        >
          <Smartphone size={14} />
          <span>모바일 미리보기</span>
        </Link>}
      </div>

      <div className="ep-preview-controls">
        <button className="ep-preview-hide" type="button" title="직원 로그아웃" aria-label="직원 로그아웃" onClick={async()=>{try{const r=await fetch('/api/staff/session',{method:'DELETE'});if(!r.ok)throw new Error();window.location.assign('/login');}catch{setSessionError('로그아웃하지 못했습니다. 연결을 확인하세요.');}}}><LogOut size={15}/></button>{sessionError&&<span role="alert">{sessionError}</span>}
        <label className="ep-preview-select-wrap">
          <Wifi size={13} />
          <span className="sr-only">연결 상태 시뮬레이션</span>
          <select
            aria-label="상태 미리보기 모드"
            value={previewMode}
            onChange={(e) => onPreviewModeChange(e.target.value as PreviewNetworkMode)}
            className="ep-preview-select"
          >
            <option value="live">상태 점검: 정상 연결</option>
            <option value="reconnecting">상태 점검: 재연결 중</option>
            <option value="offline">상태 점검: 연결 끊김</option>
            <option value="loading">상태 점검: 로딩 화면</option>
          </select>
        </label>
        <button
          type="button"
          className="ep-preview-hide"
          onClick={() => setMinimized(true)}
          aria-label="단말 전환 바 접기"
          title="전환 바 숨기기"
        >
          <EyeOff size={14} />
        </button>
      </div>
    </div>
  );
}
