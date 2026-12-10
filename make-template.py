#!/usr/bin/env python3
"""Patch the ORIGINAL Mohana index.html (original/index.html) into src/template.html.

The look, the schedule board, the finder and the fleet cards are kept as they were.
Only the storage layer (phone-only localStorage + local password + Android SMS bridge)
is replaced by hooks into the cloud layer (window.Cloud), and new markup is added.
Run:  python3 tools/make-template.py
"""
import re, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
src = (root / "original" / "index.html").read_text(encoding="utf-8")
extra_css = (root / "src" / "extra.css").read_text(encoding="utf-8")
extra_top, extra_main = (root / "src" / "extra-body.html").read_text(encoding="utf-8").split("<!--SPLIT-->")
board_js = (root / "src" / "board-patches").resolve()


def sub_once(text, pattern, repl, flags=re.S):
    new, n = re.subn(pattern, lambda m: repl, text, count=1, flags=flags)
    assert n == 1, "pattern not found: " + pattern[:70]
    return new


def rep_once(text, old, new):
    assert text.count(old) == 1, "expected exactly one match for: " + old[:70]
    return text.replace(old, new)


def js(name):
    return (board_js / name).read_text(encoding="utf-8")


# ---------------------------------------------------------------- head / css
src = rep_once(src, "<title>Mohana Jeevan &amp; Services — Trip Schedule</title>",
               "<title>Mohana Travels</title>")
src = rep_once(src, '<meta name="viewport"', '<meta name="theme-color" content="#040b0a">\n'
               '<link rel="manifest" href="manifest.webmanifest">\n'
               '<link rel="icon" href="icons/icon-192.png">\n'
               '<link rel="apple-touch-icon" href="icons/icon-192.png">\n'
               '<meta name="apple-mobile-web-app-capable" content="yes">\n'
               '<meta name="mobile-web-app-capable" content="yes">\n<meta name="viewport"')
src = rep_once(src, "</style>\n</head>", "</style>\n<style>\n" + extra_css + "\n</style>\n</head>")
src = rep_once(src, '<body>\n<div class="glow"', '<body data-auth="boot" data-view="schedule">\n' + extra_top + '\n<div class="glow"')

# ---------------------------------------------------------------- logo path
src = rep_once(src, 'src="/mohana-logo.png"', 'src="mohana-logo.png"')

# ---------------------------------------------------------------- header
src = rep_once(
    src,
    '''      <a class="btn btn-ghost btn-sm" id="loginLink" href="#">Staff login</a>
      <a class="btn btn-ghost btn-sm" id="accountLink" href="#" hidden>Account</a>
      <button type="button" class="btn btn-ghost btn-sm" id="logoutBtn" hidden>Log out</button>''',
    '''      <button type="button" class="sync" id="syncPill" data-state="boot" title="Sync status"><i></i><span>Starting…</span></button>
      <button type="button" class="btn btn-ghost btn-sm" id="logoutBtn">Log out</button>''')

# ---------------------------------------------------------------- body structure
src = rep_once(src, '<main id="top">\n',
               '<nav class="tabs" id="tabs" aria-label="App sections"></nav>\n<main id="top">\n<div id="view-schedule">\n')
src = rep_once(src, '</main>\n\n<!-- BOOKING DRAWER -->',
               '</div>\n' + extra_main + '\n</main>\n\n<!-- BOOKING DRAWER -->')

# a banner for double bookings (two phones offline can both book the same vehicle)
src = rep_once(src, '    <div class="legend">',
               '    <div class="clash-banner" id="clashBanner" role="alert" hidden></div>\n    <div class="legend">')

# ---------------------------------------------------------------- booking form: more fields
src = rep_once(src, '<input type="text" id="bCustomer" placeholder="e.g. Sengundhar School" required></label>',
               '<input type="text" id="bCustomer" list="customerList" autocomplete="off" placeholder="e.g. Sengundhar School" required></label>\n'
               '    <datalist id="customerList"></datalist>')
src = rep_once(src, '    <label id="statusField">',
               '''    <div class="two">
      <label>Price per person (₹)<input type="number" id="bPrice" min="0" step="1" inputmode="decimal"></label>
      <label>Total amount (₹)<input type="number" id="bTotal" min="0" step="1" inputmode="decimal"></label>
    </div>
    <div class="two">
      <label>Driver<select id="bDriver"></select></label>
      <label id="advField">Advance received now (₹)<input type="number" id="bAdvance" min="0" step="1" inputmode="decimal"></label>
    </div>
    <div class="moneyline" id="bMoney" hidden></div>
    <label id="statusField">''')
src = rep_once(src, '''<label>Note<textarea id="bNote" rows="2" placeholder="Report time, driver note, advance paid…"></textarea></label>''',
               '''<label>Itinerary<textarea id="bItin" rows="3" placeholder="Day 1: Puducherry → Ooty …"></textarea></label>
    <label>Food details<textarea id="bFood" rows="2" placeholder="Meals, vendor, per-head cost…"></textarea></label>
    <label>Accommodation details<textarea id="bStay" rows="2" placeholder="Hotel, rooms, check-in…"></textarea></label>
    <label>Note<textarea id="bNote" rows="2" placeholder="Report time, driver note…"></textarea></label>''')
src = rep_once(src, '<button class="btn btn-primary" type="submit" id="bSubmit">Save trip</button>',
               '<button class="btn btn-primary" type="submit" id="bSubmit">Save trip</button>\n'
               '      <button class="btn" type="button" id="openFile" hidden>Open trip file</button>')

# ---------------------------------------------------------------- script
# (a) storage / password / server section -> cloud bridge
src = sub_once(src,
               r"  /\* -{10,} server -{10,} \*/.*?(?=  /\* -{10,} trip helpers -{10,} \*/)",
               js("a-bridge.js"))
# (b) drawer open / close / draft
src = sub_once(src, r"  function openDrawer\(opts\) \{.*?(?=  function waMessage\(d\) \{)", js("b-drawer.js"))
# (c) submit / delete / logout handlers inside bind()
src = sub_once(src,
               r'    \$\("#bookingForm"\)\.addEventListener\("submit", function \(e\) \{.*?(?=    \$\("#finderForm"\)\.addEventListener\("submit", runFinder\);)',
               js("c-handlers.js"))
# (d) start-up
src = sub_once(src, r"  bindAccount\(\);.*?\}\)\(\);\n", js("d-init.js"))

# the board used to say things are "saved on this phone" and handled the public enquiry mode
src = rep_once(src, '"Tap a free cell below to hold that vehicle for the day."', '"Tap a free cell below to hold that vehicle for the day."')

src = rep_once(src, "</body>", '<script src="firebase-config.js"></script>\n<script type="module" src="app.js"></script>\n</body>')
(root / "src" / "template.html").write_text(src, encoding="utf-8")
print("wrote src/template.html", len(src), "bytes")
