// Portraits as candlelit silhouettes, drawn from a number so each person always looks the same.
import { mulberry } from '/shared/world.js';

const BACK = [['#3b2a4a', '#a35f55'], ['#1f3a3f', '#7fa08b'], ['#4a2430', '#c4785a'], ['#2b3050', '#8a86ab'], ['#3a3524', '#b89a5c'], ['#40262a', '#a87f86']];

let count = 0;
export function portrait(n) {
  const r = mulberry(n.face * 7 + 13), pick = (a) => a[Math.floor(r() * a.length)];
  const [a, b] = pick(BACK), id = 'p' + ++count; // unique per drawing, or two copies share a mask
  const child = n.age < 13, old = n.age > 50, woman = n.sex === 'f';
  const w = (child ? 21 : woman ? 21.5 : 24) + r() * 3, h = (child ? 25 : 31) + r() * 3, cy = child ? 78 : 66;
  const jaw = woman || child ? 0.62 + r() * 0.12 : 0.76 + r() * 0.2;
  const skin = pick(['#c98d68', '#b87a56', '#d6a07c', '#8d5a3e', '#a96f4d']), shade = '#1a1016';
  const hairC = old ? pick(['#a9a29b', '#d0c9bf', '#7d746e']) : pick(['#2a1a14', '#5b3219', '#8a4a1f', '#1b1416', '#a5783a']);
  const robe = { general: '#4d525c', captain: '#4d525c', champion: '#5d5148', chaplain: '#e0d4bb', spymaster: '#1d1a22', steward: '#6d3b2c', chancellor: '#35456b', physician: '#3c5a4c', ruler: '#7a1f2b', spouse: '#6a3a62', heir: '#38546b' }[n.role] || '#4d4238';
  const L = 60 - w, R = 60 + w, top = cy - h, chin = cy + h;
  const face = `M${L} ${cy - 6}C${L - 1} ${top - 4} ${R + 1} ${top - 4} ${R} ${cy - 6}C${R} ${cy + 12} ${60 + w * jaw} ${chin - 6} 60 ${chin}C${60 - w * jaw} ${chin - 6} ${L} ${cy + 12} ${L} ${cy - 6}Z`;
  const shoulders = `M${child ? 26 : 6} 150C${child ? 30 : 12} ${chin + 16} 44 ${chin + 14} 49 ${chin - 6}H71C76 ${chin + 14} ${child ? 90 : 108} ${chin + 16} ${child ? 94 : 114} 150Z`;
  const ey = cy - 1, ex = w * 0.42, lid = 1.2 + r() * 1.2, br = (r() - 0.5) * 4;
  const eyes = [-1, 1].map((s) => `<path d="M${60 + s * ex - 5} ${ey}Q${60 + s * ex} ${ey - 3.6 + lid} ${60 + s * ex + 5} ${ey}Q${60 + s * ex} ${ey + 3} ${60 + s * ex - 5} ${ey}Z" fill="#efe3d2"/><circle cx="${60 + s * ex}" cy="${ey - 0.2}" r="2.1" fill="${shade}"/><path d="M${60 + s * ex - 6.5} ${ey - 6 - s * br * 0.4}Q${60 + s * ex} ${ey - 9.5} ${60 + s * ex + 6.5} ${ey - 6 + s * br * 0.4}" stroke="${hairC}" stroke-width="${woman ? 1.7 : 2.8}" fill="none" stroke-linecap="round"/>`).join('');
  const nl = 11 + r() * 5, nw = 3 + r() * 2.4;
  const nose = `<path d="M59 ${ey + 1}L${60 - nw} ${ey + nl}Q60 ${ey + nl + 3.4} ${60 + nw} ${ey + nl}" fill="none" stroke="${shade}" stroke-opacity=".5" stroke-width="1.7" stroke-linejoin="round"/>`;
  const my = ey + nl + 8, sm = (r() - 0.4) * 3;
  const mouth = `<path d="M${53 - r() * 2} ${my}Q60 ${my + sm} ${67 + r() * 2} ${my}" fill="none" stroke="${woman ? '#7c2f33' : '#5a2c26'}" stroke-width="${woman ? 3 : 2.2}" stroke-linecap="round"/>`;
  const beardKind = woman || n.age < 20 ? 0 : Math.floor(r() * 4);
  const beard = beardKind === 0 ? '' : `<path d="M${L + 1} ${cy + 3}C${L + 1} ${cy + 24} 46 ${chin + (beardKind === 3 ? 20 : 5)} 60 ${chin + (beardKind === 3 ? 25 : 7)}C74 ${chin + (beardKind === 3 ? 20 : 5)} ${R - 1} ${cy + 24} ${R - 1} ${cy + 3}C${R - 5} ${cy + 15} ${70} ${my - 7} 60 ${my - 6}C50 ${my - 7} ${L + 5} ${cy + 15} ${L + 1} ${cy + 3}ZM52 ${my}Q60 ${my + 5} 68 ${my}Q60 ${my - 2} 52 ${my}Z" fill="${hairC}" fill-rule="evenodd"/>`;
  const scar = r() < 0.16 && !child ? `<path d="M${60 + ex - 2} ${ey - 13}L${60 + ex + 4} ${ey + 13}" stroke="#7d3f33" stroke-width="1.8"/>` : '';

  const long = `<path d="M${L - 5} ${cy}C${L - 9} ${top - 14} ${R + 9} ${top - 14} ${R + 5} ${cy}C${R + 9} ${cy + 30} ${R + 6} ${chin + 18} ${R + 8} ${chin + 28}H${L - 8}C${L - 6} ${chin + 18} ${L - 9} ${cy + 30} ${L - 5} ${cy}Z" fill="${hairC}"/>`;
  const part = r() * 20 - 10;
  const fringe = `<path d="M${L - 2} ${cy + 2}C${L - 6} ${top - 13} ${R + 6} ${top - 13} ${R + 2} ${cy + 2}C${R - 2} ${cy - 12} ${R - 6} ${top + 9} ${60 + part} ${top + 6}C${L + 7} ${top + 9} ${L + 3} ${cy - 12} ${L - 2} ${cy + 2}Z" fill="${hairC}"/>`;
  const steel = '#7d828c';
  const hats = {
    general: `<path d="M${L - 4} ${cy - 5}C${L - 6} ${top - 18} ${R + 6} ${top - 18} ${R + 4} ${cy - 5}L${R - 1} ${cy - 11}H${L + 1}Z" fill="${steel}"/><path d="M57 ${top - 10}H63V${cy + 5}L60 ${cy + 9} 57 ${cy + 5}Z" fill="#5d626b"/><path d="M${L - 4} ${cy - 5}L${L + 1} ${cy - 11}H${R - 1}L${R + 4} ${cy - 5}" fill="none" stroke="#c9ccd2" stroke-width="1.6"/>`,
    champion: `<path d="M${L - 5} ${chin - 4}C${L - 9} ${top - 17} ${R + 9} ${top - 17} ${R + 5} ${chin - 4}L${R - 1} ${cy + 8}C${R - 1} ${top + 5} ${L + 1} ${top + 5} ${L + 1} ${cy + 8}Z" fill="#666b74"/>`,
    chaplain: `<path d="M${L + 2} ${top + 8}C${L + 8} ${top - 9} ${R - 8} ${top - 9} ${R - 2} ${top + 8}C70 ${top + 2} 50 ${top + 2} ${L + 2} ${top + 8}Z" fill="${skin}"/><path d="M60 ${chin + 20}V${chin + 40}M53 ${chin + 27}H67" stroke="#8a6a2c" stroke-width="3.4"/>`,
    spymaster: `<path d="M${L - 14} ${chin + 22}C${L - 18} ${top - 26} ${R + 18} ${top - 26} ${R + 14} ${chin + 22}C${R + 8} ${cy + 10} ${R + 4} ${top + 3} 60 ${top + 1}C${L - 4} ${top + 3} ${L - 8} ${cy + 10} ${L - 14} ${chin + 22}Z" fill="#17131b"/><path d="M${L} ${cy - 14}H${R}V${cy - 2}H${L}Z" fill="#000" opacity=".32"/>`,
    steward: `<path d="M${L - 9} ${top + 11}C${L - 14} ${top - 13} ${R + 18} ${top - 17} ${R + 9} ${top + 9}C70 ${top + 3} 50 ${top + 3} ${L - 9} ${top + 11}Z" fill="#54271f"/>`,
    chancellor: `<path d="M${L - 5} ${top + 9}L${L} ${top - 12}H${R}L${R + 5} ${top + 9}C70 ${top + 4} 50 ${top + 4} ${L - 5} ${top + 9}Z" fill="#26304e"/>`,
    physician: `<path d="M${L - 3} ${cy - 2}C${L - 6} ${top - 13} ${R + 6} ${top - 13} ${R + 3} ${cy - 2}L${R - 1} ${top + 11}C70 ${top + 6} 50 ${top + 6} ${L + 1} ${top + 11}Z" fill="#d9cfbb"/>`,
    ruler: `<path d="M${L - 2} ${top + 9}L${L - 6} ${top - 14} ${L + 9} ${top - 4} 60 ${top - 19} ${R - 9} ${top - 4} ${R + 6} ${top - 14} ${R + 2} ${top + 9}C70 ${top + 4} 50 ${top + 4} ${L - 2} ${top + 9}Z" fill="#d1a13a"/><circle cx="60" cy="${top - 2}" r="3" fill="#8c1f2b"/>`,
    spouse: woman ? `<path d="M${L - 8} ${chin + 24}C${L - 13} ${top - 18} ${R + 13} ${top - 18} ${R + 8} ${chin + 24}L${R + 1} ${cy}C${R} ${top + 5} ${L} ${top + 5} ${L - 1} ${cy}Z" fill="#e5dac6"/><path d="M${L} ${top + 10}C50 ${top + 2} 70 ${top + 2} ${R} ${top + 10}" fill="none" stroke="#d1a13a" stroke-width="3.4"/>` : `<path d="M${L} ${top + 10}C50 ${top + 3} 70 ${top + 3} ${R} ${top + 10}" fill="none" stroke="#d1a13a" stroke-width="3.6"/>`,
    heir: child ? '' : `<path d="M${L} ${top + 10}C50 ${top + 3} 70 ${top + 3} ${R} ${top + 10}" fill="none" stroke="#c9c2b4" stroke-width="2.6"/>`,
  };
  hats.captain = hats.general;
  const veiled = n.role === 'spouse' && woman;
  return `<svg viewBox="0 0 120 134" role="img" aria-label="${n.role}"><defs><linearGradient id="${id}a" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><linearGradient id="${id}b" x1="0" x2="1"><stop offset=".25" stop-color="#160c14" stop-opacity=".78"/><stop offset=".62" stop-color="#160c14" stop-opacity="0"/><stop offset="1" stop-color="#ffcf8a" stop-opacity=".36"/></linearGradient><clipPath id="${id}c"><path d="${face}"/></clipPath><clipPath id="${id}d"><path d="${shoulders}"/></clipPath></defs>
<rect width="120" height="134" fill="url(#${id}a)"/><circle cx="104" cy="28" r="46" fill="#ffd79a" opacity=".2"/>
${woman && !veiled ? long : ''}<path d="${shoulders}" fill="${robe}"/><g clip-path="url(#${id}d)"><path d="M44 ${chin + 8}L60 ${chin + 34} 76 ${chin + 8} 84 ${chin + 14} 60 150 36 ${chin + 14}Z" fill="#000" opacity=".22"/><rect width="120" height="150" fill="url(#${id}b)"/></g>
<path d="M50 ${chin - 13}H70V${chin + 9}Q60 ${chin + 17} 50 ${chin + 9}Z" fill="${skin}"/><path d="M50 ${chin - 8}Q60 ${chin + 6} 70 ${chin - 8}V${chin + 1}Q60 ${chin + 9} 50 ${chin + 1}Z" fill="#160c14" opacity=".42"/>
<path d="${face}" fill="${skin}"/>${eyes}${nose}${mouth}${beard}${scar}<g clip-path="url(#${id}c)"><rect width="120" height="134" fill="url(#${id}b)"/></g>
${n.role === 'chaplain' ? '' : n.role === 'spymaster' || veiled ? '' : fringe}${hats[n.role] || ''}</svg>`;
}
