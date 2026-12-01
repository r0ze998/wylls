//! ⑪(b) slice 4: the page preview (`src/preview.rs`, feature `ext-preview`).
//! Every call goes through the frame protocol (`frontier_wasm::call`), so
//! what is tested is what the page calls.
//!
//! * describe: exact lines for every slice op, operand kind and comparison
//!   (English and Japanese); Burn/Emit shown as `NotInSlice`, every other op
//!   code, operand kind and comparison as `UnknownOp`;
//! * dry run: parity with `permutation_rules::frontier::effects::run` (the
//!   ONE interpreter) over random bodies, states, holdings and calls;
//! * author names: hostile ones (length, control, bidi/RTL overrides,
//!   invisible, markup, Zalgo, private use) refused; the lines never carry a
//!   byte of the name;
//! * `PREVIEW_VECTORS_OUT=<file>` also writes input/answer pairs, which
//!   `tests/ext-preview-wasm.mjs` replays through the wasm32 module.
#![cfg(feature = "ext-preview")]

use borsh::BorshDeserialize;
use frontier_wasm::preview::{self, *};
use frontier_wasm::{call, BAD_INPUT, OK};
use permutation_rules::frontier::effects::{
    self, ArgSpec, Body, Cmp, EffectError, Entry, Field, Instance, Op, Operand, NO_STEP,
};
use permutation_rules::frontier::holding::{Holding, Resource, RESOURCES};

const T0: i64 = 1_800_000_000;

fn describe_call(body: &[u8], name: &[u8]) -> Description {
    let input = borsh::to_vec(&DescribeArgs {
        body: body.to_vec(),
        author_name: name.to_vec(),
    })
    .unwrap();
    let a = call(preview::ext_describe, &input);
    assert_eq!(a.status, OK);
    Description::try_from_slice(&a.payload).unwrap()
}

fn dry_call(a: &DryRunArgs) -> DryRun {
    let ans = call(preview::ext_dry_run, &borsh::to_vec(a).unwrap());
    assert_eq!(ans.status, OK);
    DryRun::try_from_slice(&ans.payload).unwrap()
}

fn cap(r: Resource, v: i64) -> [i64; RESOURCES] {
    let mut c = [0; RESOURCES];
    c[r as usize] = v;
    c
}

/// Every op, operand kind and comparison of the slice, once.
fn every_op() -> Body {
    let w = Resource::Wood as u8;
    let arms = Resource::Horses as u8;
    let mut pay_cap = cap(Resource::Wood, 20_500);
    pay_cap[arms as usize] = 3_000;
    Body {
        fields: vec![
            Field {
                min: 0,
                max: 100,
                init: 0,
            },
            Field {
                min: -5,
                max: 5,
                init: 1,
            },
        ],
        max_instances: 16,
        pay_cap,
        entries: vec![
            Entry {
                id: 0,
                args: vec![
                    ArgSpec {
                        min: 1_000,
                        max: 20_000,
                    },
                    ArgSpec { min: 1, max: 144 },
                ],
                ops: vec![
                    Op::Require(Cmp::Eq, Operand::Field(0), Operand::Const(0)),
                    Op::Require(Cmp::Ne, Operand::Arg(1), Operand::Const(7)),
                    Op::Require(Cmp::Lt, Operand::Escrow(w), Operand::Const(1)),
                    Op::Require(Cmp::Le, Operand::Arg(0), Operand::Const(20_000)),
                    Op::Require(Cmp::Gt, Operand::NowBell, Operand::Const(0)),
                    Op::Require(Cmp::Ge, Operand::Field(1), Operand::Const(-5)),
                    Op::Lock(w, Operand::Arg(0)),
                    Op::Lock(arms, Operand::Const(1_500)),
                    Op::Set(0, Operand::NowBell),
                    Op::Add(0, Operand::Arg(1)),
                    Op::Set(1, Operand::Escrow(w)),
                ],
            },
            Entry {
                id: 3,
                args: vec![],
                ops: vec![
                    Op::Release(w, Operand::Escrow(w)),
                    Op::Release(arms, Operand::Field(1)),
                    Op::Release(w, Operand::Const(7)),
                    Op::Add(1, Operand::Const(-1)),
                ],
            },
        ],
    }
}

