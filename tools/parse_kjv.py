# Builds data/kjv.json from the CCEL edition of the KJV (PDF), via
# `pdftotext -layout`. Not part of the app; run by hand when the data changes:
#   pdftotext -layout kjv.pdf kjv-layout.txt
#   python3 -I tools/parse_kjv.py kjv-layout.txt data/kjv.json
# Leaves out the Apocrypha. Checks itself: 66 books, 1,189 chapters, 31,102 verses.
import sys, re, json, collections

BOOKS = [('Genesis','gen'),('Exodus','exo'),('Leviticus','lev'),('Numbers','num'),('Deuteronomy','deu'),('Joshua','jos'),('Judges','jdg'),('Ruth','rut'),('1 Samuel','1sa'),('2 Samuel','2sa'),('1 Kings','1ki'),('2 Kings','2ki'),('1 Chronicles','1ch'),('2 Chronicles','2ch'),('Ezra','ezr'),('Nehemiah','neh'),('Esther','est'),('Job','job'),('Psalms','psa'),('Proverbs','pro'),('Ecclesiastes','ecc'),('Song of Solomon','sng'),('Isaiah','isa'),('Jeremiah','jer'),('Lamentations','lam'),('Ezekiel','eze'),('Daniel','dan'),('Hosea','hos'),('Joel','joe'),('Amos','amo'),('Obadiah','oba'),('Jonah','jon'),('Micah','mic'),('Nahum','nam'),('Habakkuk','hab'),('Zephaniah','zep'),('Haggai','hag'),('Zechariah','zec'),('Malachi','mal'),('Matthew','mat'),('Mark','mrk'),('Luke','luk'),('John','jhn'),('Acts','act'),('Romans','rom'),('1 Corinthians','1co'),('2 Corinthians','2co'),('Galatians','gal'),('Ephesians','eph'),('Philippians','php'),('Colossians','col'),('1 Thessalonians','1th'),('2 Thessalonians','2th'),('1 Timothy','1ti'),('2 Timothy','2ti'),('Titus','tit'),('Philemon','phm'),('Hebrews','heb'),('James','jas'),('1 Peter','1pe'),('2 Peter','2pe'),('1 John','1jn'),('2 John','2jn'),('3 John','3jn'),('Jude','jud'),('Revelation','rev')]
NAMES = {n for n, _ in BOOKS}
HEBREW = {'ALEPH','BETH','GIMEL','DALETH','HE','VAU','ZAIN','CHETH','TETH','JOD','CAPH','LAMED','MEM','NUN','SAMECH','AIN','PE','TZADDI','KOPH','RESH','SCHIN','TAU'}

pages = open(sys.argv[1], encoding='utf-8').read().split('\f')

# Printed page number = page index - offset; find the offset.
diffs = collections.Counter()
for i, p in enumerate(pages):
    ls = [l.strip() for l in p.split('\n') if l.strip()]
    if ls and ls[-1].isdigit(): diffs[i - int(ls[-1])] += 1
offset = diffs.most_common(1)[0][0]

def header_book(line):
    m = re.match(r'^(.*?)(?:\s+(\d+))?$', line)
    name = m.group(1)
    if name == 'Psalm': name = 'Psalms'
    return name

