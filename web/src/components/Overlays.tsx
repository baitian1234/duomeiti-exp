import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { QRCodeSVG } from "qrcode.react";
import { Copy, X } from "@phosphor-icons/react";
import type { HealthInfo } from "../types";

export interface ToastMessage {
  id: number;
  text: string;
  tone?: "default" | "error";
}

export function TaskProgressPill({
  label,
  onClick,
}: {
  label: string | null;
  onClick?: () => void;
}) {
  return (
    <AnimatePresence>
      {label && (
        <motion.button
          type="button"
          className="task-progress"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          onClick={onClick}
        >
          <span className="task-spinner" aria-hidden="true" />
          <span>{label}</span>
        </motion.button>
      )}
    </AnimatePresence>
  );
}

export function NoticeToast({ toast }: { toast: ToastMessage | null }) {
  return (
    <AnimatePresence>
      {toast && (
        <motion.div
          key={toast.id}
          role="status"
          aria-live="polite"
          className={`notice-toast${toast.tone === "error" ? " error" : ""}`}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
        >
          {toast.text}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function DetailSheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="scrim"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.aside
            className="sheet"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ x: 40, opacity: 0.7 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 40, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
          >
            <div className="sheet-head">
              <h2>{title}</h2>
              <button type="button" className="icon-btn" aria-label="关闭" onClick={onClose}>
                <X size={16} />
              </button>
            </div>
            <div className="sheet-body">{children}</div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  danger = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="scrim center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onCancel();
          }}
        >
          <motion.div
            className={`modal-dialog${danger ? " danger" : ""}`}
            role="alertdialog"
            aria-modal="true"
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.32, 0.72, 0, 1] }}
          >
            <h2>{title}</h2>
            <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>{message}</p>
            <div className="modal-actions">
              <button type="button" className="btn" onClick={onCancel}>
                取消
              </button>
              <button
                type="button"
                className={`btn ${danger ? "danger-solid" : "primary"}`}
                onClick={onConfirm}
              >
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function LanQrSheet({
  open,
  health,
  onClose,
  onCopy,
}: {
  open: boolean;
  health: HealthInfo | null;
  onClose: () => void;
  onCopy: (text: string) => void;
}) {
  const uploadUrl = health?.upload_urls?.[0] || `${window.location.origin}/upload`;
  const mainUrl = health?.lan_urls?.[0] || health?.local_url || window.location.origin;

  return (
    <DetailSheet open={open} title="局域网连接" onClose={onClose}>
      <div className="qr-card">
        <div className="qr-frame">
          <QRCodeSVG value={uploadUrl} size={184} level="M" />
        </div>
        <span className="chip accent">手机扫码传片</span>
        <div className="mono" style={{ fontSize: "0.86rem", wordBreak: "break-all" }}>
          {uploadUrl}
        </div>
        <button type="button" className="btn primary" onClick={() => onCopy(uploadUrl)}>
          <Copy size={15} />
          复制上传地址
        </button>
      </div>

      <div className="speech-box">
        <div className="speech-box-head">
          <span>局域网主页</span>
          <button type="button" className="btn" style={{ minHeight: 28 }} onClick={() => onCopy(mainUrl)}>
            复制
          </button>
        </div>
        <div className="mono" style={{ fontSize: "0.86rem", wordBreak: "break-all" }}>
          {mainUrl}
        </div>
      </div>

      {health && health.lan_urls.length > 1 && (
        <div className="speech-box">
          <div className="speech-box-head">
            <span>其他网卡地址</span>
          </div>
          <div style={{ display: "grid", gap: 6 }}>
            {health.lan_urls.slice(1).map((url) => (
              <div
                key={url}
                style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}
              >
                <span className="mono" style={{ fontSize: "0.82rem" }}>
                  {url}
                </span>
                <button type="button" className="btn" style={{ minHeight: 28 }} onClick={() => onCopy(`${url}/upload`)}>
                  复制
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </DetailSheet>
  );
}