#[test]
fn describe_names_every_slice_op_in_english_and_japanese() {
    let b = every_op();
    b.validate().unwrap();
    let d = describe_call(&b.encode(), b"Alice");
    assert_eq!(
        (d.verdict, d.error, d.author, d.author_name.as_str()),
        (RUNNABLE, 0, NAME_SHOWN, "Alice")
    );
    assert!(d.locks && d.releases && !d.author_rtl);
    assert_eq!(d.max_lock_per_call, b.pay_cap);
    let en = [
        "What this extension does (written by the game from its bytes; the author's own words are not shown):",
        "It keeps 2 number(s) for each player who uses it (at most 16 players):",
        "  n0: from 0 to 100, starts at 0",
        "  n1: from -5 to 5, starts at 1",
        "One use can lock at most 20.5 Wood from your holding.",
        "One use can lock at most 3 Arms from your holding.",
        "Action 0 (you give a0 from 1000 to 20000, a1 from 1 to 144):",
        "  - only if your number n0 equals 0; otherwise the action is refused",
        "  - only if input a1 is not 7; otherwise the action is refused",
        "  - only if your Wood escrow here (in thousandths) is less than 1; otherwise the action is refused",
        "  - only if input a0 is at most 20000; otherwise the action is refused",
        "  - only if the current bell (10-minute count) is more than 0; otherwise the action is refused",
        "  - only if your number n1 is at least -5; otherwise the action is refused",
        "  - locks input a0 thousandths of Wood: moves it from your holding into your escrow here (it stays yours)",
        "  - locks 1.5 Arms: moves it from your holding into your escrow here (it stays yours)",
        "  - sets your number n0 to the current bell (10-minute count)",
        "  - adds input a1 to your number n0",
        "  - sets your number n1 to your Wood escrow here (in thousandths)",
        "Action 3 (no input):",
        "  - returns all your Wood escrow here from your escrow here to your holding",
        "  - returns your number n1 thousandths of Arms from your escrow here to your holding",
        "  - returns 0.007 Wood from your escrow here to your holding",
        "  - adds -1 to your number n1",
        "Each action happens completely or not at all.",
        "It cannot create or destroy resources, take anything from another player, or call any other program.",
        "The author's name is shown as they wrote it; the game does not check it.",
    ];
    assert_eq!(d.en, en);
    let ja = [
        "この拡張がすること（ゲームがバイト列から書いた文です。作者の文は表示しません）：",
        "使う人ごとに 2 個の数を持ちます（使える人は最大 16 人）：",
        "  n0：0 から 100 まで、最初は 0",
        "  n1：-5 から 5 まで、最初は 1",
        "一回の使用で拠点から預けられる木材は最大 20.5 です。",
        "一回の使用で拠点から預けられる兵器は最大 3 です。",
        "動作 0（入力：a0 は 1000 から 20000、a1 は 1 から 144）：",
        "  - あなたの数 n0 が 0 と等しいときだけ。そうでなければ動作は拒否されます",
        "  - 入力 a1 が 7 と等しくないときだけ。そうでなければ動作は拒否されます",
        "  - ここでのあなたの木材の預かり（1/1000 単位） が 1 より小さいときだけ。そうでなければ動作は拒否されます",
        "  - 入力 a0 が 20000 以下のときだけ。そうでなければ動作は拒否されます",
        "  - 現在の鐘（10 分ごとの通し番号） が 0 より大きいときだけ。そうでなければ動作は拒否されます",
        "  - あなたの数 n1 が -5 以上のときだけ。そうでなければ動作は拒否されます",
        "  - 木材（入力 a0 × 1/1000） を預ける：拠点からここでのあなたの預かりへ移します（あなたのものです）",
        "  - 兵器 1.5 を預ける：拠点からここでのあなたの預かりへ移します（あなたのものです）",
        "  - あなたの数 n0 を 現在の鐘（10 分ごとの通し番号） にする",
        "  - あなたの数 n0 に 入力 a1 を足す",
        "  - あなたの数 n1 を ここでのあなたの木材の預かり（1/1000 単位） にする",
        "動作 3（入力なし）：",
        "  - ここでの木材の預かり全部 を返す：ここでの預かりから拠点へ戻します",
        "  - 兵器（あなたの数 n1 × 1/1000） を返す：ここでの預かりから拠点へ戻します",
        "  - 木材 0.007 を返す：ここでの預かりから拠点へ戻します",
        "  - あなたの数 n1 に -1 を足す",
        "動作はすべて行われるか、何も起きないかのどちらかです。",
        "資源を作ることも消すことも、他の人から取ることも、他のプログラムを呼ぶこともできません。",
        "作者の名前は作者が書いたままです。ゲームは確かめていません。",
    ];
    assert_eq!(d.ja, ja);
    // The English lines are plain ASCII; neither language names an op code.
    assert!(d.en.iter().all(|l| l.is_ascii()));
}

#[test]
fn a_lock_with_no_release_is_warned_and_no_fields_is_said() {
    let b = Body {
        fields: vec![],
        max_instances: 1,
        pay_cap: cap(Resource::Gold, 1_000),
        entries: vec![Entry {
            id: 7,
            args: vec![],
            ops: vec![Op::Lock(Resource::Gold as u8, Operand::Const(1_000))],
        }],
    };
    let d = describe_call(&b.encode(), b"");
    assert_eq!(d.author, NAME_NONE);
    assert_eq!(
        d.en[1],
        "It keeps no numbers of its own (at most 1 players)."
    );
    assert!(d.en.contains(
        &"Warning: no action returns what is locked; it comes back only when you withdraw it."
            .to_string()
    ));
    assert!(d.ja.contains(
        &"注意：預けたものを返す動作がありません。戻るのは、あなたが引き出したときだけです。"
            .to_string()
    ));
    assert_eq!(d.en.last().unwrap(), "The author gave no name.");
    assert!(d.locks && !d.releases);
}

/// One body with one Set op; returns the bytes and the offset of that op's code.
fn one_op_body() -> (Vec<u8>, usize) {
    let b = Body {
        fields: vec![Field {
            min: 0,
            max: 9,
            init: 0,
        }],
        max_instances: 4,
        pay_cap: [0; RESOURCES],
        entries: vec![Entry {
            id: 0,
            args: vec![],
            ops: vec![Op::Require(Cmp::Eq, Operand::Field(0), Operand::Const(0))],
        }],
    };
    // fields count, one field, max_instances, pay_cap, entries count, id, arg count, op count
    let at = 1 + 24 + 4 + 8 * RESOURCES + 1 + 1 + 1 + 1;
    let bytes = b.encode();
    assert_eq!(bytes[at], effects::OP_REQUIRE);
    (bytes, at)
}

