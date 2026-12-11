#!/usr/bin/env python3
"""Find IGNOU's own assignment booklet for a course code, extract its section
structure and marks split, and validate that the marks add up to 100.

Usage: python3 scripts/paper-pipeline.py BEGC-102 BEGC-104 ...
Output: JSON list, one object per code, with status ok / marks_mismatch /
no_text_layer / no_pdf / download_failed.

Only rows with status "ok" may be turned into a paper block on a page. Anything
else goes on the no-data list; nothing is invented to keep a count up.

Notes learned in use:
- IGNOU names booklets inconsistently (CODE-26-27.pdf, CODE-2026-27.pdf,
  CODE-E-26-27.pdf ...), so discovery tries a pattern list per school.
- Roughly 8 in 10 booklets are scans with no text layer; those need
  pdftoppm + tesseract before they can be parsed at all.
- The server starts answering with empty bodies after a few dozen fetches:
  throttle (sleep between downloads) and back off on zero-byte responses.
"""

import re, subprocess, json, sys, os, urllib.request

SCHOOLS = ['SOH','SOSS','SOITS','SOMS','SOVET','SOS','SOET','SOCE','SOFL','SOH']
PATS = ['{c}-26-27.pdf','{c}-2026-27.pdf','{c}-2026.pdf','{c}-E-26-27.pdf','{c}-2026-27-E.pdf','{c}-26-27-E.pdf','{c}-English-26-27.pdf','{c}-HINDI-26-27.pdf','{c}-2026-27-HINDI.pdf']

def find_pdf(code):
    for sch in SCHOOLS:
        for p in PATS:
            url = 'https://www.ignou.ac.in/viewFile/%s/assignments/%s' % (sch, p.format(c=code))
            try:
                req = urllib.request.Request(url, method='HEAD')
                with urllib.request.urlopen(req, timeout=20) as r:
                    if r.status == 200: return url
            except Exception:
                pass
    return None

def fetch(url, path):
    urllib.request.urlretrieve(url, path)
    return path

def text_of(path):
    return subprocess.run(['pdftotext', path, '-'], capture_output=True, text=True).stdout

def parse(txt):
    t = re.sub(r'[ \t]+', ' ', txt)
    session = ''
    m = re.search(r'(July|जुलाई)[^\n]{0,60}2026[^\n]{0,40}(January|जनवरी)[^\n]{0,20}2027', t, re.I)
    if m: session = 'July 2026 and January 2027 sessions'
    elif re.search(r'2026\s*[-–]\s*2027', t): session = '2026-27 session'
    marks_total = None
    m = re.search(r'(?:Max(?:imum)?\s*Marks|कुल अंक)\s*[:\-]?\s*(\d{2,3})', t, re.I)
    if m: marks_total = int(m.group(1))
    # products like 4x5=20, 20 × 5 = 100, (10x4=40)
    prods = [(int(a), int(b), int(c)) for a, b, c in re.findall(r'(\d{1,2})\s*[x×]\s*(\d{1,2})\s*=\s*(\d{2,3})', t)]
    sections = []
    for sec in ['A','B','C','D']:
        # find the section header and the marks near it
        mm = re.search(r'Section\s*[–\-]?\s*%s\b(.{0,400})' % sec, t, re.S | re.I)
        if not mm: continue
        near = mm.group(1)
        pm = re.search(r'(\d{1,2})\s*[x×]\s*(\d{1,2})\s*=\s*(\d{2,3})', near)
        sections.append({'name': sec, 'expr': pm.group(0) if pm else '', 'total': int(pm.group(3)) if pm else None})
    # total: sum of section totals if all present, else largest product
    sec_sum = sum(s['total'] for s in sections if s['total'])
    prod_sum = sum(p[2] for p in prods)
    total = sec_sum if sec_sum else (max((p[2] for p in prods), default=None))
    if marks_total is None:
        marks_total = prod_sum if prod_sum and prod_sum <= 200 else total
    return {'session': session, 'marks_stated': marks_total, 'sections': sections, 'section_sum': sec_sum,
            'products': prods, 'total': total}

def title_of(txt):
    lines = [l.strip() for l in txt.split('\n') if l.strip()]
    for i, l in enumerate(lines[:25]):
        if re.match(r'^(B[A-Z]{2,4}[-\s]?\d{3})', l) and i+1 < len(lines):
            return lines[i+1][:90]
    return lines[1][:90] if len(lines) > 1 else ''

def run(codes):
    out = []
    for code in codes:
        url = find_pdf(code)
        if not url:
            out.append({'code': code, 'status': 'no_pdf'}); continue
        p = '/tmp/pp_%s.pdf' % code
        try:
            fetch(url, p)
        except Exception as e:
            out.append({'code': code, 'status': 'download_failed', 'err': str(e)[:60]}); continue
        txt = text_of(p)
        if len(txt) < 500:
            out.append({'code': code, 'status': 'no_text_layer', 'url': url}); continue
        info = parse(txt)
        ok = info['total'] == 100
        out.append({'code': code, 'status': 'ok' if ok else 'marks_mismatch', 'url': url,
                    'title': title_of(txt), 'session': info['session'],
                    'marks_stated': info['marks_stated'], 'total': info['total'],
                    'sections': info['sections']})
    return out

if __name__ == '__main__':
    codes = sys.argv[1:]
    res = run(codes)
    print(json.dumps(res, ensure_ascii=False, indent=1))
