const point = (radius: number, degrees: number) => {
  const radians = (degrees * Math.PI) / 180;
  return `${(radius * Math.cos(radians)).toFixed(2)},${(radius * Math.sin(radians)).toFixed(2)}`;
};

export function plate() {
  const knurl = Array.from({ length: 96 }, (_, i) => {
    const angle = i * 360 / 96;
    return `M${point(81, angle)}L${point(88, angle + 1.5)}`;
  }).join(' ');
  const crown = ['#60A5FA', '#CBD5E1', '#3B82F6', '#1D4ED8', '#11151E', '#94A3B8'];
  const facets = crown.map((color, i) => {
    const angle = i * 60 - 90;
    const tip = point(66, angle);
    const nextTip = point(66, angle + 60);
    const inner = point(42, angle + 30);
    const previous = point(42, angle - 30);
    return `<path d="M${tip}L${nextTip} ${inner}Z" fill="${color}"/>
      <path d="M${tip}L${inner} ${previous}Z" fill="${crown[(i + 3) % 6]}"/>`;
  }).join('');
  const table = crown.map((_, i) => point(42, i * 60 - 60)).join(' ');
  return `<svg class="engraving" aria-hidden="true" viewBox="0 0 550 234" fill="none" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="envelope" x2="1" y2="1">
        <stop stop-color="#4B5563"/><stop offset=".53" stop-color="#11151E"/><stop offset="1" stop-color="#4B5563"/>
      </linearGradient>
      <linearGradient id="flap" x2=".28" y2="1">
        <stop stop-color="#94A3B8"/><stop offset=".34" stop-color="#4B5563"/><stop offset="1" stop-color="#11151E"/>
      </linearGradient>
      <linearGradient id="titanium" x1="0" y1="0" x2=".88" y2="1">
        <stop stop-color="#F1F5F9"/><stop offset=".25" stop-color="#94A3B8"/><stop offset=".47" stop-color="#4B5563"/>
        <stop offset=".67" stop-color="#F1F5F9"/><stop offset=".84" stop-color="#94A3B8"/><stop offset="1" stop-color="#CBD5E1"/>
      </linearGradient>
      <linearGradient id="optical" x2=".85" y2="1">
        <stop stop-color="#3B82F6"/><stop offset=".55" stop-color="#1D4ED8"/><stop offset="1" stop-color="#11151E"/>
      </linearGradient>
      <pattern id="brush" width="5" height="4" patternUnits="userSpaceOnUse">
        <path d="M0 .5h5" stroke="#CBD5E1" stroke-width=".5" opacity=".19"/>
      </pattern>
      <pattern id="lattice" width="16" height="27.712" patternUnits="userSpaceOnUse">
        <path d="M0 0h16M0 13.856h16M0 27.712h16M0 0l16 27.712m-16 0L16 0" stroke="#CBD5E1" stroke-width=".7"/>
        <circle cx="8" cy="13.856" r="1.2" fill="#F1F5F9"/>
      </pattern>
    </defs>
    <g stroke="#94A3B8" stroke-width=".65" opacity=".45">
      <path d="M10 183h487M80 25v184m372-195v188M44 53h461" stroke-dasharray="2 5"/>
      <path d="M36 183h16m-8-8v16m429-139h14m-7-7v14"/>
    </g>
    <g transform="translate(77 57) rotate(-11 155 72)">
      <path d="M0 5h311v145H0z" fill="#0B0F19" stroke="#4B5563"/>
      <rect width="311" height="145" fill="url(#envelope)" stroke="#CBD5E1"/>
      <path d="M0 145l115-79m196 79L204 70" stroke="#94A3B8"/>
      <path d="m0 0 147 95q9 6 18 0L311 0Z" fill="url(#flap)" stroke="#CBD5E1"/>
      <rect width="311" height="145" fill="url(#brush)"/>
      <path d="m10 3 141 87q5 3 10 0L301 3" stroke="#94A3B8" stroke-width=".8" stroke-dasharray="2 3"/>
    </g>
    <g transform="translate(313 122) rotate(-11) scale(1 .93)">
      <circle cy="6" r="92" fill="#090B10" stroke="#4B5563" stroke-width="2"/>
      <circle r="92" fill="url(#titanium)" stroke="#F1F5F9"/>
      <path d="${knurl}" stroke="#0B0F19" stroke-width="1.2"/>
      <circle r="80" stroke="#F1F5F9" stroke-width="1.5"/>
      <circle r="77" fill="#11151E" stroke="#4B5563" stroke-width="2"/>
      <circle r="73" stroke="#94A3B8" stroke-width=".8"/>
      <circle r="70" stroke="#60A5FA" stroke-width="1.5" stroke-dasharray="19 54.3"/>
      <g stroke="#CBD5E1" stroke-width=".65" stroke-linejoin="round">${facets}</g>
      <polygon points="${table}" fill="url(#optical)" stroke="#F1F5F9"/>
      <polygon points="${table}" fill="url(#lattice)"/>
    </g>
    <g stroke="#60A5FA" stroke-width=".85">
      <path d="M399 96l30-25h66M238 173l-24 33h-67"/>
      <circle cx="399" cy="96" r="2" fill="#60A5FA"/>
    </g>
    <g fill="#CBD5E1" font-family="monospace" font-size="8" letter-spacing="1">
      <text x="431" y="65">FIG. 01</text><text x="84" y="209">SEAL / A</text>
    </g>
  </svg>`;
}