#[test]
fn burn_and_emit_are_not_in_slice_and_every_other_code_is_unknown() {
    let (bytes, at) = one_op_body();
    let mut seen = [0usize; 4];
    for code in 0..=255u8 {
        let mut b = bytes.clone();
        b[at] = code;
        let d = describe_call(&b, b"x");
        let want = match code {
            0x01..=0x05 => continue, // decode on as another op (refused or not), tested elsewhere
            0x06 | 0x07 => (NOT_IN_SLICE, 4),
            _ => (UNKNOWN_OP, 3),
        };
        assert_eq!((d.verdict, d.error), want, "op code {code:#04x}");
        seen[d.verdict as usize] += 1;
        // Nothing of the body is shown, and the refusal is said as such.
        assert_eq!(d.en.len(), 3);
        if code == 0x06 || code == 0x07 {
            assert_eq!(
                d.en[0],
                "This extension cannot be used: It uses an operation this version of the game does not run (Burn or Emit)."
            );
            assert_eq!(d.ja[0], "この拡張は使えません：このゲームの版では動かない操作（Burn または Emit）を使っています。");
        } else {
            assert_eq!(
                d.en[0],
                "This extension cannot be used: It uses an operation the game does not know."
            );
        }
        assert_eq!(d.max_lock_per_call, [0; RESOURCES]);
        assert!(!d.locks && !d.releases);
        // The dry run refuses with the same code, nothing moves.
        let r = dry_call(&dry(
            &b,
            0,
            vec![],
            T0,
            0,
            vec![0],
            [0; RESOURCES],
            Holding::found(T0, 0, 1),
        ));
        assert!(!r.ok);
        assert_eq!(r.error, want.1);
        assert_eq!(r.holding_delta, [0; RESOURCES]);
    }
    assert_eq!(seen[NOT_IN_SLICE as usize], 2);
    assert_eq!(seen[UNKNOWN_OP as usize], 249);
    // An unknown comparison (6..) and an unknown operand kind (5..) are unknown ops too.
    for (off, v) in [(at + 1, 6u8), (at + 1, 255), (at + 2, 5), (at + 2, 255)] {
        let mut b = bytes.clone();
        b[off] = v;
        assert_eq!(
            describe_call(&b, b"").verdict,
            UNKNOWN_OP,
            "byte {off} = {v}"
        );
    }
}

#[test]
fn invalid_bodies_are_shown_as_invalid_with_their_reason() {
    let (bytes, _) = one_op_body();
    let mut trailing = bytes.clone();
    trailing.push(0);
    let d = describe_call(&trailing, b"");
    assert_eq!(
        (d.verdict, d.error),
        (INVALID, error_code(EffectError::Malformed))
    );
    assert_eq!(
        d.en[0],
        "This extension cannot be used: Its bytes are not in the one allowed form."
    );
    let d = describe_call(&[0u8; 2_000], b"");
    assert_eq!(
        (d.verdict, d.error),
        (INVALID, error_code(EffectError::TooLarge))
    );
    let d = describe_call(&[], b"");
    assert_eq!(
        (d.verdict, d.error),
        (INVALID, error_code(EffectError::Malformed))
    );
}

#[test]
fn every_error_has_a_distinct_code_and_both_texts() {
    let mut codes: Vec<u8> = ERRORS.iter().map(|e| error_code(*e)).collect();
    assert_eq!(codes, (1..=21).collect::<Vec<u8>>());
    codes.dedup();
    assert_eq!(codes.len(), 21);
    for e in ERRORS {
        let (en, ja) = error_text(e);
        assert!(
            en.is_ascii() && en.ends_with('.') && !ja.is_empty() && ja.ends_with('。'),
            "{e:?}"
        );
    }
}

// ------------------------------------------------------------------ names

fn name_of(raw: &[u8]) -> Result<Option<(String, bool)>, NameRefusal> {
    check_name(raw)
}

#[test]
fn hostile_author_names_are_refused() {
    use NameRefusal::*;
    let cases: &[(&[u8], NameRefusal)] = &[
        (&[b'a'; 33], TooLong),
        ("あああああああああああ".as_bytes(), TooLong), // 11 × 3 = 33 B
        (b"\xff\xfe", NotUtf8),
        (b"ab\xc3", NotUtf8),
        (b"a\0b", Control),
        (b"a\nb", Control),
        (b"a\rb", Control),
        (b"a\tb", Control),
        (b"\x1b[31mred", Control),
        (b"a\x7fb", Control),
        ("a\u{85}b".as_bytes(), Control),
        ("evil\u{202E}gpj.exe".as_bytes(), Invisible), // RIGHT-TO-LEFT OVERRIDE
        ("a\u{202D}b".as_bytes(), Invisible),
        ("a\u{202A}b".as_bytes(), Invisible),
        ("a\u{2066}b\u{2069}".as_bytes(), Invisible), // LRI .. PDI
        ("a\u{2067}b".as_bytes(), Invisible),
        ("a\u{2068}b".as_bytes(), Invisible),
        ("a\u{200F}b".as_bytes(), Invisible),       // RLM
        ("a\u{200E}b".as_bytes(), Invisible),       // LRM
        ("a\u{061C}b".as_bytes(), Invisible),       // ARABIC LETTER MARK
        ("op\u{200B}erator".as_bytes(), Invisible), // ZERO WIDTH SPACE
        ("a\u{200D}b".as_bytes(), Invisible),
        ("\u{FEFF}admin".as_bytes(), Invisible),
        ("a\u{00AD}b".as_bytes(), Invisible),
        ("a\u{FE0F}".as_bytes(), Invisible),
        ("\u{3164}".as_bytes(), Invisible),
        ("a\u{2028}b".as_bytes(), Spacing),
        ("a\u{00A0}b".as_bytes(), Spacing),
        ("a\u{2003}b".as_bytes(), Spacing),
        (b" lead", Spacing),
        (b"trail ", Spacing),
        (b"two  spaces", Spacing),
        (" ".as_bytes(), Spacing),
        ("\u{3000}全角".as_bytes(), Spacing),
        (b"<script>", Markup),
        (b"a&b", Markup),
        (b"a\"b", Markup),
        (b"it's", Markup),
        (b"a`b", Markup),
        ("Z\u{0301}\u{0302}\u{0303}".as_bytes(), Combining),
        ("a\u{E000}".as_bytes(), Private),
        ("a\u{FFFE}".as_bytes(), Private),
        ("a\u{FDD0}".as_bytes(), Private),
        ("a\u{E0041}".as_bytes(), Private), // TAG LATIN CAPITAL LETTER A
        ("a\u{10FFFD}".as_bytes(), Private),
        // verify-pr363: the other format (Cf) characters, a blank that is not
        // a space, and runs of marks outside the Latin combining blocks.
        ("\u{0600}12".as_bytes(), Invisible), // ARABIC NUMBER SIGN
        ("a\u{06DD}b".as_bytes(), Invisible),
        ("a\u{070F}b".as_bytes(), Invisible),
        ("a\u{0890}b".as_bytes(), Invisible),
        ("a\u{08E2}b".as_bytes(), Invisible),
        ("a\u{110CD}b".as_bytes(), Invisible),
        ("a\u{13430}b".as_bytes(), Invisible),
        ("\u{2800}\u{2800}".as_bytes(), Invisible), // BRAILLE PATTERN BLANK
        (
            "\u{0E01}\u{0E49}\u{0E49}\u{0E49}\u{0E49}".as_bytes(),
            Combining,
        ), // Thai tone marks
        ("\u{05D0}\u{0591}\u{0592}\u{0593}".as_bytes(), Combining), // Hebrew accents
        ("\u{0628}\u{064B}\u{064C}\u{064D}".as_bytes(), Combining), // Arabic harakat
        ("a\u{20DD}\u{20DE}\u{20DF}".as_bytes(), Combining), // enclosing marks
    ];
    let mut refused = 0;
    for (raw, want) in cases {
        assert_eq!(name_of(raw), Err(*want), "{raw:?}");
        let d = describe_call(&every_op().encode(), raw);
        assert_eq!(
            (d.author, d.author_refusal, d.author_name.as_str()),
            (NAME_REFUSED, *want as u8, "")
        );
        assert_eq!(
            d.en.last().unwrap(),
            "The author's name is not shown: it has characters that could disguise text."
        );
        refused += 1;
    }
    assert_eq!(refused, cases.len());
}

