#!/usr/bin/env python3
"""check_links.py: report outbound links on the site that no longer load.

Every formation card sends readers to a source (Crop Circle Connector, Temporary
Temples, the Croppie, news sites), and those sites move pages around. Nothing
else watches for that, so a dead "Source" link sits on the page until a reader
finds it. Run by hand (or from any agent) every few weeks:

    python3 tools/check_links.py            # report non-200 links
    python3 tools/check_links.py --all      # also list the working ones

Reads data.js, history.js and the static pages. Skips the site's own URLs,
image/video CDNs, and placeholder example URLs in comments. HEAD first, then GET
(several hosts refuse HEAD). A 502/timeout can be a passing outage: re-run
before editing data.js. Exit code 1 if anything is broken.

Findings 2026-12-14: Temporary Temples' own permalink for Morgans Hill
(/2026-morgans-hill) 404s although their CMS lists it as published, so that one
is their bug, not ours; unknowncountry.com was down site-wide (502).
"""
import concurrent.futures as cf
import os
import re
import sys
import time
import urllib.error
import urllib.request

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
FILES = ['data.js', 'history.js', 'index.html', 'timeline.html', 'research.html',
         'resources.html', 'about.html', 'research.js']
SKIP = re.compile(r'eric-henline\.github\.io|w3\.org|i\.ytimg|cdn\.bsky|video\.bsky|'
                  r'youtube(-nocookie)?\.com/embed|youtube-nocookie\.com$|/someone/|example\.|…')
UA = ('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/131.0 Safari/537.36')


def urls():
    found = {}
    for name in FILES:
        path = os.path.join(ROOT, name)
        if not os.path.exists(path):
            continue
        for u in re.findall(r'https?://[^\s"\'<>)\\]+', open(path, encoding='utf-8').read()):
            u = u.rstrip('.,;')
            if not SKIP.search(u):
                found.setdefault(u, name)
    return found


def check(u):
    for method in ('HEAD', 'GET'):
        req = urllib.request.Request(u, method=method,
                                     headers={'User-Agent': UA, 'Accept': 'text/html,*/*'})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.status
        except urllib.error.HTTPError as e:
            if method == 'HEAD':
                continue
            return e.code
        except Exception as e:  # DNS, TLS, timeout
            if method == 'HEAD':
                continue
            return 'ERR ' + type(e).__name__
    return 'ERR'


def check_twice(u):
    # A 5xx or network error from a busy host is often momentary (several of
    # our links share a host and this runs 12 at once): one slower retry
    # before calling it broken.
    s = check(u)
    if s == 200 or (isinstance(s, int) and s < 500):
        return s
    time.sleep(4)
    return check(u)


def main():
    found = urls()
    with cf.ThreadPoolExecutor(12) as ex:
        results = dict(zip(found, ex.map(check_twice, found)))
    bad = {u: s for u, s in results.items() if s != 200}
    print('%d links checked, %d broken' % (len(results), len(bad)))
    for u, s in sorted(bad.items(), key=lambda kv: str(kv[1])):
        print('  %-8s %-14s %s' % (s, found[u], u))
    if '--all' in sys.argv:
        for u in sorted(u for u in results if u not in bad):
            print('  200      %-14s %s' % (found[u], u))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
