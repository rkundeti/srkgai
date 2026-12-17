/** Built-in cartoon avatar used until the user uploads their own picture. */
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#c7d7f5"/><stop offset="1" stop-color="#8fa9db"/>
    </linearGradient>
    <radialGradient id="skin" cx="0.45" cy="0.4" r="0.7">
      <stop offset="0" stop-color="#f6d2b4"/><stop offset="1" stop-color="#dba684"/>
    </radialGradient>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <path d="M150 512 C160 430 210 410 256 410 C302 410 352 430 362 512Z" fill="#3c5a8a"/>
  <rect x="226" y="380" width="60" height="50" fill="#d69d79"/>
  <ellipse cx="256" cy="262" rx="138" ry="168" fill="url(#skin)"/>
  <ellipse cx="118" cy="270" rx="18" ry="30" fill="#dba684"/>
  <ellipse cx="394" cy="270" rx="18" ry="30" fill="#dba684"/>
  <path d="M112 240 C100 120 180 72 260 74 C350 76 420 130 400 240 C380 170 330 150 256 150 C190 150 135 170 112 240Z" fill="#3b2a20"/>
  <ellipse cx="200" cy="250" rx="22" ry="14" fill="#fff"/>
  <ellipse cx="312" cy="250" rx="22" ry="14" fill="#fff"/>
  <circle cx="202" cy="251" r="9" fill="#3b2a20"/>
  <circle cx="314" cy="251" r="9" fill="#3b2a20"/>
  <path d="M174 222 Q200 208 226 220" stroke="#3b2a20" stroke-width="6" fill="none" stroke-linecap="round"/>
  <path d="M286 220 Q312 208 338 222" stroke="#3b2a20" stroke-width="6" fill="none" stroke-linecap="round"/>
  <path d="M256 262 L244 318 Q256 326 268 318" stroke="#c28a68" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M216 356 Q236 344 256 350 Q276 344 296 356 Q276 360 256 358 Q236 360 216 356Z" fill="#b5555a"/>
  <path d="M216 356 Q256 384 296 356 Q276 362 256 362 Q236 362 216 356Z" fill="#c4686c"/>
</svg>`;

export const DEFAULT_AVATAR_URL = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);

/** Mouth position for the default avatar, as fractions of the image size. */
export const DEFAULT_MOUTH = { x: 256 / 512, y: 357 / 512, width: 84 / 512 };
