"""DiveLedger 图标：1024×1024，RGB 无 alpha。
深海军蓝底 + 青色深度剖面（下潜-底时-上浮）+ 红色免减压线 + 右下角一个水箱刻度。
"""
from PIL import Image, ImageDraw

S = 1024
BG_TOP = (10, 20, 34)
BG_BOT = (6, 40, 56)
CYAN = (0, 209, 160)
CYAN_DIM = (0, 150, 122)
RED = (255, 92, 92)
WHITE = (233, 244, 250)

img = Image.new("RGB", (S, S), BG_TOP)
d = ImageDraw.Draw(img)

# 垂直线性渐变背景
for y in range(S):
    t = y / (S - 1)
    c = tuple(int(BG_TOP[i] + (BG_BOT[i] - BG_TOP[i]) * t) for i in range(3))
    d.line([(0, y), (S, y)], fill=c)

# 水面线
d.line([(96, 300), (928, 300)], fill=(44, 78, 96), width=6)

# 深度剖面：下潜 → 底部 → 上浮（折线，宽 16）
profile = [(150, 300), (330, 700), (700, 700), (880, 300)]
d.line(profile, fill=CYAN, width=18, joint="curve")

# 免减压竖线（红）：标在底段中后部
d.line([(600, 300), (600, 700)], fill=RED, width=12)
# 红线顶端的小三角
d.polygon([(600, 268), (576, 302), (624, 302)], fill=RED)

# 底部余料感的水箱刻度（右下）：三条短横线
for i, yy in enumerate((770, 820, 870)):
    w = 220 - i * 60
    d.line([(S - 150 - w, yy), (S - 150, yy)], fill=CYAN_DIM, width=10)

# 顶部一条高光弧，避免整图太平
d.arc([(60, -420), (964, 380)], 20, 160, fill=(20, 60, 78), width=10)

img.save(r"C:\Users\Administrator\Desktop\AppGallery\项目\diveledger\代码\assets\icon.png", "PNG")
print("icon saved", img.size, img.mode)
