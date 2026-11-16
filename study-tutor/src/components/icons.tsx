/** Small stroke icon set (no emoji dependency — renders everywhere). */

interface IconProps {
  className?: string;
}

function base(props: IconProps, children: React.ReactNode) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={props.className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function ChatIcon(props: IconProps) {
  return base(props, <path d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5c-1.5 0-2.9-.4-4.1-1.1L3 20l1.1-5.4A8.5 8.5 0 1 1 21 11.5z" />);
}

export function BookIcon(props: IconProps) {
  return base(props, <>
    <path d="M12 6c-2-1.5-4-2-8-2v14c4 0 6 .5 8 2 2-1.5 4-2 8-2V4c-4 0-6 .5-8 2z" />
    <path d="M12 6v14" />
  </>);
}

export function CalendarIcon(props: IconProps) {
  return base(props, <>
    <rect x="3" y="4" width="18" height="18" rx="2" />
    <path d="M16 2v4M8 2v4M3 10h18" />
  </>);
}

export function LayersIcon(props: IconProps) {
  return base(props, <>
    <path d="m12 2 9 5-9 5-9-5 9-5z" />
    <path d="m3 12 9 5 9-5" />
    <path d="m3 17 9 5 9-5" />
  </>);
}

export function ChartIcon(props: IconProps) {
  return base(props, <>
    <path d="M3 3v18h18" />
    <path d="M8 16v-5M13 16V8M18 16v-8" />
  </>);
}

export function MenuIcon(props: IconProps) {
  return base(props, <path d="M4 6h16M4 12h16M4 18h16" />);
}

export function XIcon(props: IconProps) {
  return base(props, <path d="M18 6 6 18M6 6l12 12" />);
}

export function GraduationCapIcon(props: IconProps) {
  return base(props, <>
    <path d="m2 9 10-5 10 5-10 5L2 9z" />
    <path d="M6 11.5V16c0 1.5 2.7 3 6 3s6-1.5 6-3v-4.5" />
    <path d="M22 9v5" />
  </>);
}

export function CheckIcon(props: IconProps) {
  return base(props, <path d="M20 6 9 17l-5-5" />);
}

export function ArrowRightIcon(props: IconProps) {
  return base(props, <path d="M5 12h14M13 6l6 6-6 6" />);
}

export function TargetIcon(props: IconProps) {
  return base(props, <>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="5" />
    <circle cx="12" cy="12" r="1" />
  </>);
}

export function PlusIcon(props: IconProps) {
  return base(props, <path d="M12 5v14M5 12h14" />);
}

export function BoltIcon(props: IconProps) {
  return base(props, <path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H13L13 2z" />);
}
