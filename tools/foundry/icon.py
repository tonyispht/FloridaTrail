"""The app icon: a cypress swamp at sunset and a sabal palm with an orange blaze. usage: python3 icon.py <out dir>"""
import cairocffi as C, math, sys
def draw(n, mask):
    s = C.ImageSurface(C.FORMAT_ARGB32, n, n); c = C.Context(s); c.scale(n / 512, n / 512)
    if not mask:
        r = 96; c.new_path()
        for x, y, a in ((512 - r, r, -90), (512 - r, 512 - r, 0), (r, 512 - r, 90), (r, r, 180)): c.arc(x, y, r, math.radians(a), math.radians(a + 90))
        c.close_path(); c.clip()
    def grad(x0, y0, x1, y1, st):
        g = C.LinearGradient(x0, y0, x1, y1)
        for o, k in st: g.add_color_stop_rgb(o, *k)
        c.set_source(g)
    grad(0, 0, 0, 512, ((0, (.10, .20, .36)), (.34, (.93, .47, .34)), (.56, (1, .80, .46)))); c.paint(); c.set_source_rgba(1, .95, .74, .95); c.arc(392, 236, 46, 0, 7); c.fill()
    def cypress(x, y, h, col):                                              # a bald cypress: swollen foot, flat ragged crown
        c.set_source_rgb(*col); c.move_to(x - h * .085, y); c.curve_to(x - h * .03, y - h * .12, x - h * .022, y - h * .4, x - h * .012, y - h); c.line_to(x + h * .012, y - h); c.curve_to(x + h * .022, y - h * .4, x + h * .03, y - h * .12, x + h * .085, y); c.fill()
        for k, (dx, dy, w) in enumerate(((0, 1, .17), (-.13, .9, .14), (.14, .86, .15), (-.1, .74, .12), (.12, .7, .11))): c.save(); c.translate(x + dx * h, y - dy * h); c.scale(w * h, w * h * .34); c.arc(0, 0, 1, 0, 7); c.restore(); c.fill()
    for x, h in ((20, 150), (90, 190), (150, 160), (330, 170), (392, 150), (450, 200), (505, 160)): cypress(x, 366, h, (.42, .30, .36))
    grad(0, 356, 0, 512, ((0, (.98, .72, .44)), (.4, (.50, .34, .36)), (1, (.06, .10, .14)))); c.rectangle(0, 356, 512, 160); c.fill()
    for x, h in ((60, 280), (470, 300)): cypress(x, 410, h, (.12, .14, .17))
    c.set_source_rgba(1, .86, .6, .5)
    for x, y, w in ((392, 380, 70), (392, 398, 46), (392, 420, 60), (392, 446, 30)): c.rectangle(x - w / 2, y, w, 4); c.fill()
    def frond(cx, cy, r, a, col):                                          # one fan of a sabal palm
        c.set_source_rgb(*col)
        for k in range(-6, 7): t = a + k * .2; q = r * (1 - abs(k) * .035); c.move_to(cx, cy); c.line_to(cx + math.cos(t - .07) * q * .6, cy + math.sin(t - .07) * q * .6); c.line_to(cx + math.cos(t) * q, cy + math.sin(t) * q + abs(k) * 2); c.line_to(cx + math.cos(t + .07) * q * .6, cy + math.sin(t + .07) * q * .6); c.close_path(); c.fill()
    for a, r, col in ((.5, 210, (.05, .11, .08)), (2.6, 210, (.05, .11, .08)), (-.15, 230, (.07, .17, .10)), (3.3, 230, (.07, .17, .10)), (-.8, 200, (.10, .24, .13)), (3.95, 200, (.10, .24, .13)), (-1.57, 170, (.13, .30, .15))): frond(256, 104, r, a, col)
    c.move_to(204, 96); c.line_to(308, 96); c.curve_to(306, 250, 310, 420, 326, 522); c.line_to(186, 522); c.curve_to(202, 420, 206, 250, 204, 96); c.close_path(); grad(186, 0, 326, 0, ((0, (.14, .11, .09)), (.4, (.44, .36, .29)), (1, (.12, .09, .08)))); c.fill()
    c.set_line_width(6); c.set_source_rgba(.07, .05, .04, .5)
    for y in range(120, 520, 26): c.move_to(204, y); c.curve_to(230, y + 12, 282, y + 12, 310, y); c.stroke()
    c.set_source_rgb(.97, .46, .07); c.rectangle(226, 176, 60, 170); c.fill(); return s
for n in (192, 512): draw(n, False).write_to_png(f'{sys.argv[1]}/icon-{n}.png')
draw(512, True).write_to_png(f'{sys.argv[1]}/mask-512.png')
