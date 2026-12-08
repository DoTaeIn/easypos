'use client';

import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  lightDismiss?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'sheet';
  hideHeader?: boolean;
  children: React.ReactNode;
}

export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  lightDismiss = true,
  size = 'md',
  hideHeader = false,
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onCloseRef.current();
    };

    dialog.addEventListener('close', handleClose);

    // Fallback for browsers without native <dialog closedby> support (e.g. Safari)
    let handleBackdropClick: ((event: MouseEvent) => void) | null = null;
    if (
      lightDismiss &&
      typeof HTMLDialogElement !== 'undefined' &&
      !('closedBy' in HTMLDialogElement.prototype)
    ) {
      handleBackdropClick = (event: MouseEvent) => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        const isDialogContent =
          rect.top <= event.clientY &&
          event.clientY <= rect.top + rect.height &&
          rect.left <= event.clientX &&
          event.clientX <= rect.left + rect.width;
        if (isDialogContent) return;
        dialog.close();
      };
      dialog.addEventListener('click', handleBackdropClick);
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      if (handleBackdropClick) {
        dialog.removeEventListener('click', handleBackdropClick);
      }
    };
  }, [lightDismiss]);

  const closedByValue = lightDismiss ? 'any' : 'closerequest';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className={`ep-dialog ep-dialog-${size}`}
      {...({ closedby: closedByValue } as Record<string, string>)}
    >
      <div className="ep-dialog-surface">
        {hideHeader ? (
          <h2 id={titleId} className="sr-only">
            {title}
          </h2>
        ) : (
          <header className="ep-dialog-header">
            <div>
              <h2 id={titleId} className="ep-dialog-title">
                {title}
              </h2>
              {subtitle && <p className="ep-dialog-subtitle">{subtitle}</p>}
            </div>
            <button
              type="button"
              className="ep-icon-btn"
              onClick={() => dialogRef.current?.close()}
              aria-label="닫기"
            >
              <X size={20} />
            </button>
          </header>
        )}
        <div className="ep-dialog-body">{children}</div>
      </div>
    </dialog>
  );
}