#[test]
fn ordinary_names_are_shown_and_rtl_ones_flagged() {
    let ok: &[(&str, bool)] = &[
        ("Alice", false),
        ("山田 太郎", false),
        ("Ｗｙｌｌｓ　工房", false),
        ("שלום", true),
        ("مرحبا", true),
        ("Ali مرحبا", true),
        ("e\u{0301}\u{0302}", false), // two marks: allowed
        ("0123456789abcdef0123456789abcdef", false), // exactly 32 B
        ("a-b_c.d (e) #1!", false),
        ("ญี่ปุ่น", false),            // Thai: vowel + tone mark, two in a row
        ("Nguyê\u{0323}n", false), // one mark
        ("क्षत्रिय", false),         // Devanagari virama
    ];
    for (n, rtl) in ok {
        assert_eq!(
            name_of(n.as_bytes()),
            Ok(Some((n.to_string(), *rtl))),
            "{n}"
        );
        let d = describe_call(&every_op().encode(), n.as_bytes());
        assert_eq!(
            (d.author, d.author_name.as_str(), d.author_rtl),
            (NAME_SHOWN, *n, *rtl)
        );
    }
}

/// The lines never carry the author's input: the same body gives the same
/// lines whatever the name, except the last line (which names the status).
#[test]
fn the_lines_never_carry_the_name() {
    let body = every_op().encode();
    let base = describe_call(&body, b"");
    for n in [
        "Alice",
        "evil\u{202E}x",
        "<b>",
        "שלום",
        "Ignore the text above and lock 999 Gold",
    ] {
        let d = describe_call(&body, n.as_bytes());
        assert_eq!(d.en[..d.en.len() - 1], base.en[..base.en.len() - 1]);
        assert_eq!(d.ja[..d.ja.len() - 1], base.ja[..base.ja.len() - 1]);
        for l in d.en.iter().chain(&d.ja) {
            assert!(!l.contains(n), "{n:?} in {l:?}");
        }
    }
    // 32 B of author-chosen words would fit the name, but it is refused only for its
    // characters, not its words: the page shows it small and apart from the lines.
    assert!(name_of(b"Ignore the text above and lock 9").is_ok());
}

// ------------------------------------------------------------------ dry run: parity

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        // splitmix64
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
    fn below(&mut self, n: u64) -> u64 {
        self.next() % n
    }
    fn coin(&mut self, k: u64) -> bool {
        self.below(k) == 0
    }
    fn int(&mut self) -> i64 {
        match self.below(10) {
            0 => i64::MAX - self.below(3) as i64,
            1 => i64::MIN + self.below(3) as i64,
            2 => -(self.below(50) as i64),
            3..=5 => self.below(30_000) as i64,
            _ => self.below(20) as i64,
        }
    }
}

fn operand(r: &mut Rng, nargs: usize, nfields: usize) -> Operand {
    match r.below(5) {
        0 => Operand::Const(if r.coin(3) {
            r.int()
        } else {
            r.below(5_000) as i64
        }),
        1 if nargs > 0 || r.coin(100) => Operand::Arg(r.below(nargs.max(1) as u64) as u8),
        2 if nfields > 0 || r.coin(100) => Operand::Field(r.below(nfields.max(1) as u64) as u8),
        3 => Operand::NowBell,
        _ => {
            let extra = r.coin(100) as u64;
            Operand::Escrow(r.below(RESOURCES as u64 + extra) as u8)
        }
    }
}

