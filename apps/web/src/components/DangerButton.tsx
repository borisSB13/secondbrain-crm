"use client";
import { useTransition } from "react";

export default function DangerButton({ label, confirmText, action }: { label: string; confirmText: string; action: () => Promise<unknown> }) {
  const [pending, start] = useTransition();
  return <button type="button" className="btn-danger" disabled={pending} onClick={() => { if (confirm(confirmText)) start(() => { action(); }); }}>{label}</button>;
}
