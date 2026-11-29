"""Freezes the bank rule's definition of "similar" (tools/similar.py): python tests/similar.test.py

BridgeWorks copy of FAILSPAN tests/similar.test.py (FAILSPAN commit 46c8a77). The 20 frozen samples are the same, so
the three games keep one rule. Left out: FAILSPAN's checks of its tools/export_bank.py, which BridgeWorks does not have.
similar_key() must give exactly the (shape, numbers) below for these 20 sample questions. A change here changes
which questions the bank checker calls similar or repeats, in all three games: make it on purpose, never by accident.
The list keeps the known quirks as they are today: a sum of squares and a sum of cubes have the same shape (the
blind spot that archived NIT row 3844), and a superscript digit joins the number before it ("1²" gives "12").
"""
import hashlib, os, sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True                      # leave no compiled copy of these tools in tools/__pycache__
sys.path.insert(0, os.path.join(HERE, "tools"))
import similar  # noqa: E402
import check_bank  # noqa: E402

fails = 0
def check(cond, msg):
    global fails
    if not cond: fails += 1
    print(("ok  " if cond else "FAIL"), msg)

FROZEN = [
    ('Using an identity, 99 x 101 equals:',
     ('using an identity, # x # equals', ('99', '101'))),
    ('Using an identity, 98 x 102 equals:',
     ('using an identity, # x # equals', ('98', '102'))),
    ('What is 1² + 2² + ... + 10²?',
     ('what is # + # + ... + #', ('12', '22', '102'))),
    ('What is 1³ + 2³ + ... + 6³?',
     ('what is # + # + ... + #', ('13', '23', '63'))),
    ('A weak acid with Ka = 10⁻⁵ is present at 10⁻¹ M. What is the pH of the solution?',
     ('a weak acid with ka = #⁻# is present at #⁻# m. what is the ph of the solution', ('10', '5', '10', '1'))),
    ('What volume of 0.1 M NaOH neutralises 25 mL of 0.1 M H₂SO₄?',
     ('what volume of # m naoh neutralises # ml of # m h#so#', ('0.1', '25', '0.1', '2', '4'))),
    ('What volume of 0.1 M NaOH neutralises 20 mL of 0.05 M H2SO4?',
     ('what volume of # m naoh neutralises # ml of # m h#so#', ('0.1', '20', '0.05', '2', '4'))),
    ('What is the shape of ClF₃?',
     ('what is the shape of clf#', ('3',))),
    ('What is the hybridisation of the central atom in BF3?',
     ('what is the hybridisation of the central atom in bf#', ('3',))),
    ('Find the variance of 4, 8, 8, 3.',
     ('find the variance of #, #, #, #', ('4', '8', '8', '3'))),
    ('A loan of Rs 1,20,000 at 8.5% for 3 years: what is the simple interest?',
     ('a loan of rs # at #% for # years: what is the simple interest', ('1,20,000', '8.5', '3'))),
    ('If x = −3, what is x² − 2x?',
     ('if x = #, what is x# − #x', ('-3', '2', '2'))),
    ('What is ½ of 3/4 of 64?',
     ('what is # of # of #', ('½', '3/4', '64'))),
    ('A beam of 12 m carries ¾ of 1,000 kN.',
     ('a beam of # m carries # of # kn', ('12', '¾', '1,000'))),
    ('   WHAT  is   the   SI unit of force?!   ',
     ('what is the si unit of force', ())),
    ('What is the SI unit of force',
     ('what is the si unit of force', ())),
    ('Match List I with List II.',
     ('match list i with list ii', ())),
    ('The value of ∑(r=1 to n) r² is:',
     ('the value of ∑(r=# to n) r# is', ('1', '2'))),
    ('সূর্য থেকে পৃথিবীর দূরত্ব 150 মিলিয়ন কিমি। আলো কত সময়ে আসে?',
     ('সূর্য থেকে পৃথিবীর দূরত্ব # মিলিয়ন কিমি। আলো কত সময়ে আসে', ('150',))),
    ('Temperature falls from 25°C to -4.5°C in 2 h; what is the rate?',
     ('temperature falls from #°c to #°c in # h; what is the rate', ('25', '-4.5', '2'))),
]

check(len(FROZEN) == 20, "20 frozen sample questions")
for text, want in FROZEN:
    got = similar.similar_key(text)
    check(got == want, f"similar_key({text[:60]!r}) = {want}" + ("" if got == want else f"  (now {got})"))
check(similar.similar_key(FROZEN[2][0])[0] == similar.similar_key(FROZEN[3][0])[0],
      "known blind spot kept: a sum of squares and a sum of cubes are similar (numbers are replaced)")

# the checker uses this one function; tools/similar.py is the FAILSPAN file, unchanged
check(check_bank.similar_key is similar.similar_key, "tools/check_bank.py uses similar_key from tools/similar.py")
FAILSPAN_SIMILAR = os.path.join(os.path.dirname(HERE), "FAILSPAN", "tools", "similar.py")
if os.path.exists(FAILSPAN_SIMILAR):
    same = hashlib.sha256(open(FAILSPAN_SIMILAR, "rb").read()).digest() == hashlib.sha256(open(os.path.join(HERE, "tools", "similar.py"), "rb").read()).digest()
    check(same, "tools/similar.py is byte-identical to FAILSPAN tools/similar.py")
cache = os.path.join(HERE, "tools", "__pycache__")
left = [f for f in (os.listdir(cache) if os.path.isdir(cache) else []) if f.startswith(("similar.", "check_bank."))]
check(not left, "no compiled copy of similar.py or check_bank.py left in tools/__pycache__" + (f" (found {left})" if left else ""))

print(f"{fails} FAILED" if fails else "all similar_key checks passed")
sys.exit(1 if fails else 0)
