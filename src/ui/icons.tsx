const paths = {
  play: <path d="M5 3.5v9l7.5-4.5z" fill="currentColor" stroke="none" />,
  pause: <path d="M5 3.5v9M11 3.5v9" strokeWidth="2.2" />,
  restart: <path d="M3.5 3.5v9M12.5 3.8v8.4L6 8z" />,
  loop: <path d="M3 7.5V7a2.5 2.5 0 0 1 2.5-2.5h7M10.5 2.5l2 2-2 2M13 8.5V9a2.5 2.5 0 0 1-2.5 2.5h-7M5.5 13.5l-2-2 2-2" />,
  lock: <><rect x="3.5" y="7" width="9" height="6" rx="1.2" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></>,
  unlock: <><rect x="3.5" y="7" width="9" height="6" rx="1.2" /><path d="M5.5 7V4.8A2.5 2.5 0 0 1 10.3 4" /></>,
  undo: <path d="M5.5 3 3 5.5 5.5 8M3.2 5.5H9a3.5 3.5 0 0 1 0 7H6" />,
  redo: <path d="M10.5 3 13 5.5 10.5 8M12.8 5.5H7a3.5 3.5 0 0 0 0 7h3" />,
  full: <path d="M3 6V3h3M10 3h3v3M13 10v3h-3M6 13H3v-3" />,
  down: <path d="m4.5 6.5 3.5 3.5 3.5-3.5" />,
  dots: <path d="M3.5 8h.01M8 8h.01M12.5 8h.01" strokeWidth="2.2" />,
  close: <path d="m4 4 8 8M12 4l-8 8" />,
  grid: <path d="M3 3h4v4H3zM9 3h4v4H9zM3 9h4v4H3zM9 9h4v4H9z" />,
  camera: <><path d="M2.5 5.5h2.3l1-1.8h4.4l1 1.8h2.3v7h-11z" /><circle cx="8" cy="8.8" r="2" /></>,
  plus: <path d="M8 3.5v9M3.5 8h9" />,
  library: <path d="M2.5 3h11v10h-11zM6 3v10" />,
  sliders: <path d="M2.5 5h5M11 5h2.5M2.5 11H5M8.5 11h5M9.2 3.3v3.4M6.7 9.3v3.4" />,
};
export type IconName = keyof typeof paths;
export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
  );
}
