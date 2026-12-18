import { CircleAlert, CircleCheck, Info, Loader2, TriangleAlert } from 'lucide-react';
import type { CSSProperties } from 'react';
import { Toaster } from 'sonner';

const toasterStyle = {
  '--normal-bg': '#FBFAF7',
  '--normal-border': '#DDD8CD',
  '--normal-text': '#1B2422',
  '--border-radius': '14px',
  '--width': '370px',
  fontFamily: "'Hanken Grotesk Variable', system-ui, sans-serif",
} as CSSProperties;

/** Sonner toaster themed with the Cleaning Plan palette. Toasts are floating panels, so they carry a soft shadow. */
export function AppToaster() {
  return (
    <Toaster
      position="bottom-right"
      theme="light"
      gap={10}
      offset={20}
      style={toasterStyle}
      icons={{
        success: <CircleCheck size={18} strokeWidth={2} className="text-done" aria-hidden="true" />,
        error: <CircleAlert size={18} strokeWidth={2} className="text-overdue" aria-hidden="true" />,
        info: <Info size={18} strokeWidth={2} className="text-accent" aria-hidden="true" />,
        warning: <TriangleAlert size={18} strokeWidth={2} className="text-due" aria-hidden="true" />,
        loading: <Loader2 size={18} strokeWidth={2} className="animate-spin text-accent" aria-hidden="true" />,
      }}
      toastOptions={{
        classNames: {
          toast: '!shadow-[0_12px_32px_-12px_rgba(27,36,34,0.32)]',
          title: '!text-[14px] !font-semibold !text-ink',
          description: '!text-[13px] !text-ink-muted',
        },
      }}
    />
  );
}
