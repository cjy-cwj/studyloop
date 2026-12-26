// All artwork is original vector geometry. User text is added via text nodes.
export function lessonArt(type) {
  const common = `<defs>
  <pattern id="tiny-grid" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.25" fill="#2b5343" opacity=".21"/></pattern>
  <filter id="sl-shadow" x="-50%" y="-50%" width="210%" height="230%"><feDropShadow dx="0" dy="7" stdDeviation="5" flood-color="#1c392d" flood-opacity=".17"/></filter></defs>
  <circle cx="180" cy="164" r="139" fill="url(#tiny-grid)"/>
  <path d="M42 85h19M51.5 75v20M290 212h19m-9.5-10v20" stroke="#173d34" stroke-width="3" stroke-linecap="round" opacity=".8"/>
  <path d="m286 43 5 14 14 5-14 5-5 14-5-14-14-5 14-5z" fill="#f7bc53" stroke="#163f35" stroke-width="2.8" stroke-linejoin="round"/>
  <ellipse cx="176" cy="275" rx="111" ry="13" opacity=".09" fill="#0b332e"/>`;
  const art = {
    case: `<g stroke="#163d34" stroke-width="4" stroke-linejoin="round" filter="url(#sl-shadow)">
    <path d="M62 122V81q0-12 13-12h57l23 23h102q12 0 12 13v127H62Z" fill="#efad48" transform="rotate(-6 164 146)"/>
    <g transform="rotate(-13 141 141)"><rect x="88" y="52" width="106" height="146" rx="11" fill="#fffdf3"/>
    <path d="M105 147h68m-68 12h46" stroke="#b9c9bc" stroke-width="6" stroke-linecap="round"/>
    <text x="140" y="128" font-size="67" text-anchor="middle" font-weight="800" stroke="none" fill="#17483a" font-family="Georgia,serif">G</text></g>
    <g transform="rotate(12 218 136)"><rect x="168" y="62" width="106" height="146" rx="11" fill="#fffef9"/>
    <text x="222" y="130" font-size="71" text-anchor="middle" font-weight="800" stroke="none" fill="#d06136" font-family="Georgia,serif">g</text>
    <path d="M189 158h66m-66 12h46" stroke="#e7d0c1" stroke-width="6" stroke-linecap="round"/></g>
    <path d="M77 251 51 153q-4-14 11-14h82l22 21 105-7q13-1 10 13l-16 82q-2 11-16 11H90q-10 0-13-8Z" fill="#ffd36e"/>
    <path d="m66 153 69 1m-46 85h164" stroke="#fff1b1" stroke-width="5" stroke-linecap="round"/>
    <circle cx="249" cy="211" r="36" fill="#fff9e9"/><path d="M235 204h28m-28 14h28m6 14 24 25" stroke-width="7" stroke-linecap="round"/></g>`,
    time: `<g stroke="#273d35" stroke-width="4" filter="url(#sl-shadow)" stroke-linejoin="round">
    <g transform="rotate(-10 159 161)"><rect x="58" y="86" width="206" height="147" rx="15" fill="#fffdf6"/>
    <path d="m72 201 46-53 39 38 51-60 42 55v34H72Z" fill="#86c4a5"/><circle cx="129" cy="124" r="16" fill="#ffce72"/></g>
    <g transform="rotate(6 209 187)"><rect x="101" y="128" width="192" height="112" rx="20" fill="#265548"/>
    <rect x="111" y="137" width="172" height="92" rx="13" fill="#fdf6dd"/>
    <text x="196" y="198" font-family="Arial,sans-serif" font-size="49" font-weight="bold" text-anchor="middle" fill="#25443a" stroke="none">14:30</text>
    <circle cx="181" cy="159" r="2" fill="#de6d37" stroke="none"/></g>
    <path d="M131 261h119" stroke-width="9" stroke="#f6b13a" stroke-linecap="round"/></g>`,
    device: `<g stroke="#243e37" stroke-width="4" filter="url(#sl-shadow)" stroke-linecap="round" stroke-linejoin="round"><g transform="rotate(-7 162 164)">
    <rect x="72" y="61" width="208" height="149" rx="17" fill="#475c54"/><rect x="64" y="54" width="208" height="149" rx="17" fill="#faf6e9"/>
    <rect x="80" y="70" width="176" height="111" rx="8" fill="#23483e"/><path d="M150 203v18m38-18v18m-66 1h92" stroke-width="9"/>
    <text x="167" y="142" font-family="monospace" font-size="55" font-weight="bold" text-anchor="middle" fill="#dff499" stroke="none">AUX</text></g>
    <path d="M239 154q7-12 14 0l47 80q7 15-6 15h-94q-16 0-9-14Z" fill="#ffbd5d"/><path d="M246 183v27m0 16v1" stroke-width="8"/></g>`
  };
  const doc = new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 345 310" aria-hidden="true">' + common + art[type] + '</svg>', 'image/svg+xml');
  return document.importNode(doc.documentElement, true);
}
