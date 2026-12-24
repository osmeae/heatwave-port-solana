# Draws the app icon and writes all sizes:  python3 web/icons/make.py   (needs: pip install cairosvg)
import math, os, cairosvg
D = os.path.dirname(os.path.abspath(__file__))
def leaf(a, n, w):  # a palm leaf from the crown outwards: angle in degrees, length, width
    r = math.radians(a); x, y = n * math.cos(r), -n * math.sin(r); mx, my = x * .5, y * .5 - n * .24; dx, dy = x, y + n * .20
    return f'<path d="M0 0Q{mx - w * .3:.1f} {my - w:.1f} {dx:.1f} {dy:.1f}Q{mx + w * .1:.1f} {my + w * .75:.1f} 0 0Z"/>'
def svg(pad=0.0, corner=112):
    k = 1 - pad; bars = ''.join(f'<rect x="80" y="{y}" width="352" height="{h}" fill="#000"/>' for y, h in [(236, 7), (262, 10), (290, 13), (320, 17)])
    palm = '<path d="M-9 0C-4 60 -22 130 -62 300L-18 300C6 150 14 66 9 0Z"/>' + ''.join(leaf(a, n, w) for a, n, w in [(158, 118, 24), (190, 104, 22), (122, 104, 22), (82, 92, 20), (40, 108, 22), (8, 122, 24), (-22, 100, 22), (218, 82, 18)]) + '<circle r="15"/>'
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>
<linearGradient id="b" x1="0" y1="0" x2="0" y2="512" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#1d0b3a"/><stop offset=".45" stop-color="#7a1f7c"/><stop offset=".72" stop-color="#f0467f"/></linearGradient>
<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe58a"/><stop offset=".55" stop-color="#ffa24d"/><stop offset="1" stop-color="#ff4f8b"/></linearGradient>
<linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a6f9e"/><stop offset="1" stop-color="#0d2346"/></linearGradient>
<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="#fff"/>{bars}</mask>
<clipPath id="c"><rect width="512" height="512" rx="{corner}"/></clipPath></defs>
<g clip-path="url(#c)"><rect width="512" height="512" fill="url(#b)"/><g transform="translate({256 * pad:.1f} {256 * pad:.1f}) scale({k})">
<circle cx="256" cy="222" r="140" fill="url(#s)" mask="url(#m)"/></g>
<rect y="{256 + (348 - 256) * k:.1f}" width="512" height="300" fill="url(#w)"/><g transform="translate({256 * pad:.1f} {256 * pad:.1f}) scale({k})">
<g fill="#ffb36b"><rect x="176" y="362" width="160" height="8" rx="4"/><rect x="204" y="388" width="104" height="8" rx="4" opacity=".8"/><rect x="228" y="414" width="56" height="8" rx="4" opacity=".6"/></g>
<path d="M120 700C190 440 380 384 800 424L800 900L120 900Z" fill="#12061f"/><g transform="translate(372 214)" fill="#12061f">{palm}</g></g></g></svg>'''
for name, size, a in [('icon-192', 192, {}), ('icon-512', 512, {}), ('mask-512', 512, dict(pad=.2, corner=0)), ('apple-180', 180, dict(corner=0))]:
    cairosvg.svg2png(svg(**a).encode(), write_to=f'{D}/{name}.png', output_width=size, output_height=size)
