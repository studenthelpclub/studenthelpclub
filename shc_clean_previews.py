#!/usr/bin/env python3
"""SHC source cleanup: move the inlined PDF previews out of the committed HTML.

Why: every course page keeps its three PDF previews as base64 JPEGs inside the HTML
source, about 530 MB across 512 pages. optimize.js already moves them out at build
time, but the repo source still carries them, and Vercel stores the source of every
deployment. This script does that move once, in the source, so the repo stops carrying
the same pictures twice.

What it does, for every *.html in the repo root:
  * finds each inline JPEG preview (base64 payload of 20000 chars or more, the same
    rule optimize.js uses, so nothing that is currently inlined is missed)
  * writes it to pv/<sha1-first-16>.<ext>, the same file name optimize.js would use
  * replaces the data URI with /pv/<name>
  * with --compress (the default) it also re-encodes to a 900px-wide WebP at quality 70
    before writing, which is what takes the 397 MB of JPEG down to about 187 MB
A page is only rewritten after all of its previews were written successfully.

Usage, from the repo root:
    python3 shc_clean_previews.py                # compress + extract (recommended)
    python3 shc_clean_previews.py --no-compress  # extract only, byte-identical images
    python3 shc_clean_previews.py --dry-run      # report sizes, change nothing
    python3 shc_clean_previews.py --limit 5      # try five pages first

Then:  git add -A && git commit -m "Move inline PDF previews to /pv as WebP" && git push

Requirements: Python 3 and Pillow (pip install pillow) when compressing. With
--no-compress only the standard library is needed.
"""
import argparse, base64, glob, hashlib, io, os, re, sys

PAT = re.compile(r'data:image/jpeg;base64,([A-Za-z0-9+/=]{20000,})')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--compress', dest='compress', action='store_true', default=True)
    ap.add_argument('--no-compress', dest='compress', action='store_false')
    ap.add_argument('--width', type=int, default=900)
    ap.add_argument('--quality', type=int, default=70)
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--limit', type=int, default=0)
    args = ap.parse_args()

    Image = None
    if args.compress:
        try:
            from PIL import Image as _Image
            Image = _Image
        except ImportError:
            sys.exit('Pillow is required to compress: pip install pillow (or pass --no-compress)')

    pages = sorted(glob.glob('*.html'))
    if args.limit:
        pages = pages[:args.limit]
    if not args.dry_run:
        os.makedirs('pv', exist_ok=True)

    bytes_in = bytes_out = 0
    images = pages_done = 0
    failed_pages = []

    for page in pages:
        html = open(page, encoding='utf-8', errors='ignore').read()
        matches = list(PAT.finditer(html))
        if not matches:
            continue
        new_html = html
        ok = True
        written = []
        for m in matches:
            raw = base64.b64decode(m.group(1) + '==')
            bytes_in += len(raw)
            ext = 'jpg'
            data = raw
            if args.compress:
                try:
                    im = Image.open(io.BytesIO(raw)).convert('RGB')
                    im.thumbnail((args.width, 100000))
                    buf = io.BytesIO()
                    im.save(buf, 'WEBP', quality=args.quality, method=4)
                    data = buf.getvalue()
                    ext = 'webp'
                except Exception as e:
                    print('  %s: image could not be re-encoded (%s), keeping the original bytes' % (page, e))
                    data, ext = raw, 'jpg'
            bytes_out += len(data)
            name = hashlib.sha1(data).hexdigest()[:16] + '.' + ext
            if not args.dry_run:
                try:
                    with open(os.path.join('pv', name), 'wb') as fh:
                        fh.write(data)
                except Exception as e:
                    print('  %s: could not write pv/%s (%s), page left alone' % (page, name, e))
                    ok = False
                    break
            written.append((m.group(0), '/pv/' + name))
        if not ok:
            failed_pages.append(page)
            continue
        for old, new in written:
            new_html = new_html.replace(old, new)
        if new_html != html:
            pages_done += 1
            images += len(written)
            if not args.dry_run:
                open(page, 'w', encoding='utf-8').write(new_html)

    print('pages rewritten: %d' % pages_done)
    print('previews moved:  %d' % images)
    print('image bytes:     %.1f MB -> %.1f MB' % (bytes_in / 1048576, bytes_out / 1048576))
    if failed_pages:
        print('pages left untouched: %d (%s)' % (len(failed_pages), ', '.join(failed_pages[:5])))
    if args.dry_run:
        print('dry run: nothing was written')


if __name__ == '__main__':
    main()
