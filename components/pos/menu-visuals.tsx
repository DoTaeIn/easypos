'use client';

import React from 'react';
import { Menu } from '@/app/lib/pos';

export interface DishOptionGroup {
  id: string;
  label: string;
  required?: boolean;
  choices: { id: string; label: string; badge?: string }[];
}

export interface DishMeta {
  description: string;
  popular?: boolean;
  spicyLevel?: 0 | 1 | 2;
  allergens: string[];
  prepMinutes: number;
  optionGroups: DishOptionGroup[];
  palette: {
    bg: string;
    bowl: string;
    broth: string;
    garnish: string;
    accent: string;
  };
  kind: 'stew' | 'stirfry' | 'roll' | 'rice' | 'drink' | 'plate';
}

const DEFAULT_SPICE_GROUP: DishOptionGroup = {
  id: 'spice',
  label: '맵기 선택',
  required: true,
  choices: [
    { id: '기본맛', label: '기본맛 (추천)' },
    { id: '덜 맵게', label: '덜 맵게' },
    { id: '매콤하게', label: '칼칼·매콤하게' },
  ],
};

const STEW_TOPPING_GROUP: DishOptionGroup = {
  id: 'extra',
  label: '기본 구성 선택',
  choices: [
    { id: '기본 구성', label: '기본 구성' },
    { id: '두부 넉넉히', label: '두부 넉넉히 요청' },
    { id: '대파·청양 추가', label: '대파·청양고추 추가' },
  ],
};

export function getDishMeta(item: Menu): DishMeta {
  const name = item.name.trim();

  if (name.includes('김치찌개')) {
    return {
      description: '잘 익은 숙성 김치와 두툼한 국내산 돼지고기를 푹 끓여낸 진한 뚝배기 찌개',
      popular: true,
      spicyLevel: 2,
      allergens: ['돼지고기', '대두', '새우(젓갈)'],
      prepMinutes: 8,
      optionGroups: [DEFAULT_SPICE_GROUP, STEW_TOPPING_GROUP],
      palette: {
        bg: '#FDF3EE',
        bowl: '#2C2A29',
        broth: '#D94E28',
        garnish: '#3E8E5A',
        accent: '#F6C97A',
      },
      kind: 'stew',
    };
  }

  if (name.includes('된장찌개')) {
    return {
      description: '구수한 재래식 집된장에 애호박·두부·표고버섯을 아낌없이 넣은 건강한 한 끼',
      popular: false,
      spicyLevel: 1,
      allergens: ['대두', '멸치육수'],
      prepMinutes: 7,
      optionGroups: [
        {
          id: 'spice',
          label: '청양고추 선택',
          required: true,
          choices: [
            { id: '기본(약간 칼칼)', label: '기본 (약간 칼칼)' },
            { id: '고추 빼고 순하게', label: '청양고추 빼기 (아이 추천)' },
            { id: '더 칼칼하게', label: '청양고추 넉넉히' },
          ],
        },
      ],
      palette: {
        bg: '#FAF5EB',
        bowl: '#342E2A',
        broth: '#B97A36',
        garnish: '#4E9458',
        accent: '#F4E5C2',
      },
      kind: 'stew',
    };
  }

  if (name.includes('제육')) {
    return {
      description: '직화 불향을 입힌 매콤달콤 특제 양념 앞다리살 제육볶음과 아삭한 채소',
      popular: true,
      spicyLevel: 2,
      allergens: ['돼지고기', '대두', '밀', '참깨'],
      prepMinutes: 10,
      optionGroups: [
        DEFAULT_SPICE_GROUP,
        {
          id: 'style',
          label: '조리 스타일',
          choices: [
            { id: '기본 직화', label: '기본 직화 볶음' },
            { id: '국물 자작하게', label: '양념 자작하게' },
          ],
        },
      ],
      palette: {
        bg: '#FDF1EC',
        bowl: '#EDEAE4',
        broth: '#C84327',
        garnish: '#4B8F56',
        accent: '#F7DFB9',
      },
      kind: 'stirfry',
    };
  }

  if (name.includes('계란말이')) {
    return {
      description: '신선한 유정란 5알로 주문 즉시 도톰하고 폭신하게 말아내는 수제 계란말이',
      popular: true,
      spicyLevel: 0,
      allergens: ['달걀', '우유'],
      prepMinutes: 6,
      optionGroups: [
        {
          id: 'sauce',
          label: '소스 제공',
          choices: [
            { id: '케첩 함께', label: '케첩 별도 제공' },
            { id: '소스 없이', label: '소스 제외' },
          ],
        },
      ],
      palette: {
        bg: '#FEF9EC',
        bowl: '#F3EFE8',
        broth: '#F4BE37',
        garnish: '#5BA366',
        accent: '#E0573B',
      },
      kind: 'roll',
    };
  }

  if (name.includes('공깃밥') || name.includes('밥')) {
    return {
      description: '매일 아침 갓 도정한 국내산 햅쌀로 윤기 있게 지어낸 따뜻한 공깃밥',
      spicyLevel: 0,
      allergens: ['해당 없음'],
      prepMinutes: 1,
      optionGroups: [],
      palette: {
        bg: '#F6F5F1',
        bowl: '#435B4E',
        broth: '#FFFFFF',
        garnish: '#2D2A26',
        accent: '#D8D3C8',
      },
      kind: 'rice',
    };
  }

  if (item.category.includes('음료') || name.includes('콜라') || name.includes('사이다')) {
    return {
      description: '얼음컵과 함께 시원하게 제공되는 탄산 음료 (355ml 캔)',
      spicyLevel: 0,
      allergens: ['해당 없음'],
      prepMinutes: 1,
      optionGroups: [
        {
          id: 'ice',
          label: '얼음컵 선택',
          choices: [
            { id: '얼음컵 함께', label: '얼음컵 함께 제공' },
            { id: '캔만 제공', label: '얼음컵 없이 캔만' },
          ],
        },
      ],
      palette: {
        bg: '#F1F5F8',
        bowl: '#24292E',
        broth: '#A62B2B',
        garnish: '#FFFFFF',
        accent: '#DCE6EE',
      },
      kind: 'drink',
    };
  }

  // Fallback for newly registered custom menu items
  const isSide = item.category.includes('곁들임') || item.category.includes('사이드');
  return {
    description: `${item.category} 카테고리 정성 가득한 매장 시그니처 메뉴입니다.`,
    spicyLevel: 0,
    allergens: ['매장 문의'],
    prepMinutes: isSide ? 5 : 9,
    optionGroups: isSide
      ? []
      : [
          {
            id: 'request',
            label: '기본 조리 요청',
            choices: [
              { id: '기본 조리', label: '기본 레시피' },
              { id: '간 삼삼하게', label: '간 삼삼하게' },
            ],
          },
        ],
    palette: {
      bg: isSide ? '#F5F7F2' : '#F8F4EE',
      bowl: '#344E41',
      broth: '#D48C46',
      garnish: '#588157',
      accent: '#FAEDCD',
    },
    kind: 'plate',
  };
}