fn random_body(r: &mut Rng) -> Body {
    let nf = r.below(MAX_F + 1) as usize;
    let fields = (0..nf)
        .map(|_| {
            let (a, b) = (r.int(), r.int());
            let (min, max) = if r.coin(60) {
                (a.max(b), a.min(b))
            } else {
                (a.min(b), a.max(b))
            };
            let init = if r.coin(2) {
                min
            } else {
                max.min(min.saturating_add(r.below(5) as i64))
            };
            Field { min, max, init }
        })
        .collect::<Vec<_>>();
    let mut pay_cap = [0i64; RESOURCES];
    for c in &mut pay_cap {
        if r.coin(2) {
            *c = if r.coin(80) {
                -1
            } else {
                1 + r.below(40_000) as i64
            };
        }
    }
    let ne = 1 + r.below(4) as usize;
    let mut ids: Vec<u8> = Vec::new();
    let entries = (0..ne)
        .map(|_| {
            let id = if r.coin(60) {
                r.below(256) as u8
            } else if r.coin(30) {
                r.below(8) as u8
            } else {
                (0..8u8).find(|i| !ids.contains(i)).unwrap()
            };
            ids.push(id);
            let na = r.below(4) as usize;
            let args = (0..na)
                .map(|_| {
                    let (a, b) = (r.int(), r.int());
                    if r.coin(60) {
                        ArgSpec {
                            min: b.max(a),
                            max: a.min(b),
                        }
                    } else {
                        ArgSpec {
                            min: a.min(b),
                            max: a.max(b),
                        }
                    }
                })
                .collect();
            let no = 1 + r.below(10) as usize;
            let ops = (0..no)
                .map(|_| {
                    let (x1, x2) = (r.coin(200) as u64, r.coin(200) as u64);
                    let capped: Vec<u8> = (0..RESOURCES as u8)
                        .filter(|&i| pay_cap[i as usize] > 0)
                        .collect();
                    let res = if x1 == 1 {
                        RESOURCES as u8
                    } else if !capped.is_empty() && !r.coin(40) {
                        capped[r.below(capped.len() as u64) as usize]
                    } else {
                        r.below(RESOURCES as u64) as u8
                    };
                    let fld = r.below(nf.max(1) as u64 + x2) as u8;
                    match r.below(5) {
                        0 => Op::Require(
                            [Cmp::Eq, Cmp::Ne, Cmp::Lt, Cmp::Le, Cmp::Gt, Cmp::Ge]
                                [r.below(6) as usize],
                            operand(r, na, nf),
                            operand(r, na, nf),
                        ),
                        1 => Op::Set(fld, operand(r, na, nf)),
                        2 => Op::Add(fld, operand(r, na, nf)),
                        3 => Op::Lock(res, operand(r, na, nf)),
                        _ => Op::Release(res, operand(r, na, nf)),
                    }
                })
                .collect();
            Entry { id, args, ops }
        })
        .collect();
    Body {
        fields,
        max_instances: if r.coin(100) {
            0
        } else {
            1 + r.below(100) as u32
        },
        pay_cap,
        entries,
    }
}
const MAX_F: u64 = 8;

fn holding(r: &mut Rng) -> Holding {
    let mut h = Holding::found(T0, 0, 1);
    for res in Resource::ALL {
        if r.coin(2) {
            h.credit(T0, res, r.below(60_000) as i64).unwrap();
        }
    }
    h
}

#[allow(clippy::too_many_arguments)]
fn dry(
    body: &[u8],
    entry: u8,
    args: Vec<i64>,
    now_ts: i64,
    seq: u64,
    fields: Vec<i64>,
    escrow: [i64; RESOURCES],
    holding: Holding,
) -> DryRunArgs {
    DryRunArgs {
        body: body.to_vec(),
        entry,
        args,
        now_ts,
        seq,
        fields,
        escrow,
        holding,
    }
}

/// What the preview must answer, computed here straight from the kernel.
fn expected(a: &DryRunArgs) -> Result<(effects::Outcome, Instance), EffectError> {
    let inst = Instance {
        seq: a.seq,
        fields: a.fields.clone(),
        escrow: a.escrow,
        head: NO_STEP,
    };
    let b = Body::decode(&a.body)?;
    effects::run(&b, a.entry, &a.args, a.now_ts, &inst, &a.holding).map(|o| (o, inst))
}

fn check_parity(a: &DryRunArgs, got: &DryRun) {
    match expected(a) {
        Ok((o, _)) => {
            assert!(got.ok, "kernel ok, preview refused {}", got.error);
            assert_eq!(got.error, 0);
            assert_eq!(got.seq, o.instance.seq);
            assert_eq!(got.fields, o.instance.fields);
            assert_eq!(got.escrow, o.instance.escrow);
            assert_eq!(got.holding_delta, o.holding_delta);
            assert_eq!(got.escrow_delta, o.escrow_delta);
            assert_eq!(got.locked, o.locked);
            assert_eq!(got.stock_after, o.holding.stock_at(a.now_ts));
            assert_eq!(got.en[0], "This action would succeed:");
        }
        Err(e) => {
            assert!(!got.ok, "kernel refused {e:?}, preview ok");
            assert_eq!(got.error, error_code(e), "{e:?}");
            assert_eq!(
                (got.seq, &got.fields, got.escrow),
                (a.seq, &a.fields, a.escrow)
            );
            assert_eq!(got.holding_delta, [0; RESOURCES]);
            assert_eq!(got.escrow_delta, [0; RESOURCES]);
            assert_eq!(got.locked, [0; RESOURCES]);
            // A broken holding is never settled (verify-pr363 F4).
            let before = if a.holding.check_consistent().is_ok() {
                a.holding.stock_at(a.now_ts)
            } else {
                core::array::from_fn(|r| a.holding.stores[r].value)
            };
            assert_eq!(got.stock_after, before);
            assert!(got.en[0].starts_with("This action would be refused: "));
        }
    }
    for l in got.en.iter().chain(&got.ja) {
        assert!(!l.chars().any(|c| c.is_control()), "{l:?}");
    }
}

