import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function AdminStrokeIcon({ children, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      width={20}
      height={20}
      {...props}
    >
      {children}
    </svg>
  );
}

export function LayoutGridIcon(props: IconProps) {
  return (
    <AdminStrokeIcon {...props}>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
    </AdminStrokeIcon>
  );
}

export function SparklesIcon(props: IconProps) {
  return (
    <AdminStrokeIcon {...props}>
      <path d="m12 3 1.9 4.8L19 9.7l-5.1 1.9L12 16.5l-1.9-4.9L5 9.7l5.1-1.9L12 3Z" />
      <path d="M18.5 16v4M16.5 18h4M5.5 16v3M4 17.5h3" />
    </AdminStrokeIcon>
  );
}

export function MegaphoneIcon(props: IconProps) {
  return (
    <AdminStrokeIcon {...props}>
      <path d="M3 11v2a1 1 0 0 0 1 1h2.5l5 3.5V6.5l-5 3.5H4a1 1 0 0 0-1 1Z" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" />
    </AdminStrokeIcon>
  );
}

export function ShieldIcon(props: IconProps) {
  return (
    <AdminStrokeIcon {...props}>
      <path d="M12 3 4.5 6.2v5.3c0 4.6 3.2 8.7 7.5 9.8 4.3-1.1 7.5-5.2 7.5-9.8V6.2L12 3Z" />
      <path d="m9.2 12.2 1.9 1.9 3.8-4" />
    </AdminStrokeIcon>
  );
}

export function UsersDirectoryIcon(props: IconProps) {
  return (
    <AdminStrokeIcon {...props}>
      <circle cx="9.5" cy="8" r="3.2" />
      <path d="M3.5 19.5a6 6 0 0 1 12 0" />
      <circle cx="17" cy="9.5" r="2.3" />
      <path d="M16.5 14.5a4.5 4.5 0 0 1 4 4.5" />
    </AdminStrokeIcon>
  );
}

export function SupportChatIcon(props: IconProps) {
  return (
    <AdminStrokeIcon {...props}>
      <path d="M4.5 5.5h15a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17H4.5A1.5 1.5 0 0 1 3 15.5V7a1.5 1.5 0 0 1 1.5-1.5Z" />
      <path d="M8 10.5h8M8 13.5h5" />
    </AdminStrokeIcon>
  );
}

export function BanShieldIcon(props: IconProps) {
  return (
    <AdminStrokeIcon {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M6.2 6.2 17.8 17.8" />
    </AdminStrokeIcon>
  );
}

export function RefreshIcon(props: IconProps) {
  return (
    <AdminStrokeIcon {...props}>
      <path d="M20 11a8 8 0 0 0-14.6-4.5L3.5 9" />
      <path d="M3.5 4.5V9H8" />
      <path d="M4 13a8 8 0 0 0 14.6 4.5l1.9-2.5" />
      <path d="M20.5 19.5V15H16" />
    </AdminStrokeIcon>
  );
}

export function KeyLockIcon(props: IconProps) {
  return (
    <AdminStrokeIcon {...props}>
      <circle cx="7.5" cy="14.5" r="3.5" />
      <path d="M10.5 12 19 3.5M16 6.5l2.5 2.5M13.5 9l2 2" />
    </AdminStrokeIcon>
  );
}

export function LockIcon(props: IconProps) {
  return (
    <AdminStrokeIcon {...props}>
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
    </AdminStrokeIcon>
  );
}

export function ExternalLinkIcon(props: IconProps) {
  return (
    <AdminStrokeIcon {...props}>
      <path d="M14 4.5h5.5V10M19.5 4.5 11 13" />
      <path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" />
    </AdminStrokeIcon>
  );
}
