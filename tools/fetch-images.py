# 足りないカード画像を公式サイトから取り、WebP にして cardImages/jp/ に置き、image-list.js を作り直す。
# 取るものは tools/missing-images.json（[{id, webp, src}]）。PJ_buddyfight-app の fetch-images.js と同じ取り方。
import io, json, os, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

OFFICIAL = 'https://fc-buddyfight.com/wordpress/wp-content/images/card/'
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
JP = 'cardImages/jp'
todo = json.load(open('tools/missing-images.json'))

def get(x):
    dest = os.path.join(JP, x['webp'])
    if os.path.exists(dest):
        return None
    for name in (x['src'], x['src'].replace('.png', '_w.png'), x['src']):   # 混んで落ちたときのために、最後にもう1回
        try:
            req = urllib.request.Request(OFFICIAL + name, headers={'User-Agent': UA})
            buf = urllib.request.urlopen(req, timeout=30).read()
            if buf[:4] != b'\x89PNG':
                continue
            Image.open(io.BytesIO(buf)).save(dest, 'WEBP', quality=80, method=4)
            return None
        except Exception as e:
            print('  失敗', name, e)
            time.sleep(1)
    return x['id']

# 公式サイトに負担をかけないよう、同時に取るのは4枚まで
with ThreadPoolExecutor(4) as pool:
    failed = [i for i in pool.map(get, todo) if i]
names = sorted(f for f in os.listdir(JP) if f.endswith('.webp'))
# 2行目（BF_EXTRAS：裏面やフラッグなど、通信なしのときに要るほかの絵）はそのまま残す。sw.js も読むので window でなく self
extras = [l for l in open('image-list.js') if l.startswith('self.BF_EXTRAS')]
open('image-list.js', 'w').write('self.BF_IMAGES = new Set(' + json.dumps(names) + ');\n' + ''.join(extras))
print(len(names), '枚。取れなかった:', failed)