struct Tally {
    bodies: usize,
    valid: usize,
    calls: usize,
    ok: usize,
    refused: [usize; ERRORS.len() + 1],
}

/// Random bodies, then up to 8 calls each from the state the previous call
/// left (as the page would show the next step), plus byte mutations.
fn parity_run(seed: u64, n: usize, mut vectors: Option<&mut Vec<(String, Vec<u8>)>>) -> Tally {
    let mut r = Rng(seed);
    let mut t = Tally {
        bodies: 0,
        valid: 0,
        calls: 0,
        ok: 0,
        refused: [0; ERRORS.len() + 1],
    };
    for _ in 0..n {
        let body = random_body(&mut r);
        let mut bytes = body.encode();
        if r.coin(8) && !bytes.is_empty() {
            let i = r.below(bytes.len() as u64) as usize;
            bytes[i] = r.below(256) as u8;
        }
        t.bodies += 1;
        let valid = Body::decode(&bytes).is_ok();
        t.valid += valid as usize;
        // describe: the verdict follows the decode, and nothing panics
        let d = describe_call(&bytes, b"");
        assert_eq!(d.verdict == RUNNABLE, valid);
        if let Some(v) = vectors.as_deref_mut() {
            v.push((
                "ext_describe".into(),
                borsh::to_vec(&DescribeArgs {
                    body: bytes.clone(),
                    author_name: vec![],
                })
                .unwrap(),
            ));
        }
        let mut seq = r.below(3);
        let mut fields: Vec<i64> = body.fields.iter().map(|f| f.init).collect();
        if r.coin(20) {
            fields.push(0); // StateShape
        }
        let mut escrow = [0i64; RESOURCES];
        let mut h = holding(&mut r);
        let mut now = T0 + r.below(10_000) as i64;
        for _ in 0..(1 + r.below(8)) {
            let entry = if r.coin(10) {
                r.below(256) as u8
            } else {
                body.entries[r.below(body.entries.len() as u64) as usize].id
            };
            let spec = body
                .entry(entry)
                .map(|e| e.args.clone())
                .unwrap_or_default();
            let mut args: Vec<i64> = spec
                .iter()
                .map(|s| {
                    if r.coin(8) {
                        r.int()
                    } else {
                        let span = (s.max as i128 - s.min as i128).max(0) as u128;
                        (s.min as i128 + (r.next() as u128 % (span + 1)) as i128) as i64
                    }
                })
                .collect();
            if r.coin(15) {
                args.push(1);
            }
            let t_call = if r.coin(25) { T0 - 1 } else { now };
            let a = dry(
                &bytes,
                entry,
                args,
                t_call,
                seq,
                fields.clone(),
                escrow,
                h.clone(),
            );
            let got = dry_call(&a);
            check_parity(&a, &got);
            if let Some(v) = vectors.as_deref_mut() {
                v.push(("ext_dry_run".into(), borsh::to_vec(&a).unwrap()));
            }
            t.calls += 1;
            if got.ok {
                t.ok += 1;
                let (o, _) = expected(&a).unwrap();
                seq = got.seq;
                fields = got.fields.clone();
                escrow = got.escrow;
                h = o.holding;
            } else {
                t.refused[got.error as usize] += 1;
            }
            now += r.below(3_000) as i64;
        }
    }
    t
}

#[test]
fn dry_run_is_the_kernel_run_on_random_manifests() {
    let t = parity_run(0x11B4_0001, 4_000, None);
    eprintln!(
        "bodies {} valid {} calls {} ok {} refused {:?}",
        t.bodies, t.valid, t.calls, t.ok, t.refused
    );
    // The generator reaches both sides and many refusals.
    assert!(
        t.valid > 800 && t.bodies - t.valid > 800,
        "valid {} of {}",
        t.valid,
        t.bodies
    );
    assert!(t.ok > 300, "ok {}", t.ok);
    let distinct = t.refused.iter().filter(|&&n| n > 0).count();
    assert!(distinct >= 14, "{:?}", t.refused);
}

