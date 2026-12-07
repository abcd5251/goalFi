/**
 * The custom Fire glyph the design system reserves for Feed (Figma 2221:5153).
 *
 * Match cards keep the 🔥 emoji — per the icon spec (node 2200:5087) the custom
 * outline is only for the Feed nav item and the Feed section header, and the
 * emoji is only for the HOT badge on Trade/Match list cards. Phosphor's FireIcon
 * was standing in for both and matched neither.
 *
 * Path data is the exported asset verbatim (`src/assets/nav/fire.svg`); the only
 * change is `currentColor` in place of the baked `#9FBAD4`, so the nav can tint
 * the same vector green when Feed is the active tab.
 */
export const FireIcon = ({ className }: { className?: string }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M30.6035 7.9043C30.7402 8.02173 30.8764 8.14165 31.0117 8.26562C33.5544 10.5962 35.2268 13.3738 35.9697 16.6748L36.1055 17.3428C36.468 19.315 36.3659 21.2949 35.9092 23.3418V23.3428C35.6343 24.5777 35.2231 26.3139 35.5918 28.1494V28.1504C36.218 31.2621 39.2325 33.6773 42.3984 33.6025C44.9033 33.5435 47.1889 32.1441 48.3525 30.0176C49.1394 31.6115 49.7108 33.3186 50.0957 35.1289C51.1557 40.1182 50.5943 44.7659 48.0146 49.0723C45.0558 54.0094 40.8196 57.0326 35.1768 58.0371C25.8691 59.6952 16.4951 53.3884 14.5254 44.0742C13.2629 38.1061 14.4277 32.6358 17.9492 27.7148L18.2979 27.2402C20.0431 24.92 22.04 22.8499 24.1191 20.5117C25.6614 18.7775 27.3753 16.8581 28.6553 14.5518L28.9053 14.085C29.9277 12.1083 30.4961 10.0424 30.6035 7.9043Z"
      stroke="currentColor"
      strokeWidth="4.0634"
    />
    <path
      d="M30.8697 52.078C28.2998 51.6391 25.926 50.4232 24.068 48.5942C22.2101 46.7653 20.9571 44.4109 20.4777 41.8482C20.4613 41.7509 20.4524 41.6525 20.451 41.5538C20.4476 41.1094 20.6113 40.6799 20.9097 40.3505C21.2081 40.0211 21.6194 39.8159 22.0621 39.7756C22.5047 39.7353 22.9463 39.8628 23.2993 40.1328C23.6524 40.4028 23.891 40.7957 23.968 41.2334C24.6151 44.8984 27.7539 47.9876 31.4354 48.5806C31.8995 48.6556 32.3148 48.9119 32.5899 49.2931C32.865 49.6743 32.9774 50.1492 32.9024 50.6133C32.8274 51.0774 32.5711 51.4926 32.1899 51.7678C31.8087 52.0429 31.3338 52.1531 30.8697 52.078Z"
      fill="currentColor"
    />
  </svg>
);

export default FireIcon;
