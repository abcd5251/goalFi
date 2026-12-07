import { useEffect } from "react";
import { useAppStore } from "@/store/useAppStore";
import { AuthButton, type AuthButtonProps } from "@coinbase/cdp-react/components/AuthButton";
import { SignInModal, SignInModalTrigger } from "@coinbase/cdp-react/components/SignInModal";
import {
  CaretRightIcon,
  CheckCircleIcon,
  WarningOctagonIcon,
  WarningIcon,
  InfoIcon,
  TrashIcon,
  ArrowCounterClockwiseIcon,
  UserCircleIcon,
} from "@phosphor-icons/react";

const ToastAuthPlaceholder: AuthButtonProps["placeholder"] = () => (
  <span className="shrink-0 font-oxanium font-normal text-[12px] leading-[18px] text-[#00E676]/60 underline underline-offset-2 decoration-[#00E676]/60">
    Sign In
  </span>
);

/**
 * The five standardised notification types (Figma 2193:2567).
 *
 * The old toasts were a gradient body behind a 1px border with an outer glow,
 * and 14px bold copy. Against the app's own dark gradients that read as low
 * contrast — the note the design opens with. Every type now shares one high
 * contrast shell: a 2px accent border over a 20%-accent fill, blurred, with
 * 12/16 semibold copy. Only the accent, glyph and trailing action differ.
 *
 * The `auth` variant keeps its own design (1437:2885); it is a distinct node,
 * not one of the five.
 */
const TOAST_TYPES = {
  info: {
    accent: "#00CFFF",
    fill: "rgba(0, 207, 255, 0.2)",
    icon: <InfoIcon size={24} weight="fill" className="shrink-0 text-[#00CFFF]" />,
  },
  confirm: {
    accent: "#00E676",
    fill: "rgba(0, 230, 118, 0.2)",
    icon: <CheckCircleIcon size={24} weight="fill" className="shrink-0 text-[#00E676]" />,
  },
  error: {
    accent: "#EA1955",
    fill: "rgba(234, 25, 85, 0.2)",
    icon: <WarningOctagonIcon size={24} weight="fill" className="shrink-0 text-[#EA1955]" />,
  },
  warning: {
    accent: "#FF9500",
    fill: "rgba(255, 149, 0, 0.2)",
    icon: <WarningIcon size={24} weight="fill" className="shrink-0 text-[#FF9500]" />,
  },
  "leg-removed": {
    accent: "#F1F9FF",
    fill: "rgba(241, 249, 255, 0.2)",
    icon: <TrashIcon size={24} weight="duotone" className="shrink-0 text-[#F1F9FF]" />,
  },
} as const;

/** 360px inside a 390px frame — 15px of gutter on each side. */
const ToastShell = ({
  accent,
  fill,
  children,
}: {
  accent: string;
  fill: string;
  children: React.ReactNode;
}) => (
  <div data-floating-toast className="fixed bottom-28 left-1/2 z-[100] w-[calc(100%-30px)] max-w-[360px] -translate-x-1/2">
    <div
      className="animate-fade-scale-in flex items-center gap-2 rounded-[10px] border-2 px-[10px] py-[14px] backdrop-blur-[10px]"
      style={{ background: fill, borderColor: accent }}
    >
      {children}
    </div>
  </div>
);

const FloatingToast = () => {
  const { toastMessage, setActiveTab, addToParlayCart, pauseToastDismiss, clearToast } = useAppStore();
  const sticky = toastMessage?.sticky ?? false;

  // A sticky toast (an info-button explanation) has no timer, so a tap anywhere outside it is
  // what closes it. Registered after the opening tap has already finished, so that tap can't
  // close the toast it just opened.
  useEffect(() => {
    if (!sticky) return;
    const onPointerDown = (event: PointerEvent) => {
      if ((event.target as Element | null)?.closest?.("[data-floating-toast]")) return;
      clearToast();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [sticky, toastMessage, clearToast]);

  if (!toastMessage) return null;

  const variant = toastMessage.variant ?? "info";

  // ── Figma-designed "auth" toast (node 1437:2885) — sign in without leaving the screen ──
  if (variant === "auth") {
    const toastSignInModal: AuthButtonProps["signInModal"] = (props) => (
      <SignInModal
        {...props}
        setIsOpen={(open) => {
          if (open) {
            pauseToastDismiss();
          } else {
            clearToast();
          }
          props.setIsOpen?.(open);
        }}
      >
        <SignInModalTrigger>
          <button
            type="button"
            className="shrink-0 font-oxanium font-normal text-[12px] leading-[18px] text-[#00E676] underline underline-offset-2 decoration-[#00E676]"
          >
            Sign In
          </button>
        </SignInModalTrigger>
      </SignInModal>
    );

    return (
      <div className="fixed bottom-28 left-1/2 z-[100] w-[92%] max-w-[420px] -translate-x-1/2">
        <div
          className="animate-fade-scale-in flex items-center justify-between gap-3 rounded-[10px] border-[0.5px] p-4"
          style={{
            background: "#0b151f",
            borderColor: "rgba(241, 249, 255, 0.07)",
          }}
        >
          <div className="flex items-center gap-[10px] min-w-0">
            <UserCircleIcon size={24} className="text-[#00E676] shrink-0" />
            <p className="font-oxanium font-semibold text-[14px] leading-[22px] text-[#F1F9FF] truncate">
              {toastMessage.message}
            </p>
          </div>
          <AuthButton
            className="shrink-0"
            closeOnSuccessDelay={0}
            onSignInSuccess={clearToast}
            placeholder={ToastAuthPlaceholder}
            signInModal={toastSignInModal}
            signOutButton={() => null}
          />
        </div>
      </div>
    );
  }

  const type = TOAST_TYPES[variant as keyof typeof TOAST_TYPES] ?? TOAST_TYPES.info;

  // ── Action: a completed change with an undo (Figma 2193:2612) ──
  if (variant === "leg-removed") {
    return (
      <ToastShell accent={type.accent} fill={type.fill}>
        {type.icon}
        <p className="min-w-0 flex-1 font-oxanium text-[12px] font-semibold leading-[16px] text-[#F1F9FF]">
          {toastMessage.message}
        </p>
        {toastMessage.restoreLeg && (
          <button
            onClick={() => {
              addToParlayCart(toastMessage.restoreLeg!);
              clearToast();
            }}
            className="flex shrink-0 items-center justify-center gap-1"
          >
            <ArrowCounterClockwiseIcon size={16} weight="bold" className="text-[#D4FF00]" />
            <span className="font-oxanium text-[12px] font-normal leading-[18px] text-[#D4FF00] underline decoration-solid underline-offset-2">
              Restore
            </span>
          </button>
        )}
      </ToastShell>
    );
  }

  return (
    <ToastShell accent={type.accent} fill={type.fill}>
      {type.icon}
      <p className="min-w-0 flex-1 font-oxanium text-[12px] font-semibold leading-[16px] text-[#F1F9FF]">
        {toastMessage.message}
      </p>
      {toastMessage.ctaLabel && (
        <button
          onClick={() => {
            if (typeof toastMessage.ctaTab === "number") setActiveTab(toastMessage.ctaTab);
            clearToast();
          }}
          className="flex shrink-0 items-center gap-[3px]"
        >
          <span className="font-oxanium text-[12px] font-normal leading-[18px] text-[#F1F9FF] underline decoration-solid underline-offset-2">
            {toastMessage.ctaLabel}
          </span>
          <CaretRightIcon size={13} weight="bold" className="text-[#F1F9FF]" />
        </button>
      )}
    </ToastShell>
  );
};

export default FloatingToast;