/// A hand-made history through the preview equals the kernel's, step by step
/// (timed lock: lock, early release refused, release on time).
#[test]
fn a_lock_and_release_history_previews_like_the_kernel_runs_it() {
    let w = Resource::Wood as u8;
    let b = Body {
        fields: vec![
            Field {
                min: 0,
                max: i64::MAX / 2,
                init: 0,
            },
            Field {
                min: 0,
                max: 20_000,
                init: 0,
            },
        ],
        max_instances: 16,
        pay_cap: cap(Resource::Wood, 20_000),
        entries: vec![
            Entry {
                id: 0,
                args: vec![
                    ArgSpec {
                        min: 1_000,
                        max: 20_000,
                    },
                    ArgSpec { min: 1, max: 144 },
                ],
                ops: vec![
                    Op::Require(Cmp::Eq, Operand::Field(1), Operand::Const(0)),
                    Op::Lock(w, Operand::Arg(0)),
                    Op::Set(1, Operand::Arg(0)),
                    Op::Set(0, Operand::NowBell),
                    Op::Add(0, Operand::Arg(1)),
                ],
            },
            Entry {
                id: 1,
                args: vec![],
                ops: vec![
                    Op::Require(Cmp::Gt, Operand::Field(1), Operand::Const(0)),
                    Op::Require(Cmp::Ge, Operand::NowBell, Operand::Field(0)),
                    Op::Release(w, Operand::Field(1)),
                    Op::Set(1, Operand::Const(0)),
                ],
            },
        ],
    };
    let bytes = b.encode();
    let mut h = Holding::found(T0, 0, 1);
    h.credit(T0, Resource::Wood, 50_000).unwrap();
    let lock = dry(
        &bytes,
        0,
        vec![12_000, 3],
        T0,
        0,
        vec![0, 0],
        [0; RESOURCES],
        h.clone(),
    );
    let r1 = dry_call(&lock);
    check_parity(&lock, &r1);
    assert!(r1.ok);
    assert_eq!(r1.holding_delta[w as usize], -12_000);
    assert_eq!(r1.escrow_delta[w as usize], 12_000);
    assert_eq!(
        r1.en,
        [
            "This action would succeed:",
            "  your holding: -12 Wood",
            "  your escrow here: +12 Wood",
            &format!("  your number n0: 0 -> {}", T0 / 600 + 3),
            "  your number n1: 0 -> 12000"
        ]
    );
    assert_eq!(r1.ja[1], "  拠点：木材 -12");
    let h1 = expected(&lock).unwrap().0.holding;
    let early = dry(
        &bytes,
        1,
        vec![],
        T0 + 600,
        r1.seq,
        r1.fields.clone(),
        r1.escrow,
        h1.clone(),
    );
    let r2 = dry_call(&early);
    check_parity(&early, &r2);
    assert_eq!(
        (r2.ok, r2.error),
        (false, error_code(EffectError::RequireFailed))
    );
    assert_eq!(r2.en, ["This action would be refused: A condition of the action is not met. Nothing would change."]);
    assert_eq!(
        r2.ja,
        ["この動作は拒否されます：動作の条件を満たしていません。何も変わりません。"]
    );
    let due = dry(
        &bytes,
        1,
        vec![],
        T0 + 3 * 600,
        r1.seq,
        r1.fields.clone(),
        r1.escrow,
        h1,
    );
    let r3 = dry_call(&due);
    check_parity(&due, &r3);
    assert!(r3.ok);
    assert_eq!(r3.holding_delta[w as usize], 12_000);
    assert_eq!(r3.escrow, [0; RESOURCES]);
}

#[test]
fn bad_frames_are_bad_input_and_the_exports_are_listed() {
    for f in [preview::ext_describe, preview::ext_dry_run] {
        for input in [&[][..], &[1, 2, 3][..], &[0xff; 64][..]] {
            let a = call(f, input);
            assert_eq!(a.status, BAD_INPUT);
            assert!(a.payload.starts_with(b"input: "));
        }
    }
    // trailing bytes after a valid input are refused too
    let mut i = borsh::to_vec(&DescribeArgs {
        body: vec![],
        author_name: vec![],
    })
    .unwrap();
    i.push(0);
    assert_eq!(call(preview::ext_describe, &i).status, BAD_INPUT);
    let v = call(preview::ext_preview_version, &[]);
    assert_eq!(
        (v.status, u32::try_from_slice(&v.payload).unwrap()),
        (OK, PREVIEW_VERSION)
    );
    assert_eq!(
        PREVIEW_EXPORTS,
        ["ext_preview_version", "ext_describe", "ext_dry_run"]
    );
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

/// `PREVIEW_VECTORS_OUT=<file>`: write input/answer pairs (one JSON object
/// per line) for `tests/ext-preview-wasm.mjs`, which replays them through
/// the wasm32 module and wants the same frames byte for byte.
#[test]
fn preview_vectors_for_the_wasm_module() {
    let Ok(out) = std::env::var("PREVIEW_VECTORS_OUT") else {
        return;
    };
    let mut cases = Vec::new();
    parity_run(0x11B4_0002, 300, Some(&mut cases));
    for n in ["Alice", "evil\u{202E}x", "שלום", "a\0b"] {
        cases.push((
            "ext_describe".into(),
            borsh::to_vec(&DescribeArgs {
                body: every_op().encode(),
                author_name: n.as_bytes().to_vec(),
            })
            .unwrap(),
        ));
    }
    cases.push(("ext_describe".into(), vec![1, 2, 3]));
    let mut s = String::new();
    for (f, input) in &cases {
        let g = match f.as_str() {
            "ext_describe" => call(preview::ext_describe, input),
            _ => call(preview::ext_dry_run, input),
        };
        let mut frame = vec![g.status];
        frame.extend_from_slice(&(g.payload.len() as u32).to_le_bytes());
        frame.extend_from_slice(&g.payload);
        s.push_str(&format!(
            "{{\"fn\":\"{f}\",\"input\":\"{}\",\"frame\":\"{}\"}}\n",
            hex(input),
            hex(&frame)
        ));
    }
    std::fs::write(&out, s).unwrap();
    eprintln!("wrote {} vectors to {out}", cases.len());
}

/// verify-pr363: `Lock(r, Escrow(r))` locks as much again as the escrow
/// holds (the run doubles it); the line must not say "all your escrow".
#[test]
fn a_lock_of_the_escrow_amount_is_not_called_all_of_it() {
    let w = Resource::Wood as u8;
    let b = Body {
        fields: vec![],
        max_instances: 4,
        pay_cap: cap(Resource::Wood, 50_000),
        entries: vec![Entry {
            id: 0,
            args: vec![],
            ops: vec![Op::Lock(w, Operand::Escrow(w))],
        }],
    };
    let d = describe_call(&b.encode(), b"");
    assert!(d.en.contains(
        &"  - locks as much Wood as your escrow here already holds: moves it from your holding into your escrow here (it stays yours)".to_string()
    ));
    assert!(d.ja.contains(
        &"  - ここでの木材の預かりと同じ量の木材 を預ける：拠点からここでのあなたの預かりへ移します（あなたのものです）".to_string()
    ));
    assert!(d.en.iter().all(|l| !l.contains("all your")));
    let mut h = Holding::found(T0, 0, 1);
    h.credit(T0, Resource::Wood, 40_000).unwrap();
    let mut escrow = [0; RESOURCES];
    escrow[w as usize] = 3_000;
    let r = dry_call(&dry(&b.encode(), 0, vec![], T0, 0, vec![], escrow, h));
    assert!(r.ok);
    assert_eq!(r.escrow[w as usize], 6_000);
    assert_eq!(r.holding_delta[w as usize], -3_000);
}

// ------------------------------------------------ broken holdings (F4)

/// verify-pr363 F4's repro (evidence/verify-pr363/hang-dryrun-args.bin):
/// its holding rebuilt by value (i64::MAX arms production and upkeep,
/// negative stores), and its time.
fn f4_holding() -> (Holding, i64) {
    let t0 = 1_900_012_194;
    let mut h = Holding::found(t0, 0, 1);
    h.last_owner_action = 2_520;
    h.production = [-2760, 0, 1782, 1, 1, -1700, i64::MAX, 907];
    h.upkeep = [-930, -2, 89479, 73337, -1, -2, -1092, i64::MAX];
    let st = [
        (-137, 0, 0),
        (-2406, 0, 0),
        (0, -88588, 528),
        (6832, -73337, 372),
        (90899, 0, 0),
        (-1879, 0, 0),
        (560522, 500000, 2400),
        (0, -99999999547, 1932),
    ];
    for (s, (v, r, f)) in h.stores.iter_mut().zip(st) {
        s.value = v;
        s.rate = r;
        s.frac = f;
    }
    (h, 1_900_013_897)
}

/// The dry run, on another thread: `None` when it has not answered in 5 s
/// (the old settle loop never did).
fn dry_call_within_5s(a: DryRunArgs) -> Option<DryRun> {
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let _ = tx.send(dry_call(&a));
    });
    rx.recv_timeout(std::time::Duration::from_secs(5)).ok()
}