data = {n: {} for n in NAMES}
book = None; chapter = None; verse = None
seen_body = False
warnings = []
for i, p in enumerate(pages):
    ls = [l for l in p.split('\n') if l.strip()]
    if not ls: continue
    if ls[-1].strip().isdigit() and int(ls[-1].strip()) == i - offset: ls = ls[:-1]
    if not ls: continue
    head = ls[0].strip()
    hb = header_book(head)
    # Body pages start once we pass the contents; a body header is a book name (with chapter).
    if re.search(r'\s\d+$', head) and hb in NAMES and any(l.strip().startswith('Chapter ') or re.fullmatch(r'\s*\d+', l) for l in ls[1:]):
        seen_body = True
    if not seen_body: continue
    if hb in NAMES:
        if hb != book:
            book = hb; chapter = None; verse = None
        ls = ls[1:]
    elif head in ('Old Testament', 'New Testament', 'Apocrypha') or not re.search(r'\d', head) or True:
        # Not a canonical book page (Apocrypha, section titles): stop collecting.
        if hb not in NAMES:
            book = None; chapter = None; verse = None
            continue
    for raw in ls:
        line = raw.strip()
        m = re.fullmatch(r'Chapter(?: [A-Za-z ]+)? (\d+)', line) or (re.fullmatch(r'Song of Solomon (\d+)', line) if book == 'Song of Solomon' else None)
        if m:
            chapter = int(m.group(1)); verse = 1
            if chapter in data[book]: warnings.append(f'duplicate chapter {book} {chapter}')
            data[book][chapter] = {1: []}
            continue
        if chapter is None: continue  # title page text
        m = re.fullmatch(r'(\d+)', line)
        if m and int(m.group(1)) == verse + 1:
            verse += 1; data[book][chapter][verse] = []; continue
        m = re.fullmatch(r'(\d+)\s{2,}(\S.*)', raw.strip('\n').lstrip()) if False else None
        if book == 'Psalms' and chapter == 119 and line.rstrip('.') in HEBREW: continue
        if m and False: pass
        if re.fullmatch(r'\d+', line): warnings.append(f'stray number {line} at {book} {chapter}:{verse}')
        data[book][chapter][verse].append(line)

def join(lines):
    s = ''
    for l in lines:
        if not s: s = l
        elif s.endswith('-') and l[:1].isalpha() and not s.endswith('--'): s = s[:-1] + '\u0001' + l  # broken across lines; resolved below
        else: s = s + ' ' + l
    return re.sub(r'\s+', ' ', s).strip()

# Resolve words broken across lines: drop the hyphen if the joined word appears
# unbroken elsewhere, keep it if the hyphenated form does, otherwise drop it
# (typesetter hyphenation is far more common than hyphenated KJV words).
def all_texts():
    for name in data:
        for c in data[name].values():
            for v in c.values(): yield join(v)
plain = collections.Counter()
for t in all_texts():
    for w in re.findall(r"[\w’'-]+", t.replace('\u0001', ' ')): plain[w.lower()] += 1
decisions = collections.Counter(); NOEV = []; BOTH = []
def resolve(t):
    def fix(m):
        a, b = m.group(1), m.group(2)
        joined, hyph = (a + b).lower(), (a + '-' + b).lower()
        if (plain[hyph] and not plain[joined]) or b[:1].isupper(): decisions['kept hyphen'] += 1; return a + '-' + b
        decisions['joined' if plain[joined] else 'joined (no evidence)'] += 1
        if not plain[joined]: NOEV.append(a + '|' + b)
        if plain[hyph] and plain[joined]: BOTH.append(a + '|' + b)
        return a + b
    t = re.sub(r"([\w’']+)\u0001([\w’']+)", fix, t)
    t = re.sub(r'(\w)- (\w)', r'\1-\2', t)          # "Tubal- cain" -> "Tubal-cain"
    t = re.sub(r"\b(Lord|God)([’'])S\b", r'\1\2s', t)  # small-caps possessive artefact
    return t

out = []
total = 0
for name, slug in BOOKS:
    chs = data[name]
    nums = sorted(chs)
    if nums != list(range(1, len(nums) + 1)): warnings.append(f'{name}: chapters {nums[:3]}..{nums[-3:]}')
    chapters = []
    for c in nums:
        vs = chs[c]
        if sorted(vs) != list(range(1, len(vs) + 1)): warnings.append(f'{name} {c}: verse gap')
        texts = [resolve(join(vs[v])) for v in sorted(vs)]
        for v, t in enumerate(texts, 1):
            if not t: warnings.append(f'empty {name} {c}:{v}')
        chapters.append(texts)
        total += len(texts)
    out.append({'abbrev': slug, 'name': name, 'chapters': chapters})

json.dump(out, open(sys.argv[2], 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('offset', offset, 'books', len(out), 'chapters', sum(len(b['chapters']) for b in out), 'verses', total)
print('hyphen decisions', dict(decisions)); print('no evidence:', ' '.join(NOEV)); print('both forms exist:', ' '.join(BOTH)); print('warnings', len(warnings)); print('\n'.join(warnings[:40]))
