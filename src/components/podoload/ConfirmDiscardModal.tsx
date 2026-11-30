import React, { useEffect } from 'react';
import { AlertTriangle, X, RotateCcw, Home } from 'lucide-react';

interface ConfirmDiscardModalProps {
  isOpen: boolean;
  title?: string;
  message?: string;
  detailText?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDiscardModal: React.FC<ConfirmDiscardModalProps> = ({
  isOpen,
  title = 'Confirm Cancel & Discard?',
  message = 'Do you want to confirm this cancel? All entered values and unsaved changes will be cleared and you will return to the Home page.',
  detailText,
  confirmLabel = 'Yes, Clear & Go Home',
  cancelLabel = 'Keep Editing',
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="podoload-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-discard-title"
      onClick={onCancel}
      style={{ zIndex: 12000 }}
    >
      <div
        className="podoload-modal-box"
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: '440px',
          width: '92%',
          borderRadius: '12px',
          overflow: 'hidden',
          boxShadow: '0 20px 45px rgba(15, 23, 42, 0.25)',
        }}
      >
        <div
          className="podoload-modal-header"
          style={{
            backgroundColor: '#fef2f2',
            borderBottom: '1px solid #fecaca',
            padding: '0.85rem 1.1rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                backgroundColor: '#fee2e2',
                color: '#dc2626',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <AlertTriangle className="w-4 h-4" />
            </div>
            <h3
              id="confirm-discard-title"
              style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: '#991b1b' }}
            >
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close confirmation dialog"
            style={{
              background: 'none',
              border: 'none',
              color: '#64748b',
              cursor: 'pointer',
              padding: '4px',
              borderRadius: '6px',
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="podoload-modal-body" style={{ padding: '1.1rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          <p style={{ margin: 0, fontSize: '0.82rem', color: '#334155', lineHeight: 1.5 }}>
            {message}
          </p>

          {detailText && (
            <div
              style={{
                backgroundColor: '#fffbeb',
                border: '1px solid #fde68a',
                color: '#92400e',
                borderRadius: '6px',
                padding: '0.5rem 0.7rem',
                fontSize: '0.74rem',
                fontWeight: 600,
              }}
            >
              {detailText}
            </div>
          )}
        </div>

        <div
          className="podoload-modal-footer"
          style={{
            padding: '0.8rem 1.1rem',
            backgroundColor: '#f8fafc',
            borderTop: '1px solid #e2e8f0',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '0.6rem',
          }}
        >
          <button
            type="button"
            className="podoload-btn-secondary"
            onClick={onCancel}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.78rem' }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{cancelLabel}</span>
          </button>

          <button
            type="button"
            onClick={onConfirm}
            style={{
              backgroundColor: '#dc2626',
              color: '#ffffff',
              border: 'none',
              borderRadius: '6px',
              padding: '0.45rem 0.9rem',
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
            }}
          >
            <Home className="w-3.5 h-3.5" />
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
