'use client';
import type { ReactNode } from 'react';
import { Button } from './button';
import { Modal } from './modal';

/** Yes/no question before an action, e.g. a delete. */
interface ConfirmProps { open: boolean; onClose: () => void; onConfirm: () => void; title: string; message: ReactNode; confirmLabel?: string; danger?: boolean; loading?: boolean }
export const ConfirmDialog = ({ open, onClose, onConfirm, title, message, confirmLabel = 'Confirm', danger, loading }: ConfirmProps) => (
  <Modal open={open} onClose={onClose} title={title} size="sm" footer={<>
    <Button variant="outline" onClick={onClose}>Cancel</Button>
    <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>{confirmLabel}</Button>
  </>}>
    <div className="text-sm text-muted">{message}</div>
  </Modal>
);