export function DishArtwork({
  item,
  compact = false,
}: {
  item: Menu;
  compact?: boolean;
}) {
  const meta = getDishMeta(item);
  const { palette, kind } = meta;
  if (item.photo) return (
    <div className={`ep-dish-art has-photo ${compact ? 'ep-dish-art-compact' : ''} ${item.soldOut ? 'is-soldout' : ''}`}>
      {/* Stored photos are bounded local data URLs, already normalized by the server. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={item.photo} alt={item.name} loading="lazy" decoding="async" />
    </div>
  );

  return (
    <div
      className={`ep-dish-art ${compact ? 'ep-dish-art-compact' : ''} ${
        item.soldOut ? 'is-soldout' : ''
      }`}
      style={{ background: palette.bg }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 160 120" className="ep-dish-svg">
        <defs>
          <radialGradient id={`glow-${item.id}`} cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.85" />
            <stop offset="100%" stopColor={palette.bg} stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="160" height="120" fill={`url(#glow-${item.id})`} />

        {kind === 'stew' && (
          <g>
            <ellipse cx="80" cy="72" rx="48" ry="32" fill="#000" opacity="0.08" />
            <ellipse cx="80" cy="64" rx="48" ry="33" fill={palette.bowl} />
            <ellipse cx="80" cy="62" rx="40" ry="26" fill={palette.broth} />
            <rect x="60" y="50" width="16" height="13" rx="3" fill={palette.accent} transform="rotate(-10 68 56)" />
            <rect x="82" y="54" width="16" height="13" rx="3" fill={palette.accent} transform="rotate(12 90 60)" />
            <circle cx="74" cy="69" r="5.5" fill={palette.garnish} />
            <circle cx="85" cy="49" r="4.5" fill={palette.garnish} />
            <path d="M66 30 Q63 22 68 16" stroke="#B8ADA3" strokeWidth="2.2" strokeLinecap="round" fill="none" opacity="0.6" />
            <path d="M82 27 Q79 19 84 13" stroke="#B8ADA3" strokeWidth="2.2" strokeLinecap="round" fill="none" opacity="0.6" />
            <path d="M97 31 Q94 23 99 17" stroke="#B8ADA3" strokeWidth="2.2" strokeLinecap="round" fill="none" opacity="0.6" />
          </g>
        )}

        {kind === 'stirfry' && (
          <g>
            <ellipse cx="80" cy="68" rx="52" ry="34" fill="#000" opacity="0.07" />
            <ellipse cx="80" cy="62" rx="50" ry="33" fill="#FFFFFF" stroke="#E4DFD7" strokeWidth="2" />
            <ellipse cx="80" cy="62" rx="37" ry="23" fill={palette.broth} />
            <circle cx="67" cy="57" r="9" fill="#B6361D" />
            <circle cx="88" cy="58" r="10" fill="#D85233" />
            <circle cx="77" cy="68" r="8.5" fill="#BE3D22" />
            <circle cx="76" cy="59" r="3.5" fill={palette.garnish} />
            <circle cx="92" cy="64" r="3" fill={palette.garnish} />
            <circle cx="70" cy="54" r="1.4" fill="#FFF7E6" />
            <circle cx="84" cy="53" r="1.4" fill="#FFF7E6" />
            <circle cx="82" cy="66" r="1.4" fill="#FFF7E6" />
          </g>
        )}

        {kind === 'roll' && (
          <g>
            <rect x="28" y="42" width="104" height="46" rx="18" fill="#FFFFFF" stroke="#E7E1D6" strokeWidth="2" />
            {[46, 68, 90, 112].map((x, idx) => (
              <g key={x} transform={`translate(${x}, ${63 + (idx % 2)})`}>
                <rect x="-12" y="-12" width="24" height="22" rx="7" fill={palette.broth} />
                <rect x="-7" y="-7" width="14" height="12" rx="4" fill="#FCE28B" />
                <circle cx="-2" cy="-1" r="1.8" fill={palette.garnish} />
                <circle cx="3" cy="2" r="1.6" fill={palette.accent} />
              </g>
            ))}
          </g>
        )}

        {kind === 'rice' && (
          <g>
            <ellipse cx="80" cy="82" rx="34" ry="11" fill="#000" opacity="0.08" />
            <path d="M46 58 Q80 30 114 58 Z" fill="#FFFFFF" stroke="#E6E2DA" strokeWidth="1.5" />
            <path d="M44 58 L116 58 Q110 86 80 86 Q50 86 44 58 Z" fill={palette.bowl} />
            <circle cx="76" cy="49" r="1.4" fill="#2F2F2F" />
            <circle cx="83" cy="47" r="1.4" fill="#2F2F2F" />
            <circle cx="80" cy="52" r="1.3" fill="#2F2F2F" />
          </g>
        )}

        {kind === 'drink' && (
          <g>
            <ellipse cx="80" cy="94" rx="26" ry="7" fill="#000" opacity="0.08" />
            <rect x="58" y="30" width="44" height="62" rx="9" fill={palette.broth} />
            <rect x="62" y="25" width="36" height="7" rx="3" fill="#CBD4DC" />
            <path d="M58 55 Q80 63 102 53" stroke="#FFFFFF" strokeWidth="3.5" fill="none" opacity="0.9" />
            <circle cx="72" cy="44" r="2" fill="#FFFFFF" opacity="0.45" />
            <circle cx="87" cy="72" r="2.5" fill="#FFFFFF" opacity="0.35" />
          </g>
        )}

        {kind === 'plate' && (
          <g>
            <circle cx="80" cy="60" r="38" fill="#FFFFFF" stroke="#E4DFD6" strokeWidth="2" />
            <circle cx="80" cy="60" r="26" fill={palette.accent} />
            <circle cx="74" cy="56" r="10" fill={palette.broth} />
            <circle cx="89" cy="64" r="8" fill={palette.garnish} />
          </g>
        )}
      </svg>
      {item.soldOut && <span className="ep-soldout-stamp">오늘 품절</span>}
    </div>
  );
}

export function buildNoteWithOptions(
  selectedOptions: Record<string, string>,
  customNote: string
): string {
  const optValues = Object.values(selectedOptions).filter(
    (v) => v && !v.startsWith('기본')
  );
  const parts = [...optValues];
  if (customNote.trim()) parts.push(customNote.trim());
  return parts.join(' · ').slice(0, 200);
}