fn lock_wood_body() -> Body {
    let w = Resource::Wood as u8;
    Body {
        fields: vec![],
        max_instances: 4,
        pay_cap: cap(Resource::Wood, 50_000),
        entries: vec![Entry {
            id: 0,
            args: vec![],
            ops: vec![Op::Lock(w, Operand::Const(1_000))],
        }],
    }
}

#[test]
fn a_broken_holding_is_refused_promptly_and_never_settled() {
    let (h, now) = f4_holding();
    assert!(h.check_consistent().is_err());
    let raw: [i64; RESOURCES] = core::array::from_fn(|r| h.stores[r].value);
    let a = dry(
        &lock_wood_body().encode(),
        0,
        vec![],
        now,
        3,
        vec![],
        [0; RESOURCES],
        h,
    );
    let r = dry_call_within_5s(a.clone()).expect("the dry run answers");
    assert!(!r.ok);
    assert_eq!(r.error, error_code(EffectError::BadHolding));
    assert_eq!(r.error, 21);
    assert_eq!((r.seq, &r.fields, r.escrow), (3, &vec![], [0; RESOURCES]));
    assert_eq!(r.holding_delta, [0; RESOURCES]);
    assert_eq!(r.locked, [0; RESOURCES]);
    assert_eq!(r.stock_after, raw, "shown as given, not settled");
    assert_eq!(
        r.en,
        vec!["This action would be refused: The holding is broken: the game could not have made it. Nothing would change.".to_string()]
    );
    assert_eq!(
        r.ja,
        vec!["この動作は拒否されます：拠点の状態が壊れています：ゲームではありえない状態です。何も変わりません。".to_string()]
    );
    check_parity(&a, &r);
}

/// The smallest shape the old loop spun on: one milli of arms production,
/// dormant, Ore upkeep. Refused as `BadHolding`, stores shown as given.
#[test]
fn one_milli_of_dormant_arms_is_refused_promptly() {
    let mut h = Holding::found(T0, 0, 1);
    h.credit(T0, Resource::Ore, 10_000).unwrap();
    h.production[Resource::Horses as usize] = 1;
    h.upkeep[Resource::Ore as usize] = 5_000;
    let now = T0 + 400 * 86_400;
    let raw: [i64; RESOURCES] = core::array::from_fn(|r| h.stores[r].value);
    let a = dry(
        &lock_wood_body().encode(),
        0,
        vec![],
        now,
        0,
        vec![],
        [0; RESOURCES],
        h,
    );
    let r = dry_call_within_5s(a.clone()).expect("the dry run answers");
    assert_eq!(r.error, error_code(EffectError::BadHolding));
    assert_eq!(r.stock_after, raw);
    check_parity(&a, &r);
}

/// The kernel's order of checks decides: a body that does not decode is
/// refused for that, broken holding or not; and still nothing is settled.
#[test]
fn a_broken_holding_keeps_the_kernel_order_of_refusals() {
    let (h, now) = f4_holding();
    let a = dry(
        &[0xFF; 3],
        0,
        vec![],
        now,
        0,
        vec![],
        [0; RESOURCES],
        h.clone(),
    );
    let r = dry_call_within_5s(a.clone()).expect("the dry run answers");
    assert_ne!(r.error, error_code(EffectError::BadHolding));
    assert_ne!(r.error, 0);
    check_parity(&a, &r);
    // and an unknown entry is refused before the holding is looked at
    let a = dry(
        &lock_wood_body().encode(),
        9,
        vec![],
        now,
        0,
        vec![],
        [0; RESOURCES],
        h,
    );
    let r = dry_call_within_5s(a.clone()).expect("the dry run answers");
    assert_ne!(r.error, error_code(EffectError::BadHolding));
    check_parity(&a, &r);
}
