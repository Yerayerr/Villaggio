type P = { size?: number };
const s = (size = 18) => ({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const });

export const IconGrid = ({ size }: P) => (<svg {...s(size)}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>);
export const IconStore = ({ size }: P) => (<svg {...s(size)}><path d="M3 9l1.5-5h15L21 9" /><path d="M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0V9z" /><path d="M5 13v8h14v-8" /></svg>);
export const IconCalendar = ({ size }: P) => (<svg {...s(size)}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 11h18" /></svg>);
export const IconChart = ({ size }: P) => (<svg {...s(size)}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>);
export const IconCheck = ({ size }: P) => (<svg {...s(size)}><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>);
export const IconDb = ({ size }: P) => (<svg {...s(size)}><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5" /><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></svg>);
export const IconHelp = ({ size }: P) => (<svg {...s(size)}><circle cx="12" cy="12" r="9" /><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01" /></svg>);
export const IconArrow = ({ size }: P) => (<svg {...s(size)}><path d="M7 17L17 7M8 7h9v9" /></svg>);
export const IconSearch = ({ size }: P) => (<svg {...s(size)}><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>);
export const IconBell = ({ size }: P) => (<svg {...s(size)}><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" /></svg>);
export const IconMail = ({ size }: P) => (<svg {...s(size)}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></svg>);
export const IconTrendUp = ({ size }: P) => (<svg {...s(size)}><path d="M3 17l6-6 4 4 8-8" /><path d="M14 7h7v7" /></svg>);
export const IconTrendDown = ({ size }: P) => (<svg {...s(size)}><path d="M3 7l6 6 4-4 8 8" /><path d="M14 17h7v-7" /></svg>);
export const IconLogo = ({ size = 34 }: P) => (
  <svg width={size} height={size} viewBox="0 0 40 40" fill="none">
    <circle cx="20" cy="20" r="18" stroke="#1f6b45" strokeWidth="3" />
    <path d="M12 15l8 13 8-13" stroke="#1f6b45" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
export const IconTag = ({ size }: P) => (<svg {...s(size)}><path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" /><circle cx="7.5" cy="7.5" r="1.5" /></svg>);
export const IconUpload = ({ size }: P) => (<svg {...s(size)}><path d="M12 16V4M6 10l6-6 6 6M4 20h16" /></svg>);
export const IconDiff = ({ size }: P) => (<svg {...s(size)}><path d="M7 4v10M3 9h8M13 19h8M17 3l-4 4 4 4M7 21l4-4-4-4" /></svg>);
export const IconTrophy = ({ size }: P) => (<svg {...s(size)}><path d="M8 4h8v5a4 4 0 0 1-8 0V4z" /><path d="M16 5h3a2 2 0 0 1-2 4h-1M8 5H5a2 2 0 0 0 2 4h1M12 13v4M8 21h8M9 17h6" /></svg>);
export const IconScale = ({ size }: P) => (<svg {...s(size)}><path d="M12 3v18M7 21h10M4 7h16" /><path d="M4 7l-2.5 6a2.5 2.5 0 0 0 5 0L4 7zM20 7l-2.5 6a2.5 2.5 0 0 0 5 0L20 7z" /></svg>);
